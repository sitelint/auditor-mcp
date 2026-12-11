import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveBrowserPath } from './puppeteer/browser-path.js';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(CURRENT_DIR, '..');

export const DEFAULT_PLATFORM_URL = 'https://platform.sitelint.com';
export const CONFIG_FILE_NAME = 'auditor-mcp.json';
export const PROJECT_CONFIG_FILE_NAME = 'auditor-mcp.config.json';
export const CONFIG_FILE_ENV = 'AUDITOR_MCP_CONFIG';

export interface IAuditorMcpConfig {
  browserPath: string;
  browser: 'chrome' | 'firefox';
  concurrency: number;
  timeout: number;
  headless: boolean;
  bundlePath: string;
  transport: 'stdio' | 'sse';
  port: number;
  platformUrl: string;
  accessToken: string | null;
}

/** Keys accepted from a JSON config file; everything else is ignored. */
export type AuditorMcpConfigFile = Partial<
  Pick<
    IAuditorMcpConfig,
    | 'accessToken'
    | 'browserPath'
    | 'bundlePath'
    | 'concurrency'
    | 'headless'
    | 'platformUrl'
    | 'port'
    | 'timeout'
    | 'transport'
  >
>;

export async function loadConfig(): Promise<IAuditorMcpConfig> {
  const fileConfig = loadFileConfig(resolveConfigFilePaths());
  const envConfig = readEnvConfig();
  // Precedence: config file < environment < CLI flags (applied by the caller).
  const layered: AuditorMcpConfigFile = { ...fileConfig, ...envConfig };
  const browser = layered.browserPath
    ? { path: layered.browserPath, browser: 'chrome' as const }
    : await resolveBrowserPath();

  return {
    browserPath: browser.path,
    browser: browser.browser,
    concurrency: layered.concurrency ?? 3,
    timeout: layered.timeout ?? 30000,
    headless: layered.headless ?? true,
    bundlePath: layered.bundlePath ?? resolveBundlePath(),
    transport: layered.transport ?? 'stdio',
    port: layered.port ?? 3100,
    platformUrl: layered.platformUrl ?? DEFAULT_PLATFORM_URL,
    accessToken: layered.accessToken ?? null,
  };
}

export function readEnvConfig(env: NodeJS.ProcessEnv = process.env): AuditorMcpConfigFile {
  const config: AuditorMcpConfigFile = {};

  if (env['AUDITOR_ACCESS_TOKEN']) {
    config.accessToken = env['AUDITOR_ACCESS_TOKEN'];
  }

  if (env['AUDITOR_BROWSER_PATH']) {
    config.browserPath = env['AUDITOR_BROWSER_PATH'];
  }

  if (env['AUDITOR_CONCURRENCY']) {
    config.concurrency = Number.parseInt(env['AUDITOR_CONCURRENCY'], 10);
  }

  if (env['AUDITOR_HEADLESS']) {
    config.headless = env['AUDITOR_HEADLESS'] !== 'false';
  }

  if (env['AUDITOR_PLATFORM_URL']) {
    config.platformUrl = env['AUDITOR_PLATFORM_URL'];
  }

  if (env['AUDITOR_PORT']) {
    config.port = Number.parseInt(env['AUDITOR_PORT'], 10);
  }

  if (env['AUDITOR_TIMEOUT']) {
    config.timeout = Number.parseInt(env['AUDITOR_TIMEOUT'], 10);
  }

  if (env['AUDITOR_TRANSPORT'] === 'stdio' || env['AUDITOR_TRANSPORT'] === 'sse') {
    config.transport = env['AUDITOR_TRANSPORT'];
  }

  return config;
}

/** User config file path: XDG on Linux/macOS, APPDATA on Windows. */
export function getUserConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  if (env['XDG_CONFIG_HOME']) {
    return join(env['XDG_CONFIG_HOME'], 'sitelint', CONFIG_FILE_NAME);
  }

  if (process.platform === 'win32' && env['APPDATA']) {
    return join(env['APPDATA'], 'sitelint', CONFIG_FILE_NAME);
  }

  return join(homedir(), '.config', 'sitelint', CONFIG_FILE_NAME);
}

