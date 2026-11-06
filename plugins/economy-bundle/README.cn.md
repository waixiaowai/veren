# @veren/economy-bundle

仅配置的 DSH profile 组合包：一步装好并组合智能体经济——共享 ORM 连接、宿主服务（`@veren/economy`）、
经济应用页面（`@veren/economy-app`）与 Web 面板（`@veren/economy-ui`）。

适用场景：一个 profile 应通过一次安装得到整套经济——账本、托管、任务、结算、市场、权利、生产、政策、
用户预算、讨论、进化与连接器，外加十个应用页面与浏览器面板。不适用场景：只想要宿主服务，或愿意在
profile patch 里手工组合这些行。

## patch 插入的行

`cordis.patch.yml`，按依赖顺序：

| 行 id | 包 | 为什么是这个顺序 |
| --- | --- | --- |
| `veren-orm` | `@veren/orm/cordis` | 打开 `economy.sqlite`；经济服务唯一的硬注入就是 `verenOrm`，连接自己注册所需方言 |
| `economy` | `@veren/economy` | 宿主服务；宿主有 Web 服务器时挂 `/economy/api/*` |
| `economy-app` | `@veren/economy-app` | 十个页面与 28 个页面作用域工具；硬注入 `apps` 与 `economy` |
| `economy-ui` | `@veren/economy-ui` | 浏览器面板；读取 HTTP 面 |

应用框架行（`app-registry`、`page-registry`、`task-center`、`app-host`、`app-host-ui`）**不**在这里插入。
本组合包依赖 `@veren/app-host-bundle`，由它独占这些行，因此无论同装多少应用组合包都不会双插。

## 一个 profile 一个数据库

行 id `veren-orm` 与所有要打开数据库的组合包共用。一个 profile 只有一个 DataSource，因此同 id 的第二行是替换而不是
新增连接——两套表最终都活在存活那行点名的数据库文件里。不要让两个各自期待独立数据库的组合包同装。

## 安装

```bash
# 在稳定测试节点（源码检出，绝不 ~/.dsh）
$env:DSH_HOME='C:\Users\imeep\Documents\cursour\deepseek\.dsh'
pnpm --dir deepseek\deepseek-harness dsh plugin --profile web add <本包路径>
```

组合包没有运行时代码，不需要 `dist`/`lib`。成员包是普通依赖、自身不声明 bundle，因此插件管理器把整套作为一个
入口启停。

## 测试

```bash
pnpm --filter @veren/economy-bundle test
```

用例钉住 `dsh.bundle.patch` 声明、被发布的 patch 文件、行顺序、ORM 行的数据库以及框架行归属规则。

## 相关

- `@veren/economy` —— 宿主服务与 HTTP 面。
- `@veren/economy-app` —— 页面与页面作用域工具。
- `@veren/economy-ui` —— 浏览器面板。
- `docs/economy/` —— 设计与验收证据。
