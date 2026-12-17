<div align="center">
  <h1>@cyanheads/japan-parliament-mcp-server</h1>
  <p><b>Search Japan's National Diet (Kokkai) speeches and sitting agendas since 1947, and read the original Japanese minutes via MCP. STDIO or Streamable HTTP.</b>
  <div>4 Tools</div>
  </p>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.3.3-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/japan-parliament-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.5.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/japan-parliament-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/japan-parliament-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.0.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.4.4-blueviolet.svg?style=flat-square)](https://bun.sh/)

</div>

<div align="center">

[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://github.com/cyanheads/japan-parliament-mcp-server/releases/latest/download/japan-parliament-mcp-server.mcpb) [![Install in Codex](https://img.shields.io/badge/Install_in-Codex-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyByb2xlPSJpbWciIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU%2BT3BlbkFJPC90aXRsZT48cGF0aCBmaWxsPSJ3aGl0ZSIgZD0iTTIyLjI4MTkgOS44MjExYTUuOTg0NyA1Ljk4NDcgMCAwIDAtLjUxNTctNC45MTA4IDYuMDQ2MiA2LjA0NjIgMCAwIDAtNi41MDk4LTIuOUE2LjA2NTEgNi4wNjUxIDAgMCAwIDQuOTgwNyA0LjE4MThhNS45ODQ3IDUuOTg0NyAwIDAgMC0zLjk5NzcgMi45IDYuMDQ2MiA2LjA0NjIgMCAwIDAgLjc0MjcgNy4wOTY2IDUuOTggNS45OCAwIDAgMCAuNTExIDQuOTEwNyA2LjA1MSA2LjA1MSAwIDAgMCA2LjUxNDYgMi45MDAxQTUuOTg0NyA1Ljk4NDcgMCAwIDAgMTMuMjU5OSAyNGE2LjA1NTcgNi4wNTU3IDAgMCAwIDUuNzcxOC00LjIwNTggNS45ODk0IDUuOTg5NCAwIDAgMCAzLjk5NzctMi45MDAxIDYuMDU1NyA2LjA1NTcgMCAwIDAtLjc0NzUtNy4wNzI5em0tOS4wMjIgMTIuNjA4MWE0LjQ3NTUgNC40NzU1IDAgMCAxLTIuODc2NC0xLjA0MDhsLjE0MTktLjA4MDQgNC43NzgzLTIuNzU4MmEuNzk0OC43OTQ4IDAgMCAwIC4zOTI3LS42ODEzdi02LjczNjlsMi4wMiAxLjE2ODZhLjA3MS4wNzEgMCAwIDEgLjAzOC4wNTJ2NS41ODI2YTQuNTA0IDQuNTA0IDAgMCAxLTQuNDk0NSA0LjQ5NDR6bS05LjY2MDctNC4xMjU0YTQuNDcwOCA0LjQ3MDggMCAwIDEtLjUzNDYtMy4wMTM3bC4xNDIuMDg1MiA0Ljc4MyAyLjc1ODJhLjc3MTIuNzcxMiAwIDAgMCAuNzgwNiAwbDUuODQyOC0zLjM2ODV2Mi4zMzI0YS4wODA0LjA4MDQgMCAwIDEtLjAzMzIuMDYxNUw5Ljc0IDE5Ljk1MDJhNC40OTkyIDQuNDk5MiAwIDAgMS02LjE0MDgtMS42NDY0ek0yLjM0MDggNy44OTU2YTQuNDg1IDQuNDg1IDAgMCAxIDIuMzY1NS0xLjk3MjhWMTEuNmEuNzY2NC43NjY0IDAgMCAwIC4zODc5LjY3NjVsNS44MTQ0IDMuMzU0My0yLjAyMDEgMS4xNjg1YS4wNzU3LjA3NTcgMCAwIDEtLjA3MSAwbC00LjgzMDMtMi43ODY1QTQuNTA0IDQuNTA0IDAgMCAxIDIuMzQwOCA3Ljg3MnptMTYuNTk2MyAzLjg1NThMMTMuMTAzOCA4LjM2NCAxNS4xMTkyIDcuMmEuMDc1Ny4wNzU3IDAgMCAxIC4wNzEgMGw0LjgzMDMgMi43OTEzYTQuNDk0NCA0LjQ5NDQgMCAwIDEtLjY3NjUgOC4xMDQydi01LjY3NzJhLjc5Ljc5IDAgMCAwLS40MDctLjY2N3ptMi4wMTA3LTMuMDIzMWwtLjE0Mi0uMDg1Mi00Ljc3MzUtMi43ODE4YS43NzU5Ljc3NTkgMCAwIDAtLjc4NTQgMEw5LjQwOSA5LjIyOTdWNi44OTc0YS4wNjYyLjA2NjIgMCAwIDEgLjAyODQtLjA2MTVsNC44MzAzLTIuNzg2NmE0LjQ5OTIgNC40OTkyIDAgMCAxIDYuNjgwMiA0LjY2ek04LjMwNjUgMTIuODYzbC0yLjAyLTEuMTYzOGEuMDgwNC4wODA0IDAgMCAxLS4wMzgtLjA1NjdWNi4wNzQyYTQuNDk5MiA0LjQ5OTIgMCAwIDEgNy4zNzU3LTMuNDUzN2wtLjE0Mi4wODA1TDguNzA0IDUuNDU5YS43OTQ4Ljc5NDggMCAwIDAtLjM5MjcuNjgxM3ptMS4wOTc2LTIuMzY1NGwyLjYwMi0xLjQ5OTggMi42MDY5IDEuNDk5OHYyLjk5OTRsLTIuNTk3NCAxLjQ5OTctMi42MDY3LTEuNDk5N1oiLz48L3N2Zz4%3D)](https://developers.openai.com/codex/mcp) [![Install in GitHub Copilot](https://img.shields.io/badge/Install_in-GitHub_Copilot-000000?style=for-the-badge&logo=githubcopilot&logoColor=white)](https://vscode.dev/redirect?url=vscode:mcp/install?%7B%22name%22%3A%22japan-parliament-mcp-server%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40cyanheads%2Fjapan-parliament-mcp-server%22%5D%7D)

[![Framework](https://img.shields.io/badge/Built%20on-@cyanheads/mcp--ts--core-67E8F9?style=flat-square)](https://www.npmjs.com/package/@cyanheads/mcp-ts-core)

</div>

<div align="center">

**Public Hosted Server:** [https://japan-parliament.caseyjhand.com/mcp](https://japan-parliament.caseyjhand.com/mcp)

</div>

---

## Overview

Minutes of Japan's National Diet in the original Japanese, from the [National Diet Proceedings Search System](https://kokkai.ndl.go.jp/) (国会会議録検索システム) run by the National Diet Library (NDL). Coverage runs from the first session in May 1947 to the latest sitting NDL has published, across plenary sittings and committees of both houses and their joint bicameral sittings. Find who said what, locate a bill on printed sitting agendas, and read the debate around one speech. Runs as a stdio process, a local Streamable HTTP server, or the public hosted endpoint above.

### Tools

| Tool | Description |
|:---|:---|
| `jpparl_search_speeches` | Find speeches by Japanese keywords, speaker, group, office, committee, or date, with excerpts or full text |
| `jpparl_search_meetings` | Find sittings by header terms such as a bill title, with their printed agendas |
| `jpparl_get_meeting` | Read a sitting's speaker outline, or a page of its original text from a given speech |
| `jpparl_list_reference` | Look up session dates, houses, standing committees, Japanese eras, and search syntax |

## Capability reference

### `jpparl_search_speeches` <sub>tool</sub>

- Filters: `keywords` (Japanese terms, space-separated AND, matched in the speech text), `speaker`, `speaker_group`, `speaker_position`, `speaker_role`, `meeting_name`, `house`, `issue_id`, `from` / `until` (YYYY-MM-DD, YYYY/M/D, YYYY年M月D日, or an era date such as `昭和22年5月20日`), and session or issue numbers. At least one is required; `closing_only` narrows another filter to sittings held while the Diet was out of session.
- Each record carries `speech_id`, sitting and speaker metadata, and `body`. `speaker_label` is the speaker tag as printed, such as `政府参考人（小柳誠二君）`. An excerpt contains up to 480 code points near a local keyword match or from the opening when there is no local match. Use `include_full_text: true` for the whole speech. When a speaker, group, or position filter matches more than one value on the page, `page_matches` counts each.
- Up to 100 records per page (default 10), newest sitting first. Pass `next_start` back as `start` with the same filters and `limit`. To read the oldest dated matches, request `start = max(1, total - applied.limit + 1)` after the first nonempty search.

---

### `jpparl_search_meetings` <sub>tool</sub>

- Takes the filters, paging, and order of `jpparl_search_speeches`, without the speaker fields, `issue_id`, or `include_full_text`, and returns 25 records per page by default. `keywords` match the sitting header (meeting name, attendance, printed agenda) instead of speech text, and a call with no filters lists the newest sittings.
- Each record carries the `issue_id` for `jpparl_get_meeting`, sitting metadata, and `agenda`, whose `status` is `extracted`, `not_listed`, or `header_unavailable`. The agenda comes from the printed business or public-hearing list and the `議事日程` entries it references. A header with only a `議事日程` supplies the schedule, and `agenda.unconvened_note` preserves any standalone bracketed non-convening line when no `本日の…` list is present. Search shows 10 items per sitting by default. With keywords, the window starts at the first item matching all terms, or at the beginning when no item matches. When it is not `extracted`, follow `meeting_url` or `pdf_url`.
- Use `closing_only: true` to find recess sittings. NDL can omit the `closing` label even when a sitting took place during recess.

---

### `jpparl_get_meeting` <sub>tool</sub>

- Pass an `issue_id` for a speaker outline, 50 rows per page by default. Each row carries `speech_id`, `speech_order`, speaker fields including the printed `speaker_label`, `character_count`, and NDL's `record_created_at` and `record_updated_at` timestamps. Add `include_text: true` for the original text, 10 rows by default. Both modes accept `limit` up to 100. To continue, pass `next_order` as `start_order` with the same issue, mode, and limit.
- Agenda items page independently of speeches. Set `agenda_limit` (default 50) and pass `agenda.next_offset` as `agenda_offset` to continue. Start at offset 0 for the full agenda in print order.
- A `speech_id` opens a text page starting at that speech. To read the question before an answer, use its `issue_id`, set `include_text: true`, and start at an earlier speech order from the outline. Pass exactly one ID.
- A well-formed ID with no matching record returns `found: false`, a `reason` (`meeting_not_found`, `speech_not_found`, `order_not_found`), and `guidance` for finding the sitting or speech order.

---

### `jpparl_list_reference` <sub>tool</sub>

- Set `topic` to `sessions`, `houses`, `eras`, `standing_committees`, or `search_syntax`. For `sessions`, either `session_from` or `session_to` selects one session. Together they select an inclusive range, newest first. Omitting both returns the full House of Representatives table, cached for a day. The other topics are bundled.
- `standing_committees` lists today's statutory names. For older records, take committee names from minutes of the period, found with `jpparl_search_meetings`.

## Features

Built on [`@cyanheads/mcp-ts-core`](https://github.com/cyanheads/mcp-ts-core): stdio and Streamable HTTP transports, pluggable auth (`none` / `jwt` / `oauth`), swappable storage (`in-memory`, `filesystem`, `Supabase`, `Cloudflare KV/R2/D1`), structured logging with optional OpenTelemetry tracing.

NDL-specific:

- Reads NDL's public minutes API (`speech` and `meeting` endpoints) and the House of Representatives' session table; neither needs a key
- One NDL request at a time per server process, each starting at least 3 seconds after the previous response, as the [NDL API terms](https://kokkai.ndl.go.jp/api.html) ask. A call waits up to 30 seconds for its turn, then fails with `pacer_shed` and a `retryAfter`
- Search pages are cached in memory for an hour and a found sitting for a day; identical requests in flight share one upstream call
- Japanese era dates (昭和, 平成, 令和, including 元年) are checked against era boundaries and converted to Gregorian before the query is sent; dates may use full-width digits or kanji numerals (令和七年十一月一日, 二〇二五年十一月三十日)
- Sitting and speech IDs are read as uppercase, so a lowercased ID still resolves
- Sessions 1–144 and the machine-read ancillary records (目次, 索引, 附録, 追録) are flagged `ocr: true`; their text can contain OCR errors, so check the PDF before quoting

Agent-friendly output:

- Provenance in every result: `source` names 国会会議録検索システム, records carry `meeting_url`, `speech_url`, and `pdf_url` when NDL supplies one, and excerpts and extracted agendas carry `edited_by` so an agent can tell server-cut text from the source
- Effective-query echo: `applied` returns the normalized filters (Gregorian dates, canonical `house`, `keyword_scope`) with the `start` and `limit` actually used, and `notices` explain empty pages, reduced limits, names split at a space, and OCR records
- Lookup misses as data: `jpparl_get_meeting` answers a missing sitting or speech with `found: false` and a typed `reason`; failures carry typed reasons such as `invalid_filter`, `stale_start`, and `upstream_busy`
- Lossless text: `content[]` carries the same JSON as `structuredContent`, keeping CRLF line breaks, full-width spaces, empty strings, and nulls, followed by the source links

## Getting started

Connect to the hosted instance, no install:

```sh
claude mcp add --transport http japan-parliament-mcp-server https://japan-parliament.caseyjhand.com/mcp
```

Or run it locally:

```sh
claude mcp add japan-parliament-mcp-server -- npx -y @cyanheads/japan-parliament-mcp-server
```

For other clients, add this to the MCP config file:

```json
{
  "mcpServers": {
    "japan-parliament-mcp-server": {
      "command": "npx",
      "args": ["-y", "@cyanheads/japan-parliament-mcp-server"]
    }
  }
}
```

Example arguments, all for the House of Councillors' first plenary sitting on May 20, 1947 ([original record](https://kokkai.ndl.go.jp/simple/detail?current=-1&minId=100115254X00119470520)):

| Tool | Arguments |
|:---|:---|
| `jpparl_search_meetings` | `{"house":"参議院","meeting_name":"本会議","from":"昭和22年5月20日","until":"昭和22年5月20日"}` |
| `jpparl_search_speeches` | `{"issue_id":"100115254X00119470520","keywords":"民主議会","limit":5}` |
| `jpparl_get_meeting` | `{"speech_id":"100115254X00119470520_025","limit":3}` |
| `jpparl_list_reference` | `{"topic":"eras"}` |

NDL needs no API key. For Docker or a source build, see [Running the server](#running-the-server).

## Configuration

The server has no settings of its own; the table lists the common framework ones.

| Variable | Description | Default |
|:---|:---|:---|
| `MCP_TRANSPORT_TYPE` | Transport: `stdio` or `http`. | `stdio` |
| `MCP_HTTP_HOST` | HTTP bind address. | `127.0.0.1` |
| `MCP_HTTP_PORT` | HTTP server port. | `3010` |
| `MCP_HTTP_ENDPOINT_PATH` | HTTP MCP endpoint path. | `/mcp` |
| `MCP_SESSION_MODE` | HTTP session mode: `stateless`, `stateful`, or `auto`. | `stateless` |
| `MCP_AUTH_MODE` | Authentication: `none`, `jwt`, or `oauth`. | `none` |
| `MCP_LOG_LEVEL` | Log level (`debug`, `info`, `notice`, `warning`, `error`). | `info` |
| `LOGS_DIR` | Directory for log files (Node.js only). | `<app-root>/logs` |
| `OTEL_ENABLED` | Enable [OpenTelemetry](https://github.com/cyanheads/mcp-ts-core/tree/main/docs/telemetry). | `false` |
| `MCP_USAGE_REPORTING` | **Off unless set to `true`.** Opt in to a daily summary of tool-call counts, failure types, and latency, sent to the server's author. Never includes argument values, results, or error messages. Respects `DO_NOT_TRACK`. See [Usage reports](#usage-reports). | unset (off) |

See [`.env.example`](./.env.example) for the other framework overrides.

### Usage reports

Usage reports (telemetry) are **off by default**. Nothing is sent unless you set `MCP_USAGE_REPORTING=true`, and `DO_NOT_TRACK` is respected: any value other than `0`, `false`, `no`, or `off` keeps reports off.

When on, the server sends a summary to `https://telemetry.cyanheads.com/v1/reports` once a day and at shutdown: tool-call counts, failure types, latency, the server and runtime versions, OS, and CPU architecture. It identifies the install only by a keyed hash of a random ID and never includes argument values, results, error messages, environment values, or hostnames. Set `MCP_USAGE_REPORTING_ENDPOINT` to use your own receiver. [Full report format](https://github.com/cyanheads/mcp-ts-core/blob/main/framework-skills/api-telemetry/SKILL.md#usage-reports).

## Running the server

### Local development

Building from source requires [Bun v1.4.4](https://bun.sh/) or higher; the built server runs on Node.js v24+.

- **Clone and install**:

  ```sh
  git clone https://github.com/cyanheads/japan-parliament-mcp-server.git
  cd japan-parliament-mcp-server && bun install
  ```

- **Build and run the production version**:

  ```sh
  # One-time build
  bun run rebuild

  # Run the built server
  bun run start:http
  # or
  bun run start:stdio
  ```

- **Run checks and tests**:
  ```sh
  bun run devcheck  # Lints, formats, type-checks, and more
  bun run test      # Runs the test suite
  ```

With the default settings, the HTTP server listens at `http://127.0.0.1:3010/mcp`.

### Docker

```sh
docker run --rm -p 127.0.0.1:3010:3010 ghcr.io/cyanheads/japan-parliament-mcp-server:latest
```

The image defaults to HTTP transport, stateless session mode, and logs to `/var/log/japan-parliament-mcp-server`. To run it over stdio from an MCP client, use `"command": "docker"` with `"args": ["run", "-i", "--rm", "-e", "MCP_TRANSPORT_TYPE=stdio", "ghcr.io/cyanheads/japan-parliament-mcp-server:latest"]`. To build locally, `docker build -t japan-parliament-mcp-server .`; OpenTelemetry peer dependencies are installed by default — build with `--build-arg OTEL_ENABLED=false` to omit them.

## Project structure

| Directory | Purpose |
|:---|:---|
| `src/index.ts` | `createApp()` entry point: server identity, instructions, and the four tools |
| `src/mcp-server/tools` | Tool definitions (`*.tool.ts`), shared search filters, and the result formatter |
| `src/services/ndl` | NDL API client: request pacing, caching, response validation, and error diagnostics |
| `src/services/minutes` | Sitting and speech metadata, agenda extraction, and speech excerpts |
| `src/services/reference` | Era dates, house and committee names, search syntax, and the official session table |
| `tests/` | Vitest suites for the tools, the NDL client, and reference data, plus server smoke tests |

## Development guide

See [`CLAUDE.md`](./CLAUDE.md) for development guidelines and architectural rules. The short version:

- Handlers throw, framework catches — no `try/catch` in tool logic
- Use `ctx.log` for logging, and pass `ctx.signal` into every upstream call
- Register new tools in the `createApp()` arrays in `src/index.ts`
- Send NDL requests only through `src/services/ndl/ndl-client.ts`, which owns the pacing NDL asks for
- Wrap external API calls: validate raw → normalize to domain type → return output schema; never fabricate missing fields

## Contributing

Issues are welcome. Run checks and tests before submitting:

```sh
bun run devcheck
bun run test
```

## License

This project is licensed under the Apache 2.0 License. See the [LICENSE](./LICENSE) file for details.

That license covers the server code. The minutes carry their own terms: credit 国会会議録検索システム (National Diet Proceedings Search System) when quoting, keep the original links, and mark any edits. NDL holds the rights to the database and to speeches by its own staff, and its content terms follow Public Data License 1.0 for the material they cover. Copyright in every other speech belongs to the speaker, so reuse without permission depends on copyright expiry or an exception in the Copyright Act, such as quotation or Article 40 for political speeches (which does not cover compiling one speaker's speeches). [NDL API terms](https://kokkai.ndl.go.jp/api.html) · [NDL content terms](https://www.ndl.go.jp/sitepolicy/terms) · [Japan Copyright Act](https://laws.e-gov.go.jp/law/345AC0000000048)
