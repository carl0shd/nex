import { createHash } from "crypto";
import type { AgentAccount } from "@native/db/types";
import {
  DEFAULT_KEYCHAIN_SERVICE,
  defaultConfigDir,
  readCredentialsFile,
} from "@native/usage/credentials";

// Claude Code names the entry after a hash of CLAUDE_CONFIG_DIR, which Nex leaves unset for the default dir.
export function keychainServiceFor(configDir: string): string {
  if (configDir === defaultConfigDir()) return DEFAULT_KEYCHAIN_SERVICE;
  const hash = createHash("sha256").update(configDir).digest("hex").slice(0, 8);
  return `${DEFAULT_KEYCHAIN_SERVICE}-${hash}`;
}

export function resolveKeychainService(account: AgentAccount): string | null {
  if (readCredentialsFile(account.configDir)) return null;
  return keychainServiceFor(account.configDir);
}
