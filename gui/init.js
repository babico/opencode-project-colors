const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const { glyphPath } = require("./glyphs")
const {
  PALETTE,
  createBalancedPicker,
  displayName,
  isGeneratedAvatarIcon,
  needsAutoColor,
  normalizeHex,
  parseColorListResult,
  parseHexInput,
  toneVariants,
} = require("./colors")

const LOG_PREFIX = "[opencode-project-colors]"
const BUILTIN_SET = new Set(PALETTE)
const BUILTIN_HEX = {
  orange: "#ee7330",
  yellow: "#e7af36",
  cyan: "#0096b8",
  green: "#2eaf5a",
  red: "#d92e3c",
  pink: "#e4429e",
  blue: "#3250df",
  purple: "#623be2",
  gray: "#5c5c5c",
  mint: "#0096b8",
  lime: "#2eaf5a",
}

const log = (...args) => console.info(LOG_PREFIX, ...args)
const warn = (...args) => console.warn(LOG_PREFIX, ...args)

function sanitizeCustomColors(values) {
  const seen = new Set(BUILTIN_SET)
  const result = []
  if (!Array.isArray(values)) return result
  for (const value of values) {
    const hex = parseHexInput(value)
    if (!hex || seen.has(hex)) continue
    seen.add(hex)
    result.push(hex)
  }
  return result
}

function firstGrapheme(text) {
  if (!text) return ""
  try {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" })
      return (
        segmenter.segment(text)[Symbol.iterator]().next().value?.segment ??
        Array.from(text)[0] ??
        ""
      )
    }
  } catch {
    // Fall back to the first code point below.
  }
  return Array.from(text)[0] ?? ""
}