/**
 * Config files in increasing precedence: user file, then project file.
 * AUDITOR_MCP_CONFIG replaces both with a single explicit file.
 */
export function resolveConfigFilePaths(
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd()
): string[] {
  const explicit = env[CONFIG_FILE_ENV];

  if (explicit) {
    return [explicit];
  }

  return [getUserConfigPath(env), join(cwd, PROJECT_CONFIG_FILE_NAME)];
}

export function loadFileConfig(paths: string[]): AuditorMcpConfigFile {
  let merged: AuditorMcpConfigFile = {};

  for (const path of paths) {
    if (!existsSync(path)) {
      continue;
    }

    // Later files override earlier ones (project over user).
    merged = { ...merged, ...readConfigFile(path) };
  }

  return merged;
}

function readConfigFile(path: string): AuditorMcpConfigFile {
  const raw = readFileSync(path, 'utf8');
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `[auditor-mcp] Invalid JSON in config file ${path}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`[auditor-mcp] Config file ${path} must contain a JSON object`);
  }

  return sanitizeConfigFile(parsed as Record<string, unknown>);
}

/** Drops unknown keys and values of the wrong type so a typo cannot break startup. */
function sanitizeConfigFile(raw: Record<string, unknown>): AuditorMcpConfigFile {
  const config: AuditorMcpConfigFile = {};

  if (typeof raw['platformUrl'] === 'string') {
    config.platformUrl = raw['platformUrl'];
  }

  if (typeof raw['accessToken'] === 'string') {
    config.accessToken = raw['accessToken'];
  }

  if (typeof raw['browserPath'] === 'string') {
    config.browserPath = raw['browserPath'];
  }

  if (typeof raw['bundlePath'] === 'string') {
    config.bundlePath = raw['bundlePath'];
  }

  if (typeof raw['concurrency'] === 'number') {
    config.concurrency = raw['concurrency'];
  }

  if (typeof raw['headless'] === 'boolean') {
    config.headless = raw['headless'];
  }

  if (typeof raw['port'] === 'number') {
    config.port = raw['port'];
  }

  if (typeof raw['timeout'] === 'number') {
    config.timeout = raw['timeout'];
  }

  if (raw['transport'] === 'stdio' || raw['transport'] === 'sse') {
    config.transport = raw['transport'];
  }

  return config;
}

function resolveBundlePath(): string {
  const candidates = [
    join(PROJECT_ROOT, 'vendor', 'auditor.bundle.js'),
    join(PROJECT_ROOT, 'node_modules', '@sitelint', 'auditor', 'dist', 'auditor.bundle.js'),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  const bundled = join(PROJECT_ROOT, 'vendor', 'auditor.bundle.js');
  if (!existsSync(bundled)) {
    throw new Error(
      `auditor.bundle.js not found. Run: cp <auditor-repo>/dist/auditor.bundle.js ${bundled}`
    );
  }

  return bundled;
}

export function parseCliArgs(args: string[]): Partial<IAuditorMcpConfig> {
  const config: Partial<IAuditorMcpConfig> = {};

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] as string;

    switch (arg) {
      case "--browser":
        config.browserPath = args[i + 1] as string;
        i += 1;
        break;
      case '--concurrency':
        config.concurrency = Number.parseInt(args[i + 1] as string, 10);
        i += 1;
        break;
      case '--timeout':
        config.timeout = Number.parseInt(args[i + 1] as string, 10);
        i += 1;
        break;
      case '--headless':
        config.headless = args[i + 1] !== 'false';
        i += 1;
        break;
      case '--bundle':
        config.bundlePath = args[i + 1] as string;
        i += 1;
        break;
      case '--transport':
        config.transport = args[i + 1] as 'stdio' | 'sse';
        i += 1;
        break;
      case '--port':
        config.port = Number.parseInt(args[i + 1] as string, 10);
        i += 1;
        break;
      case '--platform-url':
        config.platformUrl = args[i + 1] as string;
        i += 1;
        break;
      case '--access-token':
        config.accessToken = args[i + 1] as string;
        i += 1;
        break;
      default:
        break;
    }
  }

  return config;
}
