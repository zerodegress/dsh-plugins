# @zerodegress/dsh-fix-linux-open-in-app

中文 | [English](README_EN.md)

修复 Linux 上 `open-in-app` 主按钮打开文件时可能忽略列表默认应用的问题。在非 WSL 的 Linux 主机上，插件会接管未指定应用的默认打开请求，按宿主同样的文件系统映射校验路径后执行无 shell 的 `gio open <path>`；失败时回退到宿主原有的 `xdg-open` 处理。显式选择应用、揭示文件、非 Linux 和 WSL 请求保持不变。

## 使用

通过 DSH 插件管理器添加本包目录或启用市场条目即可，无需配置。卸载或重载插件后会恢复宿主默认行为。
