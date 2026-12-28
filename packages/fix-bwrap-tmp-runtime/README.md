# @zerodegress/dsh-fix-bwrap-tmp-runtime

中文 | [English](README_EN.md)

为 DeepSeek Harness（DSH）的 Linux Bubblewrap（`bwrap`）`workspace-write` 沙盒修复 `/tmp` 运行时路径不可见的问题：在沙盒创建 `/tmp` tmpfs 后，把位于 `/tmp` 下的 Node 运行时（如 AppImage 的 `/tmp/.mount_XXXX` 挂载，或非挂载场景的 `dirname(process.execPath)`）以只读方式重新绑定回同一路径，使沙盒内仍可执行自身 `node`。插件仅在 Linux 生效，不改变 `read-only`、`danger-full-access` 或 Landlock 等后端。

## 安装

在 DSH 中安装并启用本插件（`@zerodegress/dsh-fix-bwrap-tmp-runtime`）即可，无需额外配置。若运行时路径不在 `process.execPath` 或 `APPDIR` 的自动识别范围内，可在插件配置中补充只读路径。

## 配置

| 字段 | 默认值 | 说明 |
|---|---|---|
| `extraRoBinds` | `[]` | 额外以只读 `--ro-bind <path> <path>` 插入到 `--tmpfs /tmp` 之后的路径列表 |

### 配置示例

```yaml
- id: fix-bwrap-tmp-runtime
  config:
    extraRoBinds:
      - /tmp/custom-runtime
```
