# @zerodegress/dsh-ptc-cordis

[中文](README.md) | English

Adds the **PTC Creator** (`ptc-cordis`) agent preset to DeepSeek Harness (DSH). It starts from the shipped Agent Mode (`ptc`) preset's plugin list and adds the `tool-cordis` runtime inspection tool, the DSH customization persona, skill exclusions, and the plugin market tool.

## Installation

- **Via plugin index**: Add this repository to DSH plugin index sources and install `@zerodegress/dsh-ptc-cordis` from **Discover**.
- **From a local directory**: Choose `packages/ptc-cordis` in **Plugins** > **Add plugin**.

Requires DSH `0.4.1-alpha.1` or newer. DSH 0.4.1-alpha.1 removed the built-in Creator preset; this preset keeps the PTC Creator positioning and follows that version's PTC tool set, including `tool-cua` and `tool-cordis`.

## Usage

Start a new session and choose **PTC 创造模式** in the preset picker. It keeps the PTC/Agent Mode `run_code` programmatic tool calling, `cua`, Office document tools, and the `dsh-doc` skill, and can inspect DSH runtime APIs through `cordis_inspect`.
