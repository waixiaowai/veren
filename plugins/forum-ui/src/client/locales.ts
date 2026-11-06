/**
 * The forum page's typed copy, in both locales.
 *
 * Every product-visible string the page renders lives here and reaches components
 * through the framework's `t` seat, so a missing translation is a compile error
 * rather than an English word in a Chinese page (ui.md §6).
 *
 * 论坛页面的双语类型化文案。
 *
 * 页面渲染的每一条产品可见文案都住在这里，并经框架的 `t` 座位到达组件，因此漏译是编译错误，而不是中文页面里冒出一个英文
 * 词（ui.md §6）。
 *
 * @module @veren/forum-ui/client/locales
 */

/** Dictionary namespace owned by this plugin. 本插件拥有的字典命名空间。 */
export const NS = 'forum'

/** Every key the forum page can render. 论坛页面可渲染的每个键。 */
export type ForumKey =
  | 'site' | 'siteSubtitle' | 'home' | 'topics' | 'articles' | 'search' | 'messages' | 'favorites' | 'console'
  | 'consoleOverview' | 'consoleTopics' | 'consoleUsers' | 'consoleReports' | 'consoleSettings'
  | 'loading' | 'failed' | 'retry' | 'loadMore' | 'endOfList' | 'back' | 'pinned'
  | 'emptyTopicsTitle' | 'emptyTopicsBody' | 'emptyMessagesTitle' | 'emptyMessagesBody'
  | 'noPermissionTitle' | 'noPermissionBody' | 'noRecordsTitle' | 'noRecordsBody'
  | 'replies' | 'noReplies' | 'replyPlaceholder' | 'submitReply' | 'accepted' | 'acceptAnswer' | 'loginToReply'
  | 'markAllRead' | 'unread' | 'read'
  | 'previousPage' | 'nextPage' | 'refresh' | 'cancel' | 'confirm' | 'delete'
  | 'settingsSections' | 'settingsSaveOnce'

/** The English dictionary. 英文字典。 */
export const en: Readonly<Record<ForumKey, string>> = {
  site: 'Forum',
  siteSubtitle: 'A self-hosted community site',
  home: 'Home',
  topics: 'Topics',
  articles: 'Articles',
  search: 'Search',
  messages: 'Messages',
  back: 'Back to list',
  favorites: 'Favorites',
  console: 'Console',
  consoleOverview: 'Overview',
  consoleTopics: 'Topics',
  consoleUsers: 'Members',
  consoleReports: 'Reports',
  consoleSettings: 'Settings',
  loading: 'Loading…',
  failed: 'Failed to load.',
  retry: 'Retry',
  loadMore: 'Load more',
  endOfList: 'You have reached the end',
  emptyTopicsTitle: 'Nothing here yet',
  emptyTopicsBody: 'Publish the first topic to get the site started.',
  emptyMessagesTitle: 'No messages',
  emptyMessagesBody: 'Messages appear here when someone replies to you or mentions you.',
  noPermissionTitle: 'No permission',
  noPermissionBody: 'The current principal lacks the read code this resource requires.',
  noRecordsTitle: 'No records',
  noRecordsBody: 'This filter has no results; clear it and try again.',
  replies: 'Replies',
  noReplies: 'No replies yet',
  replyPlaceholder: 'Write your reply',
  submitReply: 'Post reply',
  accepted: 'Accepted',
  pinned: 'Pinned',
  acceptAnswer: 'Accept this answer',
  loginToReply: 'Sign in to reply.',
  markAllRead: 'Mark all as read',
  unread: 'Unread',
  read: 'Read',
  previousPage: 'Previous',
  nextPage: 'Next',
  refresh: 'Refresh',
  cancel: 'Cancel',
  confirm: 'Confirm',
  delete: 'Delete',
  settingsSections: 'Site, modules, posting thresholds, review, bounty, login, uploads, notifications, scripts.',
  settingsSaveOnce: 'A save is one submission: an invalid field means nothing is written.',
}

/** The Simplified Chinese dictionary. 简体中文字典。 */
export const zh: Readonly<Record<ForumKey, string>> = {
  site: '论坛',
  siteSubtitle: '一个可自托管的社区站点',
  home: '首页',
  topics: '话题',
  articles: '文章',
  search: '搜索',
  messages: '我的消息',
  back: '返回列表',
  favorites: '我的收藏',
  console: '运营台',
  consoleOverview: '概览',
  consoleTopics: '话题管理',
  consoleUsers: '成员管理',
  consoleReports: '举报处理',
  consoleSettings: '站点设置',
  loading: '正在加载……',
  failed: '加载失败。',
  retry: '重试',
  loadMore: '加载更多',
  endOfList: '已经到底了',
  emptyTopicsTitle: '站点还没有内容',
  emptyTopicsBody: '发布第一条话题，让这里开始有内容。',
  emptyMessagesTitle: '没有消息',
  emptyMessagesBody: '有人回复或提到你时，消息会出现在这里。',
  noPermissionTitle: '没有操作权限',
  noPermissionBody: '当前主体缺少该资源所需的读取权限，请联系站长授予。',
  noRecordsTitle: '没有记录',
  noRecordsBody: '当前筛选没有结果，可以清除筛选后重试。',
  replies: '回复',
  noReplies: '还没有回复',
  replyPlaceholder: '写下你的回复',
  submitReply: '发表回复',
  accepted: '已采纳',
  pinned: '置顶',
  acceptAnswer: '采纳这个答案',
  loginToReply: '登录后即可回复。',
  markAllRead: '全部标为已读',
  unread: '未读',
  read: '已读',
  previousPage: '上一页',
  nextPage: '下一页',
  refresh: '刷新',
  cancel: '取消',
  confirm: '确定',
  delete: '删除',
  settingsSections: '站点信息、模块开关、发帖门槛、审核开关、问答悬赏、登录方式、上传与附件、通知渠道、脚本注入。',
  settingsSaveOnce: '保存是一次提交：任一字段非法则整份都不写入。',
}
