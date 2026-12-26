# Changelog

All notable changes to this project are documented in this file.

## [0.1.0] - 2026-12-26

### Added

- System One LLM provider dedicated to the official DSH Auto review plugin.
- Typed System One mapping for risk, authorization, and exfiltration questions, with fail-closed parsing of strict decision JSON.
- Configurable endpoint, model, API key, thresholds, timeout, response size, and long-context request header.
- Optional model catalog advertising for `/model` and auxiliary selectors; the catalog is hidden by default.
