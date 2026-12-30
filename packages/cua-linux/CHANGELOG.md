# Changelog

All notable changes to this project are documented in this file.

## [0.1.1] - 2026-12-30

### Changed

- Adds support for DSH 0.4.1-alpha.1, including Agent presets that enable Computer use through `@deepseek-ai/dsh-tool-cua`, while keeping compatibility with DSH 0.4.0-rc.1.

## [0.1.0] - 2026-12-14

### Added

- Linux Computer Use provider for DeepSeek Harness, backed by the `computer-use-linux` runtime.
- Shared `cua` and `cua_run_code` tools with application consent, accessibility observations, screenshots, window and element operations, and keyboard and pointer input.
- XDG desktop-entry discovery and application launching.

### Changed

- Renamed the package to `@zerodegress/dsh-cua-linux`.
