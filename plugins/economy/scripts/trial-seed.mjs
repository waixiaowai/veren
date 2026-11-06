/**
 * Seed the UT trial pack: four parties, funded budgets, one open quest, one claimed
 * quest, one approved listing and one draft production order.
 *
 * The pack exists so a facilitator can start a usability session with no setup:
 * every core task begins from a state the tester can reach in one or two actions.
 * The module is plain JavaScript so both the CLI entry (`seed-trial.mjs`) and the
 * acceptance spec can import the exact same seeding path.
 *
 * 播种 UT 试跑包：四个主体、已拨款预算、一条公开任务、一条已被接取的任务、一条已通过审核的目录条目、
 * 一张草稿生产单。
 *
 * 它让主持者零准备开始一场可用性会话：每个核心任务都从测试者一两步就能到达的状态开始。本模块是纯 JS，
 * 因此命令行入口与验收用例导入完全同一条播种路径。
 *
 * @module @veren/economy/scripts/trial-seed
 */

import { asControllerId, asPersonId } from '@veren/economy-domain'

/** The four fixed parties the trial uses. 试跑使用的四个固定主体。 */
export const TRIAL_PARTIES = {
  /** The user who funds and limits budgets. 拨款与设限的用户。 */
  user: { personId: 'trial_user', controllerId: 'trial_ctrl_user' },
  /** The main tester's person. 主测试者的人。 */
  alice: { personId: 'trial_alice', controllerId: 'trial_ctrl_alice' },
  /** The counterparty (claimant / buyer). 对手方（接取者/买家）。 */
  bob: { personId: 'trial_bob', controllerId: 'trial_ctrl_bob' },
  /** The independent reviewer and seller. 独立审核者与卖家。 */
  carol: { personId: 'trial_carol', controllerId: 'trial_ctrl_carol' },
}

/**
 * Build one branded party from a trial literal.
 * @param person - the trial party literal.
 * @returns the party the service takes.
 */
export function partyOf(person) {
  return { personId: asPersonId(person.personId), controllerId: asControllerId(person.controllerId) }
}

/**
 * Publish one quest, tolerating a rerun that already published it.
 * @param service - the economy service.
 * @param publisher - the publisher.
 * @param title - the quest title.
 * @param reward - the reward.
 * @param key - the idempotency key.
 * @returns the quest id.
 */
async function publishQuest(service, publisher, title, reward, key) {
  const quest = await service.quests.publish({
    publisher, title, requirements: [], acceptance: ['交付包含 README 与测试输出'], reward,
    idempotencyKey: key,
  })
  return quest.id
}

/**
 * Produce one approved listing with a counted license.
 * @param service - the economy service.
 * @param author - the seller.
 * @param reviewer - the independent reviewer.
 * @param price - the price.
 * @returns the listing id, or `undefined` when the rerun already produced it.
 */
async function publishListing(service, author, reviewer, price) {
  const craft = await service.crafts.create({
    author, kind: 'tool', title: 'UT-3 可购买的工具', artifactRef: 'artifact://trial/tool',
    dependencies: [], testEvidence: ['trial run passed'], price, licenseMode: 'uses', licenseUses: 3,
    idempotencyKey: 'trial:craft:approved',
  })
  await service.crafts.fund({ craftId: craft.id, actor: author })
  await service.crafts.advance({ craftId: craft.id, actor: author, to: 'testing' })
  await service.crafts.advance({ craftId: craft.id, actor: author, to: 'review' })
  await service.crafts.review({ craftId: craft.id, reviewer, verdict: 'approve' })
  const listings = await service.market.search({ kind: 'tool', text: 'UT-3' })
  return listings[0]?.id
}

/**
 * Create the draft production order UT-4 starts from.
 * @param service - the economy service.
 * @param author - the producer.
 * @returns the craft id, or `undefined` on a rerun.
 */
