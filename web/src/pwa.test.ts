import { describe, expect, it } from "vitest";
import manifestRaw from "../public/manifest.webmanifest?raw";
import indexHtml from "../index.html?raw";

const manifest = JSON.parse(manifestRaw) as {
  name: string;
  start_url: string;
  display: string;
  icons: { src: string; sizes: string; purpose: string }[];
};
const publicFiles = Object.keys(import.meta.glob("../public/**/*.png"));
const hasPublicFile = (src: string) => publicFiles.some((file) => file.endsWith(src));

describe("installable app", () => {
  it("declares a standalone app that starts at the root", () => {
    expect(manifest.name).toBe("Bikzen");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
  });

  it("ships 192 and 512 icons plus a maskable 512 icon, all present in public", () => {
    const purposes = manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose}`);
    expect(purposes).toEqual(expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]));
    for (const icon of manifest.icons) expect(hasPublicFile(icon.src)).toBe(true);
  });

  it("links the manifest and the iPhone icon from index.html", () => {
    expect(indexHtml).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(indexHtml).toContain('rel="apple-touch-icon" href="/icons/apple-touch-icon.png"');
    expect(indexHtml).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(hasPublicFile("/icons/apple-touch-icon.png")).toBe(true);
  });
});
