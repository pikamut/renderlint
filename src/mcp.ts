import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { audit, serializeResult } from "./audit.js";
import { RULES } from "./rules.js";
import { parseRuleList } from "./args.js";
import { parseViewports } from "./viewports.js";
import { RenderlintError } from "./types.js";

export async function startMcpServer(): Promise<void> {
  const server = new McpServer({
    name: "renderlint",
    version: "0.1.0",
  });

  server.registerTool(
    "list_rules",
    {
      title: "List renderlint rules",
      description: "Return every supported renderlint rule, severity, description, and threshold.",
      inputSchema: {},
    },
    async () => ({
      content: [{ type: "text", text: JSON.stringify({ rules: RULES }, null, 2) }],
    }),
  );

  server.registerTool(
    "audit_page",
    {
      title: "Audit a page",
      description:
        "Run deterministic renderlint checks against a URL and return findings, CSS fix suggestions, and optional annotated screenshots.",
      inputSchema: {
        url: z.string().describe("http(s)://, file://, or local HTML path"),
        viewports: z
          .string()
          .optional()
          .describe("Comma-separated WIDTHxHEIGHT list, default 375x812,1280x800"),
        rules: z.string().optional().describe("Comma-separated rule ids to run"),
        strict: z.boolean().optional().describe("Treat warnings as errors"),
        includeScreenshot: z
          .boolean()
          .optional()
          .describe("Include annotated PNG screenshots (default true)"),
      },
    },
    async ({ url, viewports, rules, strict, includeScreenshot }) => {
      try {
        const outDir = await mkdtemp(path.join(os.tmpdir(), "renderlint-mcp-"));
        const result = await audit({
          url,
          viewports: parseViewports(viewports),
          rules: parseRuleList(rules, "rules"),
          strict: Boolean(strict),
          includeScreenshot: includeScreenshot !== false,
          screenshotBase64: includeScreenshot !== false,
          outDir,
        });

        const payload = serializeResult(result);
        const content: Array<
          | { type: "text"; text: string }
          | { type: "image"; data: string; mimeType: string }
        > = [{ type: "text", text: JSON.stringify(payload, null, 2) }];

        if (includeScreenshot !== false) {
          for (const vp of result.viewports) {
            if (!vp.screenshotPng) continue;
            content.push({
              type: "image",
              data: vp.screenshotPng.toString("base64"),
              mimeType: "image/png",
            });
          }
        }

        return { content };
      } catch (err) {
        const message = err instanceof RenderlintError ? err.message : (err as Error).message;
        return {
          isError: true,
          content: [{ type: "text", text: message }],
        };
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    transport.onclose = done;
    process.stdin.on("end", done);
    process.stdin.on("close", done);
  });
}
