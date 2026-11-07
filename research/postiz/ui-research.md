# 内容排期面板 UI 参考与美化决策 / Panel UI references and the polish decisions

日期 / Date: 2026-11-07

## 1. 本地设计资料（方案自带的规范）/ Local design specs (the design bundle)

| 文件 | 读到的约束 |
| --- | --- |
| `design/ui.md` §1 | 语义令牌明暗各一份；间距 4px 基准（控件内 4/8、相关字段 12、组件组 16/24、页面区块 32/40）；圆角卡片 12、浮层 24、输入 8、胶囊 50；字号 24/32 标题、18/26 区块、14/20 正文、12/18 辅助；字重 600/400/500，不用 800+；动效 120/200/500/150ms，`prefers-reduced-motion` 必须降级 |
| `design/ui.md` §2 | 微文案规则：主行动=动词+对象；空态说明用途并给下一步；失败区分「未发布」与「可能已发布」 |
| `design/ui.md` §3 | 对比度 4.5:1；焦点环 2px/偏移 2px；状态不只靠颜色（图标+文字）；键盘可达 |
| `design/components/basic.md` | 组件清单与状态：AppButton（primary/secondary/ghost/danger/ai）、StatusBadge（五态）、Tabs（下划线/胶囊）、Skeleton、Toast |
| `design/components/business.md` | PublishStatusPanel（每渠道一行：状态+链接/原因+动作）、MediaLibraryPanel（加载/空库/搜索无结果/上传中/处理中/失败/删除确认） |
| `design/components/pages.md` | URL 状态、四态、转场（打开浮层淡入、页面切换先骨架后内容） |

## 2. 外部设计资料（2025–2026 仪表盘实践）/ External practice (2025–2026 dashboards)

- **分层暗色**：近黑中性底 + 3 层抬升（页面 → 卡片 → 浮层），避免纯黑与彩色黑；边框用 6–10% 白色叠加而不是可见灰线（[Material dark theme](https://m2.material.io/design/color/dark-theme.html)、[Linear 改版](https://linear.app/now/how-we-redesigned-the-linear-ui)）。
- **排版**：Inter 类无衬线（宿主字体即等价），标题 20–24/600、正文 13–14/400；数字用 `font-variant-numeric: tabular-nums`（时间、大小、点数对齐）。
- **间距与密度**：4px 网格；卡片内边距 16–20；列表行 44–56；表头 40；标签栏高 40。
- **状态标记**：色点 + 文字 + 10–15% 同色底（不靠颜色单独表达）；`in_progress` 才允许脉冲，静止态不脉冲（[Carbon status indicator](https://carbondesignsystem.com/patterns/status-indicator-pattern/)）。
- **卡片 vs 表格**：KPI 用卡片（大数字 24–32 + 小标签），同质列表用表格；卡片 hover 只做背景/描边变化，不做缩放。
- **动效**：120ms 悬停、200ms 展开/标签切换、150ms 退出；页面级 500ms 淡入；只动交互，不动数据。
- 参考来源汇总：[shadcn theming](https://ui.shadcn.com/docs/theming)、[Vercel Geist](https://vercel.com/geist)、[dashboard design principles](https://www.uxpin.com/studio/blog/dashboard-design-principles/)、[Postiz composer](https://docs.postiz.com/general/composer/overview)。

## 3. 审计结论（改之前）/ Audit before the pass

- 面板引用了 **14 个宿主不存在的 CSS 变量**（如 `--dsw-alias-label-tertiary`、`--dsw-alias-bg-l1`、`--dsw-font-xxs-12-font-size`），于是这些声明**静默失效**：文字退回继承色、字号退回默认，看起来"平"。
- 表格与列表没有统一的层/边框/圆角体系；标签栏只有下划线，选中态弱；指标页只有表格，没有"一眼看懂"的 KPI 与趋势。

## 4. 改动决策 / The decisions

1. **自建一层 `--pz-*` 语义变量**，全部绑定到宿主真实存在的 `--dsw-alias-*`（bg-base/layer-1/layer-2/overlay、border-l1/l2、brand-primary、label-primary/secondary、state-success/warn/error/idle），并带兜底值。这样主题切换跟随宿主，且不再有静默失效。
2. **排版**：24/32 标题、16/24 区块、14/20 正文、12/18 辅助；数字 `tabular-nums`；字重 600/500/400。
3. **间距 4px 网格**：卡片内 16、卡片间 12、区块间 24、页面 24。
4. **层级**：页面 `bg-base`，卡片/行 `bg-layer-1`，嵌套/悬停 `bg-layer-2`；边框 `border-l1`，强调 `border-l2`；卡片圆角 12、输入 8、胶囊 999。
5. **标签栏**改为分段胶囊：容器 `bg-layer-1`，选中项 `brand-primary` 15% 底 + 主色文字 + 600 字重，200ms 过渡。
6. **状态徽标**：色点 + 文字（成功/失败/排队/草稿），底 12% 同色；不改字号换色来"伪装"状态。
7. **行卡片**：时刻（tabular）600、渠道名次要色、正文 14、失败行左侧 2px 错误色条；选中 2px 主色环。
8. **指标页**：顶部 KPI 卡片（当前值/环比）+ 每指标一条**纯 CSS 迷你柱状图**（不引入图表库），表格作为下钻明细。
9. **媒体页**：表格 → 卡片网格（`auto-fill minmax(240px)`），状态徽标 + 类型 + 大小；删除按钮在卡片右上。
10. **可访问性**：所有可交互元素 `:focus-visible` 2px 主色环偏移 2px；`prefers-reduced-motion` 下取消过渡与脉冲。

## 5. 验证方式 / How it is verified

- `plugins/postiz-bundle/scripts/verify-panel.mjs`（16 项）与 `verify-pages.mjs`（11 项）真机走查；
- 截图 `docs/evidence/postiz-panel.png`、`docs/evidence/postiz-pages.png`；
- `postiz-ui` 的 `tests/rules.spec.ts` 锁住"只用主题令牌、焦点环、reduced-motion、布局容纳"等规则。
