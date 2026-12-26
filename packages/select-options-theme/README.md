# @zerodegress/dsh-select-options-theme

中文 | [English](README_EN.md)

DeepSeek Harness（DSH）Web GUI 的原生 `<select>` 弹层选项配色修复插件。它为选项行应用主题背景与文字色，并处理禁用项，不修改闭合下拉框本身的背景。需要 DSH `0.4.0-alpha.1` 或更新的兼容版本。

## 安装

- **从插件源安装**：将本仓库添加为 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-select-options-theme`。
- **安装本地目录**：在 **Plugins → Add plugin** 选择 `packages/select-options-theme`，或运行 `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/select-options-theme`。

## 限制

Chromium 原生弹层的细边框和悬停蓝色高亮仍由系统决定，`option:hover` 或 `option:checked` 的 CSS 无法覆盖。需要完全贴合 DSH 主题时只能改为自定义下拉组件，或等待 Electron 升级到 Chromium M157+。
