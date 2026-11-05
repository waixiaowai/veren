---
title: 复合组件
description: 布局、导航、列表骨架与浮层的组合契约。
sidebar:
  order: 2
lastUpdated: 2026-11-05
---

## 1. Scope

复合组件由基础组件组合而成，负责布局、插槽、对齐与响应式，不获取业务数据。它们决定页面骨架与交互节奏，是页面组件复用的最小单元。

## 2. Inventory

| 组件 | 用途 | 组合关系 |
| --- | --- | --- |
| LayoutChrome | 决定页面是否套用站点外壳 | 站点外壳（页头 + 主区 + 页脚）或裸布局 |
| MainShell | 主内容与右侧栏的两栏骨架 | 内容区 + 可选侧栏，侧栏宽度三档 |
| SiteHeader | 顶部导航 | 品牌、导航项、搜索、语言、主题、用户菜单、移动端抽屉 |
| SiteFooter | 页脚 | 页脚链接、站点标识、版权 |
| HomeAside | 首页右侧栏 | 站点公告、友链、积分榜、热门标签 |
| TopicsNav | 话题流导航 | 最新、推荐、关注与节点入口 |
| TopicList | 话题列表骨架 | 列表项、加载更多、空态、骨架 |
| CommentList | 评论列表骨架 | 评论项、采纳标记、加载更多 |
| LoadMore | 触底或点击加载 | 按钮、加载中、到底提示、失败重试 |
| SearchInput | 关键词输入 | 输入框、清空、快捷键提示、提交 |
| SearchFilters | 检索筛选条 | 类型切换、节点选择、时间范围 |
| TagInput | 标签输入 | 输入、候选、已选标签、上限提示 |
| CategorySelector | 节点选择 | 一级分组、二级选项、单选态 |
| ImagePreview | 图片查看 | 缩略图、遮罩、上一张下一张、关闭 |
| ConfirmDialog | 二次确认 | 标题、对象、后果说明、危险按钮 |
| EmptyState | 空态 | 插图、说明、行动按钮 |
| PageState | 页面四态容器 | 加载、空、失败、内容 |
| WidgetCard | 侧栏小卡 | 标题、更多入口、内容插槽 |
| ThemeToggle | 主题切换 | 三态（跟随系统、亮、暗） |
| LanguageToggle | 语言切换 | 简中、英文 |
| DashboardShell | 运营台外壳 | 侧栏、面包屑、内容区 |
| DashboardDataTable | 运营台表格骨架 | 工具栏、筛选、表格、分页、详情抽屉 |
| PaginationControls | 页式分页 | 页码、每页条数、总数 |

## 3. Core Contracts

### 3.1 MainShell

```tsx
interface MainShellProps {
  children: React.ReactNode;
  aside?: React.ReactNode;                  // 不传则为单栏
  sideSize?: "260" | "320" | "360";         // 默认 320
  className?: string;
}
export const MainShell: React.FC<MainShellProps> = (props) => {
  // 桌面端两栏，窄屏侧栏下沉；不读取任何业务数据。
};
```

### 3.2 SiteHeader

```tsx
interface SiteHeaderProps {
  siteTitle: string;
  logo?: string;
  navs: { id: string; label: string; href: string; children?: NavItem[] }[];
  currentUser: { nickname: string; avatar: string; roles: string[] } | null;
  unreadCount: number;
  onSignOut: () => void;
  onSearch: (keyword: string) => void;
}
```

规则：导航项超过一屏时折叠为「更多」；用户菜单按角色显示运营台入口；移动端以抽屉承载导航；未读数为零时不显示圆点。

### 3.3 TopicList 与 LoadMore

```tsx
interface TopicListProps {
  items: TopicSummaryView[];
  loading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  emptyText: string;
  variant?: "standard" | "compact";
}

interface LoadMoreProps {
  hasMore: boolean;
  loading: boolean;
  error?: string;
  onLoadMore: () => void;
}
```

规则：列表在容器内滚动时触底加载，页面滚动时显示按钮；加载失败保留已有内容并提供重试；到底提示与空态文案不同。

### 3.4 CategorySelector

```tsx
interface CategoryOption {
  id: number;
  name: string;
  type: "normal" | "qa";
  children?: CategoryOption[];
}

interface CategorySelectorProps {
  value: number | null;
  options: CategoryOption[];
  disabledIds?: number[];                    // 与当前内容类型不匹配的节点
  onChange: (id: number) => void;
  error?: string;
}
```

规则：二级节点以分组形式展示；不可选节点置灰并给出原因；已选节点在触发器上回显。

### 3.5 ConfirmDialog

```tsx
interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;                       // 必须写清对象与后果
  confirmText: string;                       // 动词，不用「确定」
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}
```

## 4. Composition Rules

- 同一区域内同时触发的过渡共用同一时长与曲线，避免一部分即时、一部分缓慢。
- 复合组件只通过 props 接收数据与回调，不引入数据请求；需要数据时由业务组件包裹。
- 侧栏与主内容的比例固定，内容宽度不随窗口无限拉伸。
- 所有插槽必须有默认空态，避免父级忘记传值时出现空白区域。
- 响应式规则集中在该层，页面组件不重复写断点。
