# @zerodegress/dsh-sectary

[中文](README.md) | English

A persistent personal secretary agent for DeepSeek Harness (DSH). It provides one Sectary conversation in the left sidebar for dispatching, supervising, and reporting ordinary DSH sessions, arranging scheduled work, and calling it through an independent API. Sectary only orchestrates; it has no terminal, file, or network tools.

Requires DSH `0.4.0-rc.1` or a newer compatible version with the Web GUI (Web or the Desktop web surface). Conversation and scheduled work do not run while the DSH Host is stopped.

## Installation

- **Via plugin index**: Add this repository to DSH plugin index sources and install `@zerodegress/dsh-sectary` from **Discover**.
- **From a local directory**: Choose `packages/sectary` in **Plugins → Add plugin**, or run `dsh plugin --profile <name> add /path/to/dsh-plugins/packages/sectary`.

## Usage

Open the **Sectary** icon in the left sidebar to enter the conversation. Its data lives in the DSH home, and its internal conversation is hidden from ordinary conversation lists.

- **Conversation**: Send a message to arrange work. Task progress and results, confirmations from working sessions, and scheduled work all appear in this conversation, where confirmations can be answered in their cards. Click **Open in DSH** to view the same history in DSH's native conversation interface.
- **Model and API**: Open DSH Settings and choose **Sectary** on the left. The model choice applies only to Sectary's internal conversation, leaves the workspace default unchanged, and takes effect on the next model request. An API token is shown only once; call `/sectary/api/v1` with `Authorization: Bearer <token>`.
- **SOUL**: Stored by default at `$DSH_HOME/config/sectary/SOUL.md`; edit it directly on disk. Changes apply to the next request. SOUL customizes the secretary's style without changing the fixed boundary of dispatching DSH sessions only.

## Limitations

Sectary is not an operating-system daemon; nothing runs after the DSH Host stops. Scheduled delivery and catch-up follow DSH Schedule. The external API shares the DSH Web listener; cross-host access requires DSH TLS and `trustedHosts` configuration.
