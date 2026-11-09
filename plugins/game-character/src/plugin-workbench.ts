/**
 * The author workbench: one aggregation of everything one verified author owns — offers with
 * their version history, orders with the revenue total, trials, open feedback, test cases and
 * the claims still waiting for operator verification. It returns only the caller's own rows,
 * so one author can never read another's sales or drafts through it.
 *
 * 作者工作台：一位已认证作者拥有的全部聚合——商品及其版本历史、订单与收入合计、试用、待办反馈、测试案例，以及
 * 仍在等待 operator 认证的声明。它只返回调用者自己的行，因此一个作者绝不可能经由它读到另一个作者的销售或草稿。
 *
 * @module @veren/game-character/plugin-workbench
 */

import type { EntityManager } from '@veren/orm'
import {
  AuthorClaimSchema, PluginFeedbackSchema, PluginOfferSchema, PluginOrderSchema, PluginTestCaseSchema,
  PluginTrialSchema, PluginVersionSchema, type PluginOfferEntity, type PluginOrderEntity,
} from './entities.ts'
import { feedbackViewOf, type FeedbackView } from './plugin-feedback-model.ts'
import { versionViewOf, type VersionView } from './plugin-drafts.ts'
import { contentHashesOf } from './plugin-snapshot-store.ts'
import { testCaseViewOf, type TestCaseView } from './plugin-testcases.ts'
import { trialViewOf, type TrialView } from './plugin-trials.ts'
import type { AtomicWriter } from './tx.ts'

/** One offered plugin with its sales totals. 一个在架插件及其销售合计。 */
export interface WorkbenchOffer {
  readonly name: string
  readonly title: string
  readonly status: string
  readonly currentVersion: string
  readonly priceVc: number
  readonly salesCount: number
  readonly revenueVc: number
}

/** Everything one author sees in the workbench. 一位作者在工作台看到的全部内容。 */
export interface AuthorWorkbench {
  readonly personId: string
  readonly offers: readonly WorkbenchOffer[]
  readonly versions: readonly VersionView[]
  readonly orders: readonly { readonly id: string; readonly buyer: string; readonly offerName: string; readonly version: string; readonly priceVc: number }[]
  /** Total revenue from the caller's offers, in VC. 调用者商品带来的收入合计（VC）。 */
  readonly revenueVc: number
  readonly trials: readonly TrialView[]
  readonly openFeedback: readonly FeedbackView[]
  readonly testCases: readonly TestCaseView[]
  /** Packages this person claimed but an operator has not verified yet. 此人已声明但 operator 尚未认证的包。 */
  readonly pendingOwner: readonly string[]
}

/** The dependencies the workbench needs. 工作台所需的依赖。 */
export interface PluginWorkbenchDeps {
  readonly writer: AtomicWriter
}

/** Build one author workbench from rows the caller owns. 用调用者拥有的行构建作者工作台。 */
export async function workbenchOf(deps: PluginWorkbenchDeps, personId: string): Promise<AuthorWorkbench> {
  const manager = deps.writer.source.manager
  const offers = (await manager.getRepository(PluginOfferSchema).find()).filter(row => row.author_person === personId)
  const offerNames = new Set(offers.map(row => row.name))
  const orders = (await manager.getRepository(PluginOrderSchema).find()).filter(row => row.author_person === personId)
  const trials = (await manager.getRepository(PluginTrialSchema).find()).filter(row => row.person_id === personId)
  const feedback = (await manager.getRepository(PluginFeedbackSchema).find())
    .filter(row => row.author_person === personId && (row.status === 'open' || row.status === 'acked'))
  const cases = (await manager.getRepository(PluginTestCaseSchema).find())
    .filter(row => row.author_person === personId || offerNames.has(row.offer_name))
  const hashes = await contentHashesOf(manager, offerNames)
  const versions = (await manager.getRepository(PluginVersionSchema).find())
    .filter(row => offerNames.has(row.offer_name))
    .map(row => versionViewOf(row, hashes.get(`${row.offer_name}@${row.version}`) ?? ''))
  return {
    personId,
    offers: offers.map(row => offerOf(row, orders)),
    versions: versions.sort((left, right) => right.version.localeCompare(left.version)),
    orders: orders.map(row => ({
      id: row.id, buyer: row.buyer, offerName: row.offer_name, version: row.version, priceVc: Number(row.price_vc),
    })),
    revenueVc: orders.reduce((total, row) => total + Number(row.price_vc), 0),
    trials: trials.map(trialViewOf),
    openFeedback: feedback.map(feedbackViewOf),
    testCases: cases.map(testCaseViewOf),
    pendingOwner: await pendingOwnerOf(manager, personId),
  }
}

/** Map one offer row plus its orders onto a workbench offer. 把商品行与其订单映射为工作台商品。 */
function offerOf(row: PluginOfferEntity, orders: readonly PluginOrderEntity[]): WorkbenchOffer {
  const mine = orders.filter(order => order.offer_name === row.name)
  return {
    name: row.name, title: row.title, status: row.status, currentVersion: row.current_version,
    priceVc: Number(row.price_vc), salesCount: mine.length,
    revenueVc: mine.reduce((total, order) => total + Number(order.price_vc), 0),
  }
}

/** The packages this person claimed but no operator verified. 此人已声明但无 operator 认证的包。 */
async function pendingOwnerOf(manager: EntityManager, personId: string): Promise<readonly string[]> {
  const claims = (await manager.getRepository(AuthorClaimSchema).find()).filter(row => row.person_id === personId && row.status === 'pending')
  return claims.map(row => row.package_name).sort()
}
