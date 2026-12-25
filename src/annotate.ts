import type { Page } from "playwright";
import type { Finding } from "./types.js";

export async function annotatePage(page: Page, findings: Finding[]): Promise<void> {
  await page.evaluate((items) => {
    const root = document.createElement("div");
    root.id = "renderlint-overlay";
    root.setAttribute("data-renderlint", "overlay");
    Object.assign(root.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: "0",
      height: "0",
      zIndex: "2147483647",
      pointerEvents: "none",
    });
    items.forEach((item, index) => {
      if (!item.rect) return;
      const box = document.createElement("div");
      const color = item.severity === "warning" ? "#d97706" : "#dc2626";
      Object.assign(box.style, {
        position: "absolute",
        left: `${item.rect.x}px`,
        top: `${item.rect.y}px`,
        width: `${Math.max(item.rect.width, 8)}px`,
        height: `${Math.max(item.rect.height, 8)}px`,
        border: `2px solid ${color}`,
        boxSizing: "border-box",
        background: "transparent",
      });
      const tag = document.createElement("div");
      tag.textContent = String(index + 1);
      Object.assign(tag.style, {
        position: "absolute",
        left: "0",
        top: "0",
        transform: "translate(-1px, -100%)",
        background: color,
        color: "#fff",
        font: "700 11px/16px ui-sans-serif, system-ui, sans-serif",
        padding: "0 5px",
        borderRadius: "2px 2px 0 0",
        whiteSpace: "nowrap",
      });
      box.appendChild(tag);
      root.appendChild(box);
    });
    document.documentElement.appendChild(root);
  }, findings.map((f) => ({ rect: f.rect, severity: f.severity })));
}

export async function clearAnnotations(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.getElementById("renderlint-overlay")?.remove();
  });
}
