import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseArgv } from "../../src/args.js";
import { parseViewports } from "../../src/viewports.js";
import { RenderlintError } from "../../src/types.js";

describe("cli args", () => {
  it("parses a URL and flags", () => {
    const parsed = parseArgv([
      "node",
      "cli",
      "https://example.com",
      "--json",
      "--strict",
      "--out",
      "out",
      "--viewports",
      "375x812",
      "--rules",
      "painted-contrast,text-overlap",
    ]);
    assert.equal(parsed.command, "audit");
    assert.equal(parsed.url, "https://example.com");
    assert.equal(parsed.json, true);
    assert.equal(parsed.strict, true);
    assert.equal(parsed.outDir, "out");
    assert.deepEqual(parsed.viewports.map((v) => v.label), ["375x812"]);
    assert.deepEqual(parsed.rules, ["painted-contrast", "text-overlap"]);
  });

  it("rejects unknown rules and bad viewports", () => {
    assert.throws(() => parseViewports("phone"), RenderlintError);
    assert.throws(
      () => parseArgv(["node", "cli", "https://example.com", "--rules", "nope"]),
      RenderlintError,
    );
  });

  it("asks for a URL with the scoped npx example", () => {
    assert.throws(
      () => parseArgv(["node", "cli", "--json"]),
      (err: unknown) =>
        err instanceof RenderlintError &&
        err.message === "A URL is required. Example: npx @pikamut/renderlint https://example.com",
    );
  });
});
