/**
 * The notebook page's typed copy, in both locales.
 *
 * Every product-visible string the page renders lives here and reaches the
 * components through the framework's `t` seat, so a missing translation is a
 * compile error rather than an English word in a Chinese page.
 *
 * 记事本页面的双语类型化文案。
 *
 * 页面渲染的每一条产品可见文案都住在这里，并通过框架的 `t` 座位到达组件，因此漏译是编译
 * 错误，而不是中文页面里冒出一个英文词。
 *
 * @module @veren/notebook-ui/client/locales
 */

/** Dictionary namespace owned by this plugin. */
export const NS = 'notebook'

/** Every key the notebook page can render. */
export type NotebookKey =
  | 'panel' | 'panelSubtitle' | 'owner' | 'ownerHint' | 'notes' | 'noOwners' | 'noNotes' | 'noNotesHint'
  | 'newNote' | 'newNoteHint' | 'editNote' | 'title' | 'titlePlaceholder' | 'body' | 'bodyPlaceholder'
  | 'save' | 'saving' | 'delete' | 'confirmDelete' | 'refresh' | 'loading' | 'failed' | 'retry' | 'exportLabel'
  | 'emptyTitle' | 'emptyBody' | 'saved' | 'deleted' | 'unsaved' | 'titleRequired' | 'bodyTooLong'
  | 'removed' | 'updatedAt' | 'selectNote' | 'close'
  | 'claimLabel' | 'claimHint' | 'claimAction' | 'claimed' | 'legacyMark'
  | 'linksTitle' | 'linksLoading' | 'linksFailed' | 'outgoing' | 'outgoingEmpty' | 'incoming' | 'incomingEmpty'
  | 'kindFleeting' | 'kindPermanent' | 'kindProject'
  | 'modeCanvas' | 'modeList' | 'canvasTitle' | 'canvasFit' | 'canvasZoomIn' | 'canvasZoomOut' | 'canvasEmptyHint'
  | 'intakeTitle' | 'intakeHint' | 'promote' | 'promoted' | 'trash' | 'dueIn' | 'overdueFor' | 'dockExpand' | 'dockCollapse'

/** Chinese dictionary. */
export const zh: Record<NotebookKey, string> = {
  panel: '记事本',
  panelSubtitle: '每个智能体人一本私密笔记，跟着人走，不跟着工作区走。',
  owner: '记事本属于',
  ownerHint: '选择要看谁的记事本。别的智能体人看不到这一本。',
  notes: '笔记',
  noOwners: '还没有可选的智能体人——先到「智能体人」页创建一个人。',
  noNotes: '这本记事本还是空的。',
  noNotesHint: '写下第一条，之后用工具或这个页面都能翻到。',
  newNote: '新建笔记',
  newNoteHint: '标题必填，正文可以为空。',
  editNote: '编辑笔记',
  title: '标题',
  titlePlaceholder: '一句话说清这条笔记记什么',
  body: '正文',
  bodyPlaceholder: '写值得留下、以后还能翻到的内容',
  save: '保存',
  saving: '保存中…',
  delete: '删除',
  confirmDelete: '再点一次确认删除',
  refresh: '刷新',
  exportLabel: '导出 Markdown',
  loading: '正在读取…',
  failed: '读取失败',
  retry: '重试',
  emptyTitle: '还没有选中笔记',
  emptyBody: '从左边选一条，或者新建一条。',
  saved: '已保存',
  deleted: '已删除',
  unsaved: '有未保存的修改',
  titleRequired: '标题不能为空。',
  bodyTooLong: '正文超过长度上限。',
  removed: '已不在名册，笔记仍保留',
  claimed: '已认领 {count} 张卡片到这个人的盒',
  updatedAt: '更新于',
  selectNote: '选择一条笔记',
  close: '关闭',
  linksTitle: '卡片链接',
  linksLoading: '正在读取链接…',
  linksFailed: '链接读取失败。',
  outgoing: '出链（本卡指向的卡）',
  outgoingEmpty: '本卡还没有 [[标题]] 链接指向其他卡。',
  incoming: '反链（指向本卡的卡）',
  incomingEmpty: '还没有其他卡链接本卡。',
  kindFleeting: '闪念',
  kindPermanent: '永久',
  kindProject: '项目',
  modeCanvas: '画布',
  modeList: '列表',
  canvasTitle: '卡片画布',
  canvasFit: '适配',
  canvasZoomIn: '放大',
  canvasZoomOut: '缩小',
  canvasEmptyHint: '切到列表，写下第一条——画布只负责看关系。',
  intakeTitle: '进料口',
  intakeHint: '过期的闪念在这里等加工：炼成永久卡，或扔掉',
  promote: '炼成',
  promoted: '已炼成永久卡',
  trash: '扔',
  dueIn: '剩 {d} 天',
  overdueFor: '已过期 {d} 天',
  claimLabel: '认领到',
  claimHint: '这只是历史职业盒，只读保留。把它认领到一个人之后，卡片就回到那个人的盒里并可继续写入。',
  claimAction: '认领',
  legacyMark: '历史职业盒（只读）',
  dockExpand: '展开',
  dockCollapse: '收起',
}

