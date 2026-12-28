# @zerodegress/dsh-fix-linux-open-in-app

[中文](README.md) | English

Fixes the Linux open-in-app primary button opening files in a different application than the listed default. On Linux hosts outside WSL, the plugin handles default open requests that specify no application, verifies the path through the Host filesystem mapping, and runs a shell-free `gio open <path>`; when that fails it falls back to the Host's `xdg-open` behavior. Explicit application choices, reveal requests, non-Linux platforms, and WSL remain unchanged.

## Usage

Add this package directory through Plugin Manager or enable the market entry; no configuration is required. Unloading or reloading the plugin restores the Host default behavior.
