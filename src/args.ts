import { RULE_IDS, RenderlintError, type RuleId } from "./types.js";
import { parseViewports } from "./viewports.js";
import type { ViewportSize } from "./types.js";

export interface CliArgs {
  command: "audit" | "mcp" | "help";
  url?: string;
  outDir?: string;
  json: boolean;
  strict: boolean;
  baselinePath?: string;
  updateBaseline: boolean;
  rules?: RuleId[];
  ignore?: RuleId[];
  viewports: ViewportSize[];
}

export function parseRuleList(value: string | undefined, flag: string): RuleId[] | undefined {
  if (value === undefined) return undefined;
  const ids = value.split(",").map((s) => s.trim()).filter(Boolean);
  if (ids.length === 0) {
    throw new RenderlintError(`${flag} requires at least one rule id.`);
  }
  for (const id of ids) {
    if (!(RULE_IDS as readonly string[]).includes(id)) {
      throw new RenderlintError(`Unknown rule "${id}". Known rules: ${RULE_IDS.join(", ")}`);
    }
  }
  return ids as RuleId[];
}

export function parseArgv(argv: string[]): CliArgs {
  const args = argv.slice(2);
  if (args.length === 0 || args[0] === "-h" || args[0] === "--help") {
    return {
      command: "help",
      json: false,
      strict: false,
      updateBaseline: false,
      viewports: parseViewports(undefined),
    };
  }
  if (args[0] === "mcp") {
    return {
      command: "mcp",
      json: false,
      strict: false,
      updateBaseline: false,
      viewports: parseViewports(undefined),
    };
  }

  let url: string | undefined;
  let outDir: string | undefined;
  let json = false;
  let strict = false;
  let baselinePath: string | undefined;
  let updateBaseline = false;
  let rules: RuleId[] | undefined;
  let ignore: RuleId[] | undefined;
  let viewports = parseViewports(undefined);

  for (let i = 0; i < args.length; i++) {
    const token = args[i]!;
    const next = () => {
      const value = args[++i];
      if (value === undefined) throw new RenderlintError(`Missing value for ${token}`);
      return value;
    };
    switch (token) {
      case "--out":
        outDir = next();
        break;
      case "--json":
        json = true;
        break;
      case "--strict":
        strict = true;
        break;
      case "--baseline":
        baselinePath = next();
        break;
      case "--update-baseline":
        updateBaseline = true;
        break;
      case "--rules":
        rules = parseRuleList(next(), "--rules");
        break;
      case "--ignore":
        ignore = parseRuleList(next(), "--ignore");
        break;
      case "--viewports":
        viewports = parseViewports(next());
        break;
      case "--help":
      case "-h":
        return {
          command: "help",
          json: false,
          strict: false,
          updateBaseline: false,
          viewports,
        };
      default:
        if (token.startsWith("-")) {
          throw new RenderlintError(`Unknown flag: ${token}`);
        }
        if (url) throw new RenderlintError(`Unexpected extra argument: ${token}`);
        url = token;
    }
  }

  if (!url) {
    throw new RenderlintError("A URL is required. Example: npx @pikamut/renderlint https://example.com");
  }
  if (updateBaseline && !baselinePath) {
    throw new RenderlintError("--update-baseline requires --baseline <path>.");
  }

  return {
    command: "audit",
    url,
    outDir,
    json,
    strict,
    baselinePath,
    updateBaseline,
    rules,
    ignore,
    viewports,
  };
}

export const HELP_TEXT = `renderlint — deterministic UI/UX pre-ship QA

Usage:
  renderlint <url> [options]
  renderlint mcp

Arguments:
  url                      http(s):// or file:// URL, or a local HTML path

Options:
  --out <dir>              Write annotated PNGs and a self-contained HTML report
  --json                   Print machine-readable JSON
  --strict                 Treat warnings as failures (exit 1)
  --baseline <path>        Ignore findings present in a baseline file
  --update-baseline        Write current findings to the baseline file
  --rules <ids>            Comma-separated rule ids to run
  --ignore <ids>           Comma-separated rule ids to skip
  --viewports <list>       Comma-separated WIDTHxHEIGHT (default 375x812,1280x800)
  -h, --help               Show this help

Exit codes:
  0  pass
  1  error findings present
  2  invalid input, page load, or runtime failure
`;
