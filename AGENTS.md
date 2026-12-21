# AGENTS.md

Repository rules for coding agents working in `dsh-plugins` (`https://github.com/zerodegress/dsh-plugins`).

## 1. Repository Identity & Distribution

- All plugin packages live under `packages/<name>/` and use the `@zerodegress/dsh-*` scope.
- Distribution is **pure Git** via the root Format 1 `index.json`. Do not publish packages to npm or introduce npm-publish workflows unless explicitly requested.
- Commit compiled build outputs (`packages/<name>/lib/`) so Git installs work even when `pnpm` skips lifecycle scripts (`prepare`).

## 2. Version Control (`jj` Co-located Repo)

- This repository uses **Jujutsu (`.jj/`)** co-located with `.git/`.
- **Never run mutating `git` commands** (`git add`, `git commit`, `git checkout`, `git switch`, `git rebase`, `git merge`, `git stash`, `git reset`, `git cherry-pick`, `git push`, `git pull`). Read-only `git log/diff/show/status/grep` are allowed.
- Always pass `--no-pager` and inline `-m` messages for `jj` commands.
- Keep commits atomic: separate plugin code changes, `index.json` updates, tooling changes, and docs.
- Do not create/move bookmarks or push to remotes unless the user explicitly asks.

## 3. Toolchain & DSH Isolation (`mise`)

- Use `mise` as the source of truth for `node`, `pnpm`, and `npm:@deepseek-ai/dsh` (declared in `mise.toml`).
- Whenever tool versions in `mise.toml` change, re-run `mise lock` and commit updated `mise.lock` (and `.mise/locks/` if updated).
- **Never pollute global `~/.dsh`.** All `dsh` commands and tests in this repo must run with `DSH_HOME=<repo>/.dsh` (set by `mise.toml` `[env]`, enforced by `scripts/dsh-test.mjs`).
- Keep `.dsh/` gitignored.

## 4. Plugin Package Conventions

Each plugin under `packages/<name>/` must include:

- `package.json`:
  - `name`: `@zerodegress/dsh-<name>`
  - `type`: `"module"`, `main`: `"lib/index.js"`, `types`: `"lib/index.d.ts"`
  - `exports`: include `.`, `./cordis.patch.yml`, `./locale/*.json`, `./package.json`
  - `files`: include `lib`, `cordis.patch.yml`, `locale/*.json`, `icon.svg`, `LICENSE`, `README.md`, `README_EN.md`
  - `dsh.bundle.patch`: `"./cordis.patch.yml"`
  - `dsh.market`: `title` (`en`, `zh`), `description` (`en`, `zh`), `category`/`categories`, `icon`
  - `license`: `"MIT"`, `author`: `"zerodegress"`
  - Declare DSH host packages (such as `@deepseek-ai/cordis` and `@deepseek-ai/dsh-experimental-speech-to-text`) as `peerDependencies`, not bundled `dependencies`.
- `cordis.patch.yml`: valid Cordis `- insert:` patch list mounting the plugin row with explicit `id`, `name`, and `inject`.
- `LICENSE`: MIT license attributed to `zerodegress`.
- `icon.svg`: small SVG icon (inlined as base64 `data:` URI by `scripts/build-index.mjs`, must remain `<= 32 KiB` decoded).
- `locale/en.json` and `locale/zh.json`: keep `meta.title` and `meta.description` synchronized with `package.json` `dsh.market`.
- `README.md` (Chinese) and `README_EN.md` (English), both starting with mutual language switch links:
  - `README.md`: `中文 | [English](README_EN.md)`
  - `README_EN.md`: `[中文](README.md) | English`
- `test/*.test.mjs`: executable via `node --test`.

## 5. Market Index Rules (`index.json`)

- Never hand-edit `index.json`; generate it with `pnpm index:gen` (or `mise run index:gen`) and verify with `pnpm index:check` (or `mise run index:check`).
- Follow `@deepseek-ai/dsh-plugin-market-index` Format 1 strictly:
  - Root `metadata.categories` is an object map (`{ "<id>": { "title": { "en": "...", "zh": "..." } } }`), not an array.
  - Plugin `metadata.category` is a singular string referencing a declared category id.
  - For `git+https://` index compatibility, `icon` must be a base64 `data:` URL or an absolute `https://` URL (never a relative file path).
  - Localized objects must always contain `"en"`.
- **Two-step commit rule (avoid circular SHAs):**
  1. Build, test, and commit plugin changes (including updated `lib/`).
  2. Run `pnpm index:gen && pnpm index:check` in a **new commit** and commit `index.json` by itself.
  Each plugin's `source.commit` must point to the latest commit touching `packages/<name>/`.

## 6. Runtime & Security Hygiene

- Never log, return, or embed API keys, Authorization headers, or raw audio bytes in errors or diagnostics.
- Do not embed credentials in configured URLs.
- For abortable multipart uploads on Node/`undici`, encode `multipart/form-data` as raw bytes rather than `FormData` to avoid unhandled rejections on early cancellation.
- Keep `src/` strictly typed under `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).

## 7. Required Verification

- After code, dependency, or metadata changes: run `mise run check` (`build`, `test`, `index:check`).
- After plugin runtime, `cordis.patch.yml`, `peerDependencies`, `engines.dsh`, or `dsh` version changes: also run `mise run dsh:test` to verify composition, config schema, compatibility against the active `dsh` version, and isolated runtime execution.
- After editing `packages/<name>/` and committing it, re-run `mise run index:gen && mise run index:check` in a separate commit if `index.json` should point to the new commit.
