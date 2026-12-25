import { writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const width = 960;
const height = 540;
const png = new PNG({ width, height });

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const n = ((x * 17 + y * 31) ^ (x * y)) & 255;
    const wave = Math.sin(x / 18) * 18 + Math.cos(y / 14) * 14;
    const r = Math.min(255, 232 + wave + (n % 18));
    const g = Math.min(255, 214 + wave * 0.6 + (n % 12));
    const b = Math.min(255, 120 + (n % 40));
    const idx = (width * y + x) << 2;
    png.data[idx] = r;
    png.data[idx + 1] = g;
    png.data[idx + 2] = b;
    png.data[idx + 3] = 255;
  }
}

writeFileSync(new URL("../test/fixtures/bright-hero.png", import.meta.url), PNG.sync.write(png));
