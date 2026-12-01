<div align="center">
  <h1>@cyanheads/japan-parliament-mcp-server</h1>
  <p><b>Search Japan's National Diet (Kokkai) speeches and sitting agendas since 1947, and read the original Japanese minutes via MCP. STDIO or Streamable HTTP.</b>
  <div>4 Tools</div>
  </p>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.3.1-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/japan-parliament-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.4.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/japan-parliament-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/japan-parliament-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.0.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.4.4-blueviolet.svg?style=flat-square)](https://bun.sh/)

</div>

<div align="center">

[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://github.com/cyanheads/japan-parliament-mcp-server/releases/latest/download/japan-parliament-mcp-server.mcpb) [![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=japan-parliament-mcp-server&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBjeWFuaGVhZHMvamFwYW4tcGFybGlhbWVudC1tY3Atc2VydmVyIl19) [![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_Server-0098FF?style=for-the-badge&logo=visualstudiocode&logoColor=white)](https://vscode.dev/redirect?url=vscode:mcp/install?%7B%22name%22%3A%22japan-parliament-mcp-server%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40cyanheads%2Fjapan-parliament-mcp-server%22%5D%7D)

[![Framework](https://img.shields.io/badge/Built%20on-@cyanheads/mcp--ts--core-67E8F9?style=flat-square)](https://www.npmjs.com/package/@cyanheads/mcp-ts-core)

</div>

<div align="center">

**Public Hosted Server:** [https://japan-parliament.caseyjhand.com/mcp](https://japan-parliament.caseyjhand.com/mcp)

</div>

---

## Overview

Minutes of Japan's National Diet in the original Japanese, from the [National Diet Proceedings Search System](https://kokkai.ndl.go.jp/) (国会会議録検索システム) run by the National Diet Library (NDL). Coverage runs from the first session in May 1947 to the latest sitting NDL has published, across plenary sittings and committees of both houses and the conference committees between them. Find who said what, locate a bill on printed sitting agendas, and read the debate around one speech. Runs as a stdio process, a local Streamable HTTP server, or the public hosted endpoint above.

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
- Each record carries `speech_id`, sitting and speaker metadata, and `body`. An excerpt contains up to 480 code points near a local keyword match or from the opening when there is no local match. Use `include_full_text: true` for the whole speech. When a speaker, group, or position filter matches more than one value on the page, `page_matches` counts each.
- Up to 100 records per page (default 10), newest sitting first. Pass `next_start` back as `start` with the same filters and `limit`.

---

### `jpparl_search_meetings` <sub>tool</sub>

- Takes the filters, paging, and order of `jpparl_search_speeches`, without the speaker fields, `issue_id`, or `include_full_text`, and returns 25 records per page by default. `keywords` match the sitting header (meeting name, attendance, printed agenda) instead of speech text, and a call with no filters lists the newest sittings.
- Each record carries the `issue_id` for `jpparl_get_meeting`, sitting metadata, and `agenda`, whose `status` is `extracted`, `not_listed`, or `header_unavailable`. The agenda is the header's `本日の会議に付した案件` list, with the `議事日程` entries its cross-references name, or the `議事日程` alone when the header prints no such list. When it is not `extracted`, follow `meeting_url` or `pdf_url`.
- Use `closing_only: true` to find recess sittings. NDL can omit the `closing` label even when a sitting took place during recess.

---

### `jpparl_get_meeting` <sub>tool</sub>

- Pass an `issue_id` for a speaker outline, 50 rows per page by default. Each row carries `speech_id`, `speech_order`, speaker fields, and `character_count`. Add `include_text: true` for the original text, 10 rows by default. Both modes accept `limit` up to 100. To continue, pass `next_order` as `start_order` with the same issue, mode, and limit.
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
- Effective-query echo: `applied` returns the normalized filters (Gregorian dates, canonical `house`, `keyword_scope`) with the `start` and `limit` actually used, and `notices` explain empty pages, reduced limits, and OCR records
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

See [`.env.example`](./.env.example) for the other framework overrides.

### Usage reports

Usage reporting is off by default. Set `MCP_USAGE_REPORTING=true` in a local or self-hosted server's environment to send a summary of tool-call counts, failure kinds, and latency buckets to `https://telemetry.cyanheads.com/v1/reports` daily and at shutdown. Reports include a pseudonymous installation ID scoped to the receiver's origin. They omit argument values, tool outputs, error messages, and upstream hosts. Windows with no tool calls produce no report.

Set `DO_NOT_TRACK=1` or `MCP_USAGE_REPORTING=false` to turn reporting off. Set `MCP_USAGE_REPORTING_ENDPOINT` to an alternate HTTPS receiver, or an HTTP receiver on loopback. Invalid settings disable reporting and print a warning.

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
