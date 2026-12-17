// Extended palette: 100 colors across 25 hues x 4 tones. Every color is
// legible with the app's white avatar initials in both light and dark themes.
// Existing projects keep their stored #rrggbb colors; the 9 built-in named
// colors stay supported for manually colored projects.
export const PALETTE = Object.freeze([
  "#d52020", "#cc0f0f", "#992929", "#8f1919",
  "#d54b20", "#cc3d0f", "#994429", "#8f3619",
  "#c46d1d", "#b9600e", "#895525", "#7e4816",
  "#a37c18", "#966f0b", "#6c551d", "#5e4811",
  "#8a8515", "#7b7709", "#555216", "#52500f",
  "#738b15", "#667d09", "#495617", "#45520f",
  "#5b9116", "#4e830a", "#3e5b18", "#35520f",
  "#3f9516", "#32880a", "#305f19", "#24520f",
  "#219917", "#158b0a", "#20621a", "#14540f",
  "#17992c", "#0b8c1f", "#1a6326", "#0f551a",
  "#17984a", "#0a8a3e", "#1a6237", "#0f532a",
  "#169668", "#0a895b", "#196047", "#0f523a",
  "#169384", "#0a8677", "#195d55", "#0f524a",
  "#1890a1", "#0b8494", "#1c606a", "#10535c",
  "#1e8bc8", "#0e7fbe", "#26688d", "#175c82",
  "#2068d5", "#0f5bcc", "#295699", "#19488f",
  "#203dd5", "#0f2ecc", "#293b99", "#192c8f",
  "#2e20d5", "#1e0fcc", "#322999", "#23198f",
  "#5a20d5", "#4c0fcc", "#4d2999", "#3f198f",
  "#8520d5", "#790fcc", "#682999", "#5b198f",
  "#b120d5", "#a60fcc", "#832999", "#77198f",
  "#d520ce", "#cc0fc4", "#992995", "#8f198a",
  "#d520a2", "#cc0f97", "#99297a", "#8f196e",
  "#d52077", "#cc0f6a", "#99295f", "#8f1952",
  "#d5204b", "#cc0f3d", "#992944", "#8f1936",
])

const HEX_COLOR = /^#[0-9a-f]{6}$/i

export function normalizeHex(value) {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : null
}

// Marker used by the generated SVG avatar overrides written by this plugin, so they are never
// mistaken for user-uploaded custom icons.
export function isGeneratedAvatarIcon(value) {
  return (
    typeof value === "string" &&
    value.startsWith("data:image/svg+xml") &&
    (value.includes("data-opc%3D%221%22") || value.includes('data-opc="1"'))
  )
}

export function parseHex(hex) {
  const normalized = normalizeHex(hex)
  if (!normalized) return null
  return [
    parseInt(normalized.slice(1, 3), 16),
    parseInt(normalized.slice(3, 5), 16),
    parseInt(normalized.slice(5, 7), 16),
  ]
}

