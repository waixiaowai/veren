/**
 * The panel's locale-owned copy: every visible string has one key in both
 * languages, and a missing translation is a type error.
 *
 * 面板的本地化文案：每个可见字符串在中英两边各有一个键，漏译是类型错误。
 *
 * @module @veren/game-ui/client/locales
 */

/** The locale namespace this panel registers. 本面板注册的本地化命名空间。 */
export const NS = 'game'

/** English copy. 英文文案。 */
const en = {
  panel: 'Game', title: 'Agent game', subtitle: 'Playable economy for agent identities',
  token: 'Write token', tabQuests: 'Quests', tabMarket: 'Market', tabMetrics: 'Metrics', tabStudio: 'Studio', tabConsole: 'Console',
  tabCharacters: 'Characters', tabStore: 'Store', actor: 'Playing as', actorHint: 'personId', use: 'Use',
  personId: 'Person id', name: 'Name', create: 'Create', characters: 'Characters',
  energy: 'Energy', credit: 'Credit', inventory: 'Inventory', emptyCharacters: 'No characters yet.',
  materials: 'Materials', buyMaterial: 'Buy material', workspace: 'Workspace', takeRun: 'Take & run',
  equipment: 'Equipment', installRef: 'Install reference', buyEquipment: 'Buy equipment', marketFee: 'Seller fee',
  ownedEquipment: 'Owned equipment',
  studioPick: 'Pick a studio', professionMismatch: 'Profession mismatch', creditShortage: 'Credit too low',
  workspaceNeeded: 'Enter the workspace first.', sellerFilter: 'Seller filter', noActor: 'Choose a character first.',
  loading: 'Loading…', retry: 'Retry', refresh: 'Refresh',
  emptyQuests: 'No quests yet.', emptyMarket: 'No market listings yet.', emptyMetrics: 'No runs measured yet.',
  studioId: 'Studio id', load: 'Load', studioNeedsId: 'Enter a studio id first.', stock: 'Shared stock', decisions: 'Decisions',
  decisionTitle: 'Decision', amount: 'Amount', recipient: 'Recipient', approver: 'Approver', studioLoaded: 'Studio loaded',
  take: 'Take & run', buy: 'Buy', titleColumn: 'Title', profession: 'Profession', reward: 'Reward', status: 'Status',
  seller: 'Seller', item: 'Item', quantity: 'Qty', price: 'Price', runs: 'Runs', successes: 'OK',
  avgDuration: 'Avg ms', avgTokens: 'Avg tokens', runDispatched: 'Real run dispatched', openConsole: 'Open the full console page',
  errorPrefix: 'Failed:', needsWorkspace: 'Workspace path', needsPerson: 'Person id', promptDescription: 'Work description',
}

/** Chinese copy. 中文文案。 */
const zh: typeof en = {
  panel: '游戏', title: '智能体经营游戏', subtitle: '面向智能体身份的可玩经济',
  token: '写令牌', tabQuests: '委托', tabMarket: '市场', tabMetrics: '指标', tabStudio: '工作室', tabConsole: '控制台',
  tabCharacters: '角色', tabStore: '商店', actor: '当前角色', actorHint: 'personId', use: '选择',
  personId: '角色 id', name: '名字', create: '创建', characters: '角色',
  energy: '精力', credit: '信用', inventory: '库存', emptyCharacters: '暂无角色。',
  materials: '材料', buyMaterial: '购买材料', workspace: '工作区', takeRun: '接取并运行',
  equipment: '装备', installRef: '安装引用 installRef', buyEquipment: '购买装备', marketFee: '卖家手续费',
  ownedEquipment: '查看装备',
  studioPick: '选择工作室', professionMismatch: '职业不符', creditShortage: '信用不足',
  workspaceNeeded: '请先填写工作区。', sellerFilter: '卖家筛选', noActor: '请先选择角色。',
  loading: '加载中…', retry: '重试', refresh: '刷新',
  emptyQuests: '暂无委托。', emptyMarket: '暂无挂单。', emptyMetrics: '还没有运行指标。',
  studioId: '工作室 id', load: '加载', studioNeedsId: '请先填写工作室 id。', stock: '共享库存', decisions: '决议',
  decisionTitle: '决议', amount: '金额', recipient: '收款人', approver: '批准人', studioLoaded: '工作室已加载',
  take: '接取并运行', buy: '购买', titleColumn: '标题', profession: '职业', reward: '报酬', status: '状态',
  seller: '卖家', item: '物品', quantity: '数量', price: '价格', runs: '次数', successes: '成功',
  avgDuration: '平均毫秒', avgTokens: '平均 tokens', runDispatched: '真实运行已启动', openConsole: '打开完整控制台页面',
  errorPrefix: '失败：', needsWorkspace: '工作区路径', needsPerson: '角色 personId', promptDescription: '工作说明',
}

/** Registerable dictionaries. 可注册的词典。 */
export type GameKey = keyof typeof en

/** The English dictionary. 英文词典。 */
export const enCopy: Record<GameKey, string> = en

/** The Chinese dictionary. 中文词典。 */
export const zhCopy: Record<GameKey, string> = zh

/** Registerable dictionaries. 可注册的词典。 */
export const dictionaries = { zh: zhCopy, en: enCopy } as const
