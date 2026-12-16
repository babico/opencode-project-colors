import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  on,
  onMount,
} from "solid-js"
import {
  PALETTE,
  colorsForIcon,
  displayName,
  normalizeHex,
  parseColorListResult,
  parseHexInput,
  shadeHex,
  toneVariants,
} from "./colors.js"

const BUILTIN_VARIANTS = { mint: "cyan", lime: "green" }
const KNOWN_VARIANTS = new Set([
  "orange",
  "yellow",
  "cyan",
  "green",
  "red",
  "pink",
  "blue",
  "purple",
  "gray",
])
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

function variantFor(color) {
  if (typeof color !== "string") return "gray"
  const normalized = BUILTIN_VARIANTS[color] ?? color
  return KNOWN_VARIANTS.has(normalized) ? normalized : "gray"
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

function colorDescription(ctx, project) {
  const icon = project?.icon ?? {}
  const color = typeof icon.color === "string" ? icon.color.trim() : ""
  if (icon.override) return ctx.t("color.customIcon") + (color ? ` · ${color}` : "")
  if (!color) return icon.url ? ctx.t("color.customIcon") : ctx.t("color.none")
  const hex = normalizeHex(color)
  if (hex) return hex.toUpperCase()
  return ctx.t("color.builtin", { color })
}

function chipColor(project) {
  const icon = project?.icon ?? {}
  const color = typeof icon.color === "string" ? icon.color.trim() : ""
  return normalizeHex(color) ?? BUILTIN_HEX[color] ?? "transparent"
}

function AvatarPreview(props) {
  const icon = () => props.project?.icon ?? {}
  const imageSrc = () => {
    const current = icon()
    if (current.override) return current.override
    if (!current.color && current.url) return current.url
    return undefined
  }
  const name = () => displayName(props.project ?? {})
  const variant = () => variantFor(icon().color)
  const style = () => {
    const hex = normalizeHex(icon().color)
    if (!hex) return undefined
    if (!props.colorizeBorder) return `--project-avatar-bg:${hex}`
    const colors = colorsForIcon(icon())
    return `--project-avatar-bg:${colors?.bg ?? hex};--project-avatar-border:${colors?.border ?? shadeHex(hex, -0.18)}`
  }
  return (
    <span
      data-component="project-avatar-v2"
      data-opc-preview="true"
      aria-hidden="true"
      class={props.class ?? "opc-avatar"}
    >
      <Show
        when={imageSrc()}
        fallback={
          <div data-slot="project-avatar-surface" data-variant={variant()} style={style()}>
            <span data-slot="project-avatar-initial">{firstGrapheme(name())}</span>
          </div>
        }
      >
        {(src) => (
          <div data-slot="project-avatar-surface" data-variant={variant()} data-has-image="">
            <span data-slot="project-avatar-media">
              <img data-slot="project-avatar-image" src={src()} alt="" draggable={false} />
            </span>
          </div>
        )}
      </Show>
    </span>
  )
}

function PaletteGrid(props) {
  return (
    <div class="opc-swatch-grid" role="group" aria-label={props.label}>
      <For each={props.palette}>
        {(color) => (
          <button
            type="button"
            class="opc-swatch"
            classList={{ "opc-swatch--active": props.selected === color }}
            style={{ "background-color": color }}
            title={color}
            aria-label={color}
            aria-pressed={props.selected === color ? "true" : "false"}
            onClick={() => props.onPick(color)}
          />
        )}
      </For>
    </div>
  )
}

function AddColorDialog(props) {
  const ctx = props.ctx
  const controller = props.controller
  const t = ctx.t
  const [mode, setMode] = createSignal("single")
  const [tone, setTone] = createSignal("flat")
  const [toneCount, setToneCount] = createSignal(5)
  const [single, setSingle] = createSignal("#d52020")
  const [bulk, setBulk] = createSignal("")
  const [error, setError] = createSignal("")

  const parsedInput = createMemo(() =>
    mode() === "single" ? parseColorListResult(single()) : parseColorListResult(bulk()),
  )
  const baseColors = () => parsedInput().colors
  const invalidCount = () => parsedInput().invalid.length

  const previewColors = createMemo(() => {
    const base = baseColors()
    if (tone() === "flat") return base
    const seen = new Set()
    const result = []
    for (const color of base) {
      for (const variant of toneVariants(color, toneCount())) {
        if (seen.has(variant)) continue
        seen.add(variant)
        result.push(variant)
      }
    }
    return result
  })

  const pickerValue = createMemo(() => normalizeHex(single()) ?? "#d52020")

  function submit() {
    const colors = previewColors()
    if (colors.length === 0) {
      setError(t("add.noValid"))
      return
    }
    setError("")
    const result = controller.addCustomColors(colors)
    ctx.toast?.show({
      title: t("add.success.title"),
      description: t("add.success.description", {
        added: result.added,
        duplicates: result.duplicates,
      }),
    })
    props.onClose()
  }

  return (
    <ctx.ui.Dialog
      title={t("add.title")}
      description={t("add.description")}
      size="fit"
      footer={
        <div class="opc-dialog-footer">
          <ctx.ui.Button onClick={props.onClose}>{t("add.cancel")}</ctx.ui.Button>
          <ctx.ui.Button
            variant="contrast"
            icon="plus"
            disabled={previewColors().length === 0}
            onClick={submit}
          >
            {t("add.action")}
          </ctx.ui.Button>
        </div>
      }
    >
      <div class="opc-add">
        <div class="opc-add-options">
          <div class="opc-field">
            <div class="opc-field-label">{t("add.mode.label")}</div>
            <div class="opc-segmented" role="group" aria-label={t("add.mode.label")}>
              <button
                type="button"
                class="opc-segment"
                classList={{ "opc-segment--active": mode() === "single" }}
                aria-pressed={mode() === "single" ? "true" : "false"}
                onClick={() => setMode("single")}
              >
                {t("add.mode.single")}
              </button>
              <button
                type="button"
                class="opc-segment"
                classList={{ "opc-segment--active": mode() === "bulk" }}
                aria-pressed={mode() === "bulk" ? "true" : "false"}
                onClick={() => setMode("bulk")}
              >
                {t("add.mode.bulk")}
              </button>
            </div>
          </div>
          <div class="opc-field">
            <div class="opc-field-label">{t("add.tone.label")}</div>
            <div class="opc-segmented" role="group" aria-label={t("add.tone.label")}>
              <button
                type="button"
                class="opc-segment"
                classList={{ "opc-segment--active": tone() === "flat" }}
                aria-pressed={tone() === "flat" ? "true" : "false"}
                onClick={() => setTone("flat")}
              >
                {t("add.tone.flat")}
              </button>
              <button
                type="button"
                class="opc-segment"
                classList={{ "opc-segment--active": tone() === "toned" }}
                aria-pressed={tone() === "toned" ? "true" : "false"}
                onClick={() => setTone("toned")}
              >
                {t("add.tone.toned")}
              </button>
            </div>
          </div>
        </div>

        <Show when={tone() === "toned"}>
          <div class="opc-tone-count">
            <div class="opc-field">
              <div class="opc-field-label">{t("add.toneCount.label")}</div>
              <div class="opc-stepper">
                <ctx.ui.IconButton
                  icon="minus"
                  size="small"
                  variant="neutral"
                  label={t("add.toneCount.label") + " −"}
                  disabled={toneCount() <= 2}
                  onClick={() => setToneCount((value) => Math.max(2, value - 1))}
                />
                <span class="opc-stepper-value">{toneCount()}</span>
                <ctx.ui.IconButton
                  icon="plus"
                  size="small"
                  variant="neutral"
                  label={t("add.toneCount.label") + " +"}
                  disabled={toneCount() >= 9}
                  onClick={() => setToneCount((value) => Math.min(9, value + 1))}
                />
              </div>
            </div>
          </div>
        </Show>

        <div class="opc-add-hint">
          {tone() === "flat"
            ? t("add.tone.flatDesc")
            : t("add.tone.tonedDesc", { count: toneCount() })}
        </div>

        <Show
          when={mode() === "single"}
          fallback={
            <div class="opc-field">
              <label class="opc-field-label" for="opc-bulk-colors">
                {t("add.bulk.label")}
              </label>
              <textarea
                id="opc-bulk-colors"
                class="opc-textarea"
                rows="3"
                spellcheck={false}
                placeholder={t("add.bulk.placeholder")}
                value={bulk()}
                onInput={(event) => setBulk(event.currentTarget.value)}
              />
              <div class="opc-field-hint">{t("add.bulk.hint")}</div>
              <Show when={invalidCount() > 0}>
                <div class="opc-field-hint opc-warning" role="status">
                  {t("add.invalid", { count: invalidCount() })}
                </div>
              </Show>
            </div>
          }
        >
          <div class="opc-add-single">
            <input
              type="color"
              class="opc-color-input"
              aria-label={t("add.pickColor")}
              value={pickerValue()}
              onInput={(event) => setSingle(event.currentTarget.value)}
            />
            <ctx.ui.TextInput
              class="opc-single-input"
              label={t("add.single.label")}
              placeholder={t("add.single.placeholder")}
              value={single()}
              onInput={setSingle}
              onSubmit={submit}
            />
          </div>
        </Show>

        <div class="opc-add-preview">
          <div class="opc-field-label">{t("add.preview", { count: previewColors().length })}</div>
          <Show
            when={previewColors().length > 0}
            fallback={<div class="opc-empty-note">{t("add.noValid")}</div>}
          >
            <div class="opc-preview-swatches">
              <For each={previewColors()}>
                {(color) => (
                  <span
                    class="opc-preview-dot"
                    style={{ "background-color": color }}
                    title={color}
                  />
                )}
              </For>
            </div>
          </Show>
        </div>

        <Show when={controller.customColors().length > 0}>
          <div class="opc-custom-manager">
            <div class="opc-field-label">
              {t("palette.custom", { count: controller.customColors().length })}
            </div>
            <div class="opc-custom-list">
              <For each={controller.customColors()}>
                {(color) => (
                  <div class="opc-custom-item">
                    <span class="opc-custom-dot" style={{ "background-color": color }} />
                    <span class="opc-custom-hex">{color.toUpperCase()}</span>
                    <ctx.ui.IconButton
                      icon="trash"
                      size="small"
                      variant="ghost-muted"
                      label={t("palette.removeColor", { color })}
                      onClick={() => controller.removeCustomColor(color)}
                    />
                  </div>
                )}
              </For>
            </div>
          </div>
        </Show>

        <Show when={error()}>
          <div class="opc-error" role="alert">
            {error()}
          </div>
        </Show>
      </div>
    </ctx.ui.Dialog>
  )
}

function EditColorDialog(props) {
  const ctx = props.ctx
  const controller = props.controller
  const t = ctx.t
  const row = createMemo(
    () => controller.rows().find((candidate) => candidate.key === props.rowKey) ?? null,
  )
  const [hexInput, setHexInput] = createSignal(
    normalizeHex(row()?.project?.icon?.color) ?? "",
  )
  const [hexError, setHexError] = createSignal("")
  const [busy, setBusy] = createSignal(false)

  createEffect(
    on(
      row,
      (current) => {
        setHexInput(normalizeHex(current?.project?.icon?.color) ?? "")
      },
      { defer: true },
    ),
  )

  const notifyFailure = (error) => {
    ctx.toast?.show({
      title: t("toast.failed"),
      description: String(error?.message ?? error),
      variant: "error",
    })
  }

  function applyColor(color) {
    const current = row()
    if (!current) return
    const hex = normalizeHex(color)
    if (!hex) return
    void controller.setProjectColor(current, hex).catch(notifyFailure)
  }

  async function randomColor() {
    const current = row()
    if (!current || busy()) return
    setBusy(true)
    try {
      const result = await controller.generateRows([current])
      if (result.done > 0) {
        ctx.toast?.show({
          title: t("toast.generated"),
          description:
            result.failed > 0
              ? t("toast.partial.description", {
                  done: result.done,
                  failed: result.failed,
                })
              : t("toast.generated.description", { count: result.done }),
          variant: result.failed > 0 ? "error" : "success",
        })
      } else if (result.failed > 0) {
        ctx.toast?.show({
          title: t("toast.failed"),
          description: t("toast.failed.description", { count: result.failed }),
          variant: "error",
        })
      }
    } catch (error) {
      notifyFailure(error)
    } finally {
      setBusy(false)
    }
  }

  function submitHex() {
    const current = row()
    if (!current) return
    const hex = parseHexInput(hexInput())
    if (!hex) {
      setHexError(t("error.invalidHex"))
      return
    }
    setHexError("")
    setHexInput(hex)
    applyColor(hex)
  }

  return (
    <Show
      when={row()}
      fallback={
        <ctx.ui.Dialog
          title={t("dialog.title", { name: "—" })}
          footer={
            <ctx.ui.Button variant="contrast" onClick={props.onClose}>
              {t("action.close")}
            </ctx.ui.Button>
          }
        >
          <div />
        </ctx.ui.Dialog>
      }
    >
      {(rowAccessor) => (
        <ctx.ui.Dialog
          title={t("dialog.title", { name: rowAccessor().name })}
          description={t("dialog.description")}
          size="x-large"
          footer={
            <div class="opc-dialog-footer">
              <ctx.ui.Button
                icon="refresh"
                busy={busy()}
                disabled={busy()}
                onClick={() => void randomColor()}
              >
                {t("action.random")}
              </ctx.ui.Button>
              <ctx.ui.Button variant="contrast" onClick={props.onClose}>
                {t("action.close")}
              </ctx.ui.Button>
            </div>
          }
        >
          <div class="opc-editor">
            <div class="opc-editor-preview">
              <div class="opc-preview-frame">
                <AvatarPreview
                  project={rowAccessor().project}
                  colorizeBorder={controller.colorizeBorder()}
                  class="opc-avatar opc-avatar--large"
                />
              </div>
              <div class="opc-editor-meta">
                <div class="opc-editor-name">{rowAccessor().name}</div>
                <div class="opc-editor-path" title={rowAccessor().canonical}>
                  {rowAccessor().canonical}
                </div>
                <div class="opc-editor-current">
                  {t("dialog.current", {
                    color: colorDescription(ctx, rowAccessor().project),
                  })}
                </div>
              </div>
            </div>
            <div class="opc-editor-palette">
              <PaletteGrid
                label={t("section.palette")}
                palette={controller.palette()}
                selected={normalizeHex(rowAccessor().project?.icon?.color)}
                onPick={(color) => applyColor(color)}
              />
            </div>
            <div class="opc-custom-row">
              <ctx.ui.TextInput
                class="opc-hex-input"
                label={t("dialog.customHex")}
                placeholder={t("dialog.customHexPlaceholder")}
                value={hexInput()}
                onInput={setHexInput}
                onSubmit={submitHex}
              />
              <ctx.ui.Button onClick={submitHex}>{t("action.apply")}</ctx.ui.Button>
            </div>
            <Show when={hexError()}>
              <div class="opc-error" role="alert">
                {hexError()}
              </div>
            </Show>
          </div>
        </ctx.ui.Dialog>
      )}
    </Show>
  )
}

export function ProjectColorsSettings(props) {
  const ctx = props.ctx
  const controller = props.controller
  const t = ctx.t
  const [search, setSearch] = createSignal("")
  const [filter, setFilter] = createSignal("all")
  const [page, setPage] = createSignal(1)
  const [pageSize, setPageSize] = createSignal(10)
  const [selected, setSelected] = createSignal(new Set())
  const [refreshing, setRefreshing] = createSignal(false)
  const [generating, setGenerating] = createSignal("")
  const [busyKey, setBusyKey] = createSignal(null)

  const notify = (title, description, variant) => {
    ctx.toast?.show(variant ? { title, description, variant } : { title, description })
  }

  function notifyResult(result, title, describeDone) {
    if (result.done > 0) {
      notify(
        title,
        result.failed > 0
          ? t("toast.partial.description", { done: result.done, failed: result.failed })
          : describeDone(result.done),
        result.failed > 0 ? "error" : "success",
      )
    } else if (result.failed > 0) {
      notify(
        t("toast.failed"),
        t("toast.failed.description", { count: result.failed }),
        "error",
      )
    }
  }

  const filterOptions = createMemo(() => [
    { value: "all", label: t("filter.all") },
    { value: "hex", label: t("filter.hex") },
    { value: "builtin", label: t("filter.builtin") },
    { value: "icon", label: t("filter.icon") },
    { value: "none", label: t("filter.none") },
    { value: "selected", label: t("filter.selected") },
    { value: "unselected", label: t("filter.unselected") },
  ])

  const pageSizeOptions = ["10", "25", "50", "100"].map((value) => ({
    value,
    label: value,
  }))

  const filtered = createMemo(() => {
    const query = search().trim().toLowerCase()
    const currentFilter = filter()
    const chosen = selected()
    return controller.rows().filter((row) => {
      const icon = row.project?.icon ?? {}
      const hex = normalizeHex(icon.color)
      const color = typeof icon.color === "string" ? icon.color.trim() : ""
      if (query) {
        const haystack = [
          row.name,
          row.canonical,
          color,
          hex ?? "",
          colorDescription(ctx, row.project),
        ]
          .join(" ")
          .toLowerCase()
        if (!haystack.includes(query)) return false
      }
      if (currentFilter === "hex") return Boolean(hex)
      if (currentFilter === "builtin") return Boolean(color && !hex)
      if (currentFilter === "icon") return Boolean(icon.override || (icon.url && !color))
      if (currentFilter === "none") return !icon.override && !(icon.url && !color) && !color
      if (currentFilter === "selected") return chosen.has(row.key)
      if (currentFilter === "unselected") return !chosen.has(row.key)
      return true
    })
  })

  const totalPages = createMemo(() =>
    Math.max(1, Math.ceil(filtered().length / pageSize())),
  )

  createEffect(() => {
    const total = totalPages()
    if (page() > total) setPage(total)
    if (page() < 1) setPage(1)
  })

  const paginated = createMemo(() => {
    const size = pageSize()
    const start = (page() - 1) * size
    return filtered().slice(start, start + size)
  })

  const selectedRows = createMemo(() => {
    const current = selected()
    return controller.rows().filter((row) => current.has(row.key))
  })

  const allFilteredSelected = createMemo(() => {
    const rows = filtered()
    if (rows.length === 0) return false
    const current = selected()
    return rows.every((row) => current.has(row.key))
  })

  const activeFilters = createMemo(() => search().trim() !== "" || filter() !== "all")

  const selectedColor = createMemo(() => {
    const rows = selectedRows()
    if (rows.length === 0) return undefined
    const first = normalizeHex(rows[0].project?.icon?.color)
    if (!first) return undefined
    return rows.every((row) => normalizeHex(row.project?.icon?.color) === first)
      ? first
      : undefined
  })

  const paginationFrom = createMemo(() => {
    if (filtered().length === 0) return 0
    return (page() - 1) * pageSize() + 1
  })
  const paginationTo = createMemo(() =>
    Math.min(filtered().length, page() * pageSize()),
  )

  function updateSearch(value) {
    setSearch(value)
    setPage(1)
  }

  function updateFilter(value) {
    setFilter(value)
    setPage(1)
  }

  function updatePageSize(value) {
    const size = Number(value)
    if (!Number.isFinite(size) || size <= 0) return
    setPageSize(size)
    setPage(1)
  }

  function resetFilters() {
    setSearch("")
    setFilter("all")
    setPage(1)
  }

  function toggleRow(row, checked) {
    setSelected((previous) => {
      const next = new Set(previous)
      if (checked) next.add(row.key)
      else next.delete(row.key)
      return next
    })
  }

  function toggleAllFiltered() {
    setSelected((previous) => {
      const next = new Set(previous)
      const rows = filtered()
      if (allFilteredSelected()) {
        for (const row of rows) next.delete(row.key)
      } else {
        for (const row of rows) next.add(row.key)
      }
      return next
    })
  }

  async function refresh() {
    if (refreshing()) return
    setRefreshing(true)
    try {
      await controller.refreshAll()
      notify(t("toast.refreshed"), t("toast.refreshed.description"))
    } catch (error) {
      notify(t("toast.failed"), String(error?.message ?? error), "error")
    } finally {
      setRefreshing(false)
    }
  }

  async function generateRows(rows, mode) {
    if (!rows.length || generating() !== "" || busyKey() !== null) return
    setGenerating(mode)
    try {
      const result = await controller.generateRows(rows)
      notifyResult(result, t("toast.generated"), (count) =>
        t("toast.generated.description", { count }),
      )
    } catch (error) {
      notify(t("toast.failed"), String(error?.message ?? error), "error")
    } finally {
      setGenerating("")
    }
  }

  async function generateAll() {
    const count = controller.rows().length
    if (count === 0 || generating() !== "") return
    const ok = await ctx.dialogs.confirm({
      title: t("confirm.generateAll.title"),
      description: t("confirm.generateAll.description", { count }),
      confirm: t("confirm.generateAll.confirm"),
    })
    if (!ok) return
    await generateRows(controller.rows(), "all")
  }

  async function generateSelected() {
    await generateRows(selectedRows(), "selected")
  }

  async function randomOne(row) {
    if (busyKey() !== null || generating() !== "") return
    setBusyKey(row.key)
    try {
      const result = await controller.generateRows([row])
      notifyResult(result, t("toast.generated"), (count) =>
        t("toast.generated.description", { count }),
      )
    } catch (error) {
      notify(t("toast.failed"), String(error?.message ?? error), "error")
    } finally {
      setBusyKey(null)
    }
  }

  function applyColor(row, color) {
    const hex = normalizeHex(color)
    if (!hex) return
    void controller
      .setProjectColor(row, hex)
      .catch((error) => notify(t("toast.failed"), String(error?.message ?? error), "error"))
  }

  async function applyPaletteColor(color) {
    const rows = selectedRows()
    if (rows.length === 0) {
      notify(t("toast.selectFirst"), t("toast.selectFirst.description"))
      return
    }
    if (generating() !== "") return
    setGenerating("palette")
    try {
      const result = await controller.setProjectsColor(rows, color)
      if (result.done > 0) {
        notify(
          t("toast.paletteApplied"),
          result.failed > 0
            ? t("toast.partial.description", {
                done: result.done,
                failed: result.failed,
              })
            : t("toast.paletteApplied.description", { color, count: result.done }),
          result.failed > 0 ? "error" : "success",
        )
      } else if (result.failed > 0) {
        notify(
          t("toast.failed"),
          t("toast.failed.description", { count: result.failed }),
          "error",
        )
      }
    } catch (error) {
      notify(t("toast.failed"), String(error?.message ?? error), "error")
    } finally {
      setGenerating("")
    }
  }

  function openEditor(row) {
    ctx.dialogs.open((dialog) => (
      <EditColorDialog
        ctx={ctx}
        controller={controller}
        rowKey={row.key}
        onClose={dialog.close}
      />
    ))
  }

  function openAddDialog() {
    ctx.dialogs.open((dialog) => (
      <AddColorDialog ctx={ctx} controller={controller} onClose={dialog.close} />
    ))
  }

  onMount(() => {
    if (controller.rows().length === 0) void controller.refreshAll()
  })

  return (
    <>
      <ctx.ui.SettingsLayout
        title={t("title")}
        description={t("description", { count: controller.rows().length })}
        actions={
          <div class="opc-page-actions">
            <ctx.ui.Button
              size="small"
              icon="refresh"
              busy={refreshing()}
              onClick={() => void refresh()}
            >
              {t("action.refresh")}
            </ctx.ui.Button>
            <ctx.ui.Button
              size="small"
              variant="contrast"
              busy={generating() === "all"}
              disabled={controller.rows().length === 0 || generating() !== "" || busyKey() !== null}
              onClick={() => void generateAll()}
            >
              {t("action.generateAll")}
            </ctx.ui.Button>
          </div>
        }
      >
        <ctx.ui.SettingsSection title={t("section.overview")}>
          <div class="opc-stats">
            <div class="opc-stat">
              <span class="opc-stat-value">{controller.rows().length}</span>
              <span class="opc-stat-label">{t("stats.projects")}</span>
            </div>
            <div class="opc-stat">
              <span class="opc-stat-value">{controller.palette().length}</span>
              <span class="opc-stat-label">{t("stats.palette")}</span>
            </div>
            <div class="opc-stat">
              <span class="opc-stat-value">{controller.customColors().length}</span>
              <span class="opc-stat-label">{t("stats.custom")}</span>
            </div>
            <div class="opc-stat">
              <span class="opc-stat-value">{selectedRows().length}</span>
              <span class="opc-stat-label">{t("stats.selected")}</span>
            </div>
          </div>
          <ctx.ui.SettingsRow
            id="opc-auto"
            title={t("auto.title")}
            description={t("auto.description")}
          >
            <ctx.ui.Switch
              hideLabel
              label={t("auto.title")}
              checked={controller.autoAssign()}
              onChange={(checked) => controller.setAutoAssign(checked)}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="opc-border"
            title={t("border.title")}
            description={t("border.description")}
          >
            <ctx.ui.Switch
              hideLabel
              label={t("border.title")}
              checked={controller.colorizeBorder()}
              onChange={(checked) => controller.setColorizeBorder(checked)}
            />
          </ctx.ui.SettingsRow>
          <ctx.ui.SettingsRow
            id="opc-selection"
            title={t("selection.title")}
            description={t("selection.description", {
              selected: selectedRows().length,
              total: controller.rows().length,
            })}
          >
            <div class="opc-row-controls">
              <ctx.ui.Button size="small" icon="checklist" onClick={toggleAllFiltered}>
                {allFilteredSelected() ? t("selection.clearAll") : t("selection.selectAll")}
              </ctx.ui.Button>
              <ctx.ui.Button
                size="small"
                variant="contrast"
                busy={generating() === "selected"}
                disabled={
                  selectedRows().length === 0 || generating() !== "" || busyKey() !== null
                }
                onClick={() => void generateSelected()}
              >
                {t("action.generateSelected")} ({selectedRows().length})
              </ctx.ui.Button>
            </div>
          </ctx.ui.SettingsRow>
        </ctx.ui.SettingsSection>

        <ctx.ui.SettingsSection
          title={t("section.projects", { count: filtered().length })}
          footer={
            <div class="opc-pagination">
              <div class="opc-pagination-info">
                {filtered().length > 0
                  ? t("pagination.info", {
                      from: paginationFrom(),
                      to: paginationTo(),
                      total: filtered().length,
                    })
                  : t("pagination.empty")}
              </div>
              <div class="opc-pagination-controls">
                <ctx.ui.Select
                  class="opc-page-size"
                  label={t("pagination.pageSize")}
                  options={pageSizeOptions}
                  value={String(pageSize())}
                  onChange={updatePageSize}
                />
                <ctx.ui.Button
                  size="small"
                  icon="chevron-left"
                  disabled={page() <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  {t("pagination.prev")}
                </ctx.ui.Button>
                <span class="opc-page-indicator">
                  {t("pagination.page", { page: page(), pages: totalPages() })}
                </span>
                <ctx.ui.Button
                  size="small"
                  icon="chevron-right"
                  disabled={page() >= totalPages()}
                  onClick={() => setPage((value) => Math.min(totalPages(), value + 1))}
                >
                  {t("pagination.next")}
                </ctx.ui.Button>
              </div>
            </div>
          }
        >
          <div class="opc-filter-panel" data-action="opc-search">
            <ctx.ui.TextInput
              type="search"
              class="opc-search-input"
              label={t("search.label")}
              placeholder={t("search.placeholder")}
              value={search()}
              onInput={updateSearch}
            />
            <ctx.ui.Select
              class="opc-filter-select"
              label={t("filter.label")}
              options={filterOptions()}
              value={filter()}
              onChange={updateFilter}
            />
            <ctx.ui.Button
              size="small"
              icon="reset"
              disabled={!activeFilters()}
              onClick={resetFilters}
            >
              {t("action.resetFilters")}
            </ctx.ui.Button>
          </div>
          <Show
            when={filtered().length > 0}
            fallback={
              <ctx.ui.SettingsRow
                title={
                  controller.rows().length === 0
                    ? t("projects.loading")
                    : t("projects.empty")
                }
              />
            }
          >
            <For each={paginated()}>
              {(row) => (
                <ctx.ui.SettingsRow
                  title={
                    <div class="opc-project-title">
                      <input
                        type="checkbox"
                        class="opc-checkbox"
                        aria-label={t("selection.selectRow", { name: row.name })}
                        checked={selected().has(row.key)}
                        onChange={(event) => toggleRow(row, event.currentTarget.checked)}
                      />
                      <AvatarPreview
                        project={row.project}
                        colorizeBorder={controller.colorizeBorder()}
                      />
                      <span class="opc-project-name">{row.name}</span>
                      <span
                        class="opc-color-chip"
                        style={{ "background-color": chipColor(row.project) }}
                      />
                      <span class="opc-color-code">{colorDescription(ctx, row.project)}</span>
                    </div>
                  }
                  description={
                    <span class="opc-project-path" title={row.canonical}>
                      {row.canonical || "—"}
                    </span>
                  }
                >
                  <div class="opc-row-controls">
                    <ctx.ui.IconButton
                      icon="refresh"
                      size="small"
                      label={t("action.random")}
                      disabled={busyKey() !== null || generating() !== ""}
                      busy={busyKey() === row.key}
                      onClick={() => void randomOne(row)}
                    />
                    <ctx.ui.Button
                      size="small"
                      icon="edit"
                      disabled={busyKey() !== null || generating() !== ""}
                      onClick={() => openEditor(row)}
                    >
                      {t("action.edit")}
                    </ctx.ui.Button>
                  </div>
                </ctx.ui.SettingsRow>
              )}
            </For>
          </Show>
        </ctx.ui.SettingsSection>

        <ctx.ui.SettingsSection title={t("section.palette")}>
          <div class="opc-palette-block">
            <div class="opc-palette-toolbar">
              <div class="opc-palette-hint">
                {selectedRows().length > 0
                  ? t("palette.hint", { count: selectedRows().length })
                  : t("palette.hintNone")}
              </div>
              <ctx.ui.Button
                size="small"
                variant="contrast"
                icon="plus"
                onClick={openAddDialog}
              >
                {t("palette.add")}
              </ctx.ui.Button>
            </div>
            <div class="opc-palette-group">
              <div class="opc-palette-group-title">
                {t("palette.builtin", { count: PALETTE.length })}
              </div>
              <PaletteGrid
                label={t("section.palette")}
                palette={PALETTE}
                selected={selectedColor()}
                onPick={(color) => void applyPaletteColor(color)}
              />
            </div>
            <Show
              when={controller.customColors().length > 0}
              fallback={<div class="opc-palette-empty">{t("palette.emptyCustom")}</div>}
            >
              <div class="opc-palette-group">
                <div class="opc-palette-group-title">
                  {t("palette.custom", { count: controller.customColors().length })}
                </div>
                <PaletteGrid
                  label={t("palette.customLabel")}
                  palette={controller.customColors()}
                  selected={selectedColor()}
                  onPick={(color) => void applyPaletteColor(color)}
                />
              </div>
            </Show>
          </div>
        </ctx.ui.SettingsSection>
      </ctx.ui.SettingsLayout>
    </>
  )
}
