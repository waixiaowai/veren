/**
 * Pure validation and decision logic of the agent-person plugin.
 * agent-person 插件的纯校验与决策逻辑。
 *
 * Keeping these functions free of I/O makes the policy testable without a
 * storage stack and keeps the service file to orchestration only.
 * 这些函数不碰 I/O：策略可脱离存储栈测试，服务文件只留编排。
 */

import { randomUUID } from 'node:crypto';
import { AgentPersonError } from './protocol.js';
import type { AgentPersonInput, AgentPersonPatch, AgentPersonView } from './protocol.js';
import type { z } from 'zod';
import type { personSchema } from './domain.js';

/** The stored person row. 存储里的人行。 */
export type PersonRow = z.infer<typeof personSchema>;

/** The stored binding row. 存储里的绑定行。 */
export type BindingRow = z.infer<typeof import('./domain.js').bindingSchema>;
/** The http/https-only avatar URL policy. 头像 URL 仅允许 http/https。 */
const AVATAR_URL_RE = /^https?:\/\/\S+$/u;

/** Validate the shared scalar fields of create and patch. 校验创建与修改共用的标量字段。 */
function validateScalars(fields: { readonly avatarUrl?: string; readonly age?: number }): void {
  if (fields.avatarUrl !== undefined && !AVATAR_URL_RE.test(fields.avatarUrl)) {
    throw new AgentPersonError(AgentPersonError.Code.Invalid, 'avatarUrl must be an http(s) URL', { field: 'avatarUrl' });
  }
  if (fields.age !== undefined && !Number.isInteger(fields.age)) {
    throw new AgentPersonError(AgentPersonError.Code.Invalid, 'age must be an integer', { field: 'age' });
  }
}

/** Validate and normalize one professions set against the roster. 对照名册校验并归一化职业集合。 */
function validateProfessions(professions: readonly string[], knownProfessions: ReadonlySet<string>): string[] {
  const unique = [...new Set(professions)];
  if (unique.length === 0) {
    throw new AgentPersonError(AgentPersonError.Code.Invalid, 'a person needs at least one profession', { field: 'professions' });
  }
  const unknown = unique.filter(id => !knownProfessions.has(id));
  if (unknown.length > 0) {
    throw new AgentPersonError(AgentPersonError.Code.ProfessionUnknown, `unknown profession ids: ${unknown.join(', ')}`,
      { unknown });
  }
  return unique;
}

/** Require a non-blank name. 要求非空名字。 */
function requireName(name: string | undefined): string {
  const trimmed = name?.trim() ?? '';
  if (trimmed === '') throw new AgentPersonError(AgentPersonError.Code.Invalid, 'name must not be blank', { field: 'name' });
  return trimmed;
}

/** A person row as the view consumers read. 消费方视图与存储行同形。 */
export function toView(row: PersonRow): AgentPersonView {
  return { ...row, id: row.id as AgentPersonView['id'] };
}

/**
 * Validate one create input against the known profession ids.
 * 对照已知职业集合校验创建输入。
 * @param input - The requested person. 请求创建的人。
 * @param knownProfessions - The preset roster's ids. preset 名册的职业 id。
 * @param now - Epoch ms. 当前时间。
 * @returns the stored row to persist. 待持久化的存储行。
 */
