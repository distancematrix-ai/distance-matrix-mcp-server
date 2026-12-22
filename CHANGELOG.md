# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/).

## 0.2.3 — 2026-12-22

- Internal changes only.

## 0.2.2 — 2026-12-15

- Internal changes only.

## 0.2.1 — 2026-12-09

- Internal changes only.

## 0.2.0 — 2026-12-03

First public release.

- Tools: `distance_matrix`, `travel_time`, `geocode`, `reverse_geocode`, each with an `outputSchema`, a short text summary and `structuredContent`.
- `quality: "fast"` switches a call to the Distancematrix.ai Fast API.
- Local mode over stdio (`npx -y @distancematrix-ai/mcp-server`), with the key from `DISTANCEMATRIX_API_KEY` and an optional `DISTANCEMATRIX_GEOCODING_KEY`.
- Remote mode over Streamable HTTP (`distancematrix-mcp-http`), with the key in `Authorization: Bearer` or `X-API-Key`, per-key and per-process concurrency limits, Host and Origin checks, `/healthz` and graceful shutdown.
- Claude Desktop bundle (`make bundle`) and a Dockerfile for the remote server.
