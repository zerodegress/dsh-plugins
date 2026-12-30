# @zerodegress/dsh-ptc-cordis

中文 | [English](README_EN.md)

为 DeepSeek Harness（DSH）新增 **PTC 创造模式**（`ptc-cordis`）Agent 预设。它以内置 Agent Mode（`ptc`）预设的插件清单为基础，加入 `tool-cordis` 运行时检查工具、定制 DSH 的人格提示、技能排除和插件市场工具。

## 安装

- **从插件源安装**：将本仓库添加到 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-ptc-cordis`。
- **安装本地目录**：在 **Plugins** > **Add plugin** 选择 `packages/ptc-cordis`。

需要 DSH `0.4.1-alpha.1` 或更新版本。DSH 0.4.1-alpha.1 移除了内置创造模式，本预设保留原 PTC 创造模式定位，并跟随该版本的 PTC 工具集（含 `tool-cua` 与 `tool-cordis`）。

## 使用

安装后新建会话，在预设选择器中选择 **PTC 创造模式**。它保留 PTC/Agent Mode 的 `run_code` 程序化工具调用、`cua`、Office 文档工具和 `dsh-doc` 技能，并可通过 `cordis_inspect` 检查 DSH 运行时 API。
