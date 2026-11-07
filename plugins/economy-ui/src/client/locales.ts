/**
 * The panel's locale-owned copy: every visible string has one key in both
 * languages, and a missing translation is a type error rather than a raw key on
 * screen.
 *
 * 面板的本地化文案：每个可见字符串在中英两边各有一个键，漏翻是类型错误，而不是屏幕上出现原始键。
 *
 * @module @veren/economy-ui/client/locales
 */

/** The locale namespace this panel registers. 本面板注册的本地化命名空间。 */
export const NS = 'economy'

/** The keys the panel uses. 面板使用的键。 */
const en = {
  panel: 'Economy', title: 'Economy', subtitle: 'Funded work, licenses and budgets',
  subject: 'Acting as', subjectPerson: 'Person id', subjectController: 'Controller id', subjectApply: 'Apply',
  tabHome: 'Home', tabQuests: 'Quests', tabMarket: 'Market', tabCraft: 'Craft', tabWallet: 'Wallet', tabPolicy: 'Policy', tabGod: 'All',
  loading: 'Loading…', retry: 'Retry',
  emptyQuests: 'No matching quests yet. Publish one from the form below.',
  emptyMarket: 'No listings yet. Publish a tool or a skill from Craft.',
  emptyCraft: 'No production orders yet.', emptyInventory: 'No licenses yet.',
  unavailable: 'This section is temporarily unavailable.',
  forbidden: 'You cannot read this scope — switch to the identity that owns it, then retry.', needsSubject: 'Select who you are acting as to begin.',
  subjectDirectory: 'Known identities', subjectDirectoryEmpty: 'No identity has an account yet.', subjectIncomplete: 'Fill in both the person id and the controller id.',
  godTitle: 'Whole ecosystem', godIntro: 'Read-only founder view: every account, quest, settlement and usage line. Every look is audited; this screen cannot move money.',
  godSupply: 'Issued supply', godRecycle: 'Recycle account', godAudit: 'Audited operator reads',
  godAccounts: 'Accounts', godQuests: 'Quests by status', godSettlements: 'Settlements', godMarket: 'Market',
  godUsage: 'Model usage', godUsageRows: 'Usage rows', godLoading: 'Loading the whole economy…', godFailed: 'Could not read the whole economy',
  openGodView: 'Open the whole-ecosystem view',
  reward: 'Reward', acceptance: 'Acceptance', status: 'Status', claim: 'Claim', deliver: 'Submit delivery',
  settle: 'Settle', cancel: 'Cancel', approved: 'Approve', refund: 'Refund', disputed: 'Dispute',
  publishTitle: 'Title', publishReward: 'Reward (VC)', publishAcceptance: 'Acceptance (one per line)',
  publish: 'Freeze and publish', deliverySummary: 'What was delivered', summary: 'Summary',
  price: 'Price', fee: 'Fee', total: 'Total', buy: 'Buy', quote: 'Quote', rights: 'Rights', remaining: 'Remaining',
  vcAvailable: 'Available VC', vcHeld: 'Held VC', tokenLimit: 'Model tokens', tokensUsed: 'Tokens used',
  notReported: 'Not reported', allowance: 'Allowance', vcLimit: 'Action limit (VC)', approvalAbove: 'Approval above (VC)',
  saveAllowance: 'Save allowance', fund: 'Fund person', fundAmount: 'Amount (VC)',
  craftTitle: 'Title', craftKind: 'Kind', craftPrice: 'Price', craftEvidence: 'Test evidence (one per line)',
  createCraft: 'Create draft', fundCraft: 'Pay review fee', advanceCraft: 'Advance', reviewCraft: 'Approve version',
  policyFee: 'Market fee (bps)', policyCraftFee: 'Review fee (VC)', policyStarter: 'Starter budget (VC)',
  savePolicy: 'Publish parameters', health: 'Health', supply: 'Supply', recycle: 'Recycled',
  actionFailed: 'The action was refused', actionDone: 'Done',
  openAsPerson: 'Open quests as this person',
  openUnavailable: 'Page sessions are unavailable in this deployment',
  switchSubjectHint: 'Subject changes reset filters and drafts.',
}

