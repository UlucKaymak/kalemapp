# Terracota — Özellikler ve Geliştirme Günlüğü (Features & Log)

**Terracota**, Obsidian.md'nin yerel Markdown Vault + `[[Wikilink]]` + Graph View felsefesini, Notion'ın blok tabanlı editör (`/`) ve Veritabanı (Tablo, Kanban, Takvim) gücüyle birleştiren **Electron** tabanlı masaüstü bilgi çalışma alanıdır.

---

## Mimari Kararlar
- **Platform:** Electron + React 19 + TypeScript + Vite + Tailwind CSS v4
- **Depolama (Local-First Vault):** Tüm notlar standart `.md` + YAML frontmatter dosyaları olarak yerel klasörde saklanır (`~/Documents/Terracota Vault` varsayılan, kullanıcı istediği klasörü seçebilir). Veritabanları `.terracota-db.json` şeması içeren Vault klasörleridir; her satır/kart/etkinlik aynı zamanda gerçek bir `.md` notudur.
- **Editör:** TipTap (ProseMirror) tabanlı hibrit blok editör — Slash (`/`) komut menüsü, Callout blokları (`> [!note|tip|info|warning]`), katlanabilir Toggle blokları (`<details>`), görev listeleri, tablolar, `[[Wikilink]]` otomatik tamamlama/tıklanabilir çipler ve ham Markdown + YAML kaynak modu.
- **Tasarım Sistemi:** Sıcak pişmiş toprak / kil (**Terracotta**) renk paleti, Açık (Warm Parchment) ve Koyu (Kiln Charcoal) tema desteği.

---

## Özellik Durumu (MVP)
- [x] Proje iskeleti, Electron + Vite + React + TypeScript + Terracotta tema sistemi
- [x] Yerel Vault dosya sistemi motoru (IPC, YAML Frontmatter, `chokidar` canlı dosya izleyici, örnek Starter Vault)
- [x] Hibrit Blok Markdown Editörü, `/` Slash Menüsü, Callout/Toggle blokları ve `[[Wikilink]]` desteği
- [x] Klasör/Sayfa ağacı, Etiketler (`#tag`), Sağ Inspector (Backlinks, Giden Bağlantılar, Outline) ve Hızlı Arama (`Cmd+K`)
- [x] Etkileşimli Force-Directed Graph View (Global & Local, etiket düğümleri, sürükle/yakınlaştır)
- [x] Notion tarzı Veritabanları (Tablo, Kanban sürükle-bırak, Takvim görünümleri — Vault `.md` frontmatter senkronizasyonu)
- [x] Derleme doğrulaması (`tsc --noEmit`, `npm run build`) ve Vault motoru uçtan uca doğrulama testi

---

## Geliştirme Günlüğü

### 2026-12-13 — Terracota v0.1.0 MVP
- **Kurulum & Tema:** Electron 34 + Vite 6 + React 19 + Tailwind CSS v4 + Terracotta Açık/Koyu tasarım sistemi kuruldu.
- **Vault Motoru:** `electron/vaultService.ts`, `electron/main.ts`, `electron/preload.ts` ve `shared/frontmatter.ts` ile yerel `.md` + YAML frontmatter okuma/yazma, klasör/veritabanı yönetimi, backlink hesaplama ve `chokidar` dosya izleyici oluşturuldu.
- **Hibrit Blok Editör:** TipTap tabanlı blok editör, `/` Slash komut menüsü, `[[Wikilink]]` çipleri & otomatik tamamlama, Obsidian uyumlu Callout ve Toggle blokları, sayfa ikonu/kapak seçici, Notion tarzı Frontmatter Özellik çubuğu ve ham Markdown kaynak modu eklendi.
- **Navigasyon & Arama:** Sol ağaç menüsü, `#etiket` filtresi, sağ Inspector (Geri Bağlantılar, Giden Bağlantılar, İçindekiler) ve `Cmd+K` Komut Paleti tamamlandı.
- **Graph View:** HTML5 Canvas 2D üzerinde 60fps çalışan force-directed bilgi ağı (Global/Local mod, pan/zoom/drag, düğüm önizleme) tamamlandı.
- **Veritabanları:** Tablo (hücre içi düzenleme & sıralama), Kanban (sürükle-bırak ile anlık YAML güncelleme) ve Takvim (aylık görünüm & güne hızlı kayıt ekleme) görünümleri tamamlandı.
- **Doğrulama:** `npm run typecheck`, `npm run build` ve yerel Vault CRUD + Backlinks + Veritabanı testi sıfır hata ile geçti.
