# @zerodegress/dsh-fix-hmr-nested

[中文](README.md) | English

Fixes DeepSeek Harness (DSH) misdetecting nested HMR transactions. At runtime the plugin wraps the transaction marker and `runExclusive` on `ctx.hmr`: real nested calls made while a transaction is running still throw `HMR transactions cannot be nested`; after a transaction ends, HTTP listeners, timers, and `AsyncLocalStorage.snapshot()` callbacks inheriting its context can call `runExclusive` again and queue normally. Disposing the plugin restores the original `ctx.hmr` properties and methods.

## Installation

- **Via plugin index**: Install `@zerodegress/dsh-fix-hmr-nested` from a plugin index source.
- **From a local directory**: Choose `packages/fix-hmr-nested` in **Plugins** > **Add plugin**.

Requires DSH `0.4.0-rc.1` or newer with the HMR service enabled.

## Usage

Enabled automatically after installation; no configuration is needed.
