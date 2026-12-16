---
title: Kalemlique için yapılacaklar
created: 2026-12-14
created_by: uluckaymak
last_edited_by: uluckaymak
---

#kalemlique

## P0 — Kritik Buglar (Veri Bütünlüğü & Senkronizasyon)

<!-- block-style: bg=red -->
- [ ] **SAYFALAR DUPLICATE OLUYOR.**
- [ ] **SAYFA İÇİNDEKİLER DUPLICATE OLUYOR.**

---

## P1 — Yüksek Öncelik (Çoklu Kullanıcı, Ink Mode & Temel Editör UX)

### Ink Mode
- [x] Konumları kullanıcılar içerisinde farklı duruyor. Yazıların altı çizildiği zaman farklı yerler yani. *(Block-anchored ink eklendi — `342b550`, `32c6700`)*

### Multiuser
- [x] Sol paneldeki Members aktif olmayanları gri göstersin. *(`SideBar.tsx` — `opacity-45 grayscale`, `e3b367d`)*
- [x] Member üzerine basınca member'ın aktif olduğu sayfaya gitsin. *(`SideBar.tsx` — `handleMemberClick`, `e3b367d`)*
- [x] Sağ üstte aktif userlar gösterilmesin. *(Üst bardan kaldırıldı, yalnızca sol panelde gösteriliyor)*

### Page (Seçim & Yazım Temelleri)
- [x] Rectangle select iyi çalışmıyor. feedback vermiyor yeterince. blockların backgroundları değişsin seçili olduklarına dair feedback olarak. *(`NoteEditor.tsx` & `terracotta.css` — `data-block-selected`, `52e5419`)*
- [x] Cover image butonlarına hover edemeden yok oluyorlar. *(`NoteEditor.tsx` — `z-20` + `-mt-[48px]` `pointer-events-none` düzeltmesi)*
- [x] Her ilk basılan sayfa sideview'da açılıyor. Bunu notion nasıl yapıyor bakalım. *(`App.tsx` — `CanvasView` tam sayfa açar, `openPeekNote` `Cmd/Ctrl+Click` ile tam sekme açar)*
- [x] Favorilere klasörler eklenemiyor. *(`App.tsx` — `favoriteNoteIds` artık `vault.tree` içindeki klasör/base/canvas/dosya ID'lerini koruyor)*
- [ ] Page içerisindeki yazı yazma rahatlığına bakılacak.

---

## P2 — Orta Öncelik (Özellikler & Kısayollar)

### Page (Özellikler)
- [x] Yazım kolaylıkları sağlayan parantez açınca otomatik parantez kapatma gibi özellikler yok. *(`AutoPairsExtension.ts` ile eklendi)*
- [ ] **[In Progress]** Member sayfaları çıkartmaca ve private sayfalar oluşturmaca yapabiliriz. *(`private/` klasörü ve özel sayfa oluşturma tamamlandı; member sayfaları devam ediyor)*
- [ ] **[In Progress]** Notion'daki gibi shotcutlar yok. *(`KalemShortcuts.ts` kısmen mevcut; eksik Notion kısayolları tamamlanacak)*
- [ ] Görsel yerleştirme sistemi.
- [ ] Notion'daki importerlar gibi farklı importerlar yapmak lazım.

### Shortcut
- [ ] Notion, obsidian ve miro'nun kullandığı shortcutları listeleyelim.

---

## P3 — Düşük Öncelik (Test & Doğrulama)

### Base
- [ ] Base hakkında *(0/4 alt görev)*
- [ ] Base sistemleri test edilecek.
- [ ] The tales of the trade ile çalışabiliriz. Ya da kardiya yapılacaklarını base üzerinden çıkartırız.

### Canvas
- [ ] Burada yeterince test edilmedi.

---