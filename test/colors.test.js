import { expect, test } from "bun:test"
import {
  PALETTE,
  colorsForIcon,
  createBalancedPicker,
  displayName,
  isGeneratedAvatarIcon,
  needsAutoColor,
  normalizeHex,
  parseColorList,
  parseColorListResult,
  parseHexInput,
  shadeHex,
  tintHex,
  toneVariants,
} from "../src/colors.js"

test("palette has 100 unique valid hex colors", () => {
  expect(PALETTE).toHaveLength(100)
  expect(new Set(PALETTE).size).toBe(100)
  for (const color of PALETTE) {
    expect(normalizeHex(color)).toBe(color)
  }
})

test("needsAutoColor only fills projects without a color or custom icon", () => {
  expect(needsAutoColor({ id: "p1", icon: undefined })).toBe(true)
  expect(needsAutoColor({ id: "p1", icon: { color: "" } })).toBe(true)
  expect(needsAutoColor({ id: "p1", icon: { color: "   " } })).toBe(true)
  expect(needsAutoColor({ id: "p1", icon: { color: "purple" } })).toBe(false)
  expect(needsAutoColor({ id: "p1", icon: { color: "#d52020" } })).toBe(false)
  expect(needsAutoColor({ id: "p1", icon: { override: "data:image/png;base64,x" } })).toBe(false)
  expect(needsAutoColor({ id: "p1", icon: { url: "https://example.com/icon.png" } })).toBe(false)
  expect(needsAutoColor({ id: "global", icon: undefined })).toBe(false)
})

test("colorsForIcon supports arbitrary hex colors and ignores names/custom icons", () => {
  expect(colorsForIcon({ color: "#D52020" })).toEqual({
    bg: "#d52020",
    border: shadeHex("#d52020", -0.18),
    hex: "#d52020",
  })
  expect(colorsForIcon({ color: "#123456" })).toEqual({
    bg: "#123456",
    border: shadeHex("#123456", -0.18),
    hex: "#123456",
  })
  expect(colorsForIcon({ color: "purple" })).toBeNull()
  expect(colorsForIcon({ color: "#123456", override: "data:image/png;base64,x" })).toBeNull()
  expect(colorsForIcon(undefined)).toBeNull()
})

test("generated avatar overrides are recognized and not treated as custom icons", () => {
  const generated = "data:image/svg+xml;charset=utf-8,%3Csvg%20data-opc%3D%221%22%3E%3C/svg%3E"
  const custom = "data:image/png;base64,AAAA"
  expect(isGeneratedAvatarIcon(generated)).toBe(true)
  expect(isGeneratedAvatarIcon(custom)).toBe(false)
  expect(isGeneratedAvatarIcon("")).toBe(false)
  expect(colorsForIcon({ color: "#123456", override: generated })?.hex).toBe("#123456")
  expect(needsAutoColor({ id: "p1", icon: { override: generated } })).toBe(true)
  expect(needsAutoColor({ id: "p1", icon: { override: custom } })).toBe(false)
  expect(needsAutoColor({ id: "p1", icon: { override: generated, color: "#123456" } })).toBe(false)
})

test("balanced picker counts colors with generated overrides and skips custom icons", () => {
  const generated = "data:image/svg+xml;charset=utf-8,%3Csvg%20data-opc%3D%221%22%3E%3C/svg%3E"
  const existing = [
    { id: "p1", icon: { color: PALETTE[0], override: generated } },
    { id: "p2", icon: { color: PALETTE[1], override: "data:image/png;base64,x" } },
  ]
  const picker = createBalancedPicker(existing, () => 0)
  expect(picker.pick()).toBe(PALETTE[1])
})

test("shadeHex darkens a color", () => {
  expect(shadeHex("#808080", -0.5)).toBe("#404040")
  expect(shadeHex("not-a-color")).toBeNull()
})

test("displayName matches the desktop fallback naming", () => {
  expect(displayName({ name: "  Custom  ", canonical: "/tmp/foo" })).toBe("Custom")
  expect(displayName({ canonical: "/home/me/Projects/My App/" })).toBe("My App")
  expect(displayName({ canonical: "C:\\work\\demo" })).toBe("demo")
})

test("balanced picker spreads 146 picks evenly over all 100 colors", () => {
  const picker = createBalancedPicker([])
  const picked = []
  for (let index = 0; index < 146; index += 1) picked.push(picker.pick())
  const counts = new Map()
  for (const color of picked) counts.set(color, (counts.get(color) ?? 0) + 1)
  expect(counts.size).toBe(100)
  expect(Math.min(...counts.values())).toBe(1)
  expect(Math.max(...counts.values())).toBe(2)
})

test("balanced picker respects existing colors before picking", () => {
  const existing = [
    ...PALETTE.map((color) => ({ id: color, icon: { color } })),
    { id: "extra1", icon: { color: PALETTE[0] } },
    { id: "extra2", icon: { color: PALETTE[0] } },
  ]
  const picker = createBalancedPicker(existing, () => 0)
  const chosen = picker.pick()
  expect(chosen).not.toBe(PALETTE[0])
})

test("balanced picker avoids the previous color on shuffle when possible", () => {
  const picker = createBalancedPicker([], () => 0)
  const previous = PALETTE[0]
  expect(picker.pick(previous)).not.toBe(previous)
})

test("parseHexInput accepts short, long, bare and # forms", () => {
  expect(parseHexInput("#abc")).toBe("#aabbcc")
  expect(parseHexInput("d52020")).toBe("#d52020")
  expect(parseHexInput("#D52020")).toBe("#d52020")
  expect(parseHexInput("nope")).toBeNull()
})

test("parseColorList splits and deduplicates colors", () => {
  expect(parseColorList("#d52020, #169292\n098765; #d52020 nope")).toEqual([
    "#d52020",
    "#169292",
    "#098765",
  ])
})

test("parseColorListResult reports invalid tokens", () => {
  const result = parseColorListResult("#d52020, nope, #169292, ???")
  expect(result.colors).toEqual(["#d52020", "#169292"])
  expect(result.invalid).toEqual(["nope", "???"])
})

test("tint, shade and toneVariants produce distinct tones", () => {
  expect(tintHex("#000000", 0.5)).toBe("#808080")
  const tones = toneVariants("#169292")
  expect(tones).toEqual([
    shadeHex("#169292", -0.18),
    "#169292",
    tintHex("#169292", 0.18),
  ])
  for (const count of [2, 4, 5, 7, 9]) {
    const family = toneVariants("#169292", count)
    expect(family).toHaveLength(count)
    expect(new Set(family).size).toBe(count)
  }
})

test("toneVariants orders five tones dark2, dark1, base, light1, light2", () => {
  expect(toneVariants("#169292", 5)).toEqual([
    shadeHex("#169292", -0.32),
    shadeHex("#169292", -0.18),
    "#169292",
    tintHex("#169292", 0.18),
    tintHex("#169292", 0.32),
  ])
})

test("toneVariants still returns the requested count for black and white", () => {
  for (const base of ["#000000", "#ffffff"]) {
    const family = toneVariants(base, 5)
    expect(family).toHaveLength(5)
    expect(new Set(family).size).toBe(5)
  }
})

test("balanced picker can use custom palette colors", () => {
  const picker = createBalancedPicker([], () => 0, ["#111111", "#222222", "#333333"])
  expect(picker.pick()).toBe("#111111")
  expect(picker.pick()).toBe("#222222")
  expect(picker.pick()).toBe("#333333")
})
