# @zerodegress/dsh-fix-bwrap-tmp-runtime

[中文](README.md) | English

Fixes `/tmp` runtime paths becoming invisible inside DeepSeek Harness (DSH) Linux Bubblewrap (`bwrap`) `workspace-write` sandboxes: after the sandbox mounts a tmpfs over `/tmp`, the Node runtime under `/tmp` (an AppImage mount such as `/tmp/.mount_XXXX`, or `dirname(process.execPath)` for non-mount layouts) is re-exposed read-only at the same path so the sandbox can still run its own `node`. The plugin is active on Linux only and leaves `read-only`, `danger-full-access`, and Landlock backends unchanged.

> **Deprecated (DSH 0.4.0-rc.1 only)**: starting with DSH 0.4.1-alpha.1, the built-in `@deepseek-ai/dsh-util-bwrap` already applies the same read-only rebind for `/tmp`-hosted runtimes, so this plugin is no longer needed; its `engines.dsh` is limited to `^0.4.0-rc.1 <0.4.1-alpha.1`. Uninstall it when using DSH 0.4.1-alpha.1 or newer.

## Install

Install and enable `@zerodegress/dsh-fix-bwrap-tmp-runtime` in DSH; no additional configuration is required. If your runtime path is not discovered from `process.execPath` or `APPDIR`, add it to the plugin configuration.

## Configuration

| Field | Default | Description |
|---|---|---|
| `extraRoBinds` | `[]` | Extra paths bound read-only as `--ro-bind <path> <path>` immediately after `--tmpfs /tmp` |

### Example

```yaml
- id: fix-bwrap-tmp-runtime
  config:
    extraRoBinds:
      - /tmp/custom-runtime
```
