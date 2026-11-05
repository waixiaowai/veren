---
title: 基础组件
description: 只负责样式与交互的原子组件清单、契约与状态。
sidebar:
  order: 1
lastUpdated: 2026-11-05
---

## 1. Scope

基础组件只表达「长什么样、怎么响应」，不获取业务数据、不判断权限。全部组件基于同一套语义令牌取色与间距，尺寸与变体只允许引用令牌。下列清单为完整库存，按家族分组；未列出的组件不得在业务代码中新建同名替代品。

## 2. Inventory

| 家族 | 组件 | 用途 | 关键属性 | 状态 |
| --- | --- | --- | --- | --- |
| 操作 | Button、ButtonGroup、Toggle、ToggleGroup | 主次操作与分段选择 | `variant`、`size`、`disabled`、`loading` | 默认、悬停、按下、聚焦、禁用、加载 |
| 输入 | Input、Textarea、InputGroup、InputOtp、Combobox、NativeSelect、Select、Checkbox、RadioGroup、Switch、Slider、Calendar | 文本、选择、开关、日期与验证码输入 | `value`、`defaultValue`、`disabled`、`invalid`、`required` | 默认、聚焦、填充、错误、禁用、只读 |
| 展示 | Card、Badge、Avatar、Separator、Skeleton、Spinner、Progress、Table、Empty、Kbd | 容器、标记、加载与空态 | `className`、`variant`、`size` | 静态、加载、空 |
| 浮层 | Dialog、AlertDialog、Sheet、Drawer、Popover、HoverCard、Tooltip、DropdownMenu、ContextMenu、Menubar、Command | 对话框、抽屉、菜单与命令面板 | `open`、`onOpenChange`、`modal`、`side` | 关闭、打开、进入中、退出中 |
| 导航 | Breadcrumb、Tabs、Pagination、NavigationMenu、Sidebar、Collapsible、Accordion | 路径、分区与折叠 | `value`、`onValueChange`、`collapsed` | 默认、选中、展开、折叠 |
| 反馈 | Sonner（轻提示）、Alert、Field（表单字段容器） | 操作结果与字段错误 | `type`、`title`、`description` | 信息、成功、警告、错误 |
| 媒体 | AspectRatio、Carousel、ScrollArea、Resizable | 比例、轮播、局部滚动与分栏 | `ratio`、`orientation`、`defaultSize` | 静态、拖拽中 |
| 数据 | Chart | 运营台趋势图 | `config`、`data` | 加载、空、有数据 |

## 3. Core Contracts

### 3.1 Button

```tsx
type ButtonVariant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type ButtonSize = "sm" | "md" | "lg" | "icon";

interface ButtonProps {
  variant?: ButtonVariant;   // 默认 primary
  size?: ButtonSize;         // 默认 md
  loading?: boolean;         // 提交中：显示加载并禁用
  disabled?: boolean;
  fullWidth?: boolean;
  onPress?: () => void;      // 统一点击入口，内部决定按钮或链接语义
  children: React.ReactNode;
}
export const Button: React.FC<ButtonProps> = (props) => {
  // 仅组合样式与禁用/加载态；不发起任何请求。
};
```

微交互：悬停加深背景、按下位移 1px、加载时替换前置图标并禁用重复点击，时长取 `fast`；减少动态效果时只保留颜色变化。

### 3.2 Field

```tsx
interface FieldProps {
  label: string;
  required?: boolean;
  description?: string;
  error?: string;            // 有值即错误态，同时写入 aria-invalid
  htmlFor: string;
  children: React.ReactNode;
}
```

规则：错误文案固定在字段下方，出现时不改变其他字段位置；错误与输入通过 `aria-describedby` 关联。

### 3.3 Dialog 与 Sheet

```tsx
interface OverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  dismissible?: boolean;     // 默认 true；提交中可设为 false 阻止误关
  footer?: React.ReactNode;
  children: React.ReactNode;
}
```

规则：打开后焦点进入面板，关闭后回到触发元素；提交中禁止 Esc 与遮罩关闭；面板最大高度受视口约束，内容区独立滚动。

### 3.4 Table

```tsx
interface Column<T> {
  key: string;
  header: string;
  width?: number;
  align?: "left" | "center" | "right";
  render: (row: T) => React.ReactNode;
}

interface TableProps<T> {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  emptyText?: string;
  onRowClick?: (row: T) => void;
  rowKey: (row: T) => string;
}
```

规则：表头不换行，单元格两行后省略；加载时显示骨架行而不是清空表格；空态与筛选无结果使用不同文案。

### 3.5 Toast

```tsx
interface ToastOptions {
  type: "info" | "success" | "warning" | "error";
  title: string;
  description?: string;
  duration?: number;         // 默认 3 秒；错误默认 6 秒
  action?: { label: string; onPress: () => void };
}
```

规则：同一操作失败只提示一次；提示不遮挡页面主操作区；成功提示可带「查看」动作。

## 4. States

| 状态 | 表现 | 约束 |
| --- | --- | --- |
| 加载 | 骨架或内联加载图标 | 不改变布局高度 |
| 空 | 说明用途与下一步 | 与「无权限」「失败」文案区分 |
| 错误 | 图标 + 原因 + 重试 | 重试保持当前筛选 |
| 禁用 | 降低对比并阻止交互 | 必须能解释原因（悬停提示） |
| 聚焦 | 统一焦点环 | 键盘可见 |

## 5. Token Usage

组件内部只允许使用：颜色令牌、间距四档、圆角派生值、动效三档。任何新的色值、尺寸或时长必须先补令牌，再在组件中使用；禁止在业务页面覆盖组件内部样式来实现新变体。
