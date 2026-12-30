# Changelog

All notable changes to this project are documented in this file.

## [0.4.1] - 2026-12-30

### Changed

- Adds support for DSH 0.4.1-alpha.1 while keeping compatibility with DSH 0.4.0-rc.1.

## [0.4.0] - 2026-12-27

### Added

- Read existing DSH sessions and inspect their conversation history from the Sectary conversation.
- Register existing directories as DSH workspaces and discover available models, reasoning efforts, and permission modes through Sectary tools.
- Choose a provider, model, and reasoning effort, enable or disable Agent Teams collaboration, and select a permission mode for each dispatched DSH session.
- Conversation replies and task results now render Markdown, including headings, lists, tables, links, and code blocks, in light and dark themes.
- Task cards show the model, reasoning effort, collaboration setting, and permission mode used for the work.

### Fixed

- Sectary now exposes only its own orchestration tools and prompt sections. Tools, instructions, and runtime context from unrelated host plugins no longer enter the secretary's model requests or appear as capabilities it can use.

## [0.3.0] - 2026-12-27

### Added

- Dispatched DSH sessions, their progress and results, requests for your confirmation, and scheduled arrangements now appear directly in the conversation as cards.
- Model and API token settings are available under Settings → Sectary.

### Changed

- Sectary now focuses on arranging, supervising, and reporting on work performed by ordinary DSH sessions instead of acting as a chat bot or worker.
- Results from worker sessions return to the conversation naturally, without appearing as messages sent by you.
- The composer is dedicated to arranging DSH sessions and checking on running work.

### Removed

- Separate Tasks, Schedules, Interactions, SOUL, Model, and API tabs were removed from the Sectary page.

## [0.2.1] - 2026-12-27

### Fixed

- Primary buttons, bare buttons, and other class-styled controls now keep their intended text and semantic colors in light and dark themes, so create, save, dispatch, copy, and model actions remain legible.
- Danger, success, and warning labels now use readable colors in both themes, including badges, inline errors, warnings, and placeholder text.

## [0.2.0] - 2026-12-27

### Added

- Choose Sectary's model provider, model, and reasoning effort from the new Model tab without changing the workspace default.

### Fixed

- User messages and the Sectary header icon now remain legible in dark theme.
- Removed the redundant file-present badge from the SOUL editor.

## [0.1.0] - 2026-12-27

### Added

- Persistent Sectary secretary agent with its own conversation surface and a dedicated left-sidebar entry.
- Task orchestration and supervision tools for ordinary DSH worker sessions, with completion and attention notices.
- Scheduled work backed by DSH Schedule, editable SOUL.md persona rules, and an independent Bearer-token API.
