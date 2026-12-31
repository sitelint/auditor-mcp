# SiteLint Auditor MCP Server

MCP server that runs [SiteLint Auditor](https://www.sitelint.com) - WCAG and SiteLint Best Practices for accessibility, SEO, performance, and security audits via LLM agents.

The auditor bundle additionally supports [WebMCP](https://developer.chrome.com/docs/ai/webmcp): when enabled it registers in-page tools on `document.modelContext`, so browser agents can run and inspect audits directly on a live site without this server. See [WebMCP (in-page tools)](#webmcp-in-page-tools).

## Quick start

```bash
npx @sitelint/auditor-mcp
```

Requires Chromium or Chrome. The MCP server automatically detects an installed system
browser. If none is available, Puppeteer normally downloads Chrome during package
installation; if that download was skipped, it downloads Chrome for Testing on the first
audit. No browser path configuration is required.

## Tools

### `audit_url`

Audit a live URL.

```json
{
  "url": "https://example.com",
  "standards": ["wcag"],
  "auditTypes": ["accessibility"],
  "wcagLevels": ["A", "AA"],
  "wcagVersions": ["2.2"],
  "wcagCriteria": [],
  "anonymizeReport": false,
  "includeEnvironmentData": true
}
```

`anonymizeReport` (default `false`) and `includeEnvironmentData` (default `true`) are optional on every audit/capture tool — see [Anonymization and environment data](#anonymization-and-environment-data).

### `audit_html`

Audit raw HTML without fetching a URL. Defaults to `waitUntil: "load"` so image-based rules (e.g. oversized images, size calculations) see fully loaded assets. A `timeout` guards against hanging external resources — if the `load` event never fires, the audit aborts with a clear error instead of hanging. Pass `waitUntil: "domcontentloaded"` to skip slow assets entirely.

All filter parameters are **required** — pass empty arrays to skip a filter. The privacy parameters (`anonymizeReport`, `includeEnvironmentData`) are optional.

WCAG audit:

```json
{
  "html": "<!DOCTYPE html><html>...</html>",
  "standards": ["wcag"],
  "auditTypes": ["accessibility"],
  "wcagLevels": ["A", "AA"],
  "wcagVersions": ["2.2"],
  "wcagCriteria": ["1.1.1", "1.4.3"]
}
```

SiteLint best practices (proprietary SEO, performance, security):

```json
{
  "html": "<!DOCTYPE html><html lang=\"en\"><head><title>Test</title></head><body></body></html>",
  "standards": ["sitelint"],
  "auditTypes": ["seo", "performance", "security"],
  "wcagLevels": [],
  "wcagVersions": [],
  "wcagCriteria": []
}
```

Full audit (everything):

```json
{
  "html": "<!DOCTYPE html><html>...</html>",
  "standards": ["wcag", "sitelint"],
  "auditTypes": ["accessibility", "performance", "security", "seo"],
  "wcagLevels": ["A", "AA", "AAA"],
  "wcagVersions": ["2.0", "2.1", "2.2"],
  "wcagCriteria": []
}
```

### `check_wcag_criterion`

Check a single WCAG criterion against a URL.

```json
{
  "url": "https://example.com",
  "criterion": "1.1.1",
  "anonymizeReport": false,
  "includeEnvironmentData": true
}
```

Returns `pass`/`fail` with violation count. The privacy parameters are optional and work as on the other audit tools.

## Filter parameters

Filters are ANDed — a rule must match every provided filter to run. On `audit_url` filters are optional (omit or pass empty arrays to skip). On `audit_html` all filter parameters are **required** — pass empty arrays to skip.

| Parameter | Values | Example |
| --- | --- | --- |
| `standards` | `wcag`, `sitelint` | `["wcag"]` |
| `auditTypes` | `accessibility`, `performance`, `security`, `seo` | `["accessibility", "seo"]` |
| `wcagLevels` | `A`, `AA`, `AAA`, `best_practices` | `["A", "AA"]` |
| `wcagVersions` | `2.0`, `2.1`, `2.2` | `["2.2"]` |
| `wcagCriteria` | WCAG criterion numbers | `["1.1.1", "1.4.3"]` |

Omit a parameter (or pass empty array) to skip that filter.

## Anonymization and environment data

Every audit tool (`audit_url`, `audit_html`, `check_wcag_criterion`) and `capture_page_issues` accepts two optional privacy parameters that map directly onto the auditor's own configuration:

| Parameter | Default | Effect |
| --- | --- | --- |
| `anonymizeReport` | `false` | Remove page content in the browser before any result is returned/stored |
| `includeEnvironmentData` | `true` | Include technical environment diagnostics; set `false` to exclude them |

With `anonymizeReport: true`:

- the page URL is replaced with the `[anonymized]` sentinel and the page title with a hash derived from it;
- title/referrer text, meta description/robots, Open Graph items, structured data, heading text, inventory URLs and debug output are removed;
- failing-element HTML is reduced to its tag name and CSS selector/JS path/XPath to index-based skeletons (tag names and child positions only — no ids, classes, attribute values or text predicates), so an element can still be located by position;
- message parameters are blanked except allowlisted technical values (numbers/counts, tag and attribute names, colors, language values), and contrast data is kept while console/performance-API details are dropped;
- runtime issues are sent/stored without messages, stack traces, source locations, network/resource URLs, console tail or user-event log, with regenerated dedupe keys; session-replay recording is disabled entirely and Web Vitals are not collected.

Environment diagnostics (User-Agent and high-entropy client hints, language, character set, hardware concurrency, touch support, OS CPU, media-query features, screen/viewport info — plus `userAgent`/`viewport` in issue context) are **retained by default** even in anonymized mode, for configuration statistics. Set `includeEnvironmentData: false` to exclude them as well; combined with `anonymizeReport: true` that is the strict data-minimization profile. The environment toggle also works independently of anonymization.

Note that anonymization here is page-content minimization, not a guarantee that every remaining field is anonymous: technical identifiers, diagnostic-field combinations and timestamps can still support correlation in a particular deployment.

### Auditor options exposed by this server

The server configures the vendored auditor bundle per tool call:

| Auditor option | MCP exposure | Default |
| --- | --- | --- |
| `asyncRunner` | fixed `false` (single-shot snapshot) | `false` |
| `standards`, `auditTypes`, `wcagLevels`, `wcagVersions`, `wcagCriteria` | filter parameters (see above) | all rules |
| `anonymizeReport` | privacy parameter on audit/capture tools | `false` |
| `includeEnvironmentData` | privacy parameter on audit/capture tools | `true` |
| `collectIssues`, `issuesTransport: 'local'` | fixed for `capture_page_issues` | enabled/local |
| `issueCollectors` (`browserReports`, `consoleErrors`, `consoleWarnings`, `jsErrors`, `network`, `pageLoad`, `resources`, `userEvents`) | `collectors` object on `capture_page_issues` | all enabled |
| `webmcp` | not set by this server (in-page only, when a site embeds the auditor) | `false` |

Options not listed (e.g. sidebar UI, DOM-change watching, feedback/screenshot uploads, manual exports) belong to the embedded-auditor experience and are not used by this server's snapshot audits — see *Limitations vs. embedded auditor* below.

## Runtime issues (errors, network failures, console errors)

SiteLint captures runtime issues from live pages — JS errors, failed network requests, console errors/warnings, failed resource loads, browser reports, and page-load thresholds. Each issue carries a **user events log** (clicks, scrolls, navigation) that reproduces the "steps to reproduce".

### Tools and purpose

| Tool | Purpose |
| --- | --- |
| `capture_page_issues` | Load a URL with Puppeteer, inject the auditor with collection enabled, wait, return captured issues inline. Works offline, no platform account needed. |
| `list_issues` | List issues for a site token (paginated; supports `q`, `type`, `severity`, `url`, `since`, `until`, `sortBy`, `skip`, `limit`). Requires the platform connection. |
| `get_issue` | Full detail for one issue group: stack trace, user events log, network context. Requires the platform connection. |

### Typical agent workflow

1. **Reproduce** — open the page in your browser (or run `capture_page_issues`), trigger the bug.
2. **Capture** — issues are captured automatically (extension: while browsing; page-load injection: sent to the platform; bookmarklet: stored locally).
3. **Query** — ask your agent:
   > "List the issues for site token X"
   > "Get the issue with fingerprint Y — show me the stack trace and steps to reproduce"
4. **Fix** — the agent reads the source file from the stack trace (`location.filename` / `sourceLocation`), applies the fix, and confirms.

### Example prompts

- *"List recent runtime issues for my site (token `abc123`), filter by `type: network_failure`"*
- *"Get issue group `6453...` — what were the steps to reproduce?"*
- *"Capture issues from `https://example.com/checkout` and tell me what broke"*
- *"The console shows a TypeError on the payment page. Find it in the issues and fix the source."*

### Notes

- Issues are **local-first**: stored in the page (localStorage) unless explicitly sent to the platform. The extension stores them in the browser; the MCP server works fully offline.
- Deduplication is by fingerprint (type + message + stack + source) — repeated occurrences increment `count`, not new rows.
- The events log is capped at 30 entries per issue; console tail at 50 entries.

## Resources

| URI | Description |
| --- | --- |
| `auditor://standards` | Supported WCAG criteria with levels |
| `auditor://report/{id}` | Full JSON report from a previous audit |

## Configuration

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `AUDITOR_BROWSER_PATH` | Automatic detection | Optional custom Chromium/Chrome executable path |
| `AUDITOR_CONCURRENCY` | `3` | Max concurrent audit pages (hard cap) |
| `AUDITOR_TIMEOUT` | `30000` | Navigation/render timeout (ms) |
| `AUDITOR_HEADLESS` | `true` | Set `false` to see browser |
| `AUDITOR_TRANSPORT` | `stdio` | `stdio` or `sse` |
| `AUDITOR_PORT` | `3100` | Port for SSE transport |
| `AUDITOR_PLATFORM_URL` | `https://platform.sitelint.com` | Base URL of the SiteLint platform; the API is served at `<url>/api/v1` (used by `list_issues` / `get_issue`) |
| `AUDITOR_ACCESS_TOKEN` | unset | Platform access token (bearer) for `list_issues` / `get_issue` |
| `AUDITOR_MCP_CONFIG` | unset | Explicit JSON config file path (replaces the default file locations) |

### SiteLint platform connection

The audit tools (`audit_url`, `audit_html`, `check_wcag_criterion`, `capture_page_issues`) work offline. The issue tools `list_issues` and `get_issue` read runtime issues from the SiteLint platform and therefore need a platform URL and an access token.

- `AUDITOR_PLATFORM_URL` is the base URL of the platform deployment; the tools call `<url>/api/v1/issues/...`. It defaults to production (`https://platform.sitelint.com`); only change it when you target another deployment.
- `AUDITOR_ACCESS_TOKEN` is the bearer token the platform API accepts for your user. Without it, `list_issues` / `get_issue` answer `No access or refresh token has been provided`.
- The token is a secret: pass it through environment variables or the config file, never through a committed `args` array in a shared repository.

Typical local setup for an MCP client:

```json
{
  "mcpServers": {
    "sitelint-auditor": {
      "command": "npx",
      "args": ["-y", "@sitelint/auditor-mcp"],
      "env": {
        "AUDITOR_PLATFORM_URL": "https://platform.sitelint.com",
        "AUDITOR_ACCESS_TOKEN": "<your platform bearer token>"
      }
    }
  }
}
```

For opencode the key is `environment` instead of `env` (see [opencode](#opencode)).

### Configuration file

Instead of repeating environment variables in every MCP client, store them once in a JSON file:

```bash
npx @sitelint/auditor-mcp init
```

The `init` wizard asks for the platform URL, the access token (hidden input) and an optional browser path, then writes the user config file with `0600` permissions.

File locations, in increasing precedence:

| Path | Purpose |
| --- | --- |
| `~/.config/sitelint/auditor-mcp.json` (`$XDG_CONFIG_HOME`, `%APPDATA%` on Windows) | User-wide defaults shared by every MCP client |
| `./auditor-mcp.config.json` | Per-project overrides (do not commit it if it contains a token) |
| `$AUDITOR_MCP_CONFIG` | Explicit file that replaces both default locations |

Example:

```json
{
  "accessToken": "<your platform bearer token>",
  "platformUrl": "https://platform.sitelint.com"
}
```

Supported keys: `accessToken`, `browserPath`, `bundlePath`, `concurrency`, `headless`, `platformUrl`, `port`, `timeout`, `transport`. Unknown keys and values of the wrong type are ignored; invalid JSON stops startup with a clear error.

Precedence for every option: **CLI flags > environment variables > project config file > user config file > built-in defaults**.

### SSE / HTTP transport

Run the server over Streamable HTTP instead of stdio:

```bash
AUDITOR_TRANSPORT=sse AUDITOR_PORT=3100 npm start
```

The server listens on `127.0.0.1:3100` and accepts MCP requests via `POST /`. Host and Origin headers are validated (localhost only). Graceful shutdown on SIGINT/SIGTERM closes the browser and the HTTP server.

Client config:

```json
{
  "mcpServers": {
    "sitelint-auditor": {
      "url": "http://127.0.0.1:3100"
    }
  }
}
```

### CLI flags

```cli
auditor-mcp --bundle ./custom-bundle.js --timeout 60000 --headless false
```

| Flag | Env equivalent |
| --- | --- |
| `--browser <path>` | `AUDITOR_BROWSER_PATH` |
| `--concurrency <n>` | `AUDITOR_CONCURRENCY` |
| `--timeout <ms>` | `AUDITOR_TIMEOUT` |
| `--headless <bool>` | `AUDITOR_HEADLESS` |
| `--bundle <path>` | — |
| `--transport <stdio \| sse>` | `AUDITOR_TRANSPORT` |
| `--port <n>` | `AUDITOR_PORT` |
| `--platform-url <url>` | `AUDITOR_PLATFORM_URL` |
| `--access-token <token>` | `AUDITOR_ACCESS_TOKEN` |

Run `auditor-mcp init` for interactive setup (see [Configuration file](#configuration-file)).

## Integration guides

### opencode

Add to `~/.config/opencode/opencode.json`:

```json
{
  "mcp": {
    "sitelint-auditor": {
      "type": "local",
      "command": ["npx", "-y", "@sitelint/auditor-mcp"]
    }
  }
}
```

Connected to the SiteLint platform (`list_issues` / `get_issue`):

```json
{
  "mcp": {
    "sitelint-auditor": {
      "type": "local",
      "command": ["npx", "-y", "@sitelint/auditor-mcp"],
      "environment": {
        "AUDITOR_PLATFORM_URL": "https://platform.sitelint.com",
        "AUDITOR_ACCESS_TOKEN": "<your platform bearer token>"
      }
    }
  }
}
```

Or omit `environment` and put the same values in the config file (`auditor-mcp init`).

For a local build:

```json
{
  "mcp": {
    "sitelint-auditor": {
      "type": "local",
      "command": ["node", "/path/to/auditor-mcp/dist/cli.js"]
    }
  }
}
```

With custom Chromium:

```json
{
  "mcp": {
    "sitelint-auditor": {
      "type": "local",
      "command": ["npx", "-y", "@sitelint/auditor-mcp"],
      "environment": {
        "AUDITOR_BROWSER_PATH": "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "AUDITOR_TIMEOUT": "60000"
      }
    }
  }
}
```

### Claude Desktop

Edit `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "sitelint-auditor": {
      "command": "npx",
      "args": ["-y", "@sitelint/auditor-mcp"],
      "env": {
        "AUDITOR_PLATFORM_URL": "https://platform.sitelint.com",
        "AUDITOR_ACCESS_TOKEN": "<your platform bearer token>"
      }
    }
  }
}
```

### Claude Code

#### Plugin (recommended)

```shell
/plugin marketplace add sitelint/auditor-mcp
/plugin install auditor-mcp@sitelint
```

#### Manual

```shell
claude mcp add sitelint-auditor -- npx -y @sitelint/auditor-mcp
```

### Codex

#### Plugin (recommended for Codex)

```shell
codex plugin marketplace add sitelint/auditor-mcp
codex plugin add auditor-mcp@sitelint
```

#### Manual installation for Codex

```shell
codex mcp add sitelint-auditor -- npx -y @sitelint/auditor-mcp
```

### ZCode

```json
{
  "sitelint-auditor": {
    "type": "stdio",
    "command": "npx",
    "args": [
      "-y",
      "@sitelint/auditor-mcp@latest"
    ]
  }
}
```

### VS Code (Cline)

In Cline extension settings → MCP Servers:

```json
{
  "sitelint-auditor": {
    "command": "npx",
    "args": ["-y", "@sitelint/auditor-mcp"]
  }
}
```

### VS Code (Continue)

In `~/.continue/config.json`:

```json
{
  "experimental": {
    "mcpServers": {
      "sitelint-auditor": {
        "command": "npx",
        "args": ["-y", "@sitelint/auditor-mcp"]
      }
    }
  }
}
```

### AnythingLLM

```json
{
  "mcpServers": {
    "sitelint-auditor": {
      "command": "npx",
      "args": ["-y", "@sitelint/auditor-mcp"]
    }
  }
}
```

### Other MCP clients

Any MCP client can connect. Use `stdio` transport (default) for local tools, or `AUDITOR_TRANSPORT=sse` with `AUDITOR_PORT=3100` for remote.

## Build from source

```bash
git clone <repo>
cd auditor-mcp
npm install
npm run build

# Bundle the auditor engine
cp /path/to/auditor/dist/auditor.bundle.js vendor/
cp /path/to/auditor/app/translations/en-us.json vendor/translations/
```

## Requirements

- Node.js 20+
- Chromium or Chrome (detected automatically, or downloaded by Puppeteer during
  installation/on the first audit if needed)
- SiteLint Auditor bundle (vendored as `vendor/auditor.bundle.js`)

## How it works

1. Launches headless Chromium via Puppeteer (single browser, pages capped by `AUDITOR_CONCURRENCY`)
2. Loads the target page and waits for it to settle (bounded by `AUDITOR_TIMEOUT`)
3. Injects the SiteLint Auditor JS bundle into the page
4. Runs a **single-shot audit** against the current DOM state
5. Formats results into a concise text report with grouping and truncation for long outputs
6. Stores full JSON as a resource accessible via `auditor://report/{id}`

Navigation failures, timeouts, and browser-launch errors are returned as readable messages rather than raw exceptions.

### Limitations vs. embedded auditor

When SiteLint Auditor is embedded directly into a website via `<script>`, it watches for DOM mutations, re-tests dynamically loaded content, and provides an interactive sidebar UI. The MCP server does **not** do any of that — it takes a one-time snapshot of the page at the moment of injection. Content loaded after the audit starts (lazy images, infinite scroll, SPA route transitions) is not evaluated. For SPAs or pages with heavy dynamic content, consider waiting for full render before calling the tool.

## WebMCP (in-page tools)

WebMCP turns the page itself into a tool server: the site exposes client-side functions with
JSON schemas, and a browser agent invokes them directly in the open tab. No stdio/SSE transport,
no headless browser, no server deployment.

When the auditor is embedded via `<script>` with the `webmcp` option enabled, it registers:

| Tool | Description |
| --- | --- |
| `sitelint_run_audit` | Runs a full audit of the live page; returns score and issue totals |
| `sitelint_get_reports` | Issues from the last audit with translated messages and element locators (`jsPath`, `cssSelector`, `xpath`); filters `ruleId`, `severity`, `standard`; paginated via `offset`/`limit` (default 25, max 100) |
| `sitelint_list_rules` | All registered rules with id, severity, standard and WCAG level |
| `sitelint_highlight_issue` | Scrolls to and visually highlights the element for an issue `jsPath` returned by `sitelint_get_reports` |

Enabling from page code:

```js
auditor.config({ webmcp: true });
auditor.run();
```

The flag is opt-in and defaults to `false`. Registration is feature-detected: browsers without
`document.modelContext` silently skip it and the auditor behaves exactly as before.

### When to use WebMCP instead of this server

- **Live page state** — audits SPAs, authenticated views, and content rendered after load; the
  server only snapshots the initial DOM (see *Limitations vs. embedded auditor* above).
- **Fix-and-verify loop** — the agent changes the page, re-runs `sitelint_run_audit`, and uses
  `sitelint_highlight_issue` to show the user what remains — all inside the user's tab.
- **Assistive and browser-agent workflows** — the agent and the user share one context.

### Requirements for WebMCP

- Chromium 146+ with WebMCP enabled (`chrome://flags/#enable-webmcp-testing` in preview builds;
  Chrome 150+ exposes the producer API on `document.modelContext`)
- Secure context (HTTPS)
- Tools are visible to same-origin consumers only; cross-origin exposure requires the `tools`
  permissions policy plus `exposedTo` at registration

WebMCP complements this server rather than replacing it: headless audits of arbitrary URLs (CI,
batch checks, sites that do not embed the auditor) stay on `@sitelint/auditor-mcp`; in-browser
agents driving a live site use the WebMCP tools.
