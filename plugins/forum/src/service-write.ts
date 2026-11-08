/**
 * The service's write side: publishing, handed its own seams.
 *
 * Split from the service because a write composes three domain packages (publish, trust,
 * account) and the composition is the interesting part — it should be readable on its own
 * rather than buried between a database open and an HTTP mount.
 *
 * 服务的写侧：发布，以及它自己的接缝。
 *
 * 从服务里拆出来，因为一次写入组合了三个领域包（publish、trust、account），而那份组合才是有意思的部分——它该能独立阅读，
 * 而不是埋在一次打开数据库与一次挂载 HTTP 之间。
 *
 * @module @veren/forum/service-write
 */

import type { DataSource } from '@veren/orm'
import type { ConfigService } from '@veren/forum-config'
import type { Principal } from '@veren/forum-access'
import type { CategoryId, Timestamp } from '@veren/forum-domain'
import { PublishService } from '@veren/forum-publish'
import { ModerationGate } from '@veren/forum-trust'
import { createPublishStore } from './publish-store.ts'
import { runPublishEffects } from './publish-effects.ts'

/** What one publish call accepts. 一次发布调用接受的参数。 */
export interface PublishRequest {
  readonly principal: Principal
  readonly kind: 'topic' | 'tweet' | 'qa'
  readonly categoryId?: string | undefined
  readonly title?: string | undefined
  readonly content: string
  readonly hideContent?: string | undefined
  readonly tags?: readonly string[] | undefined
  readonly attachmentIds?: readonly string[] | undefined
  readonly bountyScore?: number | undefined
  readonly ip: string
}

/** What one publish wrote. 一次发布写入了什么。 */
export interface PublishResult {
  readonly topicId: string
  readonly status: string
}

/**
 * The rate limits a fresh site starts with.
 *
 * Generous on purpose: the gate's job at this stage is to exist and be reachable, not to
 * police a site with no members. The console tunes them.
 * 新站点初始的频控限额。刻意宽松：这个阶段闸门的职责是存在且可达，而不是在还没成员的站点上执法。由运营台调。
 */
const DEFAULT_LIMITS = {
  topic: { member: rule(10, 'review'), ip: rule(30, 'reject') },
  comment: { member: rule(20, 'review'), ip: rule(60, 'reject') },
  article: { member: rule(5, 'review'), ip: rule(15, 'reject') },
} as const

/**
 * One rate-limit rule.
 *
 * The member rule may divert to review; the IP rule may only reject (trust.md key decision
 * 3), because one IP can be a whole office and blocking it outright would be the only way
 * to stay within the cap.
 * 一条频控规则。成员规则可以转审核；IP 规则只能拒绝（trust.md 关键决策 3），因为一个 IP 可能是一整间办公室。
 * @param maxEvents - events allowed per window.
 * @param onExceed - what happens past the cap.
 * @returns the rule.
 */
function rule(
  maxEvents: number,
  onExceed: 'review' | 'reject',
): { readonly enabled: boolean, readonly windowSeconds: number, readonly maxEvents: number, readonly onExceed: 'review' | 'reject' } {
  return { enabled: true, windowSeconds: 600, maxEvents, onExceed }
}

/**
 * Build the publisher over the site's data source and configuration.
 *
 * Reusing `@veren/forum-trust`'s gate rather than re-deciding here is the whole point of
 * that package: it owns the order trust.md §4 fixes, so publishing cannot drift from the
 * rules the console shows the operator.
 * 在站点数据源与配置之上构建发布器。复用 `@veren/forum-trust` 的闸门而不是在这里重新判定，正是那个包存在的意义：它拥有
 * trust.md §4 固定的顺序，因此发布行为不会与运营台展示给运营者的规则漂移。
 * @param source - the open data source, or `undefined` before it opens.
 * @param config - the configuration service.
 * @returns the publisher.
 */
export function buildPublishService(
  source: DataSource | undefined,
  config: ConfigService,
): { publish: (request: PublishRequest) => Promise<PublishResult> } {
  const publisher = new PublishService({
    store: createPublishStore(() => source, () => Date.now()),
    config,
    gate: new ModerationGate({
      // 违禁词表目前为空：运营台把它存进 `forbidden_words` 后由配置服务提供，接线在下一轮。
      // 违禁词表目前为空，接线在下一轮。 / The forbidden dictionary is empty for now.
      dictionary: () => [],
      verifyCaptcha: async () => true,
      limits: () => DEFAULT_LIMITS,
    }, config),
  })
  return {
    publish: async request => {
      const outcome = await publisher.publishTopic(publishInputOf(request))
      // 副作用在发布已提交之后运行，且各自吞掉失败：SYS-21 要求「内容成功；通知与索引失败仅记录」。
      // The effects run after the publish has committed, and each swallows its own failure:
      // SYS-21 requires "the content succeeds; a notification or index failure is only recorded".
      await runPublishEffects(source, publishedFactsOf(request, outcome))
      return { topicId: String(outcome.topicId), status: outcome.status }
    },
  }
}

/**
 * Project one publish request onto the input the domain package reads.
 *
 * Every optional field is spread conditionally so an absent one stays absent: sending `title:
 * undefined` would be indistinguishable from sending an empty title to the shape check.
 * 把一次发布请求投影成领域包读取的输入。每个可选字段都条件展开，使缺失的字段保持缺失：发送 `title: undefined` 与
 * 发送空标题对形状检查来说无法区分。
 * @param request - the request.
 * @returns the publish input.
 */
function publishInputOf(request: PublishRequest): Parameters<PublishService["publishTopic"]>[0] {
  return {
    principal: request.principal,
    kind: request.kind,
    ...request.categoryId === undefined ? {} : { categoryId: request.categoryId as CategoryId },
    ...request.title === undefined ? {} : { title: request.title },
    content: request.content,
    ...request.hideContent === undefined ? {} : { hideContent: request.hideContent },
    ...request.tags === undefined ? {} : { tags: request.tags },
    ...request.attachmentIds === undefined ? {} : { attachmentIds: request.attachmentIds },
    ...request.bountyScore === undefined ? {} : { bountyScore: request.bountyScore },
    ip: request.ip,
    now: Date.now() as Timestamp,
  }
}

/**
 * Collect what one publish produced, for the effects to act on.
 * 收集一次发布的产物，供副作用处理。
 * @param request - the request.
 * @param outcome - what the publish answered.
 * @returns the facts.
 */
function publishedFactsOf(request: PublishRequest, outcome: { readonly topicId: unknown, readonly status: string }) {
  return {
    topicId: String(outcome.topicId),
    authorId: String(request.principal.authorId),
    kind: request.kind,
    title: request.title ?? "",
    content: request.content,
    tags: request.tags ?? [],
    status: outcome.status,
  }
}
