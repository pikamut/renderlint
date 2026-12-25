#!/usr/bin/env node
import { HELP_TEXT, parseArgv } from "./args.js";
import { audit, serializeResult } from "./audit.js";
import { startMcpServer } from "./mcp.js";
import { formatTerminal } from "./report/terminal.js";
import { RenderlintError } from "./types.js";

async function main(): Promise<number> {
  let parsed;
  try {
    parsed = parseArgv(process.argv);
  } catch (err) {
    const message = err instanceof RenderlintError ? err.message : (err as Error).message;
    process.stderr.write(`${message}\n`);
    return 2;
  }

  if (parsed.command === "help") {
    process.stdout.write(HELP_TEXT);
    return 0;
  }

  if (parsed.command === "mcp") {
    await startMcpServer();
    return 0;
  }

  try {
    const result = await audit({
      url: parsed.url!,
      viewports: parsed.viewports,
      rules: parsed.rules,
      ignore: parsed.ignore,
      strict: parsed.strict,
      outDir: parsed.outDir,
      baselinePath: parsed.baselinePath,
      updateBaseline: parsed.updateBaseline,
      includeScreenshot: Boolean(parsed.outDir),
    });

    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(serializeResult(result), null, 2)}\n`);
    } else {
      process.stdout.write(`${formatTerminal(result)}\n`);
    }

    return result.ok ? 0 : 1;
  } catch (err) {
    const message = err instanceof RenderlintError ? err.message : (err as Error).message;
    process.stderr.write(`${message}\n`);
    return 2;
  }
}

const code = await main();
process.exit(code);
