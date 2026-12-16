# opencode-project-colors

[![License: WTFPL](https://img.shields.io/badge/license-WTFPL-brightgreen.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-plugin-8b7cf6.svg)](https://opencode.ai/docs/)
[![Tests](https://img.shields.io/badge/tests-15%20passed-success.svg)](#geliştirme)

[English](README.md) · **Türkçe**

OpenCode Desktop projelerine **100 renklik yerleşik palet**, kalıcı **özel palet**, **otomatik rastgele renk atama** ve tam bir **renk yönetim ekranı** ekleyen GUI plugin'i.

Projelerin avatarları OpenCode'un kendi bileşeniyle çizilmeye devam eder: font, harf, çerçeve, köşe yarıçapı ve gradient değişmez; plugin yalnızca renk değişkenlerini besler.

![Project Colors settings page](assets/screenshot-settings.png)

> Ekran görüntüleri gerçek OpenCode Desktop penceresinden alınmıştır; proje adları/yolları anonimleştirilmiş ve sol kenar çubuğu bulanıklaştırılmıştır.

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

#### 1. npm (önerilen)

npm registry üzerinden kurup global config'e OpenCode'un paket-plugin CLI'ı ile ekle:

```sh
opencode plugin add @babico/opencode-project-colors
```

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
