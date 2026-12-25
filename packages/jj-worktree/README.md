# @zerodegress/dsh-jj-worktree

中文 | [English](README_EN.md)

DeepSeek Harness（DSH）的 Jujutsu（jj）工作树后端：复用官方的“新建工作树”界面与 `enter_worktree` / `exit_worktree` 工具，用 jj workspace 代替 Git worktree。需要 DSH `0.4.0-alpha.1` 或更高版本，以及可用的 `jj` 命令（已在 jj 0.48 验证）。

## 安装

在 DSH 的插件索引源中添加本仓库后，从 Discover 安装 `@zerodegress/dsh-jj-worktree`；或在 Plugins 中添加本地目录 `packages/jj-worktree`。

## 用法

在 jj 仓库中打开会话。新建会话时选择“新建工作树”，或让模型使用 `enter_worktree` / `exit_worktree` 工具。工作树位于源工作区的 `.agents/worktrees/<branch>`，`<branch>` 是 jj 本地 bookmark，也是 jj workspace 名称；新 workspace 使用 `--no-colocate` 创建。起点可以是 `refs/heads/<bookmark>`、`refs/remotes/<remote>/<branch>`（可先 fetch），也可以直接传入 revision。归档清理会删除无改动且 bookmark 仍指向该 workspace 的创建项。

## 限制

- 不能与官方 forge bundle 同时启用，否则会重复注册 `worktrees` 服务和工作树界面。
- 工作区使用 `--no-colocate`，不提供 Git worktree 互操作；仅支持本地目录。
- 复用的官方界面和工具文案仍使用 Git 术语。
- 内部 jj 命令使用 `signing.behavior=keep`，避免沙箱内签名后端不可用时无法创建工作区；之后的提交仍遵循你本地的 jj 签名配置。
