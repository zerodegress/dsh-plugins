# @zerodegress/dsh-sectary

中文 | [English](README_EN.md)

DeepSeek Harness（DSH）的持久私人秘书 Agent。它在左侧栏提供独占的 Sectary 页面，可对话、派发并监督普通 DSH 会话执行任务、管理定时任务、编辑 SOUL.md，并通过独立 API 供外部调用。

需要 DSH `0.4.0-rc.1` 或更新的兼容版本，以及 Web GUI（Web 或 Desktop 的 Web 界面）。DSH Host 不在运行时，Sectary 的对话与定时任务也不会运行。

## 安装

- **从插件源安装**：将本仓库添加为 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-sectary`。
- **安装本地目录**：在 **Plugins → Add plugin** 选择 `packages/sectary`，或运行 `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/sectary`。

## 用法

打开左侧栏的 **Sectary** 图标进入独立页面。初始化和数据保存在 DSH home 中，内部会话不会出现在普通会话列表。

- **对话**：直接在 Sectary 页面输入消息；任务创建后会出现在普通 DSH 会话中，可打开、续发、取消并在原生界面处理人工审批。
- **SOUL**：默认位于 `$DSH_HOME/config/sectary/SOUL.md`，可在页面、API 或直接编辑文件中修改，下一次请求生效。
- **模型**：在 Sectary 页面的「模型」页签选择提供方、模型和推理强度（或跟随提供方默认）。设置只作用于 Sectary 的内部会话，不修改工作区默认模型，并在下一次模型请求时生效。
- **API**：在 Sectary 页面的 API 页签创建令牌；使用 `Authorization: Bearer <token>` 调用 `/sectary/api/v1`。令牌明文只显示一次。

## 限制

Sectary 不是系统守护进程，DSH Host 关闭后不会执行任务；定时任务的重启与补投语义沿用 DSH Schedule。外部 API 与 DSH Web 共用监听器，跨机访问需配置 DSH 的 TLS 与 `trustedHosts`。
