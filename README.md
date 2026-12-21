# Distancematrix.ai MCP Server: Distance Matrix and Geocoding

[![distancematrix-ai/distance-matrix-mcp-server MCP server](https://glama.ai/mcp/servers/distancematrix-ai/distance-matrix-mcp-server/badges/score.svg)](https://glama.ai/mcp/servers/distancematrix-ai/distance-matrix-mcp-server)

Bring real-world location intelligence to your AI agents.

The official [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server for [DistanceMatrix.ai](https://distancematrix.ai/?utm_source=mcp&utm_medium=readme) gives AI assistants such as Claude, Cursor, and VS Code access to reliable travel times, distances, and geographic coordinates.

From everyday location queries to large-scale logistics and delivery operations, our Distance Matrix and Geocoding APIs provide accurate, up-to-date location data at an affordable price.

## What you can do

- Calculate travel times and distances between multiple origins and destinations using real-world road data.
- Get driving times with live traffic for a chosen departure time.
- Choose your travel mode — driving, walking, or cycling.
- Convert addresses into coordinates and vice versa with forward and reverse geocoding.
- Access location data worldwide with 99% global coverage and customers in over 100 countries.
- Scale your applications cost-effectively with API throughput ranging from 5 to 500 elements per second.

## Get your API key

1. [Sign in or create a free account](https://account.distancematrix.ai/login/?utm_source=mcp&utm_medium=readme).
2. Copy the API key from the dashboard.
3. Replace `YOUR_API_KEY` with your key in the configuration below.

## Tools

| Tool              | API             | Required                                                               | Optional                                                                                                                                       |
| ----------------- | --------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `distance_matrix` | Distance Matrix | `origins: string[]`, `destinations: string[]` (addresses or `lat,lng`) | `mode` (driving / walking / bicycling), `departure_time`, `arrival_time`, `quality` (accurate / fast), `units` (metric / imperial), `language` |
| `travel_time`     | Distance Matrix | `origin`, `destination`                                                | `mode`, `departure_time`, `units`, `language`                                                                                                  |
| `geocode`         | Geocoding       | `address`                                                              | `quality`, `language`                                                                                                                          |
| `reverse_geocode` | Geocoding       | `lat`, `lng`                                                           | `quality`, `language`                                                                                                                          |

- `departure_time` / `arrival_time`: `"now"` or ISO 8601 with a timezone, e.g. `2030-01-15T08:00:00+02:00`. For driving with `quality: "accurate"` they add `duration_in_traffic_s` when traffic data is available. `distance_matrix` takes one of the two, not both.
- `quality: "fast"` uses the Distancematrix.ai Fast API, a lighter and quicker option: durations without live traffic, addresses in their local language.
- Every tool is read-only (`readOnlyHint: true`, `openWorldHint: true`) and returns a short text summary and, on success, `structuredContent` that matches the advertised `outputSchema`.
- `distance_matrix` accepts up to 625 elements (25 × 25) per call by default (`DM_MAX_ELEMENTS`). A matrix above the key's per-request element limit, or with addresses too long for one request, is refused with an error that explains which limit was hit, so the agent can use fewer locations or coordinates.

## Install

The server runs on your computer (`npx -y @distancematrix-ai/mcp-server`) and reads the key from an environment variable. The `npx` setups need Node.js 22.12 or newer.

Replace `YOUR_API_KEY` with your key in every example.

### One click

- **Cursor:** [Install in Cursor](https://cursor.com/install-mcp?name=distancematrix&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBkaXN0YW5jZW1hdHJpeC1haS9tY3Atc2VydmVyIl0sImVudiI6eyJESVNUQU5DRU1BVFJJWF9BUElfS0VZIjoiWU9VUl9BUElfS0VZIn19)
- **VS Code:** [Install in VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522distancematrix%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540distancematrix-ai%252Fmcp-server%2522%255D%252C%2522env%2522%253A%257B%2522DISTANCEMATRIX_API_KEY%2522%253A%2522YOUR_API_KEY%2522%257D%257D)

The links install a config with a `YOUR_API_KEY` placeholder; replace it with your key after installing.

### Claude Desktop

**Extension:** download the `.mcpb` file from [Releases](https://github.com/distancematrix-ai/distance-matrix-mcp-server/releases), then in Claude Desktop open Settings → Desktop app → Extensions → Advanced settings → Install Extension, select the file and enter your API key.

**Or manually,** in `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "distancematrix": {
      "command": "npx",
      "args": ["-y", "@distancematrix-ai/mcp-server"],
      "env": { "DISTANCEMATRIX_API_KEY": "YOUR_API_KEY" }
    }
  }
}
```

### Claude Code

```sh
claude mcp add distancematrix --env DISTANCEMATRIX_API_KEY=YOUR_API_KEY -- npx -y @distancematrix-ai/mcp-server
```

### Cursor

`~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (project):

```json
{
  "mcpServers": {
    "distancematrix": {
      "command": "npx",
      "args": ["-y", "@distancematrix-ai/mcp-server"],
      "env": { "DISTANCEMATRIX_API_KEY": "YOUR_API_KEY" }
    }
  }
}
```

### VS Code (Copilot)

`.vscode/mcp.json`:

```json
{
  "servers": {
    "distancematrix": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@distancematrix-ai/mcp-server"],
      "env": { "DISTANCEMATRIX_API_KEY": "${input:distancematrix-key}" }
    }
  },
  "inputs": [
    { "id": "distancematrix-key", "type": "promptString", "description": "Distancematrix.ai API key", "password": true }
  ]
}
```

### Windsurf

`~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "distancematrix": {
      "command": "npx",
      "args": ["-y", "@distancematrix-ai/mcp-server"],
      "env": { "DISTANCEMATRIX_API_KEY": "YOUR_API_KEY" }
    }
  }
}
```

## Example prompts

1. "Which of our warehouses in Haifa, Acre and Karmiel is closest by car to these 5 delivery addresses?"
2. "How long does it take to drive from Tel Aviv to Jerusalem if I leave at 8am tomorrow?"
3. "Assign each of these 4 couriers to the nearest of these 6 orders."
4. "What are the coordinates of Dizengoff St 50, Tel Aviv?"
5. "What is at the point 51.5034, -0.1276?"

Example answer to prompt 2:

> About 55 minutes to drive 70.5 km from Tel Aviv to Jerusalem, leaving at 8:00. The usual time is about 1 h 06 min. Results vary with traffic.

## Configuration

| Variable                       | Default                            | Purpose                                                                                                          |
| ------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `DISTANCEMATRIX_API_KEY`       | —                                  | Key for the Distance Matrix API (local mode)                                                                     |
| `DISTANCEMATRIX_GEOCODING_KEY` | `DISTANCEMATRIX_API_KEY`           | Separate key for the Geocoding API, if different (local mode)                                                    |
| `DM_API_BASE_URL`              | `https://api.distancematrix.ai`    | API host for `quality: accurate`                                                                                 |
| `DM_API_FAST_BASE_URL`         | `https://api-v2.distancematrix.ai` | API host for `quality: fast`                                                                                     |
| `DM_MAX_ELEMENTS`              | `625`                              | Maximum origins × destinations per `distance_matrix` call; the API also enforces the key's own per-request limit |
| `DM_TIMEOUT_MS`                | `30000`                            | Timeout of one API request                                                                                       |
| `DM_CALL_DEADLINE_MS`          | `50000`                            | Time budget of one tool call, including the 429 retry                                                            |
| `DM_MAX_URL_LENGTH`            | `6000`                             | Maximum API request URL length; a matrix whose addresses need a longer one is refused before calling the API     |

Remote mode (`distancematrix-mcp-http`) additionally reads:

| Variable                 | Default                           | Purpose                                                                                                                                             |
| ------------------------ | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HOST` / `PORT`          | `127.0.0.1` / `3000`              | Listen address                                                                                                                                      |
| `DM_ALLOWED_HOSTS`       | localhost names                   | Allowed `Host` header hostnames (no port), e.g. `mcp.example.com`. Required when `HOST` is not a loopback address                                   |
| `DM_ALLOWED_ORIGINS`     | `localhost`, `127.0.0.1`, `[::1]` | Allowed browser `Origin` hostnames; requests without `Origin` are allowed. CORS preflight is not supported, so browser-based clients cannot connect |
| `DM_KEY_MAX_CONCURRENT`  | `16`                              | Requests of one API key in progress at the same time; more get `429`                                                                                |
| `DM_MAX_CONCURRENT`      | `256`                             | Requests in progress at the same time in one server process, across all keys; more get `503`                                                        |
| `DM_SHUTDOWN_DELAY_MS`   | `5000`                            | After SIGTERM/SIGINT, how long `/healthz` answers `503` while requests are still served, so the proxy stops sending new ones                        |
| `DM_SHUTDOWN_TIMEOUT_MS` | `50000`                           | Then, the longest wait for in-flight requests; the server exits as soon as they are answered                                                        |

Routes: `POST /mcp` (MCP endpoint; one JSON-RPC message per request, bodies up to 64 KB), `GET /` (short description), `GET /healthz` (`ok`, or `503` during the shutdown delay). The `Dockerfile` builds an image of the remote server.

## Errors

Errors come back as tool results with `isError: true` and a message that tells the agent what to do next: missing key (signup link), rejected key or exhausted plan (dashboard, signup and pricing links), HTTP 429 (one automatic retry, then "try again later"), unresolvable addresses and failed pairs (named), oversize matrices (actual size, and the key's limit when the API reports it), addresses too long for the API (HTTP 414), API timeouts and the per-call time budget (with advice that fits the tool).

## Logging

The server writes JSON lines to stderr; they never include your API key or tool arguments such as addresses or coordinates.

Requests to the API carry `User-Agent: distancematrix-mcp/<version>`.

## Development

`make` lists every task; the common ones:

```sh
make install      # npm ci
make check        # lint (oxlint, type-aware), formatting (Prettier), type-check, tests against an in-memory fake of the API
make format       # format the code and docs with Prettier
make test-e2e     # tests against the live API; needs DM_E2E_KEY
make run-http     # remote server on http://127.0.0.1:3000/mcp
make inspector    # MCP Inspector on the stdio server; needs DISTANCEMATRIX_API_KEY
make bundle       # Claude Desktop bundle: release/distancematrix-mcp-<version>.mcpb
```

`mcpb/manifest.json` is a template: `make bundle` replaces its `$VERSION` with the version from `package.json`.

In MCP Inspector you can also connect to the remote server at `http://127.0.0.1:3000/mcp` with an `X-API-Key` header.

The server targets MCP protocol revision 2026-07-28 via `@modelcontextprotocol/server` v2 and still serves 2025-era clients. It needs Node.js 22.12 or newer; CI runs on Node.js 22, 24 and 26, and the Docker image uses Node.js 26.

## Privacy

When you use the tools, your API key and the addresses, coordinates and travel options in your request are sent to the Distancematrix.ai API. The local MCP server does not store your API key, and its logs do not include addresses or coordinates. Distancematrix.ai processes API requests as described in the [Privacy Policy](https://distancematrix.ai/privacy).

## Glama listing

This server is listed on [Glama](https://glama.ai/mcp/servers/distancematrix-ai/distance-matrix-mcp-server). There you can browse its tools, check its quality score, and test it online with the MCP Inspector before you install it.

## Useful links

- **Calculate distances and travel times:** [Distance Matrix API documentation](https://distancematrix.ai/distance-matrix-api)
- **Convert addresses and coordinates:** [Geocoding API documentation](https://distancematrix.ai/geocoding-api)
- **Plans and costs:** [Pricing](https://distancematrix.ai/pricing)

## Support

- **Bugs and feature requests:** [GitHub Issues](https://github.com/distancematrix-ai/distance-matrix-mcp-server/issues)
- **Questions about the API and plans:** [Support page](https://distancematrix.ai/contact-us)
- **More questions:** email us at [support@distancematrix.ai](mailto:support@distancematrix.ai)

## License

MIT
