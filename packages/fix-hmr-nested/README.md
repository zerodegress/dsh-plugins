# @zerodegress/dsh-fix-hmr-nested

中文 | [English](README_EN.md)

修复 DeepSeek Harness（DSH）的 HMR 事务嵌套误判。插件在运行时包装 `ctx.hmr` 的事务标记与 `runExclusive`：事务执行期间真正的嵌套调用仍会抛出 `HMR transactions cannot be nested`；事务结束后，从该事务继承上下文的 HTTP 监听器、定时器或 `AsyncLocalStorage.snapshot()` 回调再次调用 `runExclusive` 会正常排队。插件卸载时还原 `ctx.hmr` 的原始属性与方法。

## 安装

- **从插件源安装**：在插件索引源中安装 `@zerodegress/dsh-fix-hmr-nested`。
- **安装本地目录**：在 **Plugins** > **Add plugin** 选择 `packages/fix-hmr-nested`。

需要 DSH `0.4.0-rc.1` 或更新版本，并启用 HMR 服务。

## 使用

安装并启用后自动生效，无需配置。
