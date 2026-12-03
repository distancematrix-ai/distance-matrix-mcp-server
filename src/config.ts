import { readFileSync } from "node:fs";
import * as z from "zod/v4";

export const SERVER_NAME = "distancematrix";
export const VERSION = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))).version;
export const USER_AGENT = `distancematrix-mcp/${VERSION}`;

export interface ApiConfig {
  accurateBaseUrl: string;
  fastBaseUrl: string;
  /** Maximum origins × destinations accepted by distance_matrix in one tool call. */
  maxElements: number;
  /** Timeout of one API request. */
  timeoutMs: number;
  /** Wall-clock budget of one tool call, including the 429 retry. */
  callDeadlineMs: number;
  /** Maximum length of one API request URL; a matrix that needs a longer one is refused. */
  maxUrlLength: number;
}

export interface ApiKeys {
  distance?: string;
  geocoding?: string;
}

type Env = Record<string, string | undefined>;

function positiveInt(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

function nonNegativeInt(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer, got "${raw}"`);
  }
  return value;
}

export function loadApiConfig(env: Env = process.env): ApiConfig {
  return {
    accurateBaseUrl: (env.DM_API_BASE_URL || "https://api.distancematrix.ai").replace(/\/+$/, ""),
    fastBaseUrl: (env.DM_API_FAST_BASE_URL || "https://api-v2.distancematrix.ai").replace(/\/+$/, ""),
    maxElements: positiveInt(env, "DM_MAX_ELEMENTS", 625),
    timeoutMs: positiveInt(env, "DM_TIMEOUT_MS", 30_000),
    callDeadlineMs: positiveInt(env, "DM_CALL_DEADLINE_MS", 50_000),
    maxUrlLength: positiveInt(env, "DM_MAX_URL_LENGTH", 6_000),
  };
}

export function loadEnvKeys(env: Env = process.env): ApiKeys {
  const distance = env.DISTANCEMATRIX_API_KEY?.trim() || undefined;
  const geocoding = env.DISTANCEMATRIX_GEOCODING_KEY?.trim() || undefined;
  return { distance, geocoding: geocoding ?? distance };
}

export interface HttpConfig {
  host: string;
  port: number;
  allowedHosts: string[];
  allowedOrigins: string[];
  /** Requests of one API key that may be in progress at the same time. */
  keyMaxConcurrent: number;
  /** Requests that may be in progress at the same time in this process, across all keys. */
  maxConcurrent: number;
  /** After SIGTERM, how long `/healthz` answers 503 while requests are still served. */
  shutdownDelayMs: number;
  shutdownTimeoutMs: number;
}

export const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "::1"];

function list(env: Env, name: string): string[] {
  return (env[name] ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function loadHttpConfig(env: Env = process.env): HttpConfig {
  const host = env.HOST?.trim() || "127.0.0.1";
  // Host and Origin hostnames arrive lowercased; compare against a lowercased list.
  const allowedHosts = list(env, "DM_ALLOWED_HOSTS").map((name) => name.toLowerCase());
  if (!LOOPBACK_HOSTS.includes(host) && allowedHosts.length === 0) {
    throw new Error(
      "A server bound to a public address must know its public host names: set DM_ALLOWED_HOSTS " +
        "(for example mcp.example.com).",
    );
  }
  return {
    host,
    port: positiveInt(env, "PORT", 3000),
    allowedHosts,
    allowedOrigins: list(env, "DM_ALLOWED_ORIGINS").map((name) => name.toLowerCase()),
    keyMaxConcurrent: positiveInt(env, "DM_KEY_MAX_CONCURRENT", 16),
    maxConcurrent: positiveInt(env, "DM_MAX_CONCURRENT", 256),
    shutdownDelayMs: nonNegativeInt(env, "DM_SHUTDOWN_DELAY_MS", 5_000),
    shutdownTimeoutMs: positiveInt(env, "DM_SHUTDOWN_TIMEOUT_MS", 50_000),
  };
}
