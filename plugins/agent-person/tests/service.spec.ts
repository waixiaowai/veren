/**
 * Composition tests for the agent-person service over the real storage stack
 * and a real Cordis context: binding through agent/created, prompt-face
 * installation, the first-turn gate, and teardown without leaks.
 * agent-person 服务在真实存储栈与真实 Cordis ctx 上的组合测试：agent/created 绑定、
 * 提示词面安装、首回合闸门与无泄漏卸载。
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Context } from '@deepseek-ai/cordis';
import { createScope } from '@deepseek-ai/dsh-scope';
import * as Storage from '@deepseek-ai/dsh-storage';
import * as StorageJson from '@deepseek-ai/dsh-storage-json';
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain';
import { AGENT_PERSON_SERVICE, AgentPersonError, AgentPersonToken, PERSON_OWNER_PREFIX } from '../src/protocol.js';
import { apply as AgentPersonPlugin, AgentPersonServiceToken } from '../src/index.js';
import { PERSON_DOMAIN_NAME, personDomain } from '../src/domain.js';
import type { AgentPersonService } from '../src/service.js';

/** The temp roots one spec's storage lives under, removed afterwards. 每条用例的临时存储根，用后删除。 */
const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** One temporary storage root. 一个临时存储根。 */
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'agent-person-'));
  roots.push(root);
  return root;
}

/** The storage stack exactly as the Web profile provides it. 与 Web profile 完全相同的存储栈。 */
async function storageStack(ctx: Context, root: string): Promise<void> {
  ctx.provide('tools', { register: () => () => undefined });
  ctx.provide('agentPresets', { list: async () => [{ id: 'standard' }, { id: 'ptc' }] });
  await ctx.plugin(Storage.default);
  await ctx.plugin(StorageJson, { root });
  await ctx.plugin(StorageDomain, { backend: 'json' });
}

/** A fake created-agent payload for the serial event. serial 事件的假 agent 载荷。 */
interface FakeAgent {
  readonly id: string;
  readonly session: { readonly header: { readonly agentPreset?: string } };
  readonly ctx: Context;
  readonly variables: Map<string, string>;
  readonly sections: { name: string; text: string }[];
}

/** Build one fake agent whose prompt faces record their reads. 构造一个记录提示词面读取的假 agent。 */
function fakeAgent(id: string, preset?: string): FakeAgent {
  const agentCtx = new Context() as Context & {
    systemPrompt: {
      variable: (name: string, provider: () => string) => () => void;
      section: (entry: { name: string; order?: number; text: string }) => () => void;
      getSectionOrder: (name: string) => number;
    };
  };
  const variables = new Map<string, string>();
  const sections: { name: string; text: string }[] = [];
  agentCtx.systemPrompt = {
    variable: (name, provider) => { variables.set(name, provider()); return () => { variables.delete(name) } },
    section: entry => { sections.push({ name: entry.name, text: entry.text }); return () => {} },
    getSectionOrder: () => 10,
  };
  (agentCtx as unknown as { effect: (fn: () => () => void, label: string) => void }).effect = (fn: () => () => void) => { fn() };
  const agent: FakeAgent = { id, session: { header: preset === undefined ? {} : { agentPreset: preset } }, ctx: agentCtx, variables, sections };
  return agent;
}

/** Boot the plugin and return the service plus the hosting context. 启动插件并返回服务与宿主 ctx。 */
async function boot(config: Partial<{ autoBind: boolean; defaultPerson: string | undefined; injectStory: boolean; injectAge: boolean }> = {}): Promise<{
  ctx: Context;
  service: AgentPersonService;
  root: string;
}> {
  const ctx = new Context();
  const root = tempRoot();
  await storageStack(ctx, root);
  const fiber = ctx.plugin(AgentPersonPlugin, { autoBind: true, injectStory: true, injectAge: false, avatarMaxChars: 2048, storyMaxChars: 4000, ...config });
  // fiber 拒绝时抛出真实原因，而不是让后面的 get(undefined) 变成谜语。
  // A rejected fiber surfaces the real cause instead of leaving get() undefined.
  await Promise.race([
    fiber.then(() => undefined, error => { throw error }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('plugin fiber pending after 3s')), 3000)),
  ]);
  const service = ctx.get(AgentPersonServiceToken) as AgentPersonService | undefined;
  if (service === undefined) {
    const host = ctx as unknown as { reflect: { store: Record<symbol, { name?: string }> } };
    const names = Object.getOwnPropertySymbols(host.reflect.store)
      .map(symbol => host.reflect.store[symbol]?.name)
      .filter(Boolean);
    throw new Error(`agent-person service did not register; store: ${names.join(', ')}`);
  }
  return { ctx, service, root };
}