function percentEncodeUtf8(text) {
  const out = []
  for (const char of text) {
    const code = char.codePointAt(0)
    let bytes
    if (code < 0x80) bytes = [code]
    else if (code < 0x800) bytes = [0xc0 | (code >> 6), 0x80 | (code & 63)]
    else if (code < 0x10000) {
      bytes = [0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63)]
    } else {
      bytes = [
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 63),
        0x80 | ((code >> 6) & 63),
        0x80 | (code & 63),
      ]
    }
    for (const byte of bytes) {
      const isUnreserved =
        (byte >= 0x41 && byte <= 0x5a) ||
        (byte >= 0x61 && byte <= 0x7a) ||
        (byte >= 0x30 && byte <= 0x39) ||
        byte === 0x2d ||
        byte === 0x2e ||
        byte === 0x5f ||
        byte === 0x7e
      out.push(isUnreserved ? String.fromCharCode(byte) : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`)
    }
  }
  return out.join("")
}

// Rune 2.6's project-icon only understands the 9 named avatar colors; any hex value falls back
// to gray. A generated SVG override renders the exact palette color in the sidebar, recent
// menus, tabs and project settings. Rune's SVG rasterizer ignores <text>, so the initial is the
// same Inter glyph outline Rune uses for its native Desktop monogram; Rune still adds its own
// dome sheen and rim on top of the image, keeping the native tile look.
function avatarDataUrl(color, name) {
  const hex = normalizeHex(color)
  if (!hex) return ""
  const initial = firstGrapheme(name || "?")
  const glyph = glyphPath(initial)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" data-opc="1">` +
    `<rect width="64" height="64" rx="16" fill="${hex}"/>` +
    `<g transform="scale(4)"><path d="${glyph}" fill="#ffffff"/></g>` +
    `</svg>`
  return `data:image/svg+xml;charset=utf-8,${percentEncodeUtf8(svg)}`
}

function hasCustomIcon(icon) {
  const override = typeof icon?.override === "string" ? icon.override : ""
  return Boolean(override && !isGeneratedAvatarIcon(override))
}

function iconWithGeneratedAvatar(icon, color, name) {
  const base = icon && typeof icon === "object" ? icon : {}
  const next = { ...base, color }
  if (!base.override || isGeneratedAvatarIcon(base.override)) {
    next.override = avatarDataUrl(color, name)
  }
  return next
}

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Servers = ctx.GetService("Servers")
  const Store = ctx.GetService("Store")
  const Toast = ctx.GetService("Toast")
  const Dialog = ctx.GetService("Dialog")
  const Layout = ctx.GetService("Layout")
  const I18n = ctx.GetService("I18n")

  const paletteStore = Store.Value("palette", { custom: [] })
  const autoStore = Store.Value("autoColor", { enabled: true })

  const changed = ctx.CreateSignal()
  const searchEditor = ctx.CreateEditor("")
  const hexEditor = ctx.CreateEditor("")
  const singleEditor = ctx.CreateEditor("#d52020")
  const bulkEditor = ctx.CreateEditor("")

  const serverStates = new Map()
  const subscriptions = new Map()
  let disposed = false
  let everLoaded = false
  let filter = "all"
  let page = 1
  let pageSize = 10
  const selected = new Set()
  let busyOp = ""
  let busyRowKey = null
  let editRowKey = null
  let editError = ""
  let addMode = "single"
  let addTone = "flat"
  let toneCount = 5
  let addError = ""

  const t = (key, args) => I18n.T(key, args)
  const localeId = () => I18n.Locale().id
  const bump = () => {
    if (!disposed) changed.Fire()
  }
  const customColors = () => sanitizeCustomColors(paletteStore.Get()?.custom)
  const autoAssign = () => autoStore.Get()?.enabled !== false
  const palette = () => [...PALETTE, ...customColors()]
  const rowKeyOf = (serverId, projectId) =>
    `${encodeURIComponent(serverId)}|${encodeURIComponent(projectId)}`

  function addCustomColors(colors) {
    const current = customColors()
    const seen = new Set([...PALETTE, ...current])
    const additions = []
    let duplicates = 0
    let invalid = 0
    for (const value of Array.isArray(colors) ? colors : []) {
      const hex = parseHexInput(value)
      if (!hex) {
        invalid += 1
        continue
      }
      if (seen.has(hex)) {
        duplicates += 1
        continue
      }
      seen.add(hex)
      additions.push(hex)
    }
    if (additions.length > 0) {
      paletteStore.Set({ custom: [...current, ...additions] })
    }
    return { added: additions.length, duplicates, invalid, total: current.length + additions.length }
  }

  function removeCustomColor(color) {
    const hex = parseHexInput(color)
    if (!hex) return
    paletteStore.Set({ custom: customColors().filter((entry) => entry !== hex) })
  }

  function ensureState(serverId) {
    let state = serverStates.get(serverId)
    if (!state) {
      state = {
        projects: new Map(),
        pending: new Map(),
        writes: new Map(),
        versions: new Map(),
        version: 0,
        syncing: null,
        assigning: null,
        retryHandle: null,
      }
      serverStates.set(serverId, state)
    }
    return state
  }

  function cancelRetry(state) {
    if (state?.retryHandle) {
      task.cancel(state.retryHandle)
      state.retryHandle = null
    }
  }

  function markProjectChanged(state, projectId) {
    state.version += 1
    state.versions.set(projectId, state.version)
  }

  function buildRows() {
    const rows = []
    for (const [serverId, state] of serverStates) {
      for (const project of state.projects.values()) {
        if (!project || project.id === "global") continue
        rows.push({
          key: rowKeyOf(serverId, project.id),
          serverId,
          projectId: project.id,
          project,
          name: displayName(project),
          canonical: String(project.canonical ?? project.worktree ?? ""),
          color: typeof project.icon?.color === "string" ? project.icon.color : "",
        })
      }
    }
    rows.sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
        a.canonical.localeCompare(b.canonical) ||
        a.key.localeCompare(b.key),
    )
    return rows
  }

  function clearPending(state, projectId, color) {
    if (state.pending.get(projectId) === color) state.pending.delete(projectId)
  }

  async function applyColor(serverId, project, color, options = {}) {
    const automatic = options.automatic === true
    const state = ensureState(serverId)
    const projectId = project.id
    const previous = state.writes.get(projectId) ?? Promise.resolve()
    const run = previous
      .catch(() => {})
      .then(async () => {
        if (disposed) {
          if (automatic) {
            clearPending(state, projectId, color)
            return null
          }
          throw new Error("plugin unloaded")
        }
        try {
          // Re-read the project right before writing so a stale queued job cannot
          // overwrite a custom icon uploaded in the meantime.
          const freshRes = await Server.RequestAsync("GET", "/api/project", undefined, {
            server: serverId,
          })
          if (!freshRes.ok) throw new Error(freshRes.error || `HTTP ${freshRes.status}`)
          const freshList = Array.isArray(freshRes.json) ? freshRes.json : []
          const fresh = freshList.find((entry) => entry && entry.id === projectId) ?? null
          if (!fresh) {
            if (automatic) {
              clearPending(state, projectId, color)
              return null
            }
            throw new Error("project not found")
          }
          const latest = fresh
          if (automatic && (!autoAssign() || !needsAutoColor(latest))) {
            // Re-check right before writing so a manual color or switching
            // auto-assign off cannot be overwritten by a queued job.
            clearPending(state, projectId, color)
            return null
          }
          const icon = iconWithGeneratedAvatar(latest.icon, color, displayName(latest))
          const res = await Server.RequestAsync(
            "PATCH",
            `/api/project/${Server.EncodeUri(projectId)}`,
            { icon },
            { server: serverId },
          )
          if (!res.ok) throw new Error(res.error || `HTTP ${res.status}`)
          const updated = res.json
          const current = state.projects.get(projectId) ?? latest
          const next =
            updated && updated.id
              ? {
                  ...updated,
                  icon:
                    updated.icon && Object.keys(updated.icon).length > 0 ? updated.icon : icon,
                }
              : { ...current, icon }
          markProjectChanged(state, projectId)
          state.projects.set(projectId, next)
          clearPending(state, projectId, color)
          bump()
          return next
        } catch (error) {
          clearPending(state, projectId, color)
          throw error
        }
      })
    const tracked = run.finally(() => {
      if (state.writes.get(projectId) === tracked) state.writes.delete(projectId)
    })
    state.writes.set(projectId, tracked)
    return tracked
  }

  function avatarRepairs(serverId, projects) {
    const repairs = []
    for (const project of projects) {
      if (!project || project.id === "global") continue
      const hex = normalizeHex(project.icon?.color)
      if (!hex) continue
      const override = typeof project.icon?.override === "string" ? project.icon.override : ""
      // Never replace a user's custom uploaded/detected icon.
      if (override && !isGeneratedAvatarIcon(override)) continue
      const desired = avatarDataUrl(hex, displayName(project))
      if (!desired || override === desired) continue
      repairs.push({ serverId, project, color: hex })
    }
    return repairs
  }

  async function runAssignments(assignments) {
    let cursor = 0
    let done = 0
    let failed = 0
    const worker = async () => {
      while (cursor < assignments.length) {
        const assignment = assignments[cursor++]
        try {
          const result = await applyColor(
            assignment.serverId,
            assignment.project,
            assignment.color,
            { automatic: assignment.automatic === true },
          )
          if (result) done += 1
        } catch (error) {
          failed += 1
          warn("color update failed", assignment.project?.id, error?.message ?? error)
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(6, Math.max(1, assignments.length)) }, () => worker()),
    )
    return { done, failed }
  }

  async function runAssignMissing(serverId) {
    if (!autoAssign() || disposed) return 0
    const state = ensureState(serverId)
    if (state.assigning) return state.assigning
    state.assigning = (async () => {
      let total = 0
      const attempted = new Set()
      while (autoAssign() && !disposed) {
        const projects = [...state.projects.values()]
        const missing = projects
          .filter(
            (project) =>
              needsAutoColor(project) &&
              !state.pending.has(project.id) &&
              !attempted.has(project.id),
          )
          .sort(
            (a, b) =>
              (a.time?.created ?? 0) - (b.time?.created ?? 0) ||
              String(a.id).localeCompare(String(b.id)),
          )
        if (missing.length === 0) break
        const picker = createBalancedPicker(projects, Math.random, palette())
        const assignments = missing.map((project) => {
          attempted.add(project.id)
          const color = picker.pick()
          state.pending.set(project.id, color)
          return { serverId, project, color, automatic: true }
        })
        const result = await runAssignments(assignments)
        total += result.done
      }
      return total
    })()
      .catch((error) => {
        warn("auto color assignment failed", error?.message ?? error)
        return 0
      })
      .finally(() => {
        state.assigning = null
      })
    return state.assigning
  }

  function refreshProjects(serverId) {
    const state = ensureState(serverId)
    if (state.syncing) return state.syncing
    cancelRetry(state)
    state.syncing = (async () => {
      try {
        const startVersion = state.version
        const res = await Server.RequestAsync("GET", "/api/project", undefined, {
          server: serverId,
        })
        if (!res.ok) throw new Error(res.error || `HTTP ${res.status}`)
        const list = res.json
        if (!Array.isArray(list)) return false
        const next = new Map()
        for (const project of list) {
          const pendingColor = state.pending.get(project.id)
          const withPending =
            pendingColor && !(project.icon && project.icon.color)
              ? { ...project, icon: { ...(project.icon ?? {}), color: pendingColor } }
              : project
          next.set(withPending.id, withPending)
        }
        // Overlay projects changed by events or writes while the list was
        // in flight so a slow response cannot revert a newer color.
        for (const [id, project] of state.projects) {
          if ((state.versions.get(id) ?? 0) > startVersion) next.set(id, project)
        }
        state.projects.clear()
        for (const [id, project] of next) state.projects.set(id, project)
        bump()
        const repairs = avatarRepairs(
          serverId,
          [...state.projects.values()].filter((project) => !state.pending.has(project?.id)),
        )
        if (repairs.length > 0) void runAssignments(repairs)
        await runAssignMissing(serverId)
        return true
      } catch (error) {
        warn("project list failed", error?.message ?? error)
        if (!state.retryHandle && !disposed && serverStates.get(serverId) === state) {
          state.retryHandle = task.spawn(async () => {
            await task.wait(3)
            state.retryHandle = null
            if (disposed || serverStates.get(serverId) !== state) return
            if (!Servers.List().some((server) => server.key === serverId)) return
            void refreshProjects(serverId)
          })
        }
        return false
      } finally {
        state.syncing = null
      }
    })()
    return state.syncing
  }

  async function refreshAll() {
    const live = new Set(Servers.List().map((server) => server.key))
    for (const serverId of [...serverStates.keys()]) {
      if (!live.has(serverId)) {
        cancelRetry(serverStates.get(serverId))
        serverStates.delete(serverId)
      }
    }
    const results = await Promise.all(
      [...live].map(async (serverId) => {
        try {
          return await refreshProjects(serverId)
        } catch {
          return false
        }
      }),
    )
    const ok = results.some(Boolean)
    if (ok) everLoaded = true
    bump()
    return ok
  }

  async function generateRows(targetRows) {
    const targetKeys = new Set(targetRows.map((row) => row.key))
    const targets = []
    const others = []
    for (const [serverId, state] of serverStates) {
      for (const project of state.projects.values()) {
        if (!project || project.id === "global") continue
        if (targetKeys.has(rowKeyOf(serverId, project.id))) {
          targets.push({
            serverId,
            project,
            previous: normalizeHex(project.icon?.color) ?? undefined,
          })
        } else {
          others.push(project)
        }
      }
    }
    if (targets.length === 0) return { done: 0, failed: 0 }
    const picker = createBalancedPicker(others, Math.random, palette())
    targets.sort(
      (a, b) =>
        a.serverId.localeCompare(b.serverId) ||
        (a.project.time?.created ?? 0) - (b.project.time?.created ?? 0) ||
        String(a.project.id).localeCompare(String(b.project.id)),
    )
    const assignments = targets.map((target) => ({
      serverId: target.serverId,
      project: target.project,
      color: picker.pick(target.previous),
    }))
    return runAssignments(assignments)
  }

  async function setProjectColor(row, color) {
    const hex = normalizeHex(color)
    if (!hex) throw new Error("Invalid hex color")
    const state = serverStates.get(row.serverId)
    const project = state?.projects.get(row.projectId) ?? row.project
    return applyColor(row.serverId, project, hex)
  }

  async function setProjectsColor(targetRows, color) {
    const hex = normalizeHex(color)
    if (!hex) throw new Error("Invalid hex color")
    const assignments = []
    for (const row of targetRows) {
      const state = serverStates.get(row.serverId)
      const project = state?.projects.get(row.projectId) ?? row.project
      if (project) assignments.push({ serverId: row.serverId, project, color: hex })
    }
    return runAssignments(assignments)
  }

  function handleProjectUpdated(serverId, project) {
    if (!project || !project.id) return
    const state = ensureState(serverId)
    let next = project
    const pendingColor = state.pending.get(project.id)
    if (project.icon && project.icon.color) {
      // A real color arrived (for example a manual edit elsewhere); cancel
      // any pending automatic write for this project.
      if (pendingColor !== undefined) state.pending.delete(project.id)
    } else if (pendingColor) {
      next = { ...project, icon: { ...(project.icon ?? {}), color: pendingColor } }
    }
    markProjectChanged(state, project.id)
    state.projects.set(project.id, next)
    bump()
    if (!state.pending.has(next.id)) {
      const repairs = avatarRepairs(serverId, [next])
      if (repairs.length > 0) void runAssignments(repairs)
    }
    if (needsAutoColor(project) && !state.pending.has(project.id) && autoAssign()) {
      void runAssignMissing(serverId)
    }
  }

  function syncSubscriptions() {
    const live = new Map(Servers.List().map((server) => [server.key, server]))
    for (const [serverId, connection] of [...subscriptions.entries()]) {
      if (!live.has(serverId)) {
        connection.Disconnect()
        subscriptions.delete(serverId)
      }
    }
    for (const serverId of live.keys()) {
      if (subscriptions.has(serverId)) continue
      subscriptions.set(
        serverId,
        Server.OnEvent("project.updated", { server: serverId }).Connect((event) => {
          handleProjectUpdated(serverId, event.data)
        }),
      )
    }
  }

  function setAutoAssign(value) {
    const next = Boolean(value)
    autoStore.Set({ enabled: next })
    bump()
    if (next) {
      task.spawn(async () => {
        for (const server of Servers.List()) await runAssignMissing(server.key)
      })
    }
  }

  const toastError = (error) =>
    Toast.Error(t("toast.failed"), String(error?.message ?? error))

  function notifyResult(result, describeDone) {
    if (result.done > 0) {
      if (result.failed > 0) {
        Toast.Error(
          t("toast.generated"),
          t("toast.partial.description", { done: result.done, failed: result.failed }),
        )
      } else {
        Toast.Success(t("toast.generated"), describeDone(result.done))
      }
    } else if (result.failed > 0) {
      Toast.Error(t("toast.failed"), t("toast.failed.description", { count: result.failed }))
    }
  }

  const isBusy = () => busyOp !== "" || busyRowKey !== null

  async function generateAction(rows, mode) {
    if (!rows.length || isBusy()) return
    busyOp = mode
    bump()
    try {
      const result = await generateRows(rows)
      notifyResult(result, (count) => t("toast.generated.description", { count }))
    } catch (error) {
      toastError(error)
    } finally {
      busyOp = ""
      bump()
    }
  }

  async function refreshAction() {
    if (isBusy()) return
    busyOp = "refresh"
    bump()
    try {
      const ok = await refreshAll()
      if (ok) {
        Toast.Success(t("toast.refreshed"), t("toast.refreshed.description"))
      } else {
        Toast.Error(t("toast.failed"), t("toast.refreshFailed.description"))
      }
    } catch (error) {
      toastError(error)
    } finally {
      busyOp = ""
      bump()
    }
  }

  async function generateAllAction() {
    const rows = buildRows()
    if (rows.length === 0 || isBusy()) return
    const ok = await Dialog.ConfirmAsync({
      title: t("confirm.generateAll.title"),
      body: t("confirm.generateAll.description", { count: rows.length }),
      confirmLabel: t("confirm.generateAll.confirm"),
      destructive: true,
    })
    if (!ok) return
    await generateAction(rows, "all")
  }

  async function randomOne(row) {
    if (isBusy()) return
    busyRowKey = row.key
    bump()
    try {
      const result = await generateRows([row])
      notifyResult(result, (count) => t("toast.generated.description", { count }))
    } catch (error) {
      toastError(error)
    } finally {
      busyRowKey = null
      bump()
    }
  }

  function applyToRow(row, color) {
    const hex = normalizeHex(color)
    if (!hex) return
    void setProjectColor(row, hex).catch(toastError)
  }

  async function applyPaletteColor(color) {
    const rows = buildRows().filter((row) => selected.has(row.key))
    if (rows.length === 0) {
      Toast.Info(t("toast.selectFirst"), t("toast.selectFirst.description"))
      return
    }
    if (isBusy()) return
    busyOp = "palette"
    bump()
    try {
      const result = await setProjectsColor(rows, color)
      if (result.done > 0) {
        if (result.failed > 0) {
          Toast.Error(
            t("toast.paletteApplied"),
            t("toast.partial.description", { done: result.done, failed: result.failed }),
          )
        } else {
          Toast.Success(
            t("toast.paletteApplied"),
            t("toast.paletteApplied.description", { color, count: result.done }),
          )
        }
      } else if (result.failed > 0) {
        Toast.Error(t("toast.failed"), t("toast.failed.description", { count: result.failed }))
      }
    } catch (error) {
      toastError(error)
    } finally {
      busyOp = ""
      bump()
    }
  }

  function colorDescription(project) {
    const icon = project?.icon ?? {}
    const color = typeof icon.color === "string" ? icon.color.trim() : ""
    if (hasCustomIcon(icon)) return t("color.customIcon") + (color ? ` · ${color}` : "")
    if (!color) return icon.url ? t("color.customIcon") : t("color.none")
    const hex = normalizeHex(color)
    if (hex) return hex.toUpperCase()
    return t("color.builtin", { color })
  }

  function chipFill(project) {
    const icon = project?.icon ?? {}
    const color = typeof icon.color === "string" ? icon.color.trim() : ""
    const hex = normalizeHex(color) ?? BUILTIN_HEX[color]
    return hex ? ui.hex(hex) : "surface-1"
  }

  function avatarNode(project, size = 28) {
    const initial = firstGrapheme(displayName(project ?? {})) || "?"
    const fill = chipFill(project ?? {})
    const color = fill === "surface-1" ? "text-base" : "avatar-text"
    return ui.box(
      { w: size, h: size, radius: 6, fill, center: true },
      [ui.text(initial, { size: 13, weight: "semibold", color })],
    )
  }

  function swatch(view, color, isSelected, onPick, size = 26) {
    return ui.box({
      key: color,
      w: size,
      h: size,
      radius: 6,
      fill: ui.hex(color),
      help: color,
      label: color,
      focusable: true,
      border: isSelected ? "text-base" : undefined,
      borderWidth: isSelected ? 2 : undefined,
      onPress: view.Handler(() => onPick(color)),
    })
  }

  function filteredRows(rows) {
    const query = searchEditor.Text().trim().toLowerCase()
    return rows.filter((row) => {
      const icon = row.project?.icon ?? {}
      const hex = normalizeHex(icon.color)
      const color = typeof icon.color === "string" ? icon.color.trim() : ""
      if (query) {
        const haystack = [row.name, row.canonical, color, hex ?? "", colorDescription(row.project)]
          .join(" ")
          .toLowerCase()
        if (!haystack.includes(query)) return false
      }
      if (filter === "hex") return Boolean(hex)
      if (filter === "builtin") return Boolean(color && !hex)
      if (filter === "icon") return Boolean(hasCustomIcon(icon) || (icon.url && !color))
      if (filter === "none") return !hasCustomIcon(icon) && !(icon.url && !color) && !color
      if (filter === "selected") return selected.has(row.key)
      if (filter === "unselected") return !selected.has(row.key)
      return true
    })
  }

  function toggleRow(row, checked) {
    if (checked) selected.add(row.key)
    else selected.delete(row.key)
    bump()
  }

  function openEditor(row) {
    editRowKey = row.key
    editError = ""
    hexEditor.SetText(normalizeHex(row.project?.icon?.color) ?? "")
    Dialog.Open("edit-color", { rowKey: row.key })
  }

  function openAddDialog() {
    addError = ""
    addMode = "single"
    addTone = "flat"
    toneCount = 5
    singleEditor.SetText("#d52020")
    bulkEditor.SetText("")
    Dialog.Open("add-colors")
  }

  function addPreview() {
    const text = addMode === "single" ? singleEditor.Text() : bulkEditor.Text()
    const parsed = parseColorListResult(text)
    let colors = parsed.colors
    if (addTone === "toned") {
      const seen = new Set()
      const expanded = []
      for (const color of colors) {
        for (const variant of toneVariants(color, toneCount)) {
          if (seen.has(variant)) continue
          seen.add(variant)
          expanded.push(variant)
        }
      }
      colors = expanded
    }
    return { colors, invalid: parsed.invalid.length }
  }

  function submitHex(row) {
    if (!row) return
    const hex = parseHexInput(hexEditor.Text())
    if (!hex) {
      editError = t("error.invalidHex")
      bump()
      return
    }
    editError = ""
    hexEditor.SetText(hex)
    applyToRow(row, hex)
  }

  function submitAddColors() {
    const { colors } = addPreview()
    if (colors.length === 0) {
      addError = t("add.noValid")
      bump()
      return
    }
    addError = ""
    const result = addCustomColors(colors)
    Toast.Success(
      t("add.success.title"),
      t("add.success.description", { added: result.added, duplicates: result.duplicates }),
    )
    Dialog.Close()
  }

  ctx.AddDialog({
    id: "edit-color",
    size: "large",
    render: (view, props) => {
      const rowKey = props.data?.rowKey ?? editRowKey
      const row = buildRows().find((candidate) => candidate.key === rowKey) ?? null
      const version = `${rowKey}:${row?.project?.icon?.color ?? ""}:${changed.Version()}:${paletteStore.Version()}:${hexEditor.Version()}:${localeId()}`
      return view.Memo("edit-color", version, () => {
        if (!row) {
          return ui.col({ gap: 0, w: "full" }, [
            ui.dialogHeader({ title: t("dialog.title", { name: "—" }) }),
            ui.col({ gap: 12, w: "full", px: 16, pb: 16, pt: 8 }, [
              ui.row({ justify: "end" }, [
                ui.button({
                  text: t("action.close"),
                  variant: "contrast",
                  onPress: view.Handler(() => Dialog.Close()),
                }),
              ]),
            ]),
          ])
        }
        const current = normalizeHex(row.project?.icon?.color)
        const header = ui.dialogHeader({
          title: t("dialog.title", { name: row.name }),
          description: t("dialog.description"),
        })
        const body = [
          ui.row({ gap: 12, align: "center" }, [
            avatarNode(row.project, 44),
            ui.col({ gap: 2, grow: 1 }, [
              ui.text(row.name, { weight: "semibold", wrap: true }),
              ui.text(row.canonical || "—", { size: 12, color: "text-weak", truncate: true }),
              ui.text(t("dialog.current", { color: colorDescription(row.project) }), {
                size: 12,
                color: "text-weak",
                wrap: true,
              }),
            ]),
          ]),
          ui.text(t("section.palette"), { size: 12, color: "text-weak" }),
          ui.row(
            { wrap: true, gap: 6 },
            palette().map((color) =>
              swatch(view, color, current === color, (picked) => applyToRow(row, picked)),
            ),
          ),
          ui.row({ gap: 8, align: "center" }, [
            ui.field({
              editor: hexEditor,
              label: t("dialog.customHex"),
              placeholder: t("dialog.customHexPlaceholder"),
              grow: 1,
              onSubmit: view.Handler(() => submitHex(row)),
            }),
            ui.button({
              text: t("action.apply"),
              onPress: view.Handler(() => submitHex(row)),
            }),
          ]),
        ]
        if (editError) {
          body.push(ui.text(editError, { color: "status-danger", size: 12, wrap: true }))
        }
        body.push(
          ui.row({ gap: 8, justify: "end" }, [
            ui.button({
              text: t("action.random"),
              icon: "refresh",
              loading: busyRowKey === row.key,
              disabled: busyRowKey !== null || busyOp !== "",
              onPress: view.Handler(() => void randomOne(row)),
            }),
            ui.button({
              text: t("action.close"),
              variant: "contrast",
              onPress: view.Handler(() => Dialog.Close()),
            }),
          ]),
        )
        return ui.col({ gap: 0, w: "full" }, [
          header,
          ui.col({ gap: 14, w: "full", px: 16, pb: 16, pt: 8 }, body),
        ])
      })
    },
  })

  ctx.AddDialog({
    id: "add-colors",
    size: "normal",
    render: (view) => {
      const version = `${addMode}:${addTone}:${toneCount}:${changed.Version()}:${paletteStore.Version()}:${singleEditor.Version()}:${bulkEditor.Version()}:${localeId()}`
      return view.Memo("add-colors", version, () => {
        const preview = addPreview()
        const header = ui.dialogHeader({ title: t("add.title"), description: t("add.description") })
        const body = [
          ui.text(t("add.mode.label"), { size: 12, color: "text-weak" }),
          ui.row({ gap: 6 }, [
            ui.button({
              text: t("add.mode.single"),
              size: "small",
              variant: addMode === "single" ? "contrast" : "neutral",
              pressed: addMode === "single",
              onPress: view.Handler(() => {
                addMode = "single"
                bump()
              }),
            }),
            ui.button({
              text: t("add.mode.bulk"),
              size: "small",
              variant: addMode === "bulk" ? "contrast" : "neutral",
              pressed: addMode === "bulk",
              onPress: view.Handler(() => {
                addMode = "bulk"
                bump()
              }),
            }),
          ]),
          ui.text(t("add.tone.label"), { size: 12, color: "text-weak" }),
          ui.row({ gap: 6 }, [
            ui.button({
              text: t("add.tone.flat"),
              size: "small",
              variant: addTone === "flat" ? "contrast" : "neutral",
              pressed: addTone === "flat",
              onPress: view.Handler(() => {
                addTone = "flat"
                bump()
              }),
            }),
            ui.button({
              text: t("add.tone.toned"),
              size: "small",
              variant: addTone === "toned" ? "contrast" : "neutral",
              pressed: addTone === "toned",
              onPress: view.Handler(() => {
                addTone = "toned"
                bump()
              }),
            }),
          ]),
        ]
        if (addTone === "toned") {
          body.push(
            ui.row({ gap: 8, align: "center" }, [
              ui.text(t("add.toneCount.label"), { size: 12, color: "text-weak" }),
              ui.iconButton({
                icon: "minus",
                size: "small",
                label: `${t("add.toneCount.label")} −`,
                disabled: toneCount <= 2,
                onPress: view.Handler(() => {
                  toneCount = Math.max(2, toneCount - 1)
                  bump()
                }),
              }),
              ui.text(String(toneCount), { weight: "semibold" }),
              ui.iconButton({
                icon: "plus",
                size: "small",
                label: `${t("add.toneCount.label")} +`,
                disabled: toneCount >= 9,
                onPress: view.Handler(() => {
                  toneCount = Math.min(9, toneCount + 1)
                  bump()
                }),
              }),
            ]),
          )
        }
        body.push(
          ui.text(
            addTone === "flat"
              ? t("add.tone.flatDesc")
              : t("add.tone.tonedDesc", { count: toneCount }),
            { size: 12, color: "text-weak", wrap: true },
          ),
        )
        if (addMode === "single") {
          body.push(
            ui.field({
              editor: singleEditor,
              label: t("add.single.label"),
              placeholder: t("add.single.placeholder"),
              w: "full",
            }),
          )
        } else {
          body.push(
            ui.field({
              editor: bulkEditor,
              label: t("add.bulk.label"),
              placeholder: t("add.bulk.placeholder"),
              multiline: true,
              w: "full",
              minH: 72,
            }),
            ui.text(t("add.bulk.hint"), { size: 12, color: "text-weak", wrap: true }),
          )
          if (preview.invalid > 0) {
            body.push(
              ui.text(t("add.invalid", { count: preview.invalid }), {
                size: 12,
                color: "status-danger",
                wrap: true,
              }),
            )
          }
        }
        body.push(
          ui.text(t("add.preview", { count: preview.colors.length }), {
            size: 12,
            color: "text-weak",
          }),
        )
        if (preview.colors.length > 0) {
          body.push(
            ui.row(
              { wrap: true, gap: 5 },
              preview.colors.map((color) =>
                ui.box({ key: color, w: 18, h: 18, radius: 4, fill: ui.hex(color), help: color }),
              ),
            ),
          )
        } else {
          body.push(ui.text(t("add.noValid"), { size: 12, color: "text-weak", wrap: true }))
        }
        const custom = customColors()
        if (custom.length > 0) {
          body.push(
            ui.text(t("palette.custom", { count: custom.length }), {
              size: 12,
              color: "text-weak",
            }),
          )
          for (const color of custom) {
            body.push(
              ui.row({ gap: 8, align: "center" }, [
                ui.box({ w: 14, h: 14, radius: 4, fill: ui.hex(color) }),
                ui.text(color.toUpperCase(), { size: 12, mono: true, grow: 1 }),
                ui.iconButton({
                  icon: "trash",
                  size: "small",
                  label: t("palette.removeColor", { color }),
                  onPress: view.Handler(() => {
                    removeCustomColor(color)
                    bump()
                  }),
                }),
              ]),
            )
          }
        }
        if (addError) {
          body.push(ui.text(addError, { color: "status-danger", size: 12, wrap: true }))
        }
        body.push(
          ui.row({ gap: 8, justify: "end" }, [
            ui.button({
              text: t("add.cancel"),
              onPress: view.Handler(() => Dialog.Close()),
            }),
            ui.button({
              text: t("add.action"),
              icon: "plus",
              variant: "contrast",
              disabled: preview.colors.length === 0,
              onPress: view.Handler(() => submitAddColors()),
            }),
          ]),
        )
        return ui.col({ gap: 0, w: "full" }, [
          header,
          ui.col({ gap: 10, w: "full", px: 16, pb: 16, pt: 8 }, body),
        ])
      })
    },
  })

  function statCard(label, value) {
    return ui.col({ pad: 12, radius: 8, fill: "surface-1", gap: 4, grow: 1 }, [
      ui.metric({ value, text: String(value), weight: "semibold" }),
      ui.text(label, { size: 11, color: "text-weak" }),
    ])
  }

  function buildPage(view) {
    const rows = buildRows()
    const filtered = filteredRows(rows)
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
    const activePage = Math.min(Math.max(page, 1), totalPages)
    const start = (activePage - 1) * pageSize
    const paginated = filtered.slice(start, start + pageSize)
    const selectedRows = rows.filter((row) => selected.has(row.key))
    const allFilteredSelected =
      filtered.length > 0 && filtered.every((row) => selected.has(row.key))
    let selectedColor
    if (selectedRows.length > 0) {
      const first = normalizeHex(selectedRows[0].project?.icon?.color)
      if (first && selectedRows.every((row) => normalizeHex(row.project?.icon?.color) === first)) {
        selectedColor = first
      }
    }
    const filterOptions = [
      { value: "all", label: t("filter.all") },
      { value: "hex", label: t("filter.hex") },
      { value: "builtin", label: t("filter.builtin") },
      { value: "icon", label: t("filter.icon") },
      { value: "none", label: t("filter.none") },
      { value: "selected", label: t("filter.selected") },
      { value: "unselected", label: t("filter.unselected") },
    ]
    const pageSizeOptions = ["10", "25", "50", "100"].map((value) => ({ value, label: value }))
    const searchText = searchEditor.Text()
    const children = [
      ui.row({ gap: 8, wrap: true }, [
        statCard(t("stats.projects"), rows.length),
        statCard(t("stats.palette"), palette().length),
        statCard(t("stats.custom"), customColors().length),
        statCard(t("stats.selected"), selectedRows.length),
      ]),
      ui.settingsList({ key: "page-toggles" }, [
        ui.settingsRow(
          { id: "opc-auto", title: t("auto.title"), description: t("auto.description") },
          ui.switch({
            checked: autoAssign(),
            label: t("auto.title"),
            onChange: (event) => setAutoAssign(event.checked === true),
          }),
        ),
        ui.settingsRow(
          {
            id: "opc-selection",
            title: t("selection.title"),
            description: t("selection.description", {
              selected: selectedRows.length,
              total: rows.length,
            }),
          },
          ui.row({ gap: 8 }, [
            ui.button({
              text: allFilteredSelected ? t("selection.clearAll") : t("selection.selectAll"),
              size: "small",
              onPress: view.Handler(() => {
                if (allFilteredSelected) {
                  for (const row of filtered) selected.delete(row.key)
                } else {
                  for (const row of filtered) selected.add(row.key)
                }
                bump()
              }),
            }),
            ui.button({
              text: `${t("action.generateSelected")} (${selectedRows.length})`,
              size: "small",
              variant: "contrast",
              loading: busyOp === "selected",
              disabled: selectedRows.length === 0 || isBusy(),
              onPress: view.Handler(() => void generateAction(selectedRows, "selected")),
            }),
          ]),
        ),
      ]),
      ui.text(t("section.projects", { count: filtered.length }), { weight: "semibold", size: 15 }),
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        ui.field({
          editor: searchEditor,
          label: t("search.label"),
          placeholder: t("search.placeholder"),
          icon: "search",
          clearable: searchText !== "",
          w: 280,
        }),
        ui.select({
          label: t("filter.label"),
          value: filter,
          options: filterOptions,
          onChange: (event) => {
            filter = event.value || "all"
            page = 1
            bump()
          },
        }),
        ui.button({
          text: t("action.resetFilters"),
          size: "small",
          disabled: searchText.trim() === "" && filter === "all",
          onPress: view.Handler(() => {
            searchEditor.SetText("")
            filter = "all"
            page = 1
            bump()
          }),
        }),
      ]),
    ]

    if (filtered.length === 0) {
      children.push(
        ui.settingsList({ key: "page-empty" }, [
          ui.settingsRow({
            id: "opc-empty",
            title: everLoaded ? t("projects.empty") : t("projects.loading"),
          }),
        ]),
      )
    } else {
      children.push(
        ui.settingsList(
          { key: "page-projects" },
          paginated.map((row) =>
            ui.settingsRow(
              {
                id: `opc-${row.projectId}`,
                title: row.name,
                description: `${row.canonical || "—"} · ${colorDescription(row.project)}`,
              },
              ui.row({ gap: 8, align: "center" }, [
                ui.checkbox({
                  text: "",
                  label: t("selection.selectRow", { name: row.name }),
                  checked: selected.has(row.key),
                  onChange: (event) => toggleRow(row, event.checked === true),
                }),
                avatarNode(row.project, 28),
                ui.box({
                  w: 12,
                  h: 12,
                  radius: 3,
                  fill: chipFill(row.project),
                  help: colorDescription(row.project),
                }),
                ui.iconButton({
                  icon: "refresh",
                  size: "small",
                  label: t("action.random"),
                  disabled: isBusy(),
                  onPress: view.Handler(() => void randomOne(row)),
                }),
                ui.button({
                  text: t("action.edit"),
                  icon: "edit",
                  size: "small",
                  disabled: isBusy(),
                  onPress: view.Handler(() => openEditor(row)),
                }),
              ]),
            ),
          ),
        ),
      )
    }

    children.push(
      ui.row({ gap: 8, align: "center", wrap: true }, [
        ui.text(
          filtered.length > 0
            ? t("pagination.info", {
                from: start + 1,
                to: Math.min(filtered.length, start + pageSize),
                total: filtered.length,
              })
            : t("pagination.empty"),
          { color: "text-weak", size: 12 },
        ),
        ui.select({
          label: t("pagination.pageSize"),
          value: String(pageSize),
          options: pageSizeOptions,
          onChange: (event) => {
            const next = Number(event.value)
            if (Number.isFinite(next) && next > 0) {
              pageSize = next
              page = 1
              bump()
            }
          },
        }),
        ui.button({
          text: t("pagination.prev"),
          size: "small",
          disabled: activePage <= 1,
          onPress: view.Handler(() => {
            page = Math.max(1, activePage - 1)
            bump()
          }),
        }),
        ui.text(t("pagination.page", { page: activePage, pages: totalPages }), { size: 12 }),
        ui.button({
          text: t("pagination.next"),
          size: "small",
          disabled: activePage >= totalPages,
          onPress: view.Handler(() => {
            page = Math.min(totalPages, activePage + 1)
            bump()
          }),
        }),
      ]),
      ui.text(t("section.palette"), { weight: "semibold", size: 15 }),
      ui.row({ gap: 8, align: "center", wrap: true }, [
        ui.text(
          selectedRows.length > 0
            ? t("palette.hint", { count: selectedRows.length })
            : t("palette.hintNone"),
          { color: "text-weak", size: 12, grow: 1 },
        ),
        ui.button({
          text: t("palette.add"),
          icon: "plus",
          size: "small",
          variant: "contrast",
          onPress: view.Handler(() => openAddDialog()),
        }),
      ]),
      ui.text(t("palette.builtin", { count: PALETTE.length }), { size: 12, color: "text-weak" }),
      ui.row(
        { wrap: true, gap: 6 },
        PALETTE.map((color) =>
          swatch(view, color, selectedColor === color, (picked) =>
            void applyPaletteColor(picked),
          ),
        ),
      ),
    )

    const custom = customColors()
    if (custom.length > 0) {
      children.push(
        ui.text(t("palette.custom", { count: custom.length }), { size: 12, color: "text-weak" }),
        ui.row(
          { wrap: true, gap: 6 },
          custom.map((color) =>
            swatch(view, color, selectedColor === color, (picked) =>
              void applyPaletteColor(picked),
            ),
          ),
        ),
      )
    } else {
      children.push(ui.text(t("palette.emptyCustom"), { color: "text-weak", size: 12 }))
    }
    return ui.col({ gap: 16, pad: 16, w: "full" }, children)
  }

  ctx.AddSettingsPage({
    id: "project-colors",
    get title() {
      return t("title")
    },
    icon: "sliders",
    get entries() {
      return [
        {
          id: "opc-auto",
          title: t("auto.title"),
          description: t("auto.description"),
          keywords: "automatic auto assign random color toggle",
        },
        {
          id: "opc-selection",
          title: t("selection.title"),
          description: t("selection.description", { selected: 0, total: 0 }),
          keywords: "select generate random project colors",
        },
      ]
    },
    render: (view) =>
      view.Memo(
        "project-colors",
        `${changed.Version()}:${searchEditor.Version()}:${paletteStore.Version()}:${autoStore.Version()}:${localeId()}`,
        () => buildPage(view),
      ),
    renderActions: (view) =>
      view.Memo("project-colors-actions", `${changed.Version()}:${localeId()}`, () =>
        ui.row({ gap: 8 }, [
          ui.button({
            text: t("action.refresh"),
            icon: "refresh",
            size: "small",
            loading: busyOp === "refresh",
            disabled: isBusy(),
            onPress: view.Handler(() => void refreshAction()),
          }),
          ui.button({
            text: t("action.generateAll"),
            size: "small",
            variant: "contrast",
            loading: busyOp === "all",
            disabled: buildRows().length === 0 || isBusy(),
            onPress: view.Handler(() => void generateAllAction()),
          }),
        ]),
      ),
  })

  ctx.AddCommand({
    id: "open",
    get title() {
      return t("command.open.title")
    },
    get description() {
      return t("command.open.description")
    },
    keywords: "project colors palette settings",
    run: () => Layout.OpenSettings("project-colors"),
  })

  ctx.AddCommand({
    id: "shuffle",
    get title() {
      return t("command.shuffle.title")
    },
    get description() {
      return t("command.shuffle.description")
    },
    keywords: "project colors palette random shuffle generate",
    run: async () => {
      if (isBusy()) return
      busyOp = "shuffle"
      bump()
      try {
        const result = await generateRows(buildRows())
        notifyResult(result, (count) => t("toast.generated.description", { count }))
      } catch (error) {
        warn("shuffle failed", error?.message ?? error)
      } finally {
        busyOp = ""
        bump()
      }
    },
  })

  searchEditor.Changed.Connect(() => {
    page = 1
    bump()
  })
  for (const editor of [hexEditor, singleEditor, bulkEditor]) {
    editor.Changed.Connect(() => bump())
  }
  ctx.Disposing.Connect(() => {
    disposed = true
    for (const state of serverStates.values()) cancelRetry(state)
  })
  try {
    syncSubscriptions()
  } catch (error) {
    warn("server subscriptions failed", error?.message ?? error)
  }
  Servers.Changed.Connect(() => {
    try {
      syncSubscriptions()
    } catch (error) {
      warn("server subscriptions failed", error?.message ?? error)
    }
    task.spawn(async () => {
      await refreshAll()
    })
  })
  Server.Connected.Connect(() => {
    task.spawn(async () => {
      await refreshAll()
    })
  })
  task.spawn(async () => {
    await refreshAll()
  })

  log(`loaded palette=${PALETTE.length}`)
})
