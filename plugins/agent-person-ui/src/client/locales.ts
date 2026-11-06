/**
 * Bilingual copy for the person panel, routed through the typed locale
 * namespace (client UI copy is locale-owned). Same shape as the notebook-ui
 * dictionary: one string-union key type and two complete records.
 * 人面板的双语文案，走类型化 locale 命名空间（客户端文案归 locale 所有）。形状同
 * notebook-ui 词典：一个字符串联合键类型加两份完整记录。
 */

/** Dictionary namespace owned by this plugin. */
/** 本插件拥有的词典命名空间。 */
export const NS = 'agentPerson'

/** Every key the person panel can render. */
/** 人面板可渲染的全部键。 */
export type PersonKey =
  | 'panel' | 'panelHint' | 'empty' | 'loadError'
  | 'nameLabel' | 'nicknameLabel' | 'ageLabel' | 'avatarLabel' | 'storyLabel' | 'professionsLabel'
  | 'professionStandard'
  | 'createTitle' | 'createAction' | 'editAction' | 'departAction' | 'restoreAction'
  | 'departedMark' | 'saveAction' | 'cancelAction' | 'primaryBadge' | 'closeAction'

/** Chinese dictionary. */
/** 中文文案。 */
export const zh: Record<PersonKey, string> = {
  panel: '智能体人',
  panelHint: '管理会话以谁的身份运行：姓名、昵称、年龄、头像与故事。数据跟着人走，能力跟着职业走。',
  empty: '还没有人。新建一个，让会话有名字、有故事。',
  loadError: '名单读取失败',
  nameLabel: '姓名',
  nicknameLabel: '昵称',
  ageLabel: '年龄',
  avatarLabel: '头像 URL',
  storyLabel: '故事',
  professionsLabel: '职业',
  professionStandard: '标准',
  createTitle: '新建人',
  createAction: '新建',
  editAction: '编辑',
  departAction: '离职',
  restoreAction: '复职',
  departedMark: '已离职',
  saveAction: '保存',
  cancelAction: '取消',
  primaryBadge: '主职业',
  closeAction: '关闭',
}

/** English copy. */
/** 英文文案。 */
export const en: Record<PersonKey, string> = {
  panel: 'Agent persons',
  panelHint: 'Manage who a session runs as: name, nickname, age, avatar and story. Data follows the person, capability follows the profession.',
  empty: 'No persons yet. Create one so a session can have a name and a story.',
  loadError: 'Failed to load persons',
  nameLabel: 'Name',
  nicknameLabel: 'Nickname',
  ageLabel: 'Age',
  avatarLabel: 'Avatar URL',
  storyLabel: 'Story',
  professionsLabel: 'Profession',
  professionStandard: 'Standard',
  createTitle: 'New person',
  createAction: 'New',
  editAction: 'Edit',
  departAction: 'Depart',
  restoreAction: 'Restore',
  departedMark: 'Departed',
  saveAction: 'Save',
  cancelAction: 'Cancel',
  primaryBadge: 'Primary',
  closeAction: 'Close',
}
