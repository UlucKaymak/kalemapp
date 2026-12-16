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
- [ ] **[In Progress]** Konumları kullanıcılar içerisinde farklı duruyor. Yazıların altı çizildiği zaman farklı yerler yani. *(Block-anchored ink eklendi; farklı ekran/kullanıcılar arası doğrulama bekliyor)*

### Multiuser
- [ ] **[In Progress]** Sol paneldeki Members aktif olmayanları gri göstersin. *(`SideBar.tsx` içinde `opacity-45 grayscale` ile uygulandı, test/onay bekliyor)*
- [ ] **[In Progress]** Member üzerine basınca member'ın aktif olduğu sayfaya gitsin. *(`SideBar.tsx` içinde `handleMemberClick` ile uygulandı, test/onay bekliyor)*
- [ ] **[In Progress]** Sağ üstte aktif userlar gösterilmesin. *(Üst barda peer listesi kaldırıldı, yalnızca sol panelde gösteriliyor; doğrulama bekliyor)*

### Page (Seçim & Yazım Temelleri)
- [ ] **[In Progress]** Rectangle select iyi çalışmıyor. feedback vermiyor yeterince. blockların backgroundları değişsin seçili olduklarına dair feedback olarak. *(`NoteEditor.tsx` & `terracotta.css` içinde `data-block-selected` ve marquee düzeltmeleri yapıldı; test/onay bekliyor)*
- [ ] Page içerisindeki yazı yazma rahatlığına bakılacak.

---

## P2 — Orta Öncelik (Özellikler & Kısayollar)

### Page (Özellikler)
- [ ] **[In Progress]** Yazım kolaylıkları sağlayan parantez açınca otomatik parantez kapatma gibi özellikler yok. *(`AutoPairsExtension.ts` eklendi ve editöre bağlandı; test/onay bekliyor)*
- [ ] **[In Progress]** Member sayfaları çıkartmaca ve private sayfalar oluşturmaca yapabiliriz. *(`private/` klasörü ve özel sayfa oluşturma eklendi; member sayfaları detayı incelenecek)*
- [ ] **[In Progress]** Notion'daki gibi shotcutlar yok. *(`KalemShortcuts.ts` kısmen mevcut; eksik Notion kısayolları tamamlanacak)*

### Shortcut
- [ ] Notion, obsidian ve miro'nun kullandığı shortcutları listeleyelim.

---

## P3 — Düşük Öncelik (Test & Doğrulama)

### Base
- [ ] Base sistemleri test edilecek.
- [ ] The tales of the trade ile çalışabiliriz. Ya da kardiya yapılacaklarını base üzerinden çıkartırız.

### Canvas
- [ ] Burada yeterince test edilmedi.

---