# renderlint

DOM layout linters and `axe-core` skip text contrast whenever glyphs sit on a photo, CSS gradient, glassmorphism, or overlapping layer. They also miss clipped descenders (`g`, `y`, `p`, `j`) because they measure boxes, not ink. **renderlint** paints the page in Chromium, hides the glyphs, samples the pixels that were actually behind the text, and returns deterministic pass/fail results with selectors, measured values, CSS fixes, and annotated screenshots.

No LLM. No API key. No baseline image required.

![Annotated painted-contrast audit](docs/assets/example-audit.png)

## Quickstart

```bash
npx @pikamut/renderlint https://example.com
npx @pikamut/renderlint ./page.html --out ./renderlint-report
```

Default viewports are `375x812` and `1280x800`. Exit `0` means pass, `1` means error findings, `2` means the run itself failed.

## Rules

| Rule | Default | What it measures |
| --- | --- | --- |
| `painted-contrast` | error | WCAG 2.1 contrast of each text run against the 10th-percentile worst painted pixels behind the text, clipped to the element box. Threshold 4.5:1, or 3.0:1 for large text (≥24px, or ≥18.66px bold). |
| `clipped-descender` | error | Canvas `measureText` ink bounds vs the line box and `overflow-y: hidden/clip` ancestors. Ignores ellipsis and line-clamp. Coverage is overflow clipping; `clip-path` is outside this rule. |
| `text-overlap` | error | Intersection of Range client rects from distinct text nodes. |
| `horizontal-overflow` | error | `documentElement.scrollWidth` vs viewport, plus the protruding elements. |
| `clipped-element` | error | Text or controls partially cut off by a clip/scroll container or the viewport edge. |
| `covered-control` | error | `elementFromPoint` samples on buttons, links, and inputs. |
| `touch-target` | warning | Interactive controls smaller than 24×24 CSS px on mobile viewports. `--strict` promotes this to an error. |

`painted-contrast` hides the glyphs and samples the pixels that were actually painted behind each text run, so it covers photos, CSS gradients, semi-transparent scrims (`linear-gradient` or `rgba` overlays, including `::before`/`::after`), and solid pills or badges. It also composites CSS `opacity` and alpha text. Example: white text on a bright hero photo fails, but the same title passes when a `linear-gradient(rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.62))` scrim is painted behind it.

## CLI

```bash
renderlint <url> [--out dir] [--json] [--strict]
                 [--viewports 375x812,1280x800]
                 [--rules painted-contrast,clipped-descender]
                 [--ignore touch-target]
                 [--baseline renderlint.baseline.json]
                 [--update-baseline]
```

`--out` writes `audit-<viewport>.png` with numbered boxes, `report.html`, and `report.json`.

### Baseline

Adopt incrementally:

```bash
npx @pikamut/renderlint https://preview.example --baseline renderlint.baseline.json --update-baseline
npx @pikamut/renderlint https://preview.example --baseline renderlint.baseline.json
```

Fingerprints are `rule|selector|viewport`. Known findings are ignored until you refresh the baseline.

## MCP server

```bash
npx @pikamut/renderlint mcp
```

Tools: `list_rules`, `audit_page`.

Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "renderlint": {
      "command": "npx",
      "args": ["-y", "@pikamut/renderlint", "mcp"]
    }
  }
}
```

Claude Code:

```bash
claude mcp add renderlint -- npx -y @pikamut/renderlint mcp
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.renderlint]
command = "npx"
args = ["-y", "@pikamut/renderlint", "mcp"]
```

`audit_page` accepts `url`, optional `viewports`, `rules`, `strict`, and `includeScreenshot` (default true). The response includes structured findings and annotated PNG image blocks so an agent can patch CSS and re-run.

## GitHub Action

```yaml
- uses: pikamut/renderlint@v0.1.1
  with:
    url: https://preview.example
    viewports: 375x812,1280x800
    strict: false
```

The action uploads `renderlint-report` and fails the job on exit code 1.

## Develop

```bash
npm ci
npx playwright install chromium
npm run typecheck
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a rule.

## License

MIT © 2026 Mustafa Bohra
