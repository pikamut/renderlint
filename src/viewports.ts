import { RenderlintError, type ViewportSize } from "./types.js";

export const DEFAULT_VIEWPORTS: ViewportSize[] = [
  { width: 375, height: 812, label: "375x812" },
  { width: 1280, height: 800, label: "1280x800" },
];

export function parseViewports(spec: string | undefined): ViewportSize[] {
  if (!spec || spec.trim() === "") return DEFAULT_VIEWPORTS.map((v) => ({ ...v }));
  const parts = spec.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    throw new RenderlintError("No viewports provided.");
  }
  return parts.map((part) => {
    const match = /^(\d+)x(\d+)$/.exec(part);
    if (!match) {
      throw new RenderlintError(
        `Invalid viewport "${part}". Use WIDTHxHEIGHT, e.g. 375x812.`,
      );
    }
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width < 1 || height < 1 || width > 10000 || height > 10000) {
      throw new RenderlintError(`Viewport "${part}" is out of range.`);
    }
    return { width, height, label: `${width}x${height}` };
  });
}

export function isMobileViewport(viewport: ViewportSize): boolean {
  return viewport.width < 768;
}
