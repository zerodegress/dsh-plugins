# @zerodegress/dsh-sectary

[中文](README.md) | English

A persistent personal secretary agent for DeepSeek Harness (DSH). It adds a dedicated Sectary page in the left sidebar for conversation, orchestrating and supervising ordinary DSH sessions, managing scheduled work, editing SOUL.md, and calling it through an independent API.

Requires DSH `0.4.0-rc.1` or a newer compatible version with the Web GUI (Web or the Desktop web surface). Conversation and scheduled work do not run while the DSH Host is stopped.

## Installation

- **Via plugin index**: Add this repository to DSH plugin index sources and install `@zerodegress/dsh-sectary` from **Discover**.
- **From a local directory**: Choose `packages/sectary` in **Plugins → Add plugin**, or run `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/sectary`.

## Usage

Open the **Sectary** icon in the left sidebar. Its data lives in the DSH home, and its internal conversation is hidden from ordinary conversation lists.

- **Conversation**: Type in the Sectary page. Dispatched tasks appear as ordinary DSH sessions that can be opened, messaged, cancelled, and handled in the native UI for human approvals.
- **SOUL**: Stored by default at `$DSH_HOME/config/sectary/SOUL.md`; edit it in the page, API, or directly on disk. Changes apply to the next request.
- **Model**: Choose the provider, model, and reasoning effort (or follow the provider default) under the Sectary **Model** tab. The choice applies only to Sectary's internal conversation, leaves the workspace default unchanged, and takes effect on the next model request.
- **API**: Create a token under the API tab; call `/sectary/api/v1` with `Authorization: Bearer <token>`. The token is shown only once.

## Limitations

Sectary is not an operating-system daemon; nothing runs after the DSH Host stops. Scheduled delivery and catch-up follow DSH Schedule. The external API shares the DSH Web listener; cross-host access requires DSH TLS and `trustedHosts` configuration.
