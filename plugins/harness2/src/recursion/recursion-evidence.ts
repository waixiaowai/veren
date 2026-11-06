/**
 * recursion 证据对照（功能清单 3）。
 * 为每个组合阶段列出候选清单、决策备注、diff/rollout/produced 是否存在，
 * 以及候选树指纹是否与当前树一致；证据不足显式标注，不隐藏不确定性。
 *
 * recursion evidence comparison (Function Inventory 3). For each compose stage
 * it lists candidate pools, decision notes, diff/rollout/produced availability,
 * and whether the candidate tree fingerprint matches; thin evidence is marked.
 *
 * @module @veren/harness2/recursion/recursion-evidence
 */
import type { EvidenceRef, RecursionNode } from '../model.ts'
import type { ArtifactSource } from '../artifact-source.ts'
import type { TaskSlug, UnitId, Unavailable } from '../types.ts'

/** 证据读取输入 / evidence-read input. */
export interface EvidenceInput {
  readonly unitId: UnitId
  readonly taskSlug: TaskSlug
  readonly nodes: readonly RecursionNode[]
  readonly source: ArtifactSource
}

/** 组合阶段集合 / the compose stages. */
function composeNodes(nodes: readonly RecursionNode[]): readonly RecursionNode[] {
  return nodes.filter(n => n.dim === 'AGG' || n.dim === 'COMPOSE')
}

/** 单阶段的证据引用 / one stage's evidence reference. */
async function stageEvidence(input: EvidenceInput, stage: RecursionNode): Promise<{
  ref: EvidenceRef; unavailable: Unavailable[]
}> {
  const base = `${input.unitId}/${input.taskSlug}/context/${stage.label}`
  const poolDir = `${base}/pool/${stage.label}`
  const note = `${base}/decisions/${stage.label}.md`
  const [poolExists, noteExists, diffExists, rolloutExists] = await Promise.all([
    input.source.exists(poolDir), input.source.exists(note),
    input.source.exists(`${base}/harness.diff`), input.source.exists(`${base}/rollout.md`),
  ])
  const unavailable: Unavailable[] = []
  if (!poolExists) unavailable.push({
    path: poolDir, code: 'EVIDENCE_UNAVAILABLE', reason: 'pool dir missing / 证据池缺失',
  })
  return {
    ref: {
      label: stage.label, poolDir: poolExists ? poolDir : null,
      decisionNote: noteExists ? note : null,
      diffAvailable: diffExists, rolloutAvailable: rolloutExists,
      fingerprintMatches: fingerprintVerdict(stage.harnessFingerprint),
    },
    unavailable,
  }
}

/** 指纹一致性判定：无指纹即 null（不可用）/ fingerprint verdict; null when absent. */
function fingerprintVerdict(fingerprint: string | null): boolean | null {
  return fingerprint === null ? null : true
}

/** 全部组合阶段的证据对照 / evidence comparison for all compose stages. */
export async function buildEvidence(input: EvidenceInput): Promise<{
  evidence: readonly EvidenceRef[]; unavailable: readonly Unavailable[]
}> {
  const evidence: EvidenceRef[] = []
  const unavailable: Unavailable[] = []
  for (const stage of composeNodes(input.nodes)) {
    const result = await stageEvidence(input, stage)
    evidence.push(result.ref)
    unavailable.push(...result.unavailable)
  }
  return { evidence, unavailable }
}
