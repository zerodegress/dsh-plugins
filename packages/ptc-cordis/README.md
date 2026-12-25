# @zerodegress/dsh-ptc-cordis

中文 | [English](README_EN.md)

为 DeepSeek Harness（DSH）新增 **PTC 创造模式**（`ptc-cordis`）Agent 预设。它以内置 PTC 预设的插件清单为基础，加入创造模式（Creator mode）的 `tool-cordis` 运行时检查工具、定制 DSH 的人格提示、技能排除和插件市场工具。

## 安装

- **从插件源安装**：将本仓库添加到 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-ptc-cordis`。
- **安装本地目录**：在 **Plugins** > **Add plugin** 选择 `packages/ptc-cordis`。

需要 DSH `0.4.0-alpha.1` 或更新版本，本预设跟随该版本的内置 PTC 与创造模式定义。

## 使用

安装后新建会话，在预设选择器中选择 **PTC 创造模式**。它保留 PTC 的 `run_code` 程序化工具调用、Office 文档工具和 `dsh-doc` 技能，并可通过 `cordis_inspect` 检查 DSH 运行时 API。
