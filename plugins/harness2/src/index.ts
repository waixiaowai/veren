/**
 * @veren/harness2 插件入口：装配三个只读核心域服务并挂到 profile 层。
 *
 * 只参考 deepseek/google-research/harness2/design 设计文档「核心域」的功能
 * 设计清单：catalog（索引与一致性读模型）、recursion（递归过程与证据链重建）、
 * score（测量口径、告警与报告聚合）。三者按「先索引、后重建、再测量」串联，
 * 依赖方向单一：recursion/score 依赖 catalog，catalog 只依赖运行根产物。
 *
 * @veren/harness2 plugin entry: composes the three read-only core-domain
 * services at the profile layer. Scope is exactly the "核心域" function
 * inventory of the design docs — catalog (consistent index read model),
 * recursion (evidence-chain reconstruction), score (measurement + warnings).
 * Dependency direction is one-way: recursion/score depend on catalog; catalog
 * depends only on runs-root artifacts.
 *
 * 卸载时逆序清理：ctx.effect 注册的 disposer 由 Cordis fiber 在卸载时按逆序
 * 调用，服务令牌随之注销，不泄漏。
 * Teardown is reverse-order: disposers registered via ctx.effect are invoked
 * in reverse by the Cordis fiber, unregistering the service tokens cleanly.
 *
 * @module @veren/harness2
 */
import type { Context } from '@deepseek-ai/cordis'
import './events.ts'
import { Config } from './config.ts'
import { createDiskArtifactSource } from './artifact-source.ts'
import { CatalogToken, RecursionToken, ScoreToken } from './contracts.ts'
import type { CatalogService, RecursionService, ScoreService } from './contracts.ts'
import { CatalogServiceImpl } from './catalog/catalog-service.ts'
import { RecursionServiceImpl } from './recursion/recursion-service.ts'
import { ScoreServiceImpl } from './score/score-service.ts'
import { runsRootNotConfigured } from './errors.ts'
import type { Config as Harness2Config } from './config.ts'

/** 插件名（也是 profile patch 行 id 的显示名）/ plugin name (matches patch row id). */
export const name = 'harness2'

/** 本插件不硬注入任何宿主服务；产物源由配置给定 / no hard host inject; runs root comes from config. */
export const inject = [] as const

/** 本插件提供的三个服务令牌 / the three service tokens this plugin provides. */
export const provide = [CatalogToken, RecursionToken, ScoreToken] as const

/** 重导出配置 schema，供 Loader 校验 / re-export the config schema for the Loader. */
export { Config }
export type { Harness2Config }

export * from './types.ts'
export * from './model.ts'
export * from './errors.ts'
export { createDiskArtifactSource, DiskArtifactSource } from './artifact-source.ts'
export type { ArtifactSource, ArtifactFile } from './artifact-source.ts'
export {
  CatalogToken, RecursionToken, ScoreToken,
} from './contracts.ts'
export type {
  CatalogService, RecursionService, ScoreService,
  CatalogDeps, RecursionDeps, ScoreDeps, ServiceDeps,
} from './contracts.ts'
export { CatalogServiceImpl } from './catalog/catalog-service.ts'
export { RecursionServiceImpl } from './recursion/recursion-service.ts'
export { ScoreServiceImpl } from './score/score-service.ts'

/**
 * 声明合并：把三个服务暴露成 ctx 上的具名属性。
 * Declaration merging: expose the three services as named ctx properties.
 */
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** 运行产物索引读模型 / the runs-root index read model. */
    harness2Catalog: CatalogService
    /** 递归过程重建 / recursion process reconstruction. */
    harness2Recursion: RecursionService
    /** 测量聚合 / score aggregation. */
    harness2Score: ScoreService
  }
}

/**
 * 装配：先建产物源 → catalog → recursion → score，按依赖顺序挂服务。
 * config.runsRoot 为空即 fail loud（未配置运行根），不静默降级成空控制台。
 *
 * Apply: build the artifact source → catalog → recursion → score, providing
 * services in dependency order. An empty config.runsRoot fails loud rather
 * than silently degrading to an empty console.
 *
 * @param ctx - 宿主 context / host context
 * @param config - 经 schema 校验的配置 / schema-validated config
 */
export const apply = (ctx: Context, config: Harness2Config): void => {
  if (config.runsRoot === '') throw runsRootNotConfigured()
  const source = createDiskArtifactSource(config.runsRoot)

  const catalog = new CatalogServiceImpl({ ctx, source, defaultLimit: config.defaultLimit })
  ctx.effect(() => ctx.provide(CatalogToken, catalog), 'harness2:catalog')

  const recursion = new RecursionServiceImpl({ ctx, source, catalog })
  ctx.effect(() => ctx.provide(RecursionToken, recursion), 'harness2:recursion')

  const score = new ScoreServiceImpl({ ctx, source, catalog })
  ctx.effect(() => ctx.provide(ScoreToken, score), 'harness2:score')
}
