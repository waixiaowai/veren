/**
 * The forum page's typed copy, in both locales.
 *
 * Every product-visible string the page renders lives here and reaches components
 * through the framework's `t` seat, so a missing translation is a compile error
 * rather than an English word in a Chinese page (ui.md §6). The dictionaries are
 * built in two halves: the core screens' sentences here, the later screens'
 * sentences in `locales-extra.ts`, spread in at the end so a later key can still
 * override an earlier one deliberately.
 *
 * 论坛页面的双语类型化文案。
 *
 * 页面渲染的每一条产品可见文案都住在这里，并经框架的 `t` 座位到达组件，因此漏译是编译错误，而不是中文页面里冒出一个英文
 * 词（ui.md §6）。字典分两半组装：核心屏的句子在这里，后加屏的句子在 `locales-extra.ts`，在末尾展开并入——后加的键因此
 * 仍能有意识地覆盖先前的键。
 *
 * @module @veren/forum-ui/client/locales
 */

import { enExtra, zhExtra } from './locales-extra.ts'

/** Dictionary namespace owned by this plugin. 本插件拥有的字典命名空间。 */
export const NS = 'forum'

/** Every key the forum page can render. 论坛页面可渲染的每个键。 */
export type ForumKey =
  | 'site' | 'siteSubtitle' | 'home' | 'topics' | 'articles' | 'search' | 'messages' | 'favorites' | 'console'
  | 'consoleOverview' | 'consoleTopics' | 'consoleUsers' | 'consoleReports' | 'consoleSettings'
  | 'loading' | 'failed' | 'retry' | 'loadMore' | 'endOfList' | 'back' | 'pinned'
  | 'emptyTopicsTitle' | 'emptyTopicsBody' | 'emptyMessagesTitle' | 'emptyMessagesBody'
  | 'noPermissionTitle' | 'noPermissionBody' | 'noRecordsTitle' | 'noRecordsBody'
  | 'replies' | 'noReplies' | 'noRepliesBody' | 'replyPlaceholder' | 'submitReply' | 'accepted' | 'acceptAnswer' | 'loginToReply'
  | 'replyTo' | 'replyToComment' | 'collapseThread' | 'expandThread' | 'replyDepthLimit'
  | 'markAllRead' | 'unread' | 'read'
  | 'previousPage' | 'nextPage' | 'refresh' | 'cancel' | 'confirm' | 'delete'
  | 'settingsSections' | 'settingsSaveOnce'
  | 'feedSubtitle' | 'activeMembers' | 'hotTags' | 'about' | 'aboutCommunity' | 'noMembers' | 'noTags' | 'topicUnit'
  | 'metaReplies' | 'metaViews' | 'metaLikes' | 'bountyLabel' | 'kindQa' | 'kindTweet'
  | 'justNow' | 'minuteAgo' | 'minutesAgo' | 'hourAgo' | 'hoursAgo' | 'dayAgo' | 'daysAgo'
  | 'latest' | 'hot' | 'categories' | 'allCategories' | 'recommended' | 'solved' | 'trending' | 'noTrending'
  | 'inboxSubtitle' | 'emptyFilteredTitle' | 'emptyFilteredBody' | 'clearFilter' | 'joinDiscussion'
  | 'compose' | 'publish' | 'publishFailed' | 'publishDone' | 'postKind' | 'kindTopic' | 'chooseCategory'
  | 'attachmentsLabel' | 'uploading' | 'uploaded'
  | 'titleLabel' | 'titlePlaceholder' | 'contentLabel' | 'contentPlaceholder' | 'tagsLabel' | 'tagsPlaceholder'
  | 'titleTooShort' | 'contentTooShort' | 'categoryRequired'
  | 'like' | 'liked' | 'favorite' | 'favorited' | 'loginToAct'
  | 'searchPlaceholder' | 'member' | 'searchIdleTitle' | 'searchIdleBody' | 'noHitsTitle' | 'noHitsBody'
  | 'statusLabel' | 'statusPublished' | 'statusPending' | 'statusDeleted' | 'createdAtLabel' | 'actionsLabel'
  | 'actRecommend' | 'actSticky' | 'actSolve' | 'actRestore' | 'actAudit'
  | 'profileOf' | 'joinedAt' | 'scoreLabel' | 'levelLabel' | 'myFavorites'
  | 'noFavoritesTitle' | 'noFavoritesBody' | 'favoriteGone' | 'profileMissing'

