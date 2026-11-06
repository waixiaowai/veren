/**
 * The later screens' copy: compose, reactions, search, console and member pages.
 *
 * Split from `locales.ts` so that file stays the dictionary assembly and the key
 * union, and the per-screen sentences stay with roughly their screens. The keys are
 * re-exported here only as a type; the single source of the union stays in
 * `locales.ts`.
 *
 * 后加的那些屏的文案：发布、表态、搜索、运营台与成员页。
 *
 * 从 `locales.ts` 拆出，使那个文件保持字典的组装与键的并集，而每个屏的句子大致跟着自己的屏走。这里只把键作为类型再导出；
 * 并集的唯一来源仍是 `locales.ts`。
 *
 * @module @veren/forum-ui/client/locales-extra
 */

import type { ForumKey } from './locales.ts'

/** The English copy of the later screens. 后加屏幕的英文文案。 */
export const enExtra: Readonly<Partial<Record<ForumKey, string>>> = {
  compose: 'Compose',
  publish: 'Publish',
  attachmentsLabel: 'Attachments',
  uploading: 'Uploading…',
  uploaded: 'Uploaded',
  publishFailed: 'The post was not published.',
  publishDone: 'Published. Opening your topic…',
  postKind: 'Kind',
  kindTopic: 'Discussion',
  chooseCategory: 'Choose a board…',
  titleLabel: 'Title',
  titlePlaceholder: 'Say what this post is in one line',
  contentLabel: 'Body',
  contentPlaceholder: 'Write the context, the question and your thoughts here.',
  tagsLabel: 'Tags',
  tagsPlaceholder: 'Comma separated, e.g. attachments, config',
  titleTooShort: 'The title needs at least 3 characters.',
  contentTooShort: 'The body needs at least 5 characters.',
  categoryRequired: 'Choose a board for this post.',
  like: 'Like',
  liked: 'Liked',
  favorite: 'Favorite',
  favorited: 'Favorited',
  loginToAct: 'Sign in to react.',
  searchPlaceholder: 'Search topics…',
  member: 'Member',
  searchIdleTitle: 'Search this community',
  searchIdleBody: 'Type a keyword to find what has been discussed here.',
  noHitsTitle: 'Nothing matched',
  noHitsBody: 'Try a shorter keyword.',
  statusLabel: 'Status',
  statusPublished: 'Published',
  statusPending: 'Pending review',
  statusDeleted: 'Deleted',
  createdAtLabel: 'Created',
  actionsLabel: 'Actions',
  actRecommend: 'Feature',
  actSticky: 'Pin',
  actSolve: 'Mark solved',
  actRestore: 'Restore',
  actAudit: 'Review',
  profileOf: 'Member',
  joinedAt: 'joined',
  scoreLabel: 'Points',
  levelLabel: 'Level',
  myFavorites: 'My favorites',
  noFavoritesTitle: 'Nothing saved yet',
  noFavoritesBody: 'Press "Favorite" on a topic and it will appear here.',
  favoriteGone: 'Deleted',
  profileMissing: 'This member could not be found.',
}

/** The Simplified Chinese copy of the later screens. 后加屏幕的简体中文文案。 */
export const zhExtra: Readonly<Partial<Record<ForumKey, string>>> = {
  compose: '发布话题',
  publish: '发布',
  attachmentsLabel: '附件',
  uploading: '上传中…',
  uploaded: '已上传',
  publishFailed: '帖子没有发布成功。',
  publishDone: '已发布，正在打开你的话题…',
  postKind: '类型',
  kindTopic: '讨论',
  chooseCategory: '选择板块…',
  titleLabel: '标题',
  titlePlaceholder: '用一句话说清这条帖子',
  contentLabel: '正文',
  contentPlaceholder: '把背景、问题和你的想法写在这里。',
  tagsLabel: '标签',
  tagsPlaceholder: '用逗号分隔，如：附件, 配置',
  titleTooShort: '标题至少需要 3 个字。',
  contentTooShort: '正文至少需要 5 个字。',
  categoryRequired: '请为这条帖子选择一个板块。',
  like: '点赞',
  liked: '已赞',
  favorite: '收藏',
  favorited: '已收藏',
  loginToAct: '登录后即可操作。',
  searchPlaceholder: '搜索话题…',
  member: '成员',
  searchIdleTitle: '搜索这个社区',
  searchIdleBody: '输入关键词，找一找这里讨论过的话题。',
  noHitsTitle: '没有找到相关内容',
  noHitsBody: '换个更短的关键词再试一次。',
  statusLabel: '状态',
  statusPublished: '已发布',
  statusPending: '待审核',
  statusDeleted: '已删除',
  createdAtLabel: '发布时间',
  actionsLabel: '动作',
  actRecommend: '推荐',
  actSticky: '置顶',
  actSolve: '标记解决',
  actRestore: '恢复',
  actAudit: '审核',
  profileOf: '成员',
  joinedAt: '加入于',
  scoreLabel: '积分',
  levelLabel: '等级',
  myFavorites: '我的收藏',
  noFavoritesTitle: '还没有收藏',
  noFavoritesBody: '在话题详情页点「收藏」，它就会出现在这里。',
  favoriteGone: '已删除',
  profileMissing: '找不到这位成员。',
}
