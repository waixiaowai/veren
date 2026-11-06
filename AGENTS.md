- 所有的代码及注释都是给人看的，保证良好的可读性和可维护性，注释要求中英文双语
- **一切宿主级验证/测试只走一条路**：本文件「稳定测试节点」一节（源码 + `deepseek\.dsh`）。禁止使用 `~/.dsh_test/*` 或任何以 tarball 安装出来的临时节点，人工与脚本均不例外；禁止自创启动命令。实际命令与本节不符时，先回来改这一节，不许就地绕过
- apps|cargos|packages/**/package.json|Cargo.toml必须提供description英文说明，提供的判断是否使用这个package的依据，只什么情况下使用，不要怎么用
- apps|cargos|packages/** 怎么用: 每个包提供中文/英文双语的开发使用文档README.md和README.cn.md
- docs: 对外的面向开发者|用户等各种用户的手册|教程文档的存放位置，面向不同的人群，要根据人群的特征，编写易于阅读和理解的规范的文档，每个文档都有中英两个文件，如README.md英文+README.cn.md中文
- Typescript: 单元测试使用 vitest
- 源码编写规范，每个包|文件|类|函数等都需要保持单一职责，单文件300行以内（硬约束），单函数/方法30行以内；包内源文件数不设硬上限、按职责聚合，超过约20个源文件或出现第二职责域时按领域拆分新包（如 forum-governance），不做机械切分
- 编写代码之前，先使用 apps\cli 开发的cli工具，查看已有功能，避免重复造轮子，也可以将代码放在适当的包内，然后评估确定(添加依赖|自己造轮子)方案
- 在编写子包时，使用pnpm cli list name 查看这个包的依赖的第三方工具包
- 编写插件必须使用"@deepseek-ai/schemastery"定义config
- 插件的 DSH 依赖只写 peerDependencies+devDependencies，版本契约只写 engines.dsh；`dependencies` 里出现 cordis/dsh-* 会装出第二份实例（门禁 `pnpm check:plugins`，规则见 docs/dsh-plugin-versions.cn.md）
- 版本号规范：`@veren/*` 单版本线统一升位（SemVer，MAJOR=契约/数据破坏、MINOR=新能力、PATCH=其余一切——registry 不可变，任何内容变更先 bump 再发布，禁撞号禁跳号）；MAJOR 必须走 `-rc.N` 预发布先过预发布环境；提交成笔 `chore(release): X.Y.Z - 主题` 并打 tag `vX.Y.Z`（规范见 docs/versioning.cn.md）
- vendor目录下的内容禁止修改，存放一些第三方的源码
- 比较重要的Service自定义生命周期：Service.init/Service.check/Service.invoke，调试用Service.tracker
- 插件类型支持Plugin.Function<T> 禁止 default export |Plugin.Constructor<T> export default class X extends Service |Plugin.Object<T>，注意inject依赖的是能力(Service)
- 所有注册动作要确保卸载时逆序清理，不会泄漏
- 事件系统 emit(通知)|parallel(通知)|serial(拦截)|bail(拦截)|waterfall(加工)
- 创建带附加元数据的子 context: ctx.extend(meta); 为服务名开辟独立作用域: ctx.isolate(name, label?); 为子树注入服务配置覆盖: ctx.intercept(name, config)
- src/types.ts 只放类型，测试放包级 tests/
- vitest.config.ts *.spec.ts 单测 | vitest.e2e.config.ts *.e2e.ts 真实 API、花 token，无凭据自跳过，retry: 2
- 规范："单独跑才过的 spec 是缺陷"（必须并发安全）；registry 贡献必须带 dispose/HMR 安全测试；插件要有走真实 Loader 的 composition 测试
- 可复用的测试基建（Reusable test-support packages，优先复用，不要重复造轮子）位于 deepseek\deepseek-harness\packages\test-support\：
  - `agent-loop-testkit` – agent 循环测试工具 / agent loop test toolkit
  - `client-runtime` – 客户端运行时测试支持 / client runtime test support
  - `llm-mock-server` – LLM mock 服务器 / mock LLM server
  - `llm-replay` – LLM 录制回放 / LLM record & replay
  - `loader-smoke` – Loader 冒烟测试 / loader smoke tests
  - `remote-mock` – 远端 mock / remote endpoint mock
  - `session-snapshot` – 会话快照 / session snapshot utilities
- waterfall 监听器必须调 next()，否则短路整条链（事件契约的强制面）
- 事件类型走 declaration merging，JSDoc 必须标注 @mode（emit/bail/...）
- 跨边界 id 用 brand（Branded<B> = string & {...}，零运行时开销）；闭集 union 用 assertNever 收尾
- 错误要结构化：带稳定 code（如 SETTINGS_CONFLICT）+ 机器可读字段；misconfiguration fails loud
- 本地导入带 .ts 后缀、全 ESM NodeNext；spawn 前环境净洗（剥 KEY/PASSWORD/SECRET/TOKEN 和 DSH_*，大小写不敏感——Windows 陷阱）

- 常用命令
```bash
pnpm cli help
pnpm cli list
pnpm cli list @veren/yaml-parser
pnpm cli doc @veren/yaml-parser
```

- 推荐Service写法
```ts
export const DemoToken = defineToken<DemoService>(`demoToken`)
export class DemoService extends Service {
    constructor(ctx: Context){
        super(ctx, DemoToken)
    }
}
```

- 推荐插件写法
```ts
import type * as ts from 'typescript';
import { getOrThrow } from '@veren/core';
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery'
import { name as ProgramToken } from '@veren/compiler-program';
export const name = 'verenTypeChecker'
export interface Config { }
export const Config: z<Config> = z.object({})
export const inject = [ProgramToken]
export const provide = []
export const apply = (ctx: Context) => {
    const program = getOrThrow(ctx, ProgramToken)
    // todo
}
```

- 推荐client 插件写法，使用react + tsx + css module + 组件化 + 多主题 + 多语言 + 复用基础设施 如: Toast/Dialog等，放在插件目录下的 src/client/目录中
1. 复用dsh组件库
2. 复用dsh客户端Service
3. 复用dsh 钩子如： useWorkspaces等
4. 复用dsh 多主题
5. 复用dsh 多语言 ctx.effect(() => ctx.locale.register(NS, { zh, en }), '...')
6. 铁律一：往别人的 slot 注册，必须用 ctx.slots.inject(name, () => ctx.slots.register(...))
7. 铁律二：children = 声明 + 授权。你渲染哪些子 slot，注册项的 children 就必须恰好声明哪些（kind: 'single'|'list'|'keyed' + scope）
8. 组件 props 全部是派生共享，禁止手写：PropsRuntime（owner 数据）、PropsRenderSlots（children）、PropsStore、PropsHooks（inject 的 hooks 面）、PropsLocale。这些类型别名都从 @deepseek-ai/dsh-client-ui-slots 取
9. inject 工厂只返回普通数据和回调（apply 闭包里的东西）——禁止手造钩子、禁止返回 ReactNode、禁止返回整个 Service 对象。动态事实必须包成 HostObservable（{ getSnapshot, subscribe }，且源对象与快照引用保持稳定）放进 hooks。
10. ctx 只属于 apply 世界：组件永不接触 ctx、不 import Service 类、不读 React context。组件要新东西 = 从 owner site / store / inject face 穿一根 prop 下来。
11. 业务数据活在对象层（Session/Workspace Controller），store 只放查看/交互状态（选中、草稿、面板宽度）。
12. 派生数据是框架钩子数据上的纯函数（derive/useMemo），不自己订阅。
```ts
// 类型-only import：只为拉取各 Service 的 declaration merge（ctx.slots、ctx.locale 等）
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// 服务级注入：cordis fiber 等待这些**服务**，这才是真正的激活顺序
export const inject = ['slots', 'sessions', 'workspaces', 'locale', ...]
export function apply(ctx: Context): void { ... }
```

- 稳定测试节点（长期存在、可反复用、源码直接起；手动/交互验证一律用它）
  - 目录: DSH_HOME=deepseek\.dsh（即工作区下 deepseek\.dsh）；密钥已就位：`.credentials.yaml` 是从 ~/.dsh **只读复制**来的 dev 自己副本，credentials-local 只读它；对 ~/.dsh 只允许"复制出去"，禁止回写
  - 现有内容: `profiles\imtest`（bundles: `@deepseek-ai/dsh-base` + `@deepseek-ai/dsh-web-app`）、`storages\`
  - 版本依据: 源码检出 `deepseek\deepseek-harness` 为 `master@fcc0ad4621`（`dsh-v0.2.2-rc.1-811-gfcc0ad4621`）、`@deepseek-ai/dsh-root 0.2.2-rc.1`；桌面 app 的 `FileVersion` 同为 `0.2.2-rc.1`，**同版本、差为 0**——用源码验证即可代表真机（2026-11-06 实测）
  - 构建（一次性）: `pnpm --dir deepseek\deepseek-harness run build`；`.dsh-build` 目录为空 = client 产物未构建，直接起会失败
  - 启动: `$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'; pnpm --dir deepseek\deepseek-harness dsh web --port 3080 --no-open`（`dsh web` 默认就是 web profile，不要再传 `--profile`，会报 "select a profile only once"；启动报核心行被兼容检查禁用时，按日志对每个包执行 `dsh plugin --profile web allow-version <pkg>@<ver> --dsh-version <runtime> --accept-risk`）
  - **固定访问入口（不用再去日志里找 token）**: 完整链接存在 `deepseek\.dsh\stable-entry.txt`（本地、被 `.gitignore` 的 `deepseek/` 覆盖，**不入库**），一条命令取出：`Get-Content deepseek\.dsh\stable-entry.txt`；形如 `http://127.0.0.1:3080/?apiKey=<key>`。launch token 每次启动都换，这个链接**永远可用**，直接收藏。它由 `@veren/web-api-key-gate`（`plugins\api-key-gate`）提供，已装进本节点的 web profile，key 固化在 `deepseek\.dsh\profiles\web\cordis.patch.yml` 的 `web-api-key-gate` 行，**不依赖任何环境变量**。未带 key 访问 `/` 会得到输入页（含"会话已失效"提示）；浏览器拿到官方 `dsh-auth-*` Cookie 后直接放行。换 key：改该 patch 行的 `apiKey`、同步更新 `stable-entry.txt` 后重启（行 id 必须仍是 `web-api-key-gate`，覆盖一行会替换其整个 config，需重述全部键）；装的是 registry 上的版本，升级插件不影响本链接。**密钥绝不可写进本文件或任何入库文件**：本仓库远端是 `github.com:waixiaowai/veren`
  - 开发循环（改源码自动重编）: `pnpm --dir deepseek\deepseek-harness run dev:web -- --port 3080 --no-open`（与 `pnpm run build` 互斥，不可并行）
  - 装插件: `pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add <本仓库插件路径>`（源码版 CLI 支持本地路径安装；我们的包 engines.dsh `>=0.2.1-rc.2 <0.3.0` 恰好匹配，装组合包如 `plugins\app-host-bundle`，成员包不单独装）；`workspace:^` 依赖在路径安装时解析失败时的**唯一例外**才是 tarball + `scripts/repack.mjs` 重写依赖（装的目标仍是稳定节点的 web profile，不是临时节点）。**产物政策**：源码进 git、产物进包——`dist`/`lib` 构建产物一律不入库（.gitignore，含 `*.map`），`files` 白名单负责把产物装进包，同步靠各包 `prepack: pnpm run build`（`pnpm pack` 自动触发，不许赌"打包的人记得先 build"）；`check:entries` 会检查 `exports` 全部子路径（含 `./client`）在打包形态下存在。**唯一例外**：被以 git 仓库/源码路径形式直接安装的包触发不了 prepack，产物必须提交入库——只有确按直装分发的包才能援引此例外，新包默认走 tarball/包管理器安装，不得拿它当不构建的挡箭牌
  - 装前先写 profile 的 **`pnpm-workspace.yaml`**（不是 `.npmrc`！pnpm ≥10 从 workspace 文件读设置，`.npmrc` 的 `store-dir` 被忽略——2026-11-05 实测：只写 `.npmrc` 时 profile 硬链进全局 store、与桌面共享 inode）：`storeDir: <本 home>/.pnpm-store` + `packageImportMethod: copy` + 既有 `nodeLinker: hoisted`/`autoInstallPeers: false`；registry 源与 token 仍写 `.npmrc`（`@veren:registry=https://npm.veren.top/`；authToken 从 `C:\Users\imeep\.dsh\profiles\desktop\.npmrc` 的 `//npm.veren.top/:_authToken` 键**只读复制**，不写明文进文档）。验收判据：装完读 `profiles/web/node_modules/.modules.yaml` 的 `storeDir` 必须落在本 home 内
  - 隔离结论: 该 home 与 `~/.dsh`、54224 桌面版**无共享状态**（profile/storages/凭据全在 dev home 内）；唯一例外：`~/.agents`（设计上的共享 agents 根，只读）与 pnpm store（靠上面的 `pnpm-workspace.yaml` 隔离）
  - 三个坑: ① client 产物未构建（`pnpm --dir deepseek\deepseek-harness run build` 产在 `apps\web\dist\index.html`；插件靠 `@deepseek-ai/dsh-web-frontend` 解析它，profile 没这个包时用 `config.distIndex` 显式指路，否则入口页 400）；② `workspace:^` 路径安装解析失败；③ pnpm 11 build-script 审批（安装报 `pendingBuilds` → Web 插件页 Allow scripts and retry）叠加核心行兼容检查（`allow-version --accept-risk`）。另三条实操坑：同版本 tarball 重装必须 `remove` 再 `add`（"Already up to date" 不换内容）；profile patch 行 id 必须与 bundle patch 里插入的 `id` 一致（`web-login-gate`），id 不匹配时 patch 静默不生效；profile 清单 `dsh.profile.bundles` 里残留已下线的包名（插件改名/换仓后旧名还在）会在插件页报"原因: dsh: cannot resolve profile bundle \"<旧名>\""，boot 时打 `dsh: skipping profile bundle "<旧名>"`——改法是把该条目从清单里删掉（或换成现役包名），不是去装那个不存在的包；用 `dsh --profile <name> --dump-config-schema` 可离线复核（stderr 会列出被跳过的 bundle）
  - 装完校验: `Get-Content C:\Users\imeep\Documents\cursour\deepseek\.dsh\profiles\web\package.json | Select-String 'bundles' -Context 0,5`（列表须含所装组合包）；`fsutil hardlink list <…>\profiles\web\node_modules\@deepseek-ai\dsh-client-modules\lib\client.js`（不得出现 `\.dsh\profiles\desktop` 路径）
  - 插件要作为 profile 层加载，`package.json` 必须声明 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }`（patch 是 loader 行数组，见 plugins\auth\cordis.patch.yml）；缺此声明 = 只装成普通依赖，宿主不加载。成员插件禁止自带 bundle：只作为普通依赖随组合包（如 `app-host-bundle`）安装，由组合包统一插入配置行
  - e2e 自动化（同样只用源码，不装任何节点）: `pnpm --dir deepseek\deepseek-harness test:e2e`（即 `vitest run --config vitest.e2e.config.ts`，真实 API、无凭据自跳过）；要起真实 Loader 组合用测试基建 `packages\test-support\loader-smoke`（源码零构建执行、隔离临时目录、自动清理）；确需隔离 home 时，用**同一份源码 + 脚本创建的临时 `DSH_HOME` 目录**（测完删除），绝不 tarball 装节点、绝不 `dsh plugin add` 到临时节点
  - 真机验证清单（原 `@veren/app-host-verify` 探针已删，自动化部分收编进 `plugins\app-host\tests\assembly.spec.ts`；以下各项**只能在真实宿主里人肉验**，照抄执行）：
    1. 服务解析：装好组合包启动后，在宿主日志确认 `apps`/`pageRegistry`/`taskCenter` 三个服务都激活（无 inject 等待告警）；看什么——启动日志无 "waiting for inject" 行；通过标准——web 插件页三服务 enabled。
    2. `agent/created` 真实载荷形状：**它是运行时 serial 事件，不落会话日志**——别去会话日志里找（那个前提已被第三轮真机验证证伪）。观测方式：写一个一次性探针插件（或在临时诊断插件里）`ctx.on('agent/created', ...)` 监听并把载荷 JSON 写进文件（如 `deepseek\.dsh\storages\` 下的诊断目录），新建一个会话并随便发一句话后读该文件；看什么——载荷含 `agent`/`source` 键且 `agent.session.id` 与会话一致（真实签名见 `packages/core/agent/src/runtime-types.ts`）；通过标准——键齐全、id 对得上。
    3. 真实会话创建：浏览器打开 `/apps/task-workbench/task/1` 与 `/list`；看什么——`app-pages` 存储域里出现两条 live 实例行、sessionId 互不相同；通过标准——两行 state=live 且分别属于两个会话。
    4. 工具作用域互斥：两个会话各自问 agent"你有哪些工具"；看什么——list 页会话只见 `task_workbench__take_task` 系、detail 页会话只见 `abandon_task`/`complete_task`/`split_task`/`take_page_task` 系（2026-10-21 起 detail 增页面作用域接取 `take_page_task`：无参数，接的就是本页 params.taskId 那条；带参 `take_task` 仍在 list 页），交叉不可见；通过标准——同名工具集合不跨会话出现。
    5. 重开同 URL 总是新建（§9.1 反转）：同一 URL 再开一次；看什么——新建会话、旧会话标废弃（工具摘除、索引指向新会话）；通过标准——`app-pages` 里该 URL 的 live 行 sessionId 变为新会话，旧 sessionId 行 state=deprecated（自动化已有，真机复核持久化跨重启）。
    6. 任务通知落真实日志：`taskCenter.send` 一条 target 指向 detail 页的任务，再带 taskId 打开该页；看什么——真实会话日志里出现 `TASK <id>` 块与 `[task-center] <标题>` 收件箱文本；通过标准——两条都进日志且任务翻 delivered（真实 followup + 投递泵跑在真宿主上的判据）。
    7. 能力地图进 PAGE 块（§3.10.2 一等数据，2026-10-21 加）：打开 `/apps/task-workbench/list` 会话，先看日志里 PAGE 块有 `map:（能力地图…` 头行与 `- /apps/task-workbench/task/:taskId → …` 逐条行，再问该会话 agent"要处理某条任务应打开哪个 URL，你是从哪里知道的"；看什么——回答含详情页 URL，且**来源自述为"本页 PAGE 块的 map"**，而不是"根据任务记录的 target.url 推断"（本轮真机抓到的假 PASS 正是后者）；通过标准——模板与用途能被模型引用作答，会话挂载的工具含 `task_workbench__*` 而模型不再依赖推断。顺带复核：person-agent `/apps/person-agent/overview` 会话挂有 `person_agent__workspace_session_list`（此前一个工具都没挂，承诺落空）。
  - 多环境体系（2026-10-25 起）：本节定义的是**测试环境**；**预发布环境**在 `deepseek\.dsh-staging`（3100，registry 精确 pin，发布演练与验收签发的舞台，用 `node scripts/env-init.mjs` 创建）；**正式环境**=桌面应用 `~/.dsh`（只许读、禁止任何写，升级只走用户的市场操作）。职责边界、晋升流水线与搭建方法见 `docs/environments.cn.md`——新环境一律用该脚本初始化，违反三隔离铁律（独立 home / 独立 store / 凭据只出不进）的搭建一律不合法。

## cms 服务端项目（部分插件的服务端实现）
- 源码位置: `D:\cms`（独立 git 仓库，不在本工作区内）——单二进制 Go 服务（chi + SQLite WAL + sqlc）。该仓库有自己的 AGENTS.md 与 README.md，进入开发前先读它们
- 定位: 本工作区部分插件的服务端实现。插件侧对接入口是 `plugins\cms-bridge`（长连 WebSocket 命令通道 + 事件上报）；IM 云端控制面/多设备中枢在 `D:\cms\internal\imhub`。生产部署在 veren.top（/opt/cms，应用绑 18081），部署链见该仓库 `deploy\` 目录
- 何时需要它: 排查插件的云端行为（鉴权/命令下发/事件上报/内容路由/协议网关等）或需要服务端配置时，去 `D:\cms` 看源码与配置；不要在本工作区里猜服务端逻辑

## 注意
- 跨包共享用 import type，行为走注入的 Cordis 服务，UI 走 slots
- 跨平台最佳实践示例
```ts
0. plugins\device-id 其他插件依赖这个 不依赖具体平台 
1. plugins\device-id-win win平台按装
2. plugins\device-id-mac mac平台安装
3. plugins\device-id-linux Linux平台安装使用
```

- 系统服务正确写法，类型安全
```ts
import type { } from '@deepseek-ai/dsh-tools';
// ctx.tools
```

- 特别注意：优先使用完整的类型面，不要创建别名，别名层只会增加漂移风险。具体三条：
  - 禁止 `any` / `unknown` / `Record` 形式的类型逃逸（DSH 官方类型自带的照用，不为"干净"去改 DSH 的类型面）
  - 类型能复用就复用：declaration merging 暴露的服务面（`ctx.apps` / `ctx.taskCenter` …）直接用，禁止 `ctx.get('x') as {…}` 把服务面重新手写一遍
  - 禁止同一类型多处声明（影子副本）：跨包用 `import type` 引真正那份；依赖不够就补 `workspace:^`（peer+dev），不是再抄一份
- 特别注意：禁止任何修改~/.dsh 目录下的任何文件，所有的插件不能安装到~/.dsh目录切记，特别是执行 dsh plugin 命令时，一定要确保 DSH_HOME 对不对，一旦搞错，会彻底崩溃，因为你在dsh desktop下工作，崩溃等于自杀



## 终止条件
一个插件开发完成的最终条件是：这框架能交付给别人用，通过应用市场，且所有功能均符合预期

## 派会话时
- tokenav/deepseek-v4.1-flash-1017 这个是日卡，不限量，如果可用的话优先使用
- opencode-go/deepseek-v4.1-flash 这个是 opencode go v2 10美刀的套餐，性价比和速度都不错，次之
- zai-coding-cn/glm-5.3-flash glm 包月套餐，性价比不错，速度略慢，代码质量比较高
- zq4i/deepseek-v4.1-flash 价格是官方的1折，速度不错，效果不如1017