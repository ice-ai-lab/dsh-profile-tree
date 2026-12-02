# 验证记录与升级说明

本文档记录 `@deepseek-ai/dsh-profile-tree` 的本地验证命令与升级注意事项。README（[英文](README.md) / [中文](README.zh.md)）是面向用户的包契约；本文件是开发与验证过程记录。

## 一、本地验证命令记录

> 仓库要求 Node `^24.22.3 || >=26.13.1`（`pnpm install` 前确认）。当前会话的文件沙箱只允许写入
> `~/project/DeepseekHarness/plugins`，无法在仓库目录内执行构建/测试命令，以下命令需在授予仓库
> 写权限的终端中运行。

### 1. 构建

```sh
cd /Users/gatesma/project/harness/deepseek-harness
pnpm install                # 注册新 workspace 包
pnpm run build:artifacts    # tsc 产出 lib/types，tsdown 打包运行时与 Web bundle
```

新增包后须同步的仓库聚合登记（本包为待落地的 experimental 目录，下列登记需随包一起提交）：

- `tsconfig.host.json`：`references` 增加 `{ "path": "./packages/experimental/dsh-profile-tree/tsconfig.host.json" }`
- `tsconfig.client.json`：`references` 增加 `{ "path": "./packages/experimental/dsh-profile-tree/tsconfig.client.json" }`
- `scripts/experimental-package-policy.ts`：`EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS`
  增加 `'packages/experimental/dsh-profile-tree': '@deepseek-ai/dsh-profile-tree'`
- `packages/experimental/README.md`：包表增加一行（包名 / 角色 / ctx key = `ctx.profileTree`）
- 生成物重跑：`pnpm run gen-tsconfig-paths`（包名别名）、`pnpm run gen-config-catalog`
  与 `pnpm run gen-plugin-packages`（插件清单）、`pnpm run gen-client-catalog`（slot 目录）

### 2. 针对性测试（docs/testing.md 分层）

```sh
# 纯函数转换测试（group 嵌套 / disabled 三态 / fiber 未激活 / 静态组合 / 提供方解析）
pnpm exec vitest run packages/experimental/dsh-profile-tree/tests/snapshot.spec.ts

# 客户端注册与 HMR 安全（dispose 后 tab、slot、字典全部移除）
pnpm exec vitest run packages/experimental/dsh-profile-tree/tests/tab.client.spec.tsx

# 覆盖率门（CI gate；包内 src 需 100%）
pnpm run test:coverage

# 文档门
pnpm run doc-sync
```

### 3. 静态门

```sh
pnpm run constraints                 # 包清单 / files / 版本一致性
pnpm run verify-package-meta         # locale 元数据 + icon.svg 结构
pnpm run verify-client-packages      # dsh.client 声明 / 模块图
pnpm run verify-client-ui-i18n       # UI 文案全部走 locale 字典
pnpm run verify-translation-pairing --write packages/experimental/dsh-profile-tree/README.md
pnpm run lint && pnpm run typecheck
pnpm run build && pnpm run hygiene
```

### 4. 桌面端手动验证（`pnpm run dev:desktop`）

1. 在 desktop profile 安装：`dsh plugin --profile desktop add /Users/gatesma/project/harness/deepseek-harness/packages/experimental/dsh-profile-tree`，或直接用 `--patch <repo>/packages/experimental/dsh-profile-tree/cordis.patch.yml` 叠加启动。
2. 打开右侧边栏 → 新建页签菜单 → **Profile tree / Profile 插件树**。
3. 确认：当前 profile 标记「实时」，其余 profile 标记「静态」；点击 profile 名展开树。
4. 树节点核对：运行状态圆点（活跃绿 / 失败红 / 禁用灰）、`provides` 服务徽标（绿）、
   `waits for <service>` 徽标（hover 显示满足方条目 id 或「未解析」）。
5. 点击节点查看详情：config 字段预览、`!!js` 值带「动态求值」标记、inject 列表、失败条目的 fiber 错误。
6. 过滤器切换（全部 / 仅活跃 / 仅禁用 / 仅失败）与「刷新」按钮。
7. HMR 安全：在 profile 的 `cordis.patch.yml` 中移除本插件行并触发热更，确认页签消失、
   无控制台残留注册报错。

## 二、升级说明（新服务接口）

本次交付新增了一个对外可见的接口面，按仓库规约记录如下：

1. **新 Cordis 服务 `ctx.profileTree`**（Host 侧，`@deepseek-ai/dsh-profile-tree` 包根导出
   `ProfileTreeService`）。只读方法：
   - `catalog(): ProfileTreeCatalog` —— 全部可读 profile 的快照目录；
   - `snapshot(name): ProfileTreeSnapshot` —— 单个 profile 的快照（当前 profile 走实时数据）。
   服务仅声明为已挂载接口，不改写任何既有服务；不构成破坏性变更，无需迁移。
2. **新 RPC 通道 `/profile-tree`**（经 `connection.rpc.handle` 注册，owner 权限）。方法
   `catalog` / `snapshot`，请求与响应均由 `src/shared/protocol.ts` 的 Zod schema 校验。
   自定义组合若替换了整个 `client-connection` 行为面，需要确认自定义通道注册仍生效。
3. **线上 schema 版本**：`schemaVersion: 1`。字段语义变化时必须同时升级 Host 采集器、
   Client 校验器与本说明，Client 对版本不匹配的响应应拒绝渲染而非猜测。
4. 快照为只读诊断数据：不进入会话日志、不影响模型请求（README「模型体验」一节已声明），
   因此不触发持久化类型变更或 SDK 投影同步义务。

若未来把本包从 `packages/experimental/` 晋级为产品组，按 `packages/experimental/AGENTS.md`
执行：保留 npm 名 `@deepseek-ai/dsh-profile-tree`，从
`EXPERIMENTAL_PACKAGE_NAME_EXCEPTIONS` 移除目录映射，并原子更新所有引用。
