import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { plainJpeg } from "@/features/content/jpeg";
import { fromPrice, toPrice } from "@/lib/money";

describe("typed prices", () => {
  it.each([
    ["16", 1600],
    ["16.5", 1650],
    ["16,50", 1650],
    [" 0.05 ", 5],
    ["", null],
    ["-1", -1],
    ["1.234", -1],
    ["12 pounds", -1],
  ])("%j", (text, minor) => expect(toPrice(text)).toBe(minor));
  it("shows the stored price again", () => {
    expect([fromPrice(1605), fromPrice(50), fromPrice(null)]).toEqual(["16.05", "0.50", ""]);
  });
});

describe("plain JPEG", () => {
  it("drops camera details and keeps the picture", async () => {
    const file = await sharp({
      create: { width: 40, height: 30, channels: 3, background: "#7a4a2a" },
    })
      .withExif({ IFD0: { Copyright: "secret place" } })
      .jpeg()
      .toBuffer();
    expect(file.includes("secret place")).toBe(true);
    const plain = Buffer.from(plainJpeg(file));
    expect(plain.includes("secret place")).toBe(false);
    expect(await sharp(plain).metadata()).toMatchObject({ width: 40, height: 30, format: "jpeg" });
  });
  it("refuses other files", () => {
    expect(() => plainJpeg(Buffer.from("<svg></svg>"))).toThrow();
    expect(() => plainJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 4]))).toThrow();
  });
});
