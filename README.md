# dsh-plugins

中文 | [English](README_EN.md)

[DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 个人插件仓库，采用 `pnpm workspace` monorepo 结构，根部提供符合 Format 1 规范的 `index.json`，支持**直接以 Git 仓库作为插件源**（无需发布到 npm）。

## 在 DSH 中添加本仓库为插件源

1. 打开 DSH **Plugins**，在实验性插件中开启 **Custom plugin indexes**。
2. 切换到 **Discover → Index sources**，添加以下任意地址：
   - Git 源：`git+https://github.com/zerodegress/dsh-plugins.git`
   - HTTPS Raw 源：`https://raw.githubusercontent.com/zerodegress/dsh-plugins/master/index.json`

## 插件列表

| 包名 | 说明 | 目录 |
|---|---|---|
| `@zerodegress/dsh-voice-input-custom` | 为 DSH 实验性语音输入添加自定义 OpenAI 兼容 ASR 服务（`/v1/audio/transcriptions`） | [`packages/voice-input-custom`](packages/voice-input-custom) |
| `@zerodegress/dsh-voice-output-custom` | 为 DSH 实验性朗读（Read aloud）添加自定义 OpenAI 兼容 TTS 服务（`/v1/audio/speech`） | [`packages/voice-output-custom`](packages/voice-output-custom) |
| `@zerodegress/dsh-cua-linux` | 为 DSH 添加 Linux 自动电脑操作能力（共享 `cua` / `cua_run_code` 工具，依赖 `computer-use-linux`） | [`packages/cua-linux`](packages/cua-linux) |
| `@zerodegress/dsh-fix-hmr-nested` | 修复 HMR 事务结束后继承上下文的回调被误判为嵌套事务、无法再次进入 `runExclusive` 的问题 | [`packages/fix-hmr-nested`](packages/fix-hmr-nested) |
| `@zerodegress/dsh-fix-linux-open-in-app` | 修复 Linux 上 `open-in-app` 主按钮默认打开文件时因 GIO 与 `xdg-open` 判定不一致而启动错误应用的问题 | [`packages/fix-linux-open-in-app`](packages/fix-linux-open-in-app) |
| `@zerodegress/dsh-jj-worktree` | 用 Jujutsu workspace 为 DSH 提供工作树后端，复用官方工作树界面与 `enter_worktree` / `exit_worktree` 工具 | [`packages/jj-worktree`](packages/jj-worktree) |
| `@zerodegress/dsh-ptc-cordis` | 新增「PTC 创造模式」Agent 预设，组合 PTC 程序化工具调用与创造模式的 DSH 定制工具 | [`packages/ptc-cordis`](packages/ptc-cordis) |
| `@zerodegress/dsh-select-options-theme` | 为 Web GUI 原生 `<select>` 弹层选项行应用 DSH 主题色，不改变闭合下拉框背景 | [`packages/select-options-theme`](packages/select-options-theme) |
| `@zerodegress/dsh-smart-auto-review` | 用确定性 L0 规则、防注入富上下文与独立路由 L1 审查器替代官方自动审批插件 | [`packages/smart-auto-review`](packages/smart-auto-review) |
| `@zerodegress/dsh-system-one` | 为官方自动审查插件添加专用的 System One 决策模型提供方 | [`packages/system-one`](packages/system-one) |
| `@zerodegress/dsh-fix-bwrap-tmp-runtime` | （已过时，仅用于 DSH 0.4.0-rc.1）为 Linux Bubblewrap 的 `workspace-write` 沙盒修复 `/tmp` 下 AppImage 等运行时不可见的问题 | [`packages/fix-bwrap-tmp-runtime`](packages/fix-bwrap-tmp-runtime) |

## 目录结构

```text
dsh-plugins/
├── index.json                  # DSH Format 1 插件市场索引（由 scripts/build-index.mjs 生成）
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── packages/
│   ├── voice-input-custom/     # @zerodegress/dsh-voice-input-custom
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/
│   │   ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│   │   └── test/
│   ├── voice-output-custom/    # @zerodegress/dsh-voice-output-custom
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/
│   │   ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│   │   └── test/
│   ├── cua-linux/              # @zerodegress/dsh-cua-linux
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── lib/                # 提交运行时文件，保证纯 Git 安装即可加载
│   │   └── test/
│   ├── fix-hmr-nested/         # @zerodegress/dsh-fix-hmr-nested
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/
│   │   ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│   │   └── test/
│   ├── fix-linux-open-in-app/  # @zerodegress/dsh-fix-linux-open-in-app
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/
│   │   ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│   │   └── test/
│   ├── jj-worktree/            # @zerodegress/dsh-jj-worktree
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/
│   │   ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│   │   └── test/
│   ├── ptc-cordis/             # @zerodegress/dsh-ptc-cordis（配置型预设包）
│   │   ├── package.json
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   └── test/
│   ├── select-options-theme/   # @zerodegress/dsh-select-options-theme
│   │   ├── package.json
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/client.css      # 样式源文件（内嵌到 Client bundle）
│   │   ├── lib/                # 提交运行时文件，保证纯 Git 安装即可加载
│   │   └── test/
│   ├── smart-auto-review/      # @zerodegress/dsh-smart-auto-review
│   │   ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│   │   ├── cordis.patch.yml
│   │   ├── icon.svg
│   │   ├── locale/
│   │   ├── src/
│   │   ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│   │   └── test/
│   └── system-one/             # @zerodegress/dsh-system-one
│       ├── package.json        # 含 dsh.bundle.patch 与 dsh.market 元数据
│       ├── cordis.patch.yml
│       ├── icon.svg
│       ├── locale/
│       ├── src/
│       ├── lib/                # 提交编译产物，保证纯 Git 安装无需执行 prepare
│       └── test/
└── scripts/
    ├── build-index.mjs         # 扫描 packages/* 生成根 index.json（内联 base64 SVG 图标）
    └── validate-index.mjs      # 调用 @deepseek-ai/dsh-plugin-market-index 校验 Git & HTTPS 两种索引模式
```

## 工具链与隔离测试（mise）

仓库通过 [mise.toml](mise.toml)（配合 [mise.lock](mise.lock) 锁定版本与校验和）统一管理 `node`、`pnpm` 和测试用 `npm:@deepseek-ai/dsh`，并通过 `[env]` 将 `DSH_HOME` 强制指向仓库内的 `.dsh/`（已写入 `.gitignore`），**不会污染全局 `~/.dsh`**。

```bash
mise install          # 安装锁定的 node、pnpm 与 dsh
mise run check        # build + unit test + index:check
mise run dsh:setup    # 在 .dsh/profiles/dev-voice-input 创建隔离测试 profile 并安装本地插件
mise run dsh:dump     # 查看真实 dsh 合成后的配置树
mise run dsh:test     # 在真实 dsh 中校验配置合成、JSON Schema、版本兼容性、cua-linux 模块加载及端到端转写与语音合成
mise run dsh:web      # 使用隔离 profile 启动真实 dsh Web UI 手动测试
mise run dsh:clean    # 清理仓库内 .dsh/ 测试数据
```

`scripts/dsh-test.mjs` 会主动校验 `DSH_HOME === <repo>/.dsh`，防止误操作写入全局目录。

## 常用命令

```bash
pnpm install      # 安装依赖
pnpm build        # 编译所有插件到各自 lib/
pnpm test         # 运行所有插件测试
pnpm index:gen    # 根据各插件目录最近一次提交 SHA 生成/更新 index.json
pnpm index:check  # 校验 index.json 格式、安装 spec 与构建产物
```

### 发布 / 更新插件索引的标准流程

由于本仓库使用纯 Git 安装且 `index.json` 固定到具体 commit SHA：

1. 修改插件代码、提升 `version`，执行 `pnpm build && pnpm test`。
2. **先提交插件改动**（包含更新后的 `lib/`）。
3. 再运行 `pnpm index:gen && pnpm index:check`，**单独提交 `index.json`**。
   这样 `index.json` 中每个插件的 `commit` 永远指向最近一次修改它自身目录的提交，不会产生 SHA 自引用或导致未改动插件漂移。