/** English dictionary. */
export const en: Record<NotebookKey, string> = {
  panel: 'Notebook',
  panelSubtitle: 'One private notebook per agent person, carried by the person, not by the workspace.',
  owner: 'Notebook owner',
  ownerHint: 'Choose whose notebook to read. No other agent person can see it.',
  notes: 'Notes',
  noOwners: 'No agent person is available yet — create one in the agent-person page first.',
  noNotes: 'This notebook is empty.',
  noNotesHint: 'Write the first note; the tools and this page will both find it later.',
  newNote: 'New note',
  newNoteHint: 'A title is required; the body may be empty.',
  editNote: 'Edit note',
  title: 'Title',
  titlePlaceholder: 'One line saying what this note is about',
  body: 'Body',
  bodyPlaceholder: 'Write what is worth keeping and finding again',
  save: 'Save',
  saving: 'Saving…',
  delete: 'Delete',
  confirmDelete: 'Click again to delete',
  refresh: 'Refresh',
  exportLabel: 'Export Markdown',
  loading: 'Loading…',
  failed: 'Could not read',
  retry: 'Retry',
  emptyTitle: 'No note selected',
  emptyBody: 'Pick one on the left, or create a new one.',
  saved: 'Saved',
  deleted: 'Deleted',
  unsaved: 'Unsaved changes',
  titleRequired: 'A title is required.',
  bodyTooLong: 'The body is over its length limit.',
  removed: 'No longer on the roster; notes retained',
  claimed: 'Claimed {count} cards into this person\u2019s box',
  updatedAt: 'Updated',
  selectNote: 'Select a note',
  close: 'Close',
  linksTitle: 'Card links',
  linksLoading: 'Reading the links…',
  linksFailed: 'Could not read the links.',
  outgoing: 'Outgoing (cards this one points to)',
  outgoingEmpty: 'This card has no [[title]] link to another card yet.',
  incoming: 'Backlinks (cards pointing here)',
  incomingEmpty: 'No other card links here yet.',
  kindFleeting: 'Fleeting',
  kindPermanent: 'Permanent',
  kindProject: 'Project',
  modeCanvas: 'Canvas',
  modeList: 'List',
  canvasTitle: 'Card canvas',
  canvasFit: 'Fit',
  canvasZoomIn: 'Zoom in',
  canvasZoomOut: 'Zoom out',
  canvasEmptyHint: 'Switch to the list and write the first one — the canvas only shows relations.',
  intakeTitle: 'Intake queue',
  intakeHint: 'Overdue fleeting cards wait here: promote them, or trash them',
  promote: 'Promote',
  promoted: 'Promoted to a permanent card',
  trash: 'Trash',
  dueIn: '{d}d left',
  overdueFor: 'overdue {d}d',
  claimLabel: 'Claim to',
  claimHint: 'This is a legacy profession box, kept read-only. Claiming it to one person moves its cards into that person\u2019s box, where they become writable again.',
  claimAction: 'Claim',
  legacyMark: 'legacy profession box (read-only)',
  dockExpand: 'Expand',
  dockCollapse: 'Collapse',
}
