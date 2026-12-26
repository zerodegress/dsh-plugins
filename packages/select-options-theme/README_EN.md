# @zerodegress/dsh-select-options-theme

[中文](README.md) | English

Native `<select>` option popup color fix for the DeepSeek Harness (DSH) Web GUI. It applies theme background and text colors to option rows, including disabled items, without changing closed select fields. Requires DSH `0.4.0-alpha.1` or a newer compatible version.

## Installation

- **Via plugin index**: Add this repository to DSH plugin index sources and install `@zerodegress/dsh-select-options-theme` from **Discover**.
- **From a local directory**: Choose `packages/select-options-theme` in **Plugins → Add plugin**, or run `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/select-options-theme`.

## Limitations

The native Chromium popup's thin border and blue hover highlight remain system-controlled; CSS for `option:hover` or `option:checked` cannot override them. Fully matching the DSH theme requires a custom dropdown component or Electron with Chromium M157+.
