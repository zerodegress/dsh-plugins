# Changelog

All notable changes to this project are documented in this file.


## [0.1.1] - 2026-12-30

### Changed

- Adds support for DSH 0.4.1-alpha.1 while keeping compatibility with DSH 0.4.0-rc.1.

## [0.1.0] - 2026-12-26

### Added

- Jujutsu workspace backend for the official DSH worktree UI and `enter_worktree` / `exit_worktree` tools.
- Workspace creation from the current revision, local and remote bookmarks, or a revision; entry, exit, restoration, and archive cleanup.
- Sandbox write grant for the shared `.jj/repo` while a Session works in an added workspace.
