import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vite-plus/test";
import { TRAY_ICONS } from "@native/main/tray-icons";

const SOURCE = join(process.cwd(), "build", "tray");
const width = (png: Buffer) => png.readUInt32BE(16);

describe("tray icons", () => {
  it.each(Object.entries(TRAY_ICONS))("%s matches its source in build/tray", (name, icon) => {
    const x1 = Buffer.from(icon.x1, "base64");
    const x2 = Buffer.from(icon.x2, "base64");
    expect(x1.equals(readFileSync(join(SOURCE, `${name}.png`)))).toBe(true);
    expect(x2.equals(readFileSync(join(SOURCE, `${name}@2x.png`)))).toBe(true);
    expect([width(x1), width(x2)]).toEqual([18, 36]);
  });
});
