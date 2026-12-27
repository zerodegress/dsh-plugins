# @zerodegress/dsh-sectary

中文 | [English](README_EN.md)

DeepSeek Harness（DSH）的持久私人秘书 Agent。它在左侧栏提供唯一的 Sectary 对话入口，用来派发、监督并汇报普通 DSH 会话完成工作、安排定时工作，并通过独立 API 供外部调用。Sectary 自身只负责调度，不执行终端、文件或网络操作。

需要 DSH `0.4.0-rc.1` 或更新的兼容版本，以及 Web GUI（Web 或 Desktop 的 Web 界面）。DSH Host 不在运行时，Sectary 的对话与定时任务也不会运行。

## 安装

- **从插件源安装**：将本仓库添加为 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-sectary`。
- **安装本地目录**：在 **Plugins → Add plugin** 选择 `packages/sectary`，或运行 `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/sectary`。

## 用法

打开左侧栏的 **Sectary** 图标进入对话。初始化和数据保存在 DSH home 中，内部会话不会出现在普通会话列表。

- **对话**：发送消息安排工作；任务进度、结果、工作会话的确认和定时安排都呈现在这段对话中，确认可直接在卡片内回答。点击「在 DSH 中打开」可用 DSH 原生对话界面查看同一段历史。
- **模型与 API**：打开 DSH 设置，在左侧选择 **Sectary**。模型设置只作用于 Sectary 的内部会话，不修改工作区默认模型，并在下一次模型请求时生效。API 令牌明文只显示一次，使用 `Authorization: Bearer <token>` 调用 `/sectary/api/v1`。
- **SOUL**：默认位于 `$DSH_HOME/config/sectary/SOUL.md`，可直接编辑文件，下一次请求生效。SOUL 定制秘书的风格，不改变只调度 DSH 会话的固定边界。

## 限制

Sectary 不是系统守护进程，DSH Host 关闭后不会执行任务；定时任务的重启与补投语义沿用 DSH Schedule。外部 API 与 DSH Web 共用监听器，跨机访问需配置 DSH 的 TLS 与 `trustedHosts`。
