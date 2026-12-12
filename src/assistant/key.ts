// The family's Anthropic API key, kept only on this phone. Separate from
// agent.ts so checking for a key does not load the SDK.
import { NS } from "../config";

const KEY = `${NS}:anthropic-key`;

export function getApiKey(): string | null {
  return localStorage.getItem(KEY);
}

export function setApiKey(key: string | null): void {
  if (key) localStorage.setItem(KEY, key);
  else localStorage.removeItem(KEY);
}
