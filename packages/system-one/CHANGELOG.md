# Changelog

All notable changes to this project are documented in this file.

## [0.2.0] - 2026-12-30

### Added

- Local deterministic compaction summaries built from trusted transcript elements, without contacting System One.

### Changed

- Adapts to DSH 0.4.1-alpha.1 Auto review: parses the `<dsh-auto>` transcript, reviews each pending call separately, and returns verdict tool calls with mapped risk, authorization, and rationale instead of the previous text JSON decision protocol. Requires DSH 0.4.1-alpha.1 or newer.

## [0.1.0] - 2026-12-26

### Added

- System One LLM provider dedicated to the official DSH Auto review plugin.
- Typed System One mapping for risk, authorization, and exfiltration questions, with fail-closed parsing of strict decision JSON.
- Configurable endpoint, model, API key, thresholds, timeout, response size, and long-context request header.
- Optional model catalog advertising for `/model` and auxiliary selectors; the catalog is hidden by default.
