import { describe, expect, it } from "vitest";
import fs from "node:fs";

const firebaseConfig = JSON.parse(fs.readFileSync("firebase.json", "utf8"));
const hostingCsp = firebaseConfig.hosting.headers
  .find((entry) => entry.source === "**")
  .headers.find((header) => header.key === "Content-Security-Policy").value;
const html = fs.readFileSync("index.html", "utf8");
const metaCsp = html.match(/<meta http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1] ?? "";

describe("Content Security Policy", () => {
  it("permits required style attributes without enabling inline scripts", () => {
    expect(hostingCsp).toContain("style-src-attr 'unsafe-inline'");
    expect(metaCsp).toContain("style-src-attr 'unsafe-inline'");

    const scriptPolicy = hostingCsp.match(/(?:^|;\s*)script-src\s+([^;]+)/)?.[1] ?? "";
    expect(scriptPolicy).not.toContain("'unsafe-inline'");
  });
});
