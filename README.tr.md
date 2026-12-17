# opencode-project-colors

[![License: WTFPL](https://img.shields.io/badge/license-WTFPL-brightgreen.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-plugin-8b7cf6.svg)](https://opencode.ai/docs/)
[![Tests](https://img.shields.io/badge/tests-17%20passed-success.svg)](#geliştirme)

[English](README.md) · **Türkçe**

OpenCode Desktop projelerine **100 renklik yerleşik palet**, kalıcı **özel palet**, **otomatik rastgele renk atama** ve tam bir **renk yönetim ekranı** ekleyen GUI plugin'i.

Projelerin avatarları Rune'un kendi yuvarlak tile'ını, baş harfini, parlama ve kenarını korur; plugin rengi ve Rune'un çizdiği aynı Inter glyph outline'ını kullanan üretilmiş bir SVG override yazar; böylece 100+ palet rengi sidebar, recent menüler ve sekmelerde tam görünür.

![Project Colors settings page](assets/screenshot-settings.png)

> Ekran görüntüleri gerçek OpenCode Desktop penceresinden alınmıştır (2.6.1 öncesi Settings arayüzü); proje adları/yolları anonimleştirilmiş ve sol kenar çubuğu bulanıklaştırılmıştır.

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
- Renkler proje ID'siyle yazıldığı için aynı isimli projeler de doğru renklendirilir.

#### Yönetim ekranı: Ayarlar → Project Colors

- Özet kartları: proje sayısı, palet rengi, özel renk ve seçili proje sayısı.
- Tüm projeler renk önizlemeleriyle listelenir.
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
- Native avatar tile'ını host'un kendisi çizer; bu plugin her projenin rengini sunucuda (`icon.color`) saklar ve ayrıca üretilmiş bir SVG override (`icon.override`) yazar; böylece Rune 100+ palet rengini griye düşürmek yerine tam renkle gösterir. Kullanıcının özel ikonları asla değiştirilmez.

### Kurulum

Plugin, `gui/` altında düz JavaScript olarak gelir (OpenCode Desktop tarafından doğrudan yüklenir); kullanmak için build gerekmez.

#### 1. npm (önerilen)

npm registry üzerinden kurup global config'e OpenCode'un paket-plugin CLI'ı ile ekle:

```sh
opencode plugin add @babico/opencode-project-colors
```

> OpenCode CLI binary'sini kullan. PATH'teki `opencode` Rune desktop uygulamasıysa CLI'ı doğrudan çalıştır (örneğin `~/.opencode/bin/opencode plugin add @babico/opencode-project-colors`).

GitHub'dan doğrudan npm'in Git paket specifier'ı ile de kurabilirsin:

```sh
opencode plugin add github:babico/opencode-project-colors
```

Veya global OpenCode config klasöründe npm ile manuel kur:

```sh
cd ~/.config/opencode
npm install @babico/opencode-project-colors
```

Ardından `~/.config/opencode/opencode.json(c)` içindeki `plugins` dizisine `"@babico/opencode-project-colors"` ekle:

```jsonc
{
  "plugins": [
    "@babico/opencode-project-colors"
  ]
}
```

OpenCode paket plugin'lerini global config üzerinden yönetir; Desktop aynı sunucudan `./gui-experimental` bundle'ını otomatik yükler.

#### 2. Global plugin klasörüne kopyala

```sh
git clone https://github.com/babico/opencode-project-colors.git \
  ~/.config/opencode/plugins/opencode-project-colors
```

OpenCode Desktop global plugin klasörünü tarar ve plugin'i otomatik yükler.

#### 3. Alternatif: herhangi bir klasörden yükle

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

- OpenCode Desktop (Rune) 2.6.1+ (2.6.1 ile test edildi)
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
| `palette` | `custom` — eklenen özel renkler |
| `autoColor` | `enabled` (varsayılan `true`) |

Proje renkleri OpenCode sunucusunda `project.icon.color` alanına `#rrggbb` olarak yazılır. Rune 2.6 yalnızca isimli avatar renklerini anladığı için plugin ayrıca `project.icon.override` alanına üretilmiş bir SVG data URL yazar; böylece sol menü, recent listeleri ve sekmelerde tam renk görünür. Kullanıcının yüklediği özel ikonlar asla değiştirilmez.

### Nasıl çalışır?

- Rune (OpenCode 2.6) Desktop, `./gui-experimental` bölümünü `gui/plugin.toml` üzerinden yükler; window half (`gui/init.js`) ayar sayfasını, diyalogları ve komutları deklaratif olarak kaydeder — derlenmiş bundle ve DOM erişimi yoktur.
- Proje renkleri sunucuya yazılır (`GET`/`PATCH /api/project`, `project.icon.color` olarak `#rrggbb`) ve `project.updated` olaylarıyla canlı izlenir. Rune 2.6'nın `project-icon` bileşeni yalnızca 9 isimli rengi tanır; bu yüzden plugin her hex renk için `icon.color` yanında `icon.override` alanına üretilmiş SVG avatar data URL'i yazar (kullanıcının özel ikonlarını koruyarak); böylece tam palet rengi sol menüde, recent listelerinde, sekmelerde ve proje ayarlarında görünür. Mevcut hex renkli projeler yüklemede otomatik onarılır.
- Otomatik atama, toplu işlemler ve ayar sayfası bu sunucu isteklerini kullanır; tercihler `plugin.toml`da bildirilen plugin store'larında tutulur.

### Proje yapısı

```text
opencode-project-colors/
├── assets/                     # README ekran görüntüleri
├── gui/                        # OpenCode Desktop (Rune) GUI bölümü, doğrudan yüklenir
│   ├── plugin.toml             # manifest: id, contract, capability'ler, store'lar
│   ├── init.js                 # window half: ayar sayfası, diyaloglar, komutlar
│   ├── colors.js               # scripts/build.mjs ile src/colors.js'den üretilir
│   └── locales/                # en.json / tr.json
├── scripts/build.mjs           # gui/colors.js üretir; GUI sözdizimi ve locale'leri denetler
├── src/
│   └── colors.js               # 100 renklik palet, ton üretimi, doğrulama (kaynak)
├── test/colors.test.js         # palet, ton ve ayrıştırma testleri
├── package.json
├── LICENSE
└── README.md
```

### Geliştirme

```sh
bun install
bun test
bun run typecheck
bun run build
```

- `bun test` — 17 test / 160 assertion
- `bun run typecheck` — `tsc --noEmit -p gui/tsconfig.json`, Rune sözleşme tiplerine karşı `checkJs` ile
- `bun run build` — `gui/colors.js` dosyasını `src/colors.js`ten üretir ve GUI modülleri ile locale'lerin sözdizimini denetler (GUI bölümünün kendisi düz JS'tir, Desktop tarafından doğrudan yüklenir)
- Değişiklikten sonra Desktop, `gui/` altındaki bir dosya değişince plugin'i canlı yeniden yükler.

### Notlar

- Bu resmi bir OpenCode plugin'i değildir; OpenCode'un deneysel GUI plugin API'sini (`@opencode/plugin` `defineWindow`, contract 1.20) kullanır.
- OpenCode/Rune 2.6.1 ve `@opencode/plugin@2.6.1` ile test edilmiştir.
- Eski OpenCode Desktop (2.5.x, Electron) sürümleri önceki `@opencode/plugin/gui` bundle biçimini kullanır ve bu sürümün GUI bölümünü yüklemez; sunucuda saklanan proje renkleri iki sürümde de ortaktır.

### Lisans

[WTFPL](LICENSE) — *Do What The Fuck You Want To Public License*.

```text
DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE
Version 2, December 2004

0. You just DO WHAT THE FUCK YOU WANT TO.
```
