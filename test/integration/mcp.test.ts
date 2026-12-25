import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { describe, it } from "node:test";
import { CLI, fixtureUrl } from "../helpers.js";

interface JsonRpc {
  jsonrpc: "2.0";
  id?: number;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { message: string };
}

class McpClient {
  private buf = "";
  private pending = new Map<number, { resolve: (v: JsonRpc) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  readonly child: ChildProcessWithoutNullStreams;
  stderr = "";

  constructor() {
    this.child = spawn(process.execPath, [CLI, "mcp"], { stdio: ["pipe", "pipe", "pipe"] });
    this.child.stdout.on("data", (chunk: Buffer) => this.onData(chunk.toString("utf8")));
    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderr += chunk.toString("utf8");
    });
  }

  private onData(chunk: string) {
    this.buf += chunk;
    while (true) {
      const idx = this.buf.indexOf("\n");
      if (idx === -1) return;
      const line = this.buf.slice(0, idx).replace(/\r$/, "");
      this.buf = this.buf.slice(idx + 1);
      if (!line.trim()) continue;
      const msg = JSON.parse(line) as JsonRpc;
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        this.pending.get(msg.id)!.resolve(msg);
        this.pending.delete(msg.id);
      }
    }
  }

  request(method: string, params?: unknown): Promise<JsonRpc> {
    const id = this.nextId++;
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`MCP timeout for ${method}. stderr: ${this.stderr}`)),
        60000,
      );
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject,
      });
    });
  }

  notify(method: string, params?: unknown) {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  }

  async close() {
    this.child.stdin.end();
    this.child.kill("SIGTERM");
  }
}

describe("mcp server", () => {
  it("lists rules and audits a fixture over stdio", async () => {
    const client = new McpClient();
    try {
      const init = await client.request("initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "renderlint-test", version: "0.0.1" },
      });
      assert.equal(init.error, undefined, JSON.stringify(init.error));
      client.notify("notifications/initialized");

      const listed = await client.request("tools/list");
      const tools = (listed.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
      assert.ok(tools.includes("list_rules"));
      assert.ok(tools.includes("audit_page"));

      const rules = await client.request("tools/call", {
        name: "list_rules",
        arguments: {},
      });
      const rulesText = (rules.result as { content: Array<{ text: string }> }).content[0]!.text;
      assert.match(rulesText, /painted-contrast/);

      const audit = await client.request("tools/call", {
        name: "audit_page",
        arguments: {
          url: fixtureUrl("photo-contrast-fail.html"),
          viewports: "1280x800",
          rules: "painted-contrast",
          includeScreenshot: true,
        },
      });
      const content = (audit.result as { content: Array<{ type: string; text?: string; data?: string }> }).content;
      const text = content.find((c) => c.type === "text")?.text ?? "";
      assert.match(text, /painted-contrast/);
      assert.ok(content.some((c) => c.type === "image" && (c.data?.length ?? 0) > 20));
    } finally {
      await client.close();
    }
  });
});