async function draftCraft(service, author) {
  const craft = await service.crafts.create({
    author, kind: 'tool', title: 'UT-4 待开发的草稿', artifactRef: 'artifact://trial/draft',
    dependencies: [], testEvidence: ['trial run passed'], price: 25,
    idempotencyKey: 'trial:craft:draft',
  })
  return craft.id
}

/**
 * Seed the whole pack over an active service.
 * @param service - the active economy service.
 * @returns the pack the facilitator reads.
 */
export async function seedTrial(service) {
  const user = partyOf(TRIAL_PARTIES.user)
  const alice = partyOf(TRIAL_PARTIES.alice)
  const bob = partyOf(TRIAL_PARTIES.bob)
  const carol = partyOf(TRIAL_PARTIES.carol)
  await service.ledger.grantStarter(user)
  await service.ledger.grantStarter(carol)
  await service.patron.setAllowance({
    userId: user.personId, userControllerId: user.controllerId,
    personId: alice.personId, personControllerId: alice.controllerId,
    vcLimit: 200, modelTokenLimit: 200_000, requiresApprovalAbove: 60, period: 'day',
  })
  await service.patron.fund({
    userId: user.personId, userControllerId: user.controllerId,
    personId: alice.personId, personControllerId: alice.controllerId,
    amount: 300, idempotencyKey: 'trial:fund',
  })
  const openQuestId = await publishQuest(service, alice, 'UT-2 可接取的任务', 40, 'trial:quest:open')
  const claimedQuestId = await publishQuest(service, alice, 'UT-2 已接取待交付的任务', 20, 'trial:quest:claimed')
  await service.quests.claim({ questId: claimedQuestId, claimant: bob })
  const listingId = await publishListing(service, carol, alice, 30)
  const draftCraftId = await draftCraft(service, alice)
  return {
    parties: TRIAL_PARTIES,
    quests: { open: openQuestId, claimed: claimedQuestId },
    listingId,
    draftCraftId,
    urls: {
      panel: '/',
      home: queryUrl('/apps/economy/', alice),
      quests: queryUrl('/apps/economy/quests/', alice),
      wallet: queryUrl('/apps/economy/wallet/', alice),
      market: queryUrl('/apps/economy/market/', bob),
      craft: queryUrl('/apps/economy/craft/', alice),
    },
  }
}

/**
 * Whether a previously seeded pack still matches live service rows: every task,
 * the approved listing and the draft order must still be reachable in the seeded
 * state. A facilitator can therefore rerun the CLI and get the same pack instead
 * of duplicate rows.
 *
 * 已播种的包是否仍与服务里的行一致：每条任务、已通过条目与草稿单都仍在播种状态。主持者因此可以重复运行
 * 命令行并拿回同一个包，而不是播种出重复行。
 *
 * @param service - the active economy service.
 * @param pack - the pack read from disk.
 * @returns true when every seeded object is still usable.
 */
export async function packIsUsable(service, pack) {
  try {
    const open = await service.quests.read({ questId: pack.quests.open })
    const claimed = await service.quests.read({ questId: pack.quests.claimed })
    if (open.status !== 'open' || claimed.status !== 'claimed') return false
    const listings = await service.market.search({ kind: 'tool', text: 'UT-3' })
    if (!listings.some(listing => listing.license_mode === 'uses')) return false
    const crafts = await service.crafts.list({ authorId: pack.parties.alice.personId })
    return crafts.some(craft => craft.id === pack.draftCraftId && craft.status === 'draft')
  } catch {
    return false
  }
}

/**
 * Append a party's identity query to a page URL.
 * @param url - the page URL.
 * @param party - the acting party.
 * @returns the URL with `personId` and `controllerId`.
 */
export function queryUrl(url, party) {
  const query = new URLSearchParams({ personId: party.personId, controllerId: party.controllerId })
  return `${url}${url.includes('?') ? '&' : '?'}${query.toString()}`
}