/** The English dictionary. 英文字典。 */
export const en = {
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
  noRepliesBody: 'Be the first to reply.',
  replyPlaceholder: 'Write your reply',
  submitReply: 'Post reply',
  accepted: 'Accepted',
  pinned: 'Pinned',
  acceptAnswer: 'Accept this answer',
  loginToReply: 'Sign in to reply.',
  replyTo: 'Reply',
  replyToComment: 'Reply to this comment',
  collapseThread: 'Collapse replies',
  expandThread: 'Expand replies',
  replyDepthLimit: 'This comment is at the deepest reply level, so it cannot be answered.',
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
  feedSubtitle: 'The latest topics. Open any one to read it and reply.',
  activeMembers: 'Active members',
  hotTags: 'Hot tags',
  about: 'About this community',
  aboutCommunity: 'This is where members post in public. New topics, replies and answers all appear in this list.',
  noMembers: 'No member has posted yet.',
  noTags: 'No tags on the topics loaded here.',
  topicUnit: 'topics',
  metaReplies: 'replies',
  metaViews: 'views',
  metaLikes: 'likes',
  bountyLabel: 'Bounty',
  kindQa: 'Q&A',
  kindTweet: 'Update',
  justNow: 'just now',
  minuteAgo: 'minute ago',
  minutesAgo: 'minutes ago',
  hourAgo: 'hour ago',
  hoursAgo: 'hours ago',
  dayAgo: 'day ago',
  daysAgo: 'days ago',
  latest: 'Latest',
  hot: 'Hot',
  categories: 'Boards',
  allCategories: 'All',
  recommended: 'Featured',
  solved: 'Solved',
  trending: 'Trending here',
  noTrending: 'No topics yet.',
  inboxSubtitle: 'Replies, mentions and approvals arrive here.',
  emptyFilteredTitle: 'No topics in this view',
  emptyFilteredBody: 'Try another sort or board, or clear the filters to see everything.',
  clearFilter: 'Clear filters',
  joinDiscussion: 'Join the discussion',
  ...enExtra,
} as Readonly<Record<ForumKey, string>>

/** The Simplified Chinese dictionary. 简体中文字典。 */
export const zh = {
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
  noRepliesBody: '成为第一个回复的人。',
  replyPlaceholder: '写下你的回复',
  submitReply: '发表回复',
  accepted: '已采纳',
  pinned: '置顶',
  acceptAnswer: '采纳这个答案',
  loginToReply: '登录后即可回复。',
  replyTo: '回复',
  replyToComment: '回复这条评论',
  collapseThread: '收起回复',
  expandThread: '展开回复',
  replyDepthLimit: '这条评论已处在回复的最深层级，不能再被回复。',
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
  feedSubtitle: '社区最新话题，点开任意一条即可阅读与回复。',
  activeMembers: '活跃成员',
  hotTags: '热门标签',
  about: '关于社区',
  aboutCommunity: '这里是成员公开发言的地方。发表话题、回复与答疑都会出现在列表中。',
  noMembers: '还没有成员发言。',
  noTags: '本页话题还没有标签。',
  topicUnit: '个话题',
  metaReplies: '回复',
  metaViews: '浏览',
  metaLikes: '赞',
  bountyLabel: '悬赏',
  kindQa: '问答',
  kindTweet: '动态',
  justNow: '刚刚',
  minuteAgo: '分钟前',
  minutesAgo: '分钟前',
  hourAgo: '小时前',
  hoursAgo: '小时前',
  dayAgo: '天前',
  daysAgo: '天前',
  latest: '最新',
  hot: '热门',
  categories: '分类',
  allCategories: '全部',
  recommended: '推荐',
  solved: '已解决',
  trending: '本页热议',
  noTrending: '这里还没有话题。',
  inboxSubtitle: '有人回复、提到你或通过审核时，消息会出现在这里。',
  emptyFilteredTitle: '没有符合条件的话题',
  emptyFilteredBody: '换个排序或板块，或者清除筛选看看全部话题。',
  clearFilter: '清除筛选',
  joinDiscussion: '参与讨论',
  ...zhExtra,
} as Readonly<Record<ForumKey, string>>
