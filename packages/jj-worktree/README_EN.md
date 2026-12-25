# @zerodegress/dsh-jj-worktree

[中文](README.md) | English

Jujutsu (jj) worktree backend for DeepSeek Harness (DSH): it reuses the official New Session worktree UI and the `enter_worktree` / `exit_worktree` tools, with jj workspaces in place of Git worktrees. Requires DSH `0.4.0-alpha.1` or newer and a working `jj` command (tested with jj 0.48).

## Installation

Add this repository to the DSH plugin index sources and install `@zerodegress/dsh-jj-worktree` from Discover, or add the local directory `packages/jj-worktree` in Plugins.

## Usage

Open a Session in a jj repository. Choose “New worktree” in New Session, or let the model call `enter_worktree` / `exit_worktree`. A worktree lives at `.agents/worktrees/<branch>` in the source workspace; `<branch>` is the local jj bookmark and also the jj workspace name, and new workspaces are created with `--no-colocate`. A base may be `refs/heads/<bookmark>`, `refs/remotes/<remote>/<branch>` (fetched first when requested), or a revision passed directly. Archive cleanup removes a created workspace only when it has no changes and its bookmark still points at that workspace.

## Limitations

- It cannot be enabled together with the official forge bundle, which registers the same `worktrees` service and worktree UI.
- Workspaces use `--no-colocate`, so there is no Git worktree interoperability; only local directories are supported.
- The reused official UI and tool wording still says Git.
- Internal jj commands run with `signing.behavior=keep` so workspace creation does not depend on a signing backend available inside the sandbox; later commits still follow your local jj signing configuration.