/** The Chinese dictionary, key-for-key equal to {@link en}. 中文词典，与英文逐键一致。 */
const zh: Record<keyof typeof en, string> = {
  panel: '经济', title: '经济', subtitle: '带资金的任务、授权与预算',
  subject: '当前主体', subjectPerson: '人 id', subjectController: '控制主体 id', subjectApply: '应用',
  tabHome: '首页', tabQuests: '任务', tabMarket: '市场', tabCraft: '生产', tabWallet: '钱包', tabPolicy: '政策', tabGod: '全生态',
  loading: '加载中…', retry: '重试',
  emptyQuests: '还没有匹配的任务。可在下方表单发布一条。',
  emptyMarket: '还没有目录条目。可在生产页发布道具或技能。',
  emptyCraft: '还没有生产单。', emptyInventory: '还没有授权。',
  unavailable: '该区域暂时不可用。',
  forbidden: '你无法读取这个范围——切到它所属的主体后重试。', needsSubject: '先选择你以谁的身份操作。',
  subjectDirectory: '已知主体', subjectDirectoryEmpty: '还没有主体开过账户。', subjectIncomplete: '请把人 id 与控制主体 id 都填上。',
  godTitle: '全生态', godIntro: '只读的创始人视图：全部账户、任务、结算与用量行。每次查看都留审计；这一屏不能移动资金。',
  godSupply: '发行总量', godRecycle: '回收账户', godAudit: '已审计的运营者读取',
  godAccounts: '账户', godQuests: '任务（按状态）', godSettlements: '结算', godMarket: '市场',
  godUsage: '模型用量', godUsageRows: '用量行', godLoading: '正在读取全生态…', godFailed: '读取全生态失败',
  openGodView: '打开全生态视图',
  reward: '奖励', acceptance: '验收', status: '状态', claim: '接取', deliver: '提交交付',
  settle: '裁决', cancel: '取消', approved: '通过', refund: '退款', disputed: '争议',
  publishTitle: '标题', publishReward: '奖励（VC）', publishAcceptance: '验收标准（每行一条）',
  publish: '冻结并发布', deliverySummary: '交付说明', summary: '说明',
  price: '价格', fee: '手续费', total: '总价', buy: '购买', quote: '报价', rights: '权利', remaining: '剩余',
  vcAvailable: '可用 VC', vcHeld: '冻结 VC', tokenLimit: '模型 token 上限', tokensUsed: '已用 token',
  notReported: '未报告', allowance: '预算额度', vcLimit: '单次上限（VC）', approvalAbove: '超过需批准（VC）',
  saveAllowance: '保存额度', fund: '给个人拨款', fundAmount: '金额（VC）',
  craftTitle: '标题', craftKind: '种类', craftPrice: '价格', craftEvidence: '测试证据（每行一条）',
  createCraft: '创建草稿', fundCraft: '支付审核费', advanceCraft: '推进', reviewCraft: '通过版本',
  policyFee: '市场费率（基点）', policyCraftFee: '审核费（VC）', policyStarter: '起始预算（VC）',
  savePolicy: '发布参数', health: '健康', supply: '总供应', recycle: '已回收',
  actionFailed: '动作被拒绝', actionDone: '已完成',
  openAsPerson: '以当前主体打开任务页',
  openUnavailable: '此部署没有可用的页面会话',
  switchSubjectHint: '切换主体会清空筛选与草稿。',
}

/** One copy key. 一个文案键。 */
export type EconomyKey = keyof typeof en

/** The English dictionary. 英文词典。 */
export const enCopy: Record<EconomyKey, string> = en

/** The Chinese dictionary. 中文词典。 */
export const zhCopy: Record<EconomyKey, string> = zh
