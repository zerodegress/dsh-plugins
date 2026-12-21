# dsh-plugins

[DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) 个人插件仓库，采用 `pnpm workspace` monorepo 结构，根部提供符合 Format 1 规范的 `index.json`，支持**直接以 Git 仓库作为插件源**（无需发布到 npm）。

## 在 DSH 中添加本仓库为插件源

1. 打开 DSH **Plugins**，在实验性插件中开启 **Custom plugin indexes**。
2. 切换到 **Discover → Index sources**，添加以下任意地址：
   - Git 源：`git+https://github.com/zerodegress/dsh-plugins.git`
   - HTTPS Raw 源：`https://raw.githubusercontent.com/zerodegress/dsh-plugins/main/index.json`

## 插件列表

| 包名 | 说明 | 目录 |
|---|---|---|
| `@zerodegress/dsh-voice-input-custom` | 为 DSH 实验性语音输入添加自定义 OpenAI 兼容 ASR 服务（`/v1/audio/transcriptions`） | [`packages/voice-input-custom`](packages/voice-input-custom) |

## 目录结构

```text
dsh-plugins/
├── index.json                  # DSH Format 1 插件市场索引（由 scripts/build-index.mjs 生成）
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── packages/
│   └── voice-input-custom/     # @zerodegress/dsh-voice-input-custom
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
