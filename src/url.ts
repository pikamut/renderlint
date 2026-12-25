import { access } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { RenderlintError } from "./types.js";

export async function resolveTargetUrl(input: string): Promise<string> {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new RenderlintError("A URL or local HTML path is required.");
  }

  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    if (/^file:\/\//i.test(trimmed)) {
      const filePath = decodeURIComponent(new URL(trimmed).pathname);
      await assertReadable(filePath);
    }
    return trimmed;
  }

  const resolved = path.resolve(trimmed);
  await assertReadable(resolved);
  return pathToFileURL(resolved).href;
}

async function assertReadable(filePath: string): Promise<void> {
  try {
    await access(filePath);
  } catch {
    throw new RenderlintError(`File not found: ${filePath}`);
  }
}
