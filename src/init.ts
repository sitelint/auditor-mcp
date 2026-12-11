import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import type { Interface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import {
  DEFAULT_PLATFORM_URL,
  getUserConfigPath,
  loadFileConfig,
  type AuditorMcpConfigFile
} from './config.js';

const TOKEN_QUESTION = 'Platform access token (input hidden, leave empty to keep current): ';
const URL_QUESTION = `SiteLint platform base URL [${DEFAULT_PLATFORM_URL}] (API root): `;
const BROWSER_QUESTION = 'Browser executable path (leave empty for auto-detection): ';

/**
 * Interactive setup: asks the few questions a user actually cares about and
 * writes the answer to the user-level config file, so every MCP client picks
 * it up without editing JSON by hand.
 */
export async function runInit(): Promise<void> {
  const configPath: string = getUserConfigPath();
  const existing: AuditorMcpConfigFile = loadFileConfig([configPath]);
  const readline: Interface = createInterface({ input: stdin, output: stdout });

  try {
    const platformUrl: string = (await readline.question(URL_QUESTION)).trim();
    const accessToken: string = await askHidden(readline, TOKEN_QUESTION);
    const browserPath: string = (await readline.question(BROWSER_QUESTION)).trim();

    // Keep unrelated keys already present in the file.
    const next: AuditorMcpConfigFile = { ...existing };

    if (platformUrl.length > 0) {
      next.platformUrl = platformUrl;
    }

    if (accessToken.length > 0) {
      next.accessToken = accessToken;
    }

    if (browserPath.length > 0) {
      next.browserPath = browserPath;
    }

    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(configPath, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    // writeFileSync mode is ignored when the file already exists.
    chmodSync(configPath, 0o600);

    stdout.write(`\nSaved ${configPath}\n`);
    stdout.write('Restart your MCP client to pick up the new configuration.\n');
  } finally {
    readline.close();
  }
}

/**
 * readline echoes every typed character; while the token is read we swallow
 * that echo so the secret never lands in the terminal scrollback.
 * Falls back to normal echo if the runtime does not expose the hook.
 */
async function askHidden(readline: Interface, question: string): Promise<string> {
  const mutable = readline as unknown as { _writeToOutput?: (text: string) => void };
  const original = mutable._writeToOutput;

  // Only a terminal echoes input; piping must not go through the masking hook.
  if (readline.terminal !== true || typeof original !== 'function') {
    return (await readline.question(question)).trim();
  }

  mutable._writeToOutput = (text: string): void => {
    if (text.includes('\n') || text.includes('\r')) {
      stdout.write('\n');
    }
  };

  try {
    // Prompt first, then read with echo masked.
    stdout.write(question);

    const answer: string = await readline.question('');

    return answer.trim();
  } finally {
    mutable._writeToOutput = original;
  }
}
