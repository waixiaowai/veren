/**
 * The rule helpers of the in-memory test gateway: the same refusals the mounted
 * routes give (unknown offer, not on sale, not the verified author, a resolve without
 * a passing test case). Keeping them apart lets the gateway class stay a readable
 * list of commands.
 *
 * 内存测试网关的规则辅助：与已挂载路由相同的拒绝（未知商品、不在售、不是已认证作者、没有通过的测试案例就解决）。
 * 单独放置使网关类保持为一份可读的命令清单。
 *
 * @module @veren/game-ui/client/plugin-stub-rules
 */

import { PluginGatewayError } from './plugin-gateway.ts'
import type { StubOffer, StubState } from './plugin-stub-data.ts'
import type { FeedbackView, OfferView, VersionView } from './plugin-types.ts'

/** Refuse an unknown offer. 拒绝未知商品。 */
export function requireOffer(state: StubState, offerName: string): StubOffer {
  const offer = state.offers.find(candidate => candidate.name === offerName)
  if (offer === undefined) throw new PluginGatewayError('GAME_NOT_FOUND', `no offer ${offerName}`)
  return offer
}

/** Require an offer that is currently on sale. 要求一个当前在售的商品。 */
export function requireOnSale(state: StubState, offerName: string): StubOffer {
  const offer = requireOffer(state, offerName)
  if (offer.status !== 'public') throw new PluginGatewayError('GAME_NOT_FOUND', `no public plugin ${offerName}`)
  return offer
}

/** Require the bound person to be the offer's verified author. 要求绑定人是该商品的已认证作者。 */
export function verifyAuthor(state: StubState, offer: StubOffer): void {
  const claim = state.claims.find(candidate => candidate.packageName === offer.name)
  if (claim === undefined || claim.status !== 'verified' || claim.personId !== state.personId) {
    throw new PluginGatewayError('GAME_NOT_OWNER', `${state.personId} is not the verified author of ${offer.name}`)
  }
}

/** Require the offer itself to have a verified author, whoever is buying. 要求商品本身有已认证作者，无论谁在购买。 */
export function verifyOfferAuthor(state: StubState, offer: StubOffer): void {
  const claim = state.claims.find(candidate => candidate.packageName === offer.name)
  if (claim === undefined || claim.status !== 'verified' || claim.personId !== offer.authorPerson) {
    throw new PluginGatewayError('GAME_NOT_OWNER', `plugin ${offer.name} has no verified author`)
  }
}

/** The newest version of one offer. 一个商品的最新版本。 */
export function newestOf(state: StubState, offerName: string): VersionView | undefined {
  return state.versions[offerName]?.[0]
}

/** Project one offer onto the author-command view. 把商品投影为作者命令视图。 */
export function offerViewOf(offer: StubOffer): OfferView {
  return {
    name: offer.name, title: offer.title, summary: offer.summary, authorPerson: offer.authorPerson,
    status: offer.status, priceVc: offer.priceVc, trialTokens: offer.trialTokens, trialMinutes: offer.trialMinutes,
    upgradeNotes: offer.upgradeNotes, currentVersion: offer.currentVersion,
  }
}

/** One feedback transition implemented with the route's status rules. 按路由状态规则实现的一次反馈迁移。 */
export function transition(state: StubState, feedbackId: string, action: 'ack' | 'resolve' | 'close', resolution: string): FeedbackView {
  const row = state.feedback.find(candidate => candidate.id === feedbackId)
  if (row === undefined) throw new PluginGatewayError('GAME_NOT_FOUND', `no feedback ${feedbackId}`)
  verifyAuthor(state, requireOffer(state, row.offerName))
  if (action === 'resolve' && !state.tests.some(test => test.offerName === row.offerName && test.version === row.version && test.status === 'pass')) {
    throw new PluginGatewayError('GAME_CONFLICT', `${row.offerName}@${row.version} has no passing test case`)
  }
  if (action === 'ack' && row.status !== 'open' && row.status !== 'acked') throw new PluginGatewayError('GAME_CONFLICT', `feedback is ${row.status}`)
  if (action === 'resolve' && row.status === 'closed') throw new PluginGatewayError('GAME_CONFLICT', 'feedback is closed')
  const status = action === 'ack' ? 'acked' : action === 'resolve' ? 'resolved' : 'closed'
  const next: FeedbackView = { ...row, status, resolution: resolution === '' ? row.resolution : resolution }
  state.feedback[state.feedback.indexOf(row)] = next
  return next
}
