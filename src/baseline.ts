import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BaselineFile, Finding } from "./types.js";
import { RenderlintError } from "./types.js";

export async function loadBaseline(filePath: string): Promise<Set<string>> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as BaselineFile;
    if (!parsed || !Array.isArray(parsed.entries)) {
      throw new RenderlintError(`Baseline file is invalid: ${filePath}`);
    }
    return new Set(parsed.entries.map((e) => e.fingerprint));
  } catch (err) {
    if (err instanceof RenderlintError) throw err;
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return new Set();
    throw new RenderlintError(`Failed to read baseline ${filePath}: ${(err as Error).message}`);
  }
}

export async function writeBaseline(filePath: string, findings: Finding[]): Promise<void> {
  const file: BaselineFile = {
    version: 1,
    updatedAt: new Date().toISOString(),
    entries: findings.map((f) => ({
      fingerprint: f.fingerprint,
      rule: f.rule,
      selector: f.selector,
      viewport: f.viewport,
    })),
  };
  await mkdir(path.dirname(path.resolve(filePath)), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}

export function applyBaseline(
  findings: Finding[],
  known: Set<string>,
): { active: Finding[]; ignored: Finding[] } {
  const active: Finding[] = [];
  const ignored: Finding[] = [];
  for (const finding of findings) {
    if (known.has(finding.fingerprint)) ignored.push(finding);
    else active.push(finding);
  }
  return { active, ignored };
}
