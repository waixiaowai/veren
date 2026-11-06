/**
 * Unit tests for the pure policy layer: validation, patching, and the
 * policy-binding decision.
 * 纯策略层单测：校验、补丁与策略绑定决策。
 */

import { describe, expect, it } from 'vitest';
import { AgentPersonError } from '../src/protocol.js';
import type { AgentPersonInput, AgentPersonPatch } from '../src/protocol.js';
import { applyPatch, decidePolicyBinding, validateCreate } from '../src/policy.js';
import type { PersonRow } from '../src/policy.js';

const NOW = 1_000;
const KNOWN = new Set(['standard', 'ptc', 'minimal']);

/** A minimal valid input. 一个最小合法输入。 */
function input(overrides: Partial<AgentPersonInput> = {}): AgentPersonInput {
  return { name: 'Ada', professions: ['standard'], ...overrides };
}

/** A minimal stored row. 一个最小存储行。 */
function row(overrides: Partial<PersonRow> = {}): PersonRow {
  return {
    id: 'agent_r1', name: 'Ada', professions: ['standard'], primaryProfession: 'standard',
    createdAt: NOW, updatedAt: NOW, ...overrides,
  };
}

describe('validateCreate | 创建校验', () => {
  it('accepts a minimal person and derives the primary profession | 接受最小输入并推导主职业', () => {
    const r = validateCreate(input(), KNOWN, NOW);
    expect(r.name).toBe('Ada');
    expect(r.professions).toEqual(['standard']);
    expect(r.primaryProfession).toBe('standard');
    expect(r.id).toMatch(/^agent_/);
  });

  it('rejects a blank name | 拒绝空名字', () => {
    expect(() => validateCreate(input({ name: '  ' }), KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
  });

  it('rejects an empty professions set | 拒绝空职业集合', () => {
    expect(() => validateCreate(input({ professions: [] }), KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
  });

  it('rejects professions outside the roster | 拒绝名册之外的职业', () => {
    try { validateCreate(input({ professions: ['ghost'] }), KNOWN, NOW); expect.unreachable(); } catch (error) {
      expect((error as AgentPersonError).code).toBe(AgentPersonError.Code.ProfessionUnknown);
    }
  });

  it('rejects a primary outside the set | 拒绝集合之外的主职业', () => {
    expect(() => validateCreate(input({ professions: ['standard'], primaryProfession: 'ptc' }), KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
  });

  it('rejects a non-http(s) avatar URL | 拒绝非 http(s) 头像', () => {
    expect(() => validateCreate(input({ avatarUrl: 'javascript:alert(1)' }), KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
    expect(() => validateCreate(input({ avatarUrl: 'https://example.com/a.png' }), KNOWN, NOW)).not.toThrow();
  });

  it('rejects a non-integer age | 拒绝非整数年龄', () => {
    expect(() => validateCreate(input({ age: 12.5 }), KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
  });
});

describe('applyPatch | 修改校验', () => {
  it('clears an optional field on null | null 清空可选字段', () => {
    const next = applyPatch(row({ nickname: 'Addie', age: 30 }), { nickname: null, age: null }, KNOWN, NOW + 1);
    expect(next.nickname).toBeUndefined();
    expect(next.age).toBeUndefined();
    expect(next.updatedAt).toBe(NOW + 1);
  });

  it('re-validates a professions change | 改职业集合时重新校验', () => {
    expect(() => applyPatch(row(), { professions: ['ghost'] }, KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.ProfessionUnknown }));
  });

  it('refuses a primary left outside the set | 主职业不在集合内则拒绝', () => {
    expect(() => applyPatch(row(), { professions: ['ptc'] }, KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
  });

  it('rejects a non-http(s) avatar URL patch | 拒绝非 http(s) 头像补丁', () => {
    expect(() => applyPatch(row(), { avatarUrl: 'ftp://x' }, KNOWN, NOW))
      .toThrowError(expect.objectContaining({ code: AgentPersonError.Code.Invalid }));
  });
});

describe('decidePolicyBinding | 策略绑定决策', () => {
  it('declines when autoBind is off | autoBind 关闭即放弃', () => {
    expect(decidePolicyBinding({ agentPreset: 'standard', autoBind: false, defaultPersonId: undefined, persons: [row()] })).toBeNull();
  });

  it('prefers a person whose primary matches the preset | 主职业匹配者优先', () => {
    const primary = row({ id: 'agent_primary', professions: ['standard', 'ptc'], primaryProfession: 'ptc' });
    const secondary = row({ id: 'agent_second', professions: ['standard'], primaryProfession: 'standard', name: 'B' });
    const chosen = decidePolicyBinding({ agentPreset: 'ptc', autoBind: true, defaultPersonId: undefined, persons: [secondary, primary] });
    expect(chosen?.id).toBe('agent_primary');
  });

  it('skips departed persons | 跳过离职者', () => {
    const departed = row({ departedAt: NOW });
    expect(decidePolicyBinding({ agentPreset: 'standard', autoBind: true, defaultPersonId: undefined, persons: [departed] })).toBeNull();
  });

  it('falls back to the configured default person without a preset match | 无职业匹配时回退默认人', () => {
    const fallback = row({ id: 'agent_fallback', professions: ['ptc'], primaryProfession: 'ptc' });
    const chosen = decidePolicyBinding({ agentPreset: 'minimal', autoBind: true, defaultPersonId: 'agent_fallback', persons: [fallback] });
    expect(chosen?.id).toBe('agent_fallback');
  });

  it('declines a preset-free session with no default configured | 无 preset 且无默认人时放弃', () => {
    expect(decidePolicyBinding({ agentPreset: null, autoBind: true, defaultPersonId: undefined, persons: [row()] })).toBeNull();
  });
});

describe('patch typing | 补丁类型', () => {
  it('accepts the documented patch shape | 接受文档化的补丁形状', () => {
    const patch: AgentPersonPatch = { name: 'Grace', nickname: null, story: 'Pioneered compilers.' };
    expect(patch.name).toBe('Grace');
  });
});