describe('agent-person service on real storage | 真实存储上的 agent-person 服务', () => {
  it('creates, reads, updates and departs a person | 创建、读取、修改与离职', async () => {
    const { ctx, service } = await boot();
    try {
      const created = await service.create({ name: 'Ada', professions: ['standard'], story: 'Pioneered compilers.', avatarUrl: 'https://example.com/ada.png' });
      expect(created.name).toBe('Ada');
      expect(created.primaryProfession).toBe('standard');

      const updated = await service.update({ id: created.id, nickname: 'Addie', age: 36 });
      expect(updated.nickname).toBe('Addie');
      expect(updated.age).toBe(36);

      const departed = await service.depart({ id: created.id });
      expect(departed.departedAt).toBeGreaterThan(0);
      await expect(service.bind('session-x', created.id)).rejects.toMatchObject({ code: AgentPersonError.Code.Departed });

      const restored = await service.restore({ id: created.id });
      expect(restored.departedAt).toBeUndefined();
      expect((await service.list()).map(row => row.id)).toContain(created.id);
    } finally { await ctx.fiber.dispose() }
  });

  it('rejects creation against an unknown profession | 拒绝未知职业的创建', async () => {
    const { ctx, service } = await boot();
    try {
      await expect(service.create({ name: 'Ghost', professions: ['ghost-preset'] }))
        .rejects.toMatchObject({ code: AgentPersonError.Code.ProfessionUnknown });
    } finally { await ctx.fiber.dispose() }
  });

  it('binds explicitly before its first turn and persists across a restart | 显式绑定并跨重启持久', async () => {
    const { ctx, service, root } = await boot();
    const person = await service.create({ name: 'Ada', professions: ['standard'] });
    const binding = await service.bind('session-1', person.id, 'standard');
    expect(binding.source).toBe('explicit');
    expect((await service.personOf('session-1'))?.name).toBe('Ada');
    await ctx.fiber.dispose();

    // 重启：同一存储根重新打开，绑定仍在。Restart: same root, binding survives.
    const again = new Context();
    await storageStack(again, root);
    await again.plugin(AgentPersonPlugin, { autoBind: true, injectStory: true, injectAge: false, avatarMaxChars: 2048, storyMaxChars: 4000 });
    const service2 = again.get(AgentPersonServiceToken) as AgentPersonService;
    try {
      expect((await service2.personOf('session-1'))?.id).toBe(person.id);
    } finally { await again.fiber.dispose() }
  });

  it('policy-binds a created agent matching its preset and installs the prompt face | 按策略绑定并装提示词面', async () => {
    const { ctx, service } = await boot();
    try {
      const person = await service.create({ name: 'Ada', professions: ['standard'], story: 'Loves proofs.' });
      const agent = fakeAgent('session-2', 'standard');
      await ctx.serial(agent.ctx as never, 'agent/created', { agent } as never);
      expect((await service.personOf('session-2'))?.id).toBe(person.id);
      expect(agent.variables.get('person_name')).toBe('Ada');
      expect(agent.variables.get('person_story')).toBe('Loves proofs.');
      expect(agent.sections.map(section => section.name)).toContain('person:identity');
      expect(agent.sections.find(section => section.name === 'person:identity')?.text).toContain('Ada');
    } finally { await ctx.fiber.dispose() }
  });

  it('does not policy-bind an agent whose preset no person holds | 无人持有该职业时不绑定', async () => {
    const { ctx, service } = await boot();
    try {
      await service.create({ name: 'Ada', professions: ['standard'] });
      const agent = fakeAgent('session-3', 'ptc');
      await ctx.serial(agent.ctx as never, 'agent/created', { agent } as never);
      expect(await service.personOf('session-3')).toBeNull();
      expect(agent.variables.size).toBe(0);
    } finally { await ctx.fiber.dispose() }
  });

  it('keeps the first explicit binding and skips re-binding on a later agent/created | 首个绑定保持，重复事件不重绑', async () => {
    const { ctx, service } = await boot();
    try {
      const ada = await service.create({ name: 'Ada', professions: ['standard'] });
      const grace = await service.create({ name: 'Grace', professions: ['standard'] });
      await service.bind('session-4', ada.id);
      const agent = fakeAgent('session-4', 'standard');
      await ctx.serial(agent.ctx as never, 'agent/created', { agent } as never);
      expect((await service.personOf('session-4'))?.id).toBe(ada.id);
      expect(grace.name).toBe('Grace');
    } finally { await ctx.fiber.dispose() }
  });

  it('unmounts without residue: domains release and the service token goes away | 卸载无残留', async () => {
    const { ctx } = await boot();
    await ctx.fiber.dispose();
    expect(ctx.get(AgentPersonServiceToken)).toBeUndefined();
    // 域名释放后可重新打开同一域。The freed domain names can be reopened.
    const probe = new Context();
    await storageStack(probe, roots[roots.length - 1]);
    const domain = await probe.storageDomain.open(personDomain);
    expect(domain.name).toBe(PERSON_DOMAIN_NAME);
    await domain.close();
    await probe.fiber.dispose();
  });

  it('exposes the facade under the public token | 公共令牌下可取门面', async () => {
    const { ctx } = await boot();
    try {
      const facade = ctx.get(AgentPersonToken);
      expect(facade).toBeDefined();
      expect(typeof (facade as { list?: unknown })?.list).toBe('function');
    } finally { await ctx.fiber.dispose() }
  });

  it('resolves the canonical person owner ref of one bound session | 解析已绑定会话的规范人归属', async () => {
    const { ctx, service } = await boot();
    try {
      const person = await service.create({ name: 'Ada', professions: ['standard'] });
      await service.bind('session-owner', person.id);
      expect(await service.ownerOf('session-owner')).toBe(`${PERSON_OWNER_PREFIX}${person.id}`);
    } finally { await ctx.fiber.dispose() }
  });

  it('refuses an unbound session with AGENT_PERSON_UNBOUND instead of falling back to the preset | 未绑会话抛 UNBOUND 而非退回预设', async () => {
    const { ctx, service } = await boot();
    try {
      // 会话头钉着职业，但归属绝不能因此退成预设视图。
      // The session header pins a profession, yet ownership must never degrade to the preset view.
      await expect(service.ownerOf('session-unbound')).rejects.toMatchObject({
        name: 'AgentPersonError',
        code: AgentPersonError.Code.Unbound,
        detail: { sessionId: 'session-unbound' },
      });
    } finally { await ctx.fiber.dispose() }
  });

  it('resolves the service from a real agent-scope child context | 从真实 agent 作用域子 ctx 可解析服务', async () => {
    // tool 执行上下文是 agent 作用域的子 ctx；服务必须在其可见链上，否则「人优先」
    // 永远取不到，每个工具都会静默降级。这条用例钉住该可见性。
    // A tool executes in a child context of the agent scope; the service must be
    // visible from it or "person first" never resolves and every tool silently
    // degrades. This case pins that visibility.
    const { ctx, service } = await boot();
    const scope = createScope(ctx, 'agent-person-test-scope');
    try {
      const person = await service.create({ name: 'Ada', professions: ['standard'] });
      await service.bind('session-scope', person.id);
      const fromScope = scope.ctx.get(AGENT_PERSON_SERVICE);
      expect(fromScope).toBeDefined();
      expect(await fromScope?.ownerOf('session-scope')).toBe(`${PERSON_OWNER_PREFIX}${person.id}`);
    } finally {
      await scope.dispose();
      await ctx.fiber.dispose();
    }
  });
});
