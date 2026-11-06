/**
 * catalog 口径一致性判定（功能清单 3）。
 * 把单元 config.json 与「会话口径」逐键比对，得出 identityOk 与不一致键列表；
 * 只标注，不修改记录、不静默纠正、不跨口径合并。
 *
 * catalog caliber consistency (Function Inventory 3). Compares a unit's
 * config.json with the session caliber key-by-key, producing identityOk and
 * the mismatched keys; annotate only — never modify, never silently fix,
 * never merge across calibers.
 *
 * @module @veren/harness2/catalog/catalog-identity
 */
import type { IdentityVerdict, UnitId, Warning } from '../types.ts'

/** config.json 中参与口径比对的六个身份键 / the six identity keys checked. */
export const IDENTITY_KEYS = ['executor', 'improver', 'judge', 'project', 'location', 'split'] as const

/**
 * 会话口径：由当前运行根的 config.json 建立「基准口径」。
 * 本控制台不另设全局口径变量——同一运行根内各单元互相作为口径参照，
 * 首个出现的单元即为基准；后续单元与之不一致即外显。
 *
 * Session caliber: the first unit of a runs root establishes the baseline;
 * later units that disagree are flagged. There is no separate global caliber.
 */
export function compareIdentity(
  unitId: UnitId, config: Readonly<Record<string, unknown>>, baseline: Readonly<Record<string, unknown>> | null,
): { verdict: IdentityVerdict; warnings: Warning[] } {
  if (baseline === null) return { verdict: { ok: true, mismatchedKeys: [] }, warnings: [] }
  const mismatchedKeys: string[] = []
  for (const key of IDENTITY_KEYS) {
    if (String(config[key] ?? '') !== String(baseline[key] ?? '')) mismatchedKeys.push(key)
  }
  if (mismatchedKeys.length === 0) return { verdict: { ok: true, mismatchedKeys: [] }, warnings: [] }
  return {
    verdict: { ok: false, mismatchedKeys },
    warnings: [{
      code: 'RUN_IDENTITY_MISMATCH', severity: 'blocking', scope: unitId, unitId,
      message: `config.json differs on ${mismatchedKeys.join(', ')} / 口径不一致：${mismatchedKeys.join(', ')}`,
    }],
  }
}
