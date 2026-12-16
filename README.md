# opencode-project-colors

[![License: WTFPL](https://img.shields.io/badge/license-WTFPL-brightgreen.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-plugin-8b7cf6.svg)](https://opencode.ai/docs/)
[![Tests](https://img.shields.io/badge/tests-15%20passed-success.svg)](#development)

**English** · **Türkçe**

An OpenCode Desktop GUI plugin that adds a **100-color built-in palette**, persistent **custom palette**, **automatic random color assignment**, and a complete **color management screen** for OpenCode Desktop projects.

OpenCode Desktop projelerine **100 renklik yerleşik palet**, kalıcı **özel palet**, **otomatik rastgele renk atama** ve tam bir **renk yönetim ekranı** ekleyen GUI plugin'i.

Project avatars still use OpenCode's own component: font, initials, frame, corner radius and gradient stay untouched; the plugin only supplies the color variables.

Projelerin avatarları OpenCode'un kendi bileşeniyle çizilmeye devam eder: font, harf, çerçeve, köşe yarıçapı ve gradient değişmez; plugin yalnızca renk değişkenlerini besler.

![Project Colors settings page](assets/screenshot-settings.png)

> Screenshots are captured from the real OpenCode Desktop window; project names/paths are anonymized and the left sidebar is blurred.
>
> Ekran görüntüleri gerçek OpenCode Desktop penceresinden alınmıştır; proje adları/yolları anonimleştirilmiş ve sol kenar çubuğu bulanıklaştırılmıştır.

---

## English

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
- Ambiguous avatar matches for duplicate project names are skipped to avoid painting the wrong project.

#### Management screen: Settings → Project Colors

- Summary cards: projects, palette colors, custom colors, selected projects.
- Lists all projects with their native avatars.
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
- **Colorize avatar border** switch is **off** by default; when off, `--project-avatar-border` is untouched. When enabled, the border is derived from each project's color.

![Add palette colors dialog](assets/screenshot-add-colors.png)

### Installation

The plugin ships with a prebuilt `gui-experimental.cjs`; no build step is needed to use it.

#### 1. Copy into the global plugins folder

```sh
git clone https://github.com/babico/opencode-project-colors.git \
  ~/.config/opencode/plugins/opencode-project-colors
```

OpenCode Desktop scans the global plugins folder and loads the plugin automatically.

#### 2. Alternative: load from any directory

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

- OpenCode Desktop 2.x (tested with 2.5.1)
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
| `prefs` | `colorizeBorder` (default `false`) |
| `palette` | `custom` — added custom colors |
| `autoColor` | `enabled` (default `true`) |

Project colors are written to the OpenCode server's `project.icon.color` field as `#rrggbb`.

### How it works

- Because the Desktop avatar component only recognizes 9 built-in color names, extended palette colors are applied to the avatar surface using only the `--project-avatar-bg` CSS variable.
- Font, initials, frame shape, corner radius, gradient and layout all come from OpenCode's existing avatar component; the plugin adds no extra avatar styling or animations.
- `--project-avatar-border` is only written when the user enables border coloring in Settings.
- Auto-assignment, bulk actions and settings use the OpenCode client API (`project.list`, `project.update`, `project.updated`).

### Project structure

```text
opencode-project-colors/
├── assets/                     # README screenshots
├── src/
│   ├── colors.js               # 100-color palette, tone generation, parsing
│   ├── gui.jsx                 # controller, auto-assignment, DOM coloring
│   ├── settings.jsx            # management page, dialogs, palette UI
│   ├── settings.css            # settings page-only styles
│   └── i18n.js                 # English / Turkish messages
├── test/colors.test.js         # palette, tone and parsing tests
├── gui-experimental.cjs        # compiled bundle loaded by Desktop
├── vite.config.js
├── package.json
├── LICENSE
└── README.md
```

### Development

```sh
bun install
bun test
bun run build
```

- `bun test` — 15 tests / 152 assertions
- `bun run build` — `src/gui.jsx` → `gui-experimental.cjs` (Vite + `@opencode/plugin/gui/vite`)
- After changes, Desktop hot-reloads the plugin when `gui-experimental.cjs` changes.

### Notes

- This is not an official OpenCode plugin; it uses OpenCode's experimental GUI plugin API (`@opencode/plugin/gui`).
- Tested SDK version: `@opencode/plugin@2.4.4`.
- For projects with identical display names (e.g., two different `api` folders), the plugin intentionally leaves an ambiguous avatar uncolored rather than guessing.

### License

[WTFPL](LICENSE) — *Do What The Fuck You Want To Public License*.

```text
DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE
Version 2, December 2004

0. You just DO WHAT THE FUCK YOU WANT TO.
```

---

## Türkçe

### Özellikler

#### 100 renklik palet + özel renkler

- 25 ton × 4 tonlama = **100 benzersiz renk** (`src/colors.js`).
- Mevcut 9 yerleşik OpenCode renk adı (`red`, `green`, `blue`, ...) ayrıca desteklenir.
- **Tekli** veya **çoklu** renk ekleme (`#rgb`, `#rrggbb`, düz hex; virgül, boşluk veya satır sonuyla ayrılmış liste).
- **Tonsuz** ekleme: renkler girildiği gibi eklenir.
- **Tonlu** ekleme: her renk için **2–9 arası ayarlanabilir** sayıda ton üretilir; sıralama koyudan açığa doğrudur:
  - 5 ton: `koyu2, koyu1, renk, açık1, açık2`
  - 3 ton: `koyu1, renk, açık1`
- Eklenen özel renkler Desktop plugin global store'unda saklanır, palet seçimlerinde ve otomatik atamada kullanılır; ekleme penceresinden tek tek kaldırılabilir.

#### Otomatik renk atama

- Renksiz projelerin tamamına **rastgele ama dengeli** renk atar (en az kullanılan renkler arasından seçim).
- Yeni açılan projeler `project.updated` olayı üzerinden otomatik renklendirilir.
- Ayarlardan **açılıp kapatılabilir** (varsayılan açık). Kapalıyken yeni/renksiz projelere otomatik atama yapılmaz; manuel işlemler çalışmaya devam eder.
- Kullanıcının elle seçtiği renkler ve özel proje ikonları korunur.
- Aynı isimli projelerde yanlış renklendirmeyi önlemek için belirsiz avatar eşleşmeleri atlanır.

#### Yönetim ekranı: Ayarlar → Project Colors

- Özet kartları: proje sayısı, palet rengi, özel renk ve seçili proje sayısı.
- Tüm projeler mevcut native avatarlarıyla listelenir.
- **Arama**: isim, yol, renk kodu veya renk kaynağı.
- **Filtreler**: tümü, hex renkli, yerleşik isimli renk, özel ikon, renksiz, seçili, seçili olmayan.
- **Sayfalama**: varsayılan **10** kayıt; 10 / 25 / 50 / 100 seçenekleri, önceki/sonraki, sayfa göstergesi ve kayıt aralığı.
- Proje bazında:
  - 100+ renklik paletten seçim
  - özel `#rrggbb` girişi
  - rastgele renk atama
- Toplu işlemler:
  - filtredeki tümünü seçme / seçimi temizleme
  - **Generate selected** (seçilen projeler)
  - **Generate all** (tüm projeler; onay dialog'lu)
  - paletten seçili projelere tek tıkla renk uygulama
- **Avatar kenarlığını renklendir** anahtarı varsayılan olarak **kapalıdır**; kapalıyken `--project-avatar-border` değişkenine dokunulmaz. Açılırsa kenarlık proje renginden türetilir.

### Kurulum

Plugin, önceden derlenmiş `gui-experimental.cjs` dosyasını içerir; kullanmak için build gerekmez.

#### 1. Global plugin klasörüne kopyala

```sh
git clone https://github.com/babico/opencode-project-colors.git \
  ~/.config/opencode/plugins/opencode-project-colors
```

OpenCode Desktop global plugin klasörünü tarar ve plugin'i otomatik yükler.

#### 2. Alternatif: herhangi bir klasörden yükle

```sh
git clone https://github.com/babico/opencode-project-colors.git \
  ~/Projects/opencode-project-colors
```

`~/.config/opencode/opencode.json` içindeki `plugins` dizisine yolu ekle:

```jsonc
{
  "plugins": [
    "/home/USER/Projects/opencode-project-colors"
  ]
}
```

Config değişiklikleri OpenCode tarafından canlı izlenir; genellikle yeniden başlatma gerekmez.

#### Gereksinimler

- OpenCode Desktop 2.x (2.5.1 ile test edildi)
- Geliştirme için Bun ve Node uyumlu ortam

### Kullanım

1. **Settings → Project Colors** sayfasını aç.
   - Komut paletinden `Project Colors: Open Settings` ile de hızlıca açılabilir.
2. **Automatic color assignment** anahtarıyla otomatik atamayı aç/kapat.
3. Renk eklemek için palet bölümündeki **Add colors** butonunu kullan.
4. Bir projeyi düzenlemek için satırdaki **Edit color** butonuna bas; 100+ renklik paletten seç veya hex gir.
5. Toplu değişiklik için projeleri seçip **Generate selected** ya da üstteki **Generate all** butonunu kullan.
6. Renkleri yeniden karıştırmak için komut paletinden `Project Colors: Shuffle Auto Colors` komutunu çalıştır.

#### Kaydedilen ayarlar

Tercihler Desktop plugin global store'unda tutulur:

| Store | İçerik |
|---|---|
| `prefs` | `colorizeBorder` (varsayılan `false`) |
| `palette` | `custom` — eklenen özel renkler |
| `autoColor` | `enabled` (varsayılan `true`) |

Proje renkleri OpenCode sunucusunda `project.icon.color` alanına `#rrggbb` olarak yazılır.

### Nasıl çalışır?

- Desktop'ın avatar bileşeni yalnızca 9 yerleşik renk adını tanıdığı için genişletilmiş palet renkleri avatar yüzeyine yalnızca `--project-avatar-bg` CSS değişkeniyle uygulanır.
- Font, harf avatarı, çerçeve şekli, köşe yarıçapı, gradient ve yerleşim tamamen OpenCode'un mevcut avatar bileşeninden gelir; plugin ekstra avatar stili veya animasyon eklemez.
- `--project-avatar-border` yalnızca kullanıcı ayardan kenarlık renklendirmeyi açarsa yazılır.
- Otomatik atama, toplu işlemler ve ayarlar OpenCode istemci API'si (`project.list`, `project.update`, `project.updated`) üzerinden yürütülür.

### Proje yapısı

```text
opencode-project-colors/
├── assets/                     # README ekran görüntüleri
├── src/
│   ├── colors.js               # 100 renklik palet, ton üretimi, doğrulama
│   ├── gui.jsx                 # kontrolcü, otomatik atama, DOM renklendirme
│   ├── settings.jsx            # yönetim sayfası, diyaloglar, palet arayüzü
│   ├── settings.css            # yalnızca ayar sayfasına ait stiller
│   └── i18n.js                 # İngilizce / Türkçe metinler
├── test/colors.test.js         # palet, ton ve ayrıştırma testleri
├── gui-experimental.cjs        # Desktop'ın yüklediği derlenmiş bundle
├── vite.config.js
├── package.json
├── LICENSE
└── README.md
```

### Geliştirme

```sh
bun install
bun test
bun run build
```

- `bun test` — 15 test / 152 assertion
- `bun run build` — `src/gui.jsx` → `gui-experimental.cjs` (Vite + `@opencode/plugin/gui/vite`)
- Değişiklikten sonra Desktop, `gui-experimental.cjs` değişince plugin'i canlı yeniden yükler.

### Notlar

- Bu resmi bir OpenCode plugin'i değildir; OpenCode'un deneysel GUI plugin API'sini (`@opencode/plugin/gui`) kullanır.
- API sürümü test edilen SDK: `@opencode/plugin@2.4.4`.
- Aynı görünen isimli projelerde (örn. iki ayrı `api` klasörü) avatar eşleştirmesi belirsizse plugin yanlış renk basmamak için o avatarı boyamaz.

### Lisans

[WTFPL](LICENSE) — *Do What The Fuck You Want To Public License*.

```text
DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE
Version 2, December 2004

0. You just DO WHAT THE FUCK YOU WANT TO.
```