// Accepts #rrggbb, #rgb, rrggbb or rgb input for the add-color fields.
export function parseHexInput(value) {
  if (typeof value !== "string") return null
  let trimmed = value.trim().replace(/^#/, "")
  if (/^[0-9a-f]{3}$/i.test(trimmed)) {
    trimmed = trimmed
      .split("")
      .map((part) => part + part)
      .join("")
  }
  if (!/^[0-9a-f]{6}$/i.test(trimmed)) return null
  return `#${trimmed.toLowerCase()}`
}

export function parseColorListResult(text) {
  if (typeof text !== "string") return { colors: [], invalid: [] }
  const colors = []
  const invalid = []
  const seen = new Set()
  for (const token of text.split(/[\s,;]+/u)) {
    if (!token) continue
    const hex = parseHexInput(token)
    if (!hex) {
      invalid.push(token)
      continue
    }
    if (seen.has(hex)) continue
    seen.add(hex)
    colors.push(hex)
  }
  return { colors, invalid }
}

export function parseColorList(text) {
  return parseColorListResult(text).colors
}

export function toHex(rgb) {
  return (
    "#" +
    rgb
      .map((channel) =>
        Math.max(0, Math.min(255, Math.round(channel)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  )
}

// Darken (or lighten with a positive factor) an arbitrary #rrggbb color.
export function shadeHex(hex, factor = -0.18) {
  const rgb = parseHex(hex)
  if (!rgb) return null
  const multiplier = 1 + factor
  return toHex(rgb.map((channel) => channel * multiplier))
}

// Mix a color toward white. Useful for light tone variants.
export function tintHex(hex, amount = 0.25) {
  const rgb = parseHex(hex)
  if (!rgb) return null
  const ratio = Math.max(0, Math.min(1, amount))
  return toHex(rgb.map((channel) => channel + (255 - channel) * ratio))
}

// Returns tones ordered from darkest to lightest with the base color in the
// middle: koyu2, koyu1, renk, açık1, açık2 (generalized to any tone count).
// For 3 tones this is koyu1, renk, açık1.
export function toneVariants(hex, count = 3) {
  const normalized = normalizeHex(hex)
  if (!normalized) return []
  const total = Math.max(1, Math.min(12, Math.trunc(Number(count)) || 1))
  if (total === 1) return [normalized]
  const remaining = total - 1
  const darkCount = Math.ceil(remaining / 2)
  const lightCount = remaining - darkCount
  const seen = new Set([normalized])
  const amountFor = (level) => Math.min(0.72, 0.18 + (level - 1) * 0.14)

  const darkLevels = []
  let level = 1
  while (darkLevels.length < darkCount && level <= 36) {
    const candidate = shadeHex(normalized, -amountFor(level))
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate)
      darkLevels.push(candidate)
    }
    level += 1
  }

  const lightLevels = []
  level = 1
  while (lightLevels.length < lightCount && level <= 36) {
    const candidate = tintHex(normalized, amountFor(level))
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate)
      lightLevels.push(candidate)
    }
    level += 1
  }

  // Near-black and near-white bases cannot produce the requested number of
  // distinct darker/lighter shades. Fill the remainder from the other side
  // so the family still has the requested number of unique colors.
  let missing = total - 1 - darkLevels.length - lightLevels.length
  let extra = 1
  while (missing > 0 && extra <= 48) {
    const lightCandidate = tintHex(normalized, Math.min(0.95, 0.1 + extra * 0.05))
    if (lightCandidate && !seen.has(lightCandidate)) {
      seen.add(lightCandidate)
      lightLevels.push(lightCandidate)
      missing -= 1
      if (missing <= 0) break
    }
    const darkCandidate = shadeHex(normalized, -Math.min(0.95, 0.1 + extra * 0.05))
    if (darkCandidate && !seen.has(darkCandidate)) {
      seen.add(darkCandidate)
      darkLevels.push(darkCandidate)
      missing -= 1
    }
    extra += 1
  }

  // darkLevels hold closest-to-base first; reverse so the darkest comes first.
  return [...darkLevels.reverse(), normalized, ...lightLevels]
}

export function colorsForIcon(icon) {
  if (!icon || typeof icon !== "object") return null
  // A custom uploaded icon wins over any stored color in the app.
  if (icon.override && !isGeneratedAvatarIcon(icon.override)) return null
  const hex = normalizeHex(icon.color)
  if (!hex) return null
  return { bg: hex, border: shadeHex(hex, -0.18), hex }
}

export function needsAutoColor(project) {
  if (!project || typeof project !== "object") return false
  if (project.id === "global") return false
  const icon = project.icon && typeof project.icon === "object" ? project.icon : {}
  const generatedOverride = isGeneratedAvatarIcon(icon.override)
  // Preserve uploaded / detected custom images; a generated override is ours.
  if (icon.override && !generatedOverride) return false
  if (icon.url && !generatedOverride) return false
  const color = typeof icon.color === "string" ? icon.color.trim() : ""
  return color === ""
}

export function displayName(project) {
  if (!project) return ""
  const explicit = typeof project.name === "string" ? project.name.trim() : ""
  if (explicit) return explicit
  const path = String(project.canonical ?? project.worktree ?? "").replace(/[/\\]+$/, "")
  const base = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
  return base || path
}

// Returns a stateful picker that chooses a random color among the
// least-used palette entries and updates its counts after every pick. This
// spreads colors across projects (no large clusters of the same color) while
// still giving each project a random color.
export function createBalancedPicker(projects = [], random = Math.random, palette = PALETTE) {
  const active = Array.isArray(palette) ? palette.filter((color) => normalizeHex(color)) : PALETTE
  const colors = active.length > 0 ? active : PALETTE
  const counts = new Map()
  for (const color of colors) counts.set(color, 0)

  for (const project of projects) {
    const icon = project?.icon
    if (!icon) continue
    if (icon.override && !isGeneratedAvatarIcon(icon.override)) continue
    const hex = normalizeHex(icon.color)
    if (hex && counts.has(hex)) counts.set(hex, counts.get(hex) + 1)
  }

  return {
    pick(previous) {
      const entries = colors.map((color) => ({ bg: color, count: counts.get(color) }))
      const minimum = Math.min(...entries.map((entry) => entry.count))
      let candidates = entries.filter((entry) => entry.count === minimum)
      // When shuffling, avoid handing a project the exact same color again
      // whenever another least-used color is available.
      if (previous) {
        const previousHex = normalizeHex(previous)
        if (previousHex && candidates.length > 1) {
          const different = candidates.filter((entry) => entry.bg !== previousHex)
          if (different.length > 0) candidates = different
        }
      }
      const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length))
      const chosen = candidates[Math.max(0, index)].bg
      counts.set(chosen, counts.get(chosen) + 1)
      return chosen
    },
    counts: () => new Map(counts),
  }
}

export function paletteSize() {
  return PALETTE.length
}
