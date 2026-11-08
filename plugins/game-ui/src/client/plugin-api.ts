/**
 * The HTTP implementation of the plugin-economy gateway, mapping the frozen
 * `/game/character/api` plugin routes onto the shared session transport. Every
 * request carries `x-game-session`; every write mints `crypto.randomUUID()` as its
 * request id. Response field names are passed through untouched, so a route change
 * shows up here and nowhere else.
 *
 * 插件经济网关的 HTTP 实现，把冻结的 `/game/character/api` 插件路由映射到共用的会话传输层。每个请求都带
 * `x-game-session`；每次写入都用 `crypto.randomUUID()` 生成请求 id。响应字段名原样透传，因此路由变化只会
 * 在这里显现。
 *
 * @module @veren/game-ui/client/plugin-api
 */

import { newRequestId } from './request.ts'
import { CHARACTER_PREFIX, GameTransport } from './transport.ts'
import type { PluginGateway } from './plugin-gateway.ts'
import type {
  AuthorWorkbench, ClaimView, FeedbackRequest, FeedbackView, LicenseGrant, OfferView, OrderView, PluginCard,
  PluginDetail, PublishOfferRequest, PurchaseRequest, PurchaseResult, TestCaseRequest, TestCaseView, TrialStart,
  UpgradeResult, VersionRequest, VersionView,
} from './plugin-types.ts'

/** The HTTP plugin-economy gateway. 插件经济的 HTTP 网关。 */
export class PluginApi extends GameTransport implements PluginGateway {
  /** The path of one offer resource. 一个商品资源的路径。 */
  private offerPath(offerName: string, suffix = ''): string {
    return `${CHARACTER_PREFIX}/plugins/${encodeURIComponent(offerName)}${suffix}`
  }

  async listOffers(): Promise<readonly PluginCard[]> {
    return await this.read<readonly PluginCard[]>(`${CHARACTER_PREFIX}/plugins`)
  }

  async listDrafts(): Promise<readonly PluginCard[]> {
    return await this.read<readonly PluginCard[]>(`${CHARACTER_PREFIX}/plugins/drafts`)
  }

  async detail(offerName: string): Promise<PluginDetail> {
    return await this.read<PluginDetail>(this.offerPath(offerName))
  }

  async licenses(): Promise<readonly LicenseGrant[]> {
    return await this.read<readonly LicenseGrant[]>(`${CHARACTER_PREFIX}/licenses`)
  }

  async orders(): Promise<readonly OrderView[]> {
    return await this.read<readonly OrderView[]>(`${CHARACTER_PREFIX}/orders`)
  }

  async workbench(): Promise<AuthorWorkbench> {
    return await this.read<AuthorWorkbench>(`${CHARACTER_PREFIX}/author/workbench`)
  }

  async trial(offerName: string): Promise<TrialStart> {
    return await this.write<TrialStart>(this.offerPath(offerName, '/trials'), { requestId: newRequestId() })
  }

  async buy(input: PurchaseRequest): Promise<PurchaseResult> {
    return await this.write<PurchaseResult>(`${CHARACTER_PREFIX}/orders`, {
      offer: input.offerName, version: input.version, requestId: newRequestId(),
    })
  }

  async upgrade(input: PurchaseRequest): Promise<UpgradeResult> {
    return await this.write<UpgradeResult>(this.offerPath(input.offerName, '/upgrade'), {
      version: input.version, requestId: newRequestId(),
    })
  }

  async publish(input: PublishOfferRequest): Promise<OfferView> {
    return await this.write<OfferView>(this.offerPath(input.offerName, '/publish'), {
      version: input.version, priceVc: input.priceVc, trialTokens: input.trialTokens,
      trialMinutes: input.trialMinutes, upgradeNotes: input.upgradeNotes, requestId: newRequestId(),
    })
  }

  async publishVersion(input: VersionRequest): Promise<VersionView> {
    return await this.write<VersionView>(this.offerPath(input.offerName, '/versions'), {
      version: input.version,
      tools: input.tools,
      permissions: { ...input.permissions, declared: true },
      compatibilityDsh: input.compatibility,
      knownIssues: input.knownIssues,
      changes: input.changes,
      issues: input.issues,
      testEvidence: input.testEvidence,
      ...(input.tokenCost === undefined ? {} : { tokenCost: input.tokenCost }),
      upgradeAdvice: input.upgradeAdvice,
      requestId: newRequestId(),
    })
  }

  async delist(offerName: string): Promise<OfferView> {
    return await this.write<OfferView>(this.offerPath(offerName, '/delist'), { requestId: newRequestId() })
  }

  async claim(offerName: string, evidence: string): Promise<ClaimView> {
    return await this.write<ClaimView>(this.offerPath(offerName, '/claims'), { evidence, requestId: newRequestId() })
  }

  async submitFeedback(input: FeedbackRequest): Promise<FeedbackView> {
    return await this.write<FeedbackView>(`${CHARACTER_PREFIX}/feedback`, {
      offer: input.offerName, version: input.version, runId: input.runId, kind: input.kind,
      title: input.title, body: input.body, public: input.isPublic, requestId: newRequestId(),
    })
  }

  async ackFeedback(feedbackId: string, resolution = ''): Promise<FeedbackView> {
    return await this.feedbackAction(feedbackId, 'ack', resolution)
  }

  async resolveFeedback(feedbackId: string, resolution = ''): Promise<FeedbackView> {
    return await this.feedbackAction(feedbackId, 'resolve', resolution)
  }

  async closeFeedback(feedbackId: string, resolution = ''): Promise<FeedbackView> {
    return await this.feedbackAction(feedbackId, 'close', resolution)
  }

  async createTestCase(input: TestCaseRequest): Promise<TestCaseView> {
    return await this.write<TestCaseView>(`${CHARACTER_PREFIX}/testcases`, {
      offer: input.offerName, version: input.version, steps: input.steps, expected: input.expected,
      ...(input.feedbackId === undefined ? {} : { feedbackId: input.feedbackId }),
      requestId: newRequestId(),
    })
  }

  async runTestCase(testCaseId: string): Promise<TestCaseView> {
    return await this.write<TestCaseView>(`${CHARACTER_PREFIX}/testcases/${encodeURIComponent(testCaseId)}/run`, { requestId: newRequestId() })
  }

  /** Run one feedback transition route. 执行一条反馈状态迁移路由。 */
  private async feedbackAction(feedbackId: string, action: 'ack' | 'resolve' | 'close', resolution: string): Promise<FeedbackView> {
    return await this.write<FeedbackView>(`${CHARACTER_PREFIX}/feedback/${encodeURIComponent(feedbackId)}/${action}`, {
      requestId: newRequestId(), ...(resolution === '' ? {} : { resolution }),
    })
  }
}
