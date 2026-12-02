# dsh-profile-tree

[English](#english) · [中文说明](#中文说明)

<a id="english"></a>
**A community plugin for DeepSeek Harness (independent, not affiliated with or endorsed by DeepSeek or the official Harness project) that visualizes every local profile's plugin tree in the right sidebar.** The profile serving the current session shows its real Loader entries with live fiber states; every other profile shows the tree its manifest and patch layers compose, statically. Read-only: it never evaluates a `!!js` expression and never writes a profile file.

## English

### Features

- **Sidebar panel + main page** — a left-sidebar entry (right beside dsh-context's *Context insight*) opens the **Profile plugin trees** page in the main column: every local profile rendered at once as visualized trees — indented node ladders with SVG connector links between parents and children, state dots, module names, provides badges, and dependency edges.
- **Right-sidebar tab** — the original compact view: one tab listing every readable profile directory under the Harness home; the serving profile is marked *Live*, the others *Static*.
- **Tree nodes** — one node per composed entry with id, module, package version, runtime state (active / pending / failed / disabled / not running / unknown), provided services, `inject` badges, and *waits for* edges that name the satisfying entry when the runtime knows it.
- **Filters** — all / active only / disabled only / failed only; an ancestor whose descendant matches stays visible.
- **Entry details** — config field previews with a *dynamically evaluated* tag on `!!js` values, the inject declaration, provides, and the first fiber error of a failed entry.
- **Refresh** — re-reads every profile from current on-disk files.

### Install

**From GitHub (recommended):** the git install runs the package's `prepare` script (`tsdown`) to build `lib/` on your machine, so approve the build once when pnpm asks, or pre-allow it in the profile's `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  dsh-profile-tree: true
```

Then:

```sh
dsh plugin --profile <name> add github:ice-ai-lab/dsh-profile-tree#<commit-sha>
```

Pin a commit SHA so later pushes cannot change what you installed. Alternatively, without pinning:

```sh
dsh plugin --profile <name> add github:ice-ai-lab/dsh-profile-tree
```

**From a local checkout (development):**

```sh
dsh plugin --profile <name> add /path/to/dsh-profile-tree
```

Then start `dsh web` (or the Desktop app) and find the **Profile tree** entry in the left sidebar (beside *Context insight*), or open the right Sidebar's new-tab menu → **Profile tree**. Works on Web and Desktop; requires DSH `>=0.2.2-rc.5`.

### Configuration

| Field | Default | Meaning |
|---|---|---|
| `maxProfiles` | `64` | Maximum snapshots one `catalog` response carries; the tail is reported through `skipped`. |

Set it in the profile's `cordis.patch.yml` row `profile-tree` (a patch replaces the row's whole `config`, so restate every key you own).

### How it works

Two collectors produce one wire shape. The live collector walks the running Loader (`EntryTree` / `EntryGroup` / `Entry`) and each entry's fiber to read state, error, provisions, and inject; a second pass collects the service → providing-entry map so dependency edges can name their provider. The static composer reuses `composeEntries` / `applyEntryPatches` over the already-parsed layers of each other profile, so the tree matches what a boot of that profile would mount, minus every runtime fact. `!!js` nodes survive as markers, never as evaluated values.

The Host exposes `ctx.profileTree` (`catalog()` / `snapshot(name)`) and answers the authenticated `/profile-tree` RPC channel; the Client validates every response against a shared Zod schema before rendering. The browser half registers two views over the same catalog: a left-sidebar panel entry (`sidebar.panellist`, order 21 — directly beside dsh-context's entry) whose `main`-slot page draws each profile as a visualized tree (pure layout geometry in `tree-geometry.ts`, SVG bezier connectors, state dots), plus the original right-sidebar tab.

### Known limitations

- Static views cannot know which fiber provides a service or what a `!!js` expression evaluates to; dependency edges read *unresolved* and dynamic values are tagged, never guessed.
- The page shows the state at load or refresh time; HMR changes appear on the next Refresh, not live.
- The static view composes the profile's selected bundles and its own patch file; `--patch` overlay layers of another profile's last launch are not replayed.
- UI copy ships in English and Simplified Chinese; other UI languages fall back to English.

### Development

```sh
pnpm install
pnpm run build      # emits lib/index.js (Host ESM) + lib/client.js (browser bundle)
pnpm run watch      # rebuild on change (set DSH_PROFILE_TREE_WATCH=1)
pnpm test           # vitest: snapshot (node) + sidebar tab (jsdom)
pnpm run typecheck  # tsc --noEmit over host and client projects
```

`lib/` is not tracked in git; installs build it through the `prepare` script (`tsdown`) at `pnpm install` time.

## License

MIT — see [LICENSE](LICENSE).

-----

<a id="中文说明"></a>
## 中文说明

**DeepSeek Harness 社区插件（独立项目，与 DeepSeek 官方及 Harness 官方项目无隶属或背书关系）：在右侧边栏可视化本机所有 profile 的插件树。** 当前会话所在的 profile 展示真实 Loader 条目与实时 fiber 状态；其余 profile 展示其清单与补丁层静态组合出的树。纯只读：从不执行 `!!js` 表达式，也不写入任何 profile 文件。

### 功能

- **Profile 插件树页面** —— 右侧边栏页签，列出 Harness home 下每个可读取的 profile 目录；当前 profile 标记 *实时*，其余标记 *静态*。
- **树节点** —— 每个组合条目一个节点：id、模块、包版本、运行状态（活跃 / 等待 / 失败 / 禁用 / 未运行 / 未知）、提供的服务、`inject` 徽标，以及运行时已知时指明满足方条目的「等待」边。
- **过滤** —— 全部 / 仅活跃 / 仅禁用 / 仅失败；后代命中时其祖先保持可见。
- **条目详情** —— 配置字段预览（`!!js` 值带「动态求值」标记）、inject 声明、提供的服务，以及失败条目的首条 fiber 错误。
- **刷新** —— 从当前磁盘文件重新读取全部 profile。

### 安装

**从 GitHub 安装（推荐）：** git 安装会在本机执行包的 `prepare` 脚本（`tsdown`）现场构建 `lib/`，pnpm 询问构建放行时允许一次，或在 profile 的 `pnpm-workspace.yaml` 中预先放行：

```yaml
allowBuilds:
  dsh-profile-tree: true
```

然后：

```sh
dsh plugin --profile <name> add github:ice-ai-lab/dsh-profile-tree#<commit-sha>
```

建议钉住 commit SHA，防止后续推送改变安装内容。也可以不钉：

```sh
dsh plugin --profile <name> add github:ice-ai-lab/dsh-profile-tree
```

**本地目录安装（开发用）：**

```sh
dsh plugin --profile <name> add /path/to/dsh-profile-tree
```

然后启动 `dsh web`（或桌面版），打开右侧边栏的新建页签菜单 → **Profile tree**。Web 与 Desktop 均可用；要求 DSH `>=0.2.2-rc.5`。

### 配置

| 字段 | 默认值 | 含义 |
|---|---|---|
| `maxProfiles` | `64` | 一次 `catalog` 响应携带的快照上限，其余通过 `skipped` 报告。 |

在 profile 的 `cordis.patch.yml` 的 `profile-tree` 行上设置（补丁会整体替换该行的 `config`，请重述该行全部键）。

### 实现概要

两个采集器产出同一种线上数据形态：实时采集器遍历运行中的 Loader（`EntryTree`/`EntryGroup`/`Entry`）与每个条目的 fiber，读取状态、错误、provisions 与 inject，并先走一遍收集「服务 → 提供方条目」映射；静态组合器在其余每个 profile 已解析的层上复用 `composeEntries` / `applyEntryPatches`，得到的树与该 profile 实际启动时挂载的内容一致，仅缺少运行时事实。`!!js` 节点以标记形式保留，绝不会被求值。

Host 侧提供 `ctx.profileTree`（`catalog()` / `snapshot(name)`）并应答经认证的 `/profile-tree` RPC 通道；Client 侧先用共享 Zod schema 校验每个响应再渲染。

### 已知限制

- 静态视图无法得知哪个 fiber 提供某服务、`!!js` 表达式求值结果是什么；依赖边显示为「未解析」，动态值仅作标记，绝不猜测。
- 页面显示加载或刷新时刻的状态；HMR 变化在下次「刷新」后出现，不是实时的。
- 静态视图组合 profile 已选择的组合包与其自身补丁文件；不会重放其他 profile 上一次启动的 `--patch` 覆盖层。
- 界面文案提供英文与简体中文；其他界面语言回退到英文。

### 开发

```sh
pnpm install
pnpm run build      # 产出 lib/index.js（Host ESM）+ lib/client.js（浏览器 bundle）
pnpm run watch      # 监听重建（设 DSH_PROFILE_TREE_WATCH=1）
pnpm test           # vitest：快照（node）+ 侧边栏页签（jsdom）
pnpm run typecheck  # host 与 client 两个 tsconfig 的 tsc --noEmit
```

`lib/` 不进 git；安装时由 `prepare` 脚本（`tsdown`）在 `pnpm install` 阶段现场构建。

## 许可

MIT — 见 [LICENSE](LICENSE)。
