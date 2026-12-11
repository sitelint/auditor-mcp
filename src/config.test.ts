import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONFIG_FILE_ENV,
  PROJECT_CONFIG_FILE_NAME,
  getUserConfigPath,
  loadFileConfig,
  parseCliArgs,
  readEnvConfig,
  resolveConfigFilePaths
} from './config.js';

const writeConfig = (path: string, content: string): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
};

describe('parseCliArgs', () => {
  it('returns an empty object for no arguments', () => {
    expect(parseCliArgs([])).toEqual({});
  });

  it('parses a single string option', () => {
    expect(parseCliArgs(['--browser', '/usr/bin/chromium'])).toEqual({
      browserPath: '/usr/bin/chromium',
    });
  });

  it('parses numeric options', () => {
    expect(
      parseCliArgs(['--concurrency', '5', '--port', '3100', '--timeout', '10000']),
    ).toEqual({
      concurrency: 5,
      port: 3100,
      timeout: 10000,
    });
  });

  it('parses the boolean headless option', () => {
    expect(parseCliArgs(['--headless', 'false'])).toEqual({ headless: false });
    expect(parseCliArgs(['--headless', 'true'])).toEqual({ headless: true });
  });

  it('parses the transport option', () => {
    expect(parseCliArgs(['--transport', 'sse'])).toEqual({ transport: 'sse' });
  });

  it('parses multiple options combined', () => {
    expect(
      parseCliArgs([
        '--bundle',
        '/path/to/bundle.js',
        '--platform-url',
        'https://platform.example.com',
      ]),
    ).toEqual({
      bundlePath: '/path/to/bundle.js',
      platformUrl: 'https://platform.example.com',
    });
  });

  it('parses the platform access token', () => {
    expect(parseCliArgs(['--access-token', 'secret-token'])).toEqual({
      accessToken: 'secret-token',
    });
  });

  it('ignores unknown arguments', () => {
    expect(parseCliArgs(['--unknown', 'value', '--another'])).toEqual({});
  });
});

describe('readEnvConfig', () => {
  it('returns an empty object when nothing is set', () => {
    expect(readEnvConfig({})).toEqual({});
  });

  it('reads platform and transport settings', () => {
    expect(
      readEnvConfig({
        AUDITOR_ACCESS_TOKEN: 'secret-token',
        AUDITOR_PLATFORM_URL: 'https://platform.example.com',
        AUDITOR_TRANSPORT: 'sse',
      } as NodeJS.ProcessEnv),
    ).toEqual({
      accessToken: 'secret-token',
      platformUrl: 'https://platform.example.com',
      transport: 'sse',
    });
  });

  it('ignores an unsupported transport value', () => {
    expect(readEnvConfig({ AUDITOR_TRANSPORT: 'websocket' } as NodeJS.ProcessEnv)).toEqual({});
  });
});

describe('resolveConfigFilePaths', () => {
  it('prefers the explicit AUDITOR_MCP_CONFIG file', () => {
    expect(
      resolveConfigFilePaths({ [CONFIG_FILE_ENV]: '/tmp/custom.json' } as NodeJS.ProcessEnv, '/work'),
    ).toEqual(['/tmp/custom.json']);
  });

  it('returns the user file before the project file', () => {
    expect(resolveConfigFilePaths({ XDG_CONFIG_HOME: '/xdg' } as NodeJS.ProcessEnv, '/work')).toEqual([
      '/xdg/sitelint/auditor-mcp.json',
      '/work/auditor-mcp.config.json',
    ]);
  });

  it('falls back to ~/.config when XDG_CONFIG_HOME is unset', () => {
    expect(getUserConfigPath({} as NodeJS.ProcessEnv).endsWith('/.config/sitelint/auditor-mcp.json')).toBe(
      true,
    );
  });
});

describe('loadFileConfig', () => {
  it('merges files with the later file winning and drops unknown keys', () => {
    const dir = mkdtempSync(join(tmpdir(), 'auditor-mcp-config-'));
    const userFile = join(dir, 'user.json');
    const projectFile = join(dir, PROJECT_CONFIG_FILE_NAME);

    writeConfig(userFile, JSON.stringify({ platformUrl: 'https://user.example.com', timeout: 1000 }));
    writeConfig(
      projectFile,
      JSON.stringify({
        accessToken: 'project-token',
        platformUrl: 'https://project.example.com',
        unknownKey: 'ignored',
      }),
    );

    expect(loadFileConfig([userFile, projectFile])).toEqual({
      accessToken: 'project-token',
      platformUrl: 'https://project.example.com',
      timeout: 1000,
    });
  });

  it('skips missing files', () => {
    expect(loadFileConfig(['/nonexistent/auditor-mcp.json'])).toEqual({});
  });

  it('throws a clear error for invalid JSON', () => {
    const dir = mkdtempSync(join(tmpdir(), 'auditor-mcp-config-'));
    const file = join(dir, 'broken.json');

    writeConfig(file, '{ broken');

    expect(() => loadFileConfig([file])).toThrow(/Invalid JSON in config file/);
  });

  it('rejects a non-object payload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'auditor-mcp-config-'));
    const file = join(dir, 'array.json');

    writeConfig(file, '["nope"]');

    expect(() => loadFileConfig([file])).toThrow(/must contain a JSON object/);
  });
});
