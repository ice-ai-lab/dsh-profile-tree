---
description: "可选的 Web 侧栏页面，展示本机每个 profile 的插件树：运行中 profile 显示实时 fiber 状态，其余显示静态组合结果。"
kind: "package-reference"
---

# @deepseek-ai/dsh-profile-tree

[English](README.md) | 中文

## 概述

在左侧边栏（紧邻 dsh-context 的「上下文洞察」）打开 **Profile 插件树** 面板，即可在主区域一次看到本机每个 profile 的可视化插件树：缩进节点梯 + SVG 贝塞尔连线的父子层级、状态圆点、模块名、提供服务徽标与依赖等待边；当前会话所在的 profile 显示真实的 Loader 条目及 fiber 状态，其余 profile 显示其清单与补丁层静态组合出的树。原有的右侧边栏紧凑页签视图仍然保留。点击任意条目可查看其配置摘要、inject 声明、提供的服务以及 fiber 错误。页面只读：从不执行 `!!js` 表达式，也不写入任何 profile 文件。

![Profile 插件树侧栏页面](docs/preview.svg)

## 目录

- [使用此包](#use-this-package)
- [了解实现](#understand-the-implementation)
- [进一步了解](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与待办工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

### 安装到 profile

经过验证的安装路径——写入文档前先在当前 checkout 上运行：

```text
dsh plugin --profile web add @deepseek-ai/dsh-profile-tree
dsh plugin --profile web remove @deepseek-ai/dsh-profile-tree
```

包声明了 `dsh.bundle.patch`，profile reconcile 会激活其配置层：一个启动快照服务的 Host 行，以及绘制侧栏页面的浏览器行。关闭组合包会同时移除两者。

### 你能得到什么

- **Profile 插件树主面板** —— 左侧边栏面板入口（与「上下文洞察」并排）打开的主区域页面：每个本地 profile 一张卡片，全部同时展示为可视化树 —— 缩进节点梯、父子之间的 SVG 贝塞尔连线、状态圆点、模块名、提供服务徽标、依赖等待边。
- **右侧边栏页签** —— 原紧凑视图：列出每个可读取的 profile 目录，当前服务的 profile 标记为 *实时*，其余标记为 *静态*。
- **树节点** —— 每个组合条目一个节点：id、模块、包版本、运行状态（活跃 / 等待 / 失败 / 禁用 / 未运行 / 未知）、提供的服务、`inject` 徽标，以及运行时已知时指明满足方条目的「等待」边。
- **过滤** —— 全部 / 仅活跃 / 仅禁用 / 仅失败；后代命中时其祖先保持可见。
- **条目详情** —— 配置字段预览（`!!js` 值带「动态求值」标记）、inject 声明、提供的服务，以及失败条目的首条 fiber 错误。

### 配置

| 字段 | 默认值 | 含义 |
|---|---|---|
| `maxProfiles` | `64` | 一次 `catalog` 响应携带的快照上限，其余通过 `skipped` 报告。 |

生成的[配置目录](../../../docs/config-catalog.md#deepseek-aidsh-profile-tree)是所有可接受字段的详尽来源。

-----

<a id="understand-the-implementation"></a>
## 了解实现

<details>
<summary>实现细节——点击展开</summary>

两个采集器产出同一种线上数据形态。实时采集器遍历 `ctx.loader`（`EntryTree`/`EntryGroup`/`Entry`）以及每个条目的 `outerFiber`/`fiber`，读取状态、`_error`、`provisions` 与 `inject`；第二趟遍历收集「服务 → 提供方条目」映射，使依赖边能指明满足方。静态组合器在其余每个 profile 已解析的层上复用 `composeEntries` 与 `applyEntryPatches`（来自 `@deepseek-ai/dsh-app-boot` 与 `@deepseek-ai/cordis-plugin-include`），得到的树与该 profile 实际启动时挂载的内容一致，仅缺少运行时事实。`!!js` 节点以标记形式保留，绝不会被求值。

Host 侧提供 `ctx.profileTree`（`catalog()` / `snapshot(name)`）并应答经认证的 `/profile-tree` RPC 通道；Client 侧先用共享 Zod schema 校验每个响应再渲染。浏览器半边在同一份 catalog 上注册两个视图：左侧边栏面板入口（`sidebar.panellist`，order 21 —— 紧邻 dsh-context 的入口），其 `main` slot 页面把每个 profile 画成可视化树（纯几何布局在 `tree-geometry.ts`，SVG 贝塞尔连线 + 状态圆点），以及原有的右侧边栏页签。源码导览：[`src/host/live.ts`](src/host/live.ts)（实时投影）、[`src/host/static.ts`](src/host/static.ts)（静态组合）、[`src/shared/snapshot.ts`](src/shared/snapshot.ts)（线上类型）、[`src/client/Page.tsx`](src/client/Page.tsx)（主面板可视化树页面）、[`src/client/Panel.tsx`](src/client/Panel.tsx)（右侧栏页签主体）。

</details>

-----

<a id="further-exploration"></a>
## 进一步了解

- [Profile 组合](../../boot/app-boot/README.zh.md#profiles) —— 配置层的叠加方式，以及静态视图所镜像的内容。
- [Session Inspector](../session-inspector/README.zh.md) —— 面向单个会话日志的检查页，读取的是另一类数据的另一个只读页面。
- [Cordis 入门](../../../docs/cordis-primer.zh.md) —— fiber 状态与服务供给的词汇。

-----

<a id="model-experience"></a>
## 模型体验

无，因为该诊断页面只读取运行时与文件状态，不注册任何工具、提示词节或模型输入。

#### KV Cache 影响

无；该包不修改模型请求。

## 已知限制与待办工作

<a id="known-limitations-and-deferred-work"></a>

- **静态视图缺少运行时事实** —— 静态组合的树无法得知哪个 fiber 提供某服务、`!!js` 表达式求值结果是什么；依赖边显示为未解析，动态值仅作标记，绝不猜测。
- **快照而非数据流** —— 页面显示加载或刷新时刻的状态；HMR 变化在下次「刷新」后出现，不是实时的。
- **仅组合包层** —— 静态视图组合 profile 已选择的组合包与其自身补丁文件；不会重放其他 profile 上一次启动的 `--patch` 覆盖层。
- **Owner 权限的 RPC** —— 目录仅通过已认证的 Connection 到达 Client；不具备 owner 权限的 peer 会收到传输层的拒绝。
- **语言覆盖有限** —— 字典仅提供英文与简体中文；其他界面语言回退到英文。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

线上 schema 带版本号（`schemaVersion: 1`）；字段语义变化时同步升级版本号并一起修改两侧。两个采集器对其输入都是纯函数，这正是转换测试无需运行 Loader 的原因。

</details>
