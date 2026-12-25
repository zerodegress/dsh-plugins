# @zerodegress/dsh-ptc-cordis

[中文](README.md) | English

Adds the **PTC Creator** (`ptc-cordis`) agent preset to DeepSeek Harness (DSH). It starts from the shipped PTC preset's plugin list and adds Creator mode's `tool-cordis` runtime inspection tool, the DSH customization persona, skill exclusions, and the plugin market tool.

## Installation

- **Via plugin index**: Add this repository to DSH plugin index sources and install `@zerodegress/dsh-ptc-cordis` from **Discover**.
- **From a local directory**: Choose `packages/ptc-cordis` in **Plugins** > **Add plugin**.

Requires DSH `0.4.0-alpha.1` or newer; this preset follows that version's shipped PTC and Creator definitions.

## Usage

Start a new session and choose **PTC 创造模式** in the preset picker. It keeps PTC's `run_code` programmatic tool calling, Office document tools, and the `dsh-doc` skill, and can inspect DSH runtime APIs through `cordis_inspect`.
