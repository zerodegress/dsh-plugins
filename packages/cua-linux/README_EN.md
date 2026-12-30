# @zerodegress/dsh-cua-linux

[中文](README.md) | English

Linux Computer Use for DeepSeek Harness (DSH), aligned with the official `@deepseek-ai/dsh-cua-macos` provider and backed by the [computer-use-linux](https://github.com/agent-sh/computer-use-linux) runtime. It supplies the host Computer use service's Linux backend with per-application consent, accessibility observations, screenshots, and desktop input.

Requires DSH `0.4.0-rc.1` or a newer compatible version on Linux with a desktop session.

## Requirements

- Linux with [computer-use-linux](https://github.com/agent-sh/computer-use-linux) installed and its executable on `PATH`, or set `DSH_COMPUTER_USE_LINUX_BIN` or the `cua-linux` row's `helperPath` to its absolute path. Download a binary from the [releases page](https://github.com/agent-sh/computer-use-linux/releases) or run `npm install -g @avifen/computer-use-linux`.
- A desktop that the installed `computer-use-linux` supports for the operations you need. Window screenshots and coordinate input need compositor window geometry; without it, `computer-use-linux` returns an error instead of guessing coordinates.

## Installation

- **Via plugin index**: Add this repository to DSH plugin index sources and install `@zerodegress/dsh-cua-linux` from **Discover**.
- **From a local directory**: Choose `packages/cua-linux` in **Plugins → Add plugin**, or run `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/cua-linux`.

## Usage

Starting with DSH 0.4.1-alpha.1, the Computer use tool, instructions, and skill visible to a model come from the `@deepseek-ai/dsh-tool-cua` row in the active Agent preset: the built-in Agent Mode (`ptc`) preset exposes `cua` for use through `tools.cua` inside `run_code`, the Legacy (`standard`) preset exposes `cua_run_code`, and the Chat and Minimal presets do not offer Computer use by default. A custom preset needs the following row in `config.plugins` (choose `exposedTool` to match how it calls the tool):

```yaml
- id: tool-cua
  name: '@deepseek-ai/dsh-tool-cua'
  config:
    exposedTool: cua
```

The `cua-linux` row accepts the shared CUA options, including `helperPath`, `blockSystemInput`, `requireSystemInputApproval`, `maxElements`, `maxDepth`, and the operation timeouts.

## Limitations

`mouseMove`, `toggleMouse`, `paste`, `selectText`, and `sendKeyEvent` are not exposed. Click modifiers and `holdMs` are unsupported, drags are left-button only and need a compositor that reports window position, accessibility actions take no arguments, and window screenshots may raise the target window. The shared Computer Use permission page is not mounted, so manage the system-input policy with the row's configuration. Currently unsupported compositor geometry is reported as a tool error.
