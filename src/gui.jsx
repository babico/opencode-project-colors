import { Schema } from "effect"
import {
  Command,
  Plugin,
  SettingsPage,
  Store,
  Style,
  createKeyed,
} from "@opencode/plugin/gui"
import { createSignal, onCleanup } from "solid-js"
import css from "./settings.css?inline"
import { messages } from "./i18n.js"
import { ProjectColorsSettings } from "./settings.jsx"
import {
  PALETTE,
  colorsForIcon,
  createBalancedPicker,
  displayName,
  needsAutoColor,
  normalizeHex,
  parseHexInput,
} from "./colors.js"

const LOG_PREFIX = "[opencode-project-colors]"
const AVATAR_ROOT = '[data-component="project-avatar-v2"]'
const AVATAR_SURFACE = '[data-slot="project-avatar-surface"]'
const SESSION_ID = /ses_[A-Za-z0-9]+/g
const BUILTIN_SET = new Set(PALETTE)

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

export default Plugin.define({
  i18n: messages,
  stores: {
    prefs: Store.global(Schema.Struct({ colorizeBorder: Schema.Boolean }), {
      colorizeBorder: false,
    }),
    palette: Store.global(Schema.Struct({ custom: Schema.Array(Schema.String) }), {
      custom: [],
    }),
    autoColor: Store.global(Schema.Struct({ enabled: Schema.Boolean }), {
      enabled: true,
    }),
  },
  setup(ctx) {
    const serverStates = new Map()
    const rowCache = new Map()
    const surfaceStates = new WeakMap()
    const styledSurfaces = new Set()
    const [rows, setRows] = createSignal([])
    let applyTimer = null
    let observer = null
    let periodic = null
    let disposed = false

    // Store values are reactive and shared across Desktop windows. Read and
    // update them directly instead of keeping a stale local copy.
    const colorizeBorder = () => ctx.stores.prefs.value?.colorizeBorder === true
    const customColors = () => sanitizeCustomColors(ctx.stores.palette.value?.custom)
    const autoAssign = () => ctx.stores.autoColor.value?.enabled !== false
    const palette = () => [...PALETTE, ...customColors()]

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
        ctx.stores.palette.update((draft) => {
          const merged = sanitizeCustomColors(draft.custom)
          const known = new Set([...PALETTE, ...merged])
          for (const hex of additions) {
            if (known.has(hex)) continue
            known.add(hex)
            merged.push(hex)
          }
          draft.custom = merged
        })
      }
      return {
        added: additions.length,
        duplicates,
        invalid,
        total: current.length + additions.length,
      }
    }

    function removeCustomColor(color) {
      const hex = parseHexInput(color)
      if (!hex) return
      ctx.stores.palette.update((draft) => {
        draft.custom = sanitizeCustomColors(draft.custom).filter((entry) => entry !== hex)
      })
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
          data: null,
          client: null,
          retryTimer: null,
        }
        serverStates.set(serverId, state)
      }
      return state
    }

    function markProjectChanged(state, projectId) {
      state.version += 1
      state.versions.set(projectId, state.version)
    }

    function pruneServerStates() {
      const live = new Set(ctx.servers.list())
      let changed = false
      for (const [serverId, state] of [...serverStates.entries()]) {
        if (live.has(serverId)) continue
        resetRetry(state)
        serverStates.delete(serverId)
        changed = true
      }
      if (changed) bumpProjects()
    }

    function resetRetry(state) {
      if (state.retryTimer !== null) {
        clearTimeout(state.retryTimer)
        state.retryTimer = null
      }
    }

    function syncRows() {
      const seen = new Set()
      const next = []
      for (const [serverId, state] of serverStates) {
        for (const project of state.projects.values()) {
          if (!project || project.id === "global") continue
          const key = `${serverId}\u0000${project.id}`
          seen.add(key)
          const previous = rowCache.get(key)
          if (previous && previous.project === project && previous.serverId === serverId) {
            next.push(previous)
            continue
          }
          const row = {
            key,
            serverId,
            projectId: project.id,
            project,
            name: displayName(project),
            canonical: String(project.canonical ?? project.worktree ?? ""),
            color: typeof project.icon?.color === "string" ? project.icon.color : "",
          }
          rowCache.set(key, row)
          next.push(row)
        }
      }
      for (const key of rowCache.keys()) {
        if (!seen.has(key)) rowCache.delete(key)
      }
      next.sort(
        (a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
          a.canonical.localeCompare(b.canonical) ||
          a.key.localeCompare(b.key),
      )
      setRows(next)
    }

    function bumpProjects() {
      syncRows()
      scheduleApply()
    }

    function scheduleApply() {
      if (applyTimer !== null) return
      applyTimer = setTimeout(() => {
        applyTimer = null
        applyStyles()
      }, 50)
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
          const server = ctx.servers.get(serverId)
          if (!server) {
            if (automatic) {
              clearPending(state, projectId, color)
              return null
            }
            throw new Error("server unavailable")
          }
          const latest = state.projects.get(projectId) ?? project
          if (automatic) {
            // Re-check eligibility right before writing so a manual color or
            // switching auto-assign off cannot be overwritten by a queued job.
            if (!autoAssign() || !needsAutoColor(latest)) {
              clearPending(state, projectId, color)
              return null
            }
          }
          const icon = { ...(latest.icon ?? {}), color }
          try {
            const updated = await server.client.project.update({ projectID: projectId, icon })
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
            bumpProjects()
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
          const server = ctx.servers.get(serverId)
          if (!server) break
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
      state.syncing = (async () => {
        const server = ctx.servers.get(serverId)
        if (!server) return
        resetRetry(state)
        try {
          const startVersion = state.version
          const list = await server.client.project.list()
          if (!Array.isArray(list)) return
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
          state.client = server.client
          bumpProjects()
          await runAssignMissing(serverId)
        } catch (error) {
          warn("project list failed", error?.message ?? error)
          if (state.retryTimer === null) {
            state.retryTimer = setTimeout(() => {
              state.retryTimer = null
              void refreshProjects(serverId)
            }, 3000)
          }
        } finally {
          state.syncing = null
        }
      })()
      return state.syncing
    }

    async function refreshAll() {
      pruneServerStates()
      const ids = new Set(ctx.servers.list())
      await Promise.all(
        [...ids].map(async (serverId) => {
          const server = ctx.servers.get(serverId)
          if (!server) return
          const state = ensureState(serverId)
          state.client = server.client
          await refreshProjects(serverId)
        }),
      )
      syncRows()
    }

    async function generateRows(targetRows) {
      const targetKeys = new Set(targetRows.map((row) => row.key))
      const targets = []
      const others = []
      for (const [serverId, state] of serverStates) {
        for (const project of state.projects.values()) {
          if (!project || project.id === "global") continue
          const key = `${serverId}\u0000${project.id}`
          if (targetKeys.has(key)) {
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
      bumpProjects()
      if (needsAutoColor(project) && !state.pending.has(project.id) && autoAssign()) {
        void runAssignMissing(serverId)
      }
    }

    function buildIndex() {
      const entries = []
      const byId = new Map()
      const byName = new Map()
      const sessions = new Map()
      for (const [serverId, state] of serverStates) {
        for (const project of state.projects.values()) {
          if (!project || project.id === "global") continue
          const entry = { serverId, project }
          entries.push(entry)
          byId.set(`${serverId}\u0000${project.id}`, entry)
          const name = displayName(project).trim().toLowerCase()
          if (!name) continue
          const list = byName.get(name)
          if (list) list.push(entry)
          else byName.set(name, [entry])
        }
        try {
          const list = state.data?.session?.list?.() ?? []
          for (const session of list) {
            if (session?.id && session.projectID) {
              sessions.set(session.id, {
                serverId,
                key: `${serverId}\u0000${session.projectID}`,
              })
            }
          }
        } catch {
          // The session store may not be ready yet.
        }
      }
      for (const list of byName.values()) {
        list.sort(
          (a, b) =>
            (b.project.time?.active ?? 0) - (a.project.time?.active ?? 0) ||
            String(a.project.id).localeCompare(String(b.project.id)),
        )
      }
      return { entries, byId, byName, sessions }
    }

    function textWithoutAvatars(element, cache) {
      const cached = cache.get(element)
      if (cached !== undefined) return cached
      const segments = []
      let length = 0
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let node
      while ((node = walker.nextNode())) {
        const parent = node.parentElement
        if (parent && parent.closest(AVATAR_ROOT)) continue
        const value = (node.nodeValue ?? "").replace(/\s+/g, " ").trim()
        if (!value) continue
        segments.push(value)
        length += value.length + 1
        if (length > 600) break
      }
      const normalized = segments.join(" ").replace(/\s+/g, " ").trim()
      cache.set(element, normalized)
      return normalized
    }

    function matchNameInText(text, byName) {
      const normalized = text.replace(/\s+/g, " ").trim().toLowerCase()
      if (!normalized) return null
      const exact = byName.get(normalized)
      if (exact?.length) return exact.length === 1 ? exact[0] : null
      let bestName = ""
      let bestEntry = null
      const consider = (name, list) => {
        if (!name || name.length < 2) return
        if (name.length <= bestName.length) return
        bestName = name
        bestEntry = list.length === 1 ? list[0] : null
      }
      for (const [name, list] of byName) {
        if (normalized.startsWith(name) || normalized.endsWith(name)) consider(name, list)
      }
      if (bestEntry) return bestEntry
      for (const [name, list] of byName) {
        if (!name || name.length < 2) continue
        const index = normalized.indexOf(name)
        if (index < 0) continue
        const before = index === 0 ? "" : normalized[index - 1]
        const after =
          index + name.length >= normalized.length ? "" : normalized[index + name.length]
        if (before && !/[\s:|/·•\-]/.test(before)) continue
        if (after && !/[\s:|/·•\-]/.test(after)) continue
        consider(name, list)
      }
      return bestEntry
    }

    function resolveBySession(root, index) {
      let node = root.parentElement
      for (let depth = 0; node && depth < 10; depth += 1, node = node.parentElement) {
        if (!(node instanceof HTMLElement)) continue
        const dataset = node.dataset
        const lookup = (sessionId) => {
          const ref = index.sessions.get(sessionId)
          if (!ref) return null
          return index.byId.get(ref.key) ?? null
        }
        if (dataset.sessionId) {
          const entry = lookup(dataset.sessionId)
          if (entry) return entry
        }
        for (const value of Object.values(dataset)) {
          if (typeof value !== "string" || !value.includes("ses_")) continue
          const matches = value.match(SESSION_ID)
          if (!matches) continue
          for (const sessionId of matches) {
            const entry = lookup(sessionId)
            if (entry) return entry
          }
        }
      }
      return null
    }

    function resolveEntry(root, index, textCache) {
      const sessionEntry = resolveBySession(root, index)
      if (sessionEntry) return sessionEntry

      const row = root.closest('[data-component="home-project-row"]')
      if (row) {
        const text = textWithoutAvatars(row, textCache).toLowerCase()
        const list = index.byName.get(text)
        if (list?.length) return list.length === 1 ? list[0] : null
      }

      let node = root.parentElement
      for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
        if (!(node instanceof Element)) continue
        if (node.matches('button[data-action="home-project-scope"]')) {
          const entry = matchNameInText(textWithoutAvatars(node, textCache), index.byName)
          if (entry) return entry
        }
        const text = textWithoutAvatars(node, textCache)
        if (text && text.length <= 220) {
          const entry = matchNameInText(text, index.byName)
          if (entry) return entry
        }
        if (node.getAttribute("role") === "dialog") break
      }

      const dialog = root.closest('[role="dialog"]')
      if (dialog) {
        for (const input of dialog.querySelectorAll("input, textarea")) {
          const value = typeof input.value === "string" ? input.value.trim().toLowerCase() : ""
          if (!value) continue
          const list = index.byName.get(value)
          if (list?.length === 1) return list[0]
        }
      }
      return null
    }

    function snapshotInline(surface, name) {
      return {
        value: surface.style.getPropertyValue(name),
        priority: surface.style.getPropertyPriority(name),
      }
    }

    function restoreInline(surface, name, snapshot) {
      if (snapshot && snapshot.value) {
        surface.style.setProperty(name, snapshot.value, snapshot.priority)
      } else {
        surface.style.removeProperty(name)
      }
    }

    function resetSurface(surface) {
      const state = surfaceStates.get(surface)
      if (!state) return
      if (state.touchedBg) restoreInline(surface, "--project-avatar-bg", state.bg)
      if (state.touchedBorder) restoreInline(surface, "--project-avatar-border", state.border)
      surfaceStates.delete(surface)
      styledSurfaces.delete(surface)
    }

    function applyStyles() {
      if (typeof document === "undefined") return
      const index = buildIndex()
      const textCache = new WeakMap()
      const borderEnabled = colorizeBorder()
      for (const root of document.querySelectorAll(AVATAR_ROOT)) {
        if (root.closest("[data-opc-preview]")) continue
        const surface = root.querySelector(AVATAR_SURFACE)
        if (!surface) continue
        const entry = index.entries.length > 0 ? resolveEntry(root, index, textCache) : null
        const colors = entry ? colorsForIcon(entry.project.icon) : null
        if (!colors) {
          resetSurface(surface)
          continue
        }
        let state = surfaceStates.get(surface)
        if (!state) {
          state = {
            bg: snapshotInline(surface, "--project-avatar-bg"),
            border: snapshotInline(surface, "--project-avatar-border"),
            key: "",
            touchedBg: false,
            touchedBorder: false,
          }
          surfaceStates.set(surface, state)
        }
        const border = borderEnabled ? colors.border : null
        const key = `${colors.bg}|${border ?? ""}`
        if (state.key === key) continue
        // Background color only by default; the border stays entirely native
        // unless the user opted in to coloring it.
        surface.style.setProperty("--project-avatar-bg", colors.bg)
        state.touchedBg = true
        styledSurfaces.add(surface)
        if (border) {
          surface.style.setProperty("--project-avatar-border", border)
          state.touchedBorder = true
        } else if (state.touchedBorder) {
          restoreInline(surface, "--project-avatar-border", state.border)
          state.touchedBorder = false
        }
        state.key = key
      }
    }

    function mutationRelevant(mutation) {
      if (mutation.type === "attributes") {
        const target = mutation.target
        return (
          target instanceof Element &&
          (target.matches(AVATAR_ROOT) || !!target.closest?.(AVATAR_ROOT))
        )
      }
      if (mutation.type === "characterData") {
        const parent = mutation.target.parentElement
        if (!parent) return false
        return !!parent.closest?.(
          `${AVATAR_ROOT}, [data-component="home-project-row"], [data-sidebar-group], button[data-action="home-project-scope"]`,
        )
      }
      if (mutation.type === "childList") {
        const target = mutation.target
        if (target instanceof Element && target.closest?.(AVATAR_ROOT)) return true
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue
          if (node.matches?.(AVATAR_ROOT) || node.querySelector?.(AVATAR_ROOT)) return true
        }
      }
      return false
    }

    function setColorizeBorder(value) {
      const next = Boolean(value)
      ctx.stores.prefs.update((draft) => {
        draft.colorizeBorder = next
      })
      scheduleApply()
    }

    function setAutoAssign(value) {
      const next = Boolean(value)
      ctx.stores.autoColor.update((draft) => {
        draft.enabled = next
      })
      if (next) {
        for (const serverId of ctx.servers.list()) {
          void runAssignMissing(serverId)
        }
      }
    }

    const controller = {
      rows,
      palette,
      customColors,
      addCustomColors,
      removeCustomColor,
      autoAssign,
      setAutoAssign,
      colorizeBorder,
      setColorizeBorder,
      refreshAll,
      generateRows,
      setProjectColor,
      setProjectsColor,
    }

    ctx.add(Style, css)

    ctx.add(SettingsPage, {
      id: "project-colors",
      icon: "sliders",
      get title() {
        return ctx.t("title")
      },
      get entries() {
        return [
          {
            id: "opc-auto",
            title: ctx.t("auto.title"),
            description: ctx.t("auto.description"),
            keywords: "automatic auto assign random color toggle",
          },
          {
            id: "opc-border",
            title: ctx.t("border.title"),
            description: ctx.t("border.description"),
            keywords: "border avatar color tint",
          },
          {
            id: "opc-selection",
            title: ctx.t("selection.title"),
            description: ctx.t("selection.description", { selected: 0, total: 0 }),
            keywords: "select generate random project colors",
          },
          {
            id: "opc-search",
            title: ctx.t("search.title"),
            description: ctx.t("search.description"),
            keywords: "search filter pagination project color palette custom add",
          },
        ]
      },
      render: () => <ProjectColorsSettings ctx={ctx} controller={controller} />,
    })

    ctx.add(Command, () => ({
      id: "open",
      title: ctx.t("command.open.title"),
      description: ctx.t("command.open.description"),
      keywords: "project colors palette settings",
      run: () => ctx.layout.settings("project-colors"),
    }))

    ctx.add(Command, () => ({
      id: "shuffle",
      title: ctx.t("command.shuffle.title"),
      description: ctx.t("command.shuffle.description"),
      keywords: "project colors palette random shuffle generate",
      run: async () => {
        try {
          const result = await generateRows(rows())
          if (result.done > 0) {
            ctx.toast?.show({
              title: ctx.t("toast.generated"),
              description:
                result.failed > 0
                  ? ctx.t("toast.partial.description", {
                      done: result.done,
                      failed: result.failed,
                    })
                  : ctx.t("toast.generated.description", { count: result.done }),
              variant: result.failed > 0 ? "error" : "success",
            })
          } else if (result.failed > 0) {
            ctx.toast?.show({
              title: ctx.t("toast.failed"),
              description: ctx.t("toast.failed.description", { count: result.failed }),
              variant: "error",
            })
          }
        } catch (error) {
          warn("shuffle failed", error?.message ?? error)
        }
      },
    }))

    createKeyed(
      () => ctx.servers.list(),
      (serverIds) => {
        pruneServerStates()
        for (const serverId of serverIds) {
          createKeyed(
            () => ctx.servers.get(serverId)?.data,
            (data) => {
              const server = ctx.servers.get(serverId)
              if (!server || !data) return
              const state = ensureState(serverId)
              state.data = data
              state.client = server.client
              const off = data.on("project.updated", (event) => {
                handleProjectUpdated(serverId, event.data)
              })
              onCleanup(() => {
                off()
                if (state.data === data) state.data = null
                resetRetry(state)
              })
              void refreshProjects(serverId)
            },
          )
        }
      },
      {
        equals: (previous, next) =>
          previous.length === next.length && previous.every((value, index) => value === next[index]),
      },
    )

    if (typeof document !== "undefined") {
      const target = document.documentElement ?? document
      if (target && typeof MutationObserver !== "undefined") {
        observer = new MutationObserver((mutations) => {
          for (const mutation of mutations) {
            if (mutationRelevant(mutation)) {
              scheduleApply()
              break
            }
          }
        })
        observer.observe(target, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["data-variant", "src", "data-generated", "data-has-image"],
        })
      }
      periodic = setInterval(() => {
        pruneServerStates()
        scheduleApply()
      }, 3000)
    }

    log(`loaded palette=${PALETTE.length}`)

    return () => {
      disposed = true
      if (applyTimer !== null) {
        clearTimeout(applyTimer)
        applyTimer = null
      }
      if (periodic !== null) {
        clearInterval(periodic)
        periodic = null
      }
      observer?.disconnect()
      observer = null
      for (const state of serverStates.values()) resetRetry(state)
      for (const surface of [...styledSurfaces]) resetSurface(surface)
      styledSurfaces.clear()
    }
  },
})
