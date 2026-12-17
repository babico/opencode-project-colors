# opencode-project-colors

[![License: WTFPL](https://img.shields.io/badge/license-WTFPL-brightgreen.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-plugin-8b7cf6.svg)](https://opencode.ai/docs/)
[![Tests](https://img.shields.io/badge/tests-17%20passed-success.svg)](#development)

**English** · [Türkçe](README.tr.md)

An OpenCode Desktop GUI plugin that adds a **100-color built-in palette**, persistent **custom palette**, **automatic random color assignment**, and a complete **color management screen** for OpenCode Desktop projects.

Project avatars keep Rune's native rounded tile, initial, sheen and rim; the plugin writes the color plus a generated SVG override whose initial uses the same Inter glyph outline Rune draws, so exact palette colors appear in the sidebar, recent menus and tabs.

![Project Colors settings page](assets/screenshot-settings.png)

> Screenshots are captured from the real OpenCode Desktop window (pre-2.6.1 Settings UI); project names/paths are anonymized and the left sidebar is blurred.

### Features

#### 100-color palette + custom colors

- 25 hues × 4 tones = **100 unique colors** (`src/colors.js`).
- The 9 built-in OpenCode color names (`red`, `green`, `blue`, ...) remain supported.
- **Single** or **multiple** color adding (`#rgb`, `#rrggbb`, bare hex; comma, space or newline separated lists).
- **Un-toned** adding: colors are added exactly as entered.
- **Toned** adding: generates an adjustable **2–9** tones per color, ordered darkest to lightest:
  - 5 tones: `dark2, dark1, base, light1, light2`
  - 3 tones: `dark1, base, light1`
- Custom colors are persisted in the Desktop plugin global store, used by palette pickers and automatic assignment, and can be removed individually from the add dialog.

![Color palette](assets/screenshot-palette.png)

#### Automatic color assignment

- Assigns a **random but balanced** color to every uncolored project (picks among the least-used colors).
- New projects are colored automatically via the `project.updated` event.
- Can be **toggled on/off** in Settings (on by default). When off, new/uncolored projects are not auto-colored; manual actions still work.
- Manually chosen colors and custom project icons are preserved.
- Colors are written per project ID, so projects with identical names are still colored correctly.

#### Management screen: Settings → Project Colors

- Summary cards: projects, palette colors, custom colors, selected projects.
- Lists all projects with color previews.
- **Search**: name, path, color code or color source.
- **Filters**: all, hex colored, built-in named color, custom icon, uncolored, selected, unselected.
- **Pagination**: default **10** per page; 10 / 25 / 50 / 100 options, previous/next, page indicator and range info.
- Per project:
  - pick from the 100+ palette
  - enter a custom `#rrggbb` value
  - assign a random color
- Bulk actions:
  - select all filtered / clear selection
  - **Generate selected**
  - **Generate all** (with confirmation dialog)
  - click a palette swatch to apply it to selected projects
- The host still draws the native avatar tile; this plugin stores each project's color on the server (`icon.color`) and also writes a generated SVG override (`icon.override`) so Rune shows the exact 100+ palette colors instead of falling back to gray. Custom user icons are never replaced.

![Add palette colors dialog](assets/screenshot-add-colors.png)

### Installation

The plugin ships as plain JavaScript under `gui/` (loaded directly by OpenCode Desktop); no build step is needed to use it.

#### 1. npm (recommended)

Install from the npm registry and register it in the global config with OpenCode's package-plugin CLI:

```sh
opencode plugin add @babico/opencode-project-colors
```

> Use the OpenCode CLI binary. If `opencode` on your PATH is the Rune desktop app, invoke the CLI directly (for example `~/.opencode/bin/opencode plugin add @babico/opencode-project-colors`).

You can also install straight from GitHub using npm's Git package specifier:

```sh
opencode plugin add github:babico/opencode-project-colors
```

Or install the package manually with npm in the global OpenCode config directory:

```sh
cd ~/.config/opencode
npm install @babico/opencode-project-colors
```

Then add `"@babico/opencode-project-colors"` to the `plugins` array in `~/.config/opencode/opencode.json(c)`:

```jsonc
{
  "plugins": [
    "@babico/opencode-project-colors"
  ]
}
```

OpenCode manages package plugins from the global config; Desktop loads the `./gui-experimental` bundle from the same server automatically.

#### 2. Copy into the global plugins folder

```sh
git clone https://github.com/babico/opencode-project-colors.git \
  ~/.config/opencode/plugins/opencode-project-colors
```

OpenCode Desktop scans the global plugins folder and loads the plugin automatically.

#### 3. Alternative: load from any directory

```sh
git clone https://github.com/babico/opencode-project-colors.git \
  ~/Projects/opencode-project-colors
```

Add the path to the `plugins` array in `~/.config/opencode/opencode.json`:

```jsonc
{
  "plugins": [
    "/home/USER/Projects/opencode-project-colors"
  ]
}
```

Config changes are watched live by OpenCode; a restart is usually not required.

#### Requirements

- OpenCode Desktop (Rune) 2.6.1+ (tested with 2.6.1)
- Bun and a Node-compatible environment for development

### Usage

1. Open **Settings → Project Colors**.
   - Also available from the command palette: `Project Colors: Open Settings`.
2. Use the **Automatic color assignment** switch to enable/disable auto-coloring.
3. Click **Add colors** in the palette section to add custom colors.
4. Click **Edit color** on a project row to pick from the 100+ palette or enter a hex value.
5. Select projects and use **Generate selected**, or click **Generate all** for every project.
6. Run `Project Colors: Shuffle Auto Colors` from the command palette to reshuffle colors.

#### Stored settings

Preferences live in the Desktop plugin global store:

| Store | Contents |
|---|---|
| `palette` | `custom` — added custom colors |
| `autoColor` | `enabled` (default `true`) |

Project colors are written to the OpenCode server's `project.icon.color` field as `#rrggbb`. Rune 2.6 only understands named avatar colors, so the plugin also stores a generated SVG data URL in `project.icon.override` to render the exact color in the sidebar, recent menus and tabs; user-uploaded custom icons are never replaced.

### How it works

- Rune (OpenCode 2.6) Desktop loads the `./gui-experimental` part from `gui/plugin.toml`; the window half (`gui/init.js`) registers the settings page, dialogs and commands declaratively — there is no compiled bundle and no DOM access.
- Project colors are written to the server (`GET`/`PATCH /api/project`, `project.icon.color` as `#rrggbb`) and tracked live via `project.updated` events. Rune 2.6's `project-icon` only recognizes 9 named colors; for every hex color the plugin keeps `icon.color` and also writes a generated SVG avatar data URL to `icon.override` (preserving custom user icons), so the exact palette color shows in the sidebar, recent menus, tabs and project settings. Existing hex-colored projects are upgraded automatically on load.
- Automatic assignment, bulk actions and the settings page use those server requests; preferences live in the plugin stores declared in `plugin.toml`.

### Project structure

```text
opencode-project-colors/
├── assets/                     # README screenshots
├── gui/                        # OpenCode Desktop (Rune) GUI part, loaded directly
│   ├── plugin.toml             # manifest: id, contract, capabilities, stores
│   ├── init.js                 # window half: settings page, dialogs, commands
│   ├── colors.js               # generated from src/colors.js by scripts/build.mjs
│   └── locales/                # en.json / tr.json
├── scripts/build.mjs           # generates gui/colors.js; checks GUI syntax and locales
├── src/
│   └── colors.js               # 100-color palette, tone generation, parsing (source of truth)
├── test/colors.test.js         # palette, tone and parsing tests
├── package.json
├── LICENSE
└── README.md
```

### Development

```sh
bun install
bun test
bun run typecheck
bun run build
```

- `bun test` — 17 tests / 160 assertions
- `bun run typecheck` — `tsc --noEmit -p gui/tsconfig.json` with `checkJs` against the Rune contract types
- `bun run build` — generates `gui/colors.js` from `src/colors.js` and syntax-checks the GUI modules plus the locales (the GUI part itself is plain JS, loaded directly by Desktop)
- After changes, Desktop hot-reloads the plugin when a file under `gui/` changes.

### Notes

- This is not an official OpenCode plugin; it uses OpenCode's experimental GUI plugin API (`@opencode/plugin` `defineWindow`, contract 1.20).
- Tested with OpenCode/Rune 2.6.1 and `@opencode/plugin@2.6.1`.
- Older OpenCode Desktop (2.5.x, Electron) releases used the previous `@opencode/plugin/gui` bundle format and do not load this version's GUI part; the project colors stored on the server are shared by both.

### License

[WTFPL](LICENSE) — *Do What The Fuck You Want To Public License*.

```text
DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE
Version 2, December 2004

0. You just DO WHAT THE FUCK YOU WANT TO.
```