export function validateCreate(input: AgentPersonInput, knownProfessions: ReadonlySet<string>, now: number): PersonRow {
  const name = requireName(input.name);
  const professions = validateProfessions(input.professions ?? [], knownProfessions);
  const primary = (input.primaryProfession ?? professions[0]).trim();
  if (!professions.includes(primary)) {
    throw new AgentPersonError(AgentPersonError.Code.Invalid, `primaryProfession ${JSON.stringify(primary)} is not in professions`,
      { field: 'primaryProfession' });
  }
  validateScalars(input);
  return {
    id: `agent_${randomUUID()}`,
    name,
    ...(input.nickname === undefined ? {} : { nickname: input.nickname.trim() === '' ? undefined : input.nickname.trim() }),
    ...(input.age === undefined ? {} : { age: input.age }),
    ...(input.avatarUrl === undefined ? {} : { avatarUrl: input.avatarUrl }),
    ...(input.story === undefined ? {} : { story: input.story }),
    professions,
    primaryProfession: primary,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Apply one patch onto a stored row. `null` clears an optional field; a
 * professions change re-validates the primary and the roster.
 * 把 patch 应用到存储行。`null` 清空可选字段；改职业集合时重新校验主职业与名册。
 * @param row - The stored row. 存储行。
 * @param patch - The editable fields. 可编辑字段。
 * @param knownProfessions - The preset roster's ids. preset 名册的职业 id。
 * @param now - Epoch ms. 当前时间。
 * @returns the next stored row. 下一个存储行。
 */
/** Apply the scalar-field branch of one patch. 应用 patch 的标量字段分支。 */
function applyScalarPatch(next: PersonRow, patch: AgentPersonPatch): void {
  if (patch.name !== undefined) next.name = requireName(patch.name);
  if (patch.nickname !== undefined) {
    const nickname = patch.nickname?.trim();
    if (nickname === undefined || nickname === '') delete next.nickname;
    else next.nickname = nickname;
  }
  if (patch.age !== undefined) {
    if (patch.age === null) delete next.age;
    else {
      validateScalars({ age: patch.age });
      next.age = patch.age;
    }
  }
  if (patch.avatarUrl !== undefined) {
    if (patch.avatarUrl === null) delete next.avatarUrl;
    else {
      validateScalars({ avatarUrl: patch.avatarUrl });
      next.avatarUrl = patch.avatarUrl;
    }
  }
  if (patch.story !== undefined) {
    if (patch.story === null) delete next.story;
    else next.story = patch.story;
  }
}

export function applyPatch(row: PersonRow, patch: AgentPersonPatch, knownProfessions: ReadonlySet<string>, now: number): PersonRow {
  const next: PersonRow = { ...row, updatedAt: now };
  applyScalarPatch(next, patch);
  if (patch.professions !== undefined) next.professions = validateProfessions(patch.professions, knownProfessions);
  if (patch.primaryProfession !== undefined) next.primaryProfession = patch.primaryProfession.trim();
  if (!next.professions.includes(next.primaryProfession)) {
    throw new AgentPersonError(AgentPersonError.Code.Invalid,
      `primaryProfession ${JSON.stringify(next.primaryProfession)} is not in professions`, { field: 'primaryProfession' });
  }
  return next;
}

/**
 * Decide the binding for one created agent from the configured policy.
 * 按配置策略决定一个新建 agent 的绑定。
 * @param options - The agent's preset and the policy inputs. agent 的 preset 与策略输入。
 * @returns the person to bind, or null when the policy declines. 待绑的人；策略放弃为 null。
 */
export function decidePolicyBinding(options: {
  readonly agentPreset: string | null | undefined;
  readonly autoBind: boolean;
  readonly defaultPersonId: string | undefined;
  readonly persons: readonly PersonRow[];
}): PersonRow | null {
  if (!options.autoBind) return null;
  const candidates = options.persons.filter(row => row.departedAt === undefined);
  const preset = options.agentPreset ?? undefined;
  if (preset === undefined) {
    if (options.defaultPersonId === undefined) return null;
    return candidates.find(row => row.id === options.defaultPersonId) ?? null;
  }
  const byPreset = candidates.filter(row => row.professions.includes(preset));
  if (byPreset.length > 0) {
    return byPreset.find(row => row.primaryProfession === preset) ?? byPreset[0];
  }
  if (options.defaultPersonId !== undefined) {
    return candidates.find(row => row.id === options.defaultPersonId) ?? null;
  }
  return null;
}
