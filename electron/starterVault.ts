import type { DatabaseConfig } from '../shared/types';

export interface StarterFile {
  relativePath: string;
  content: string;
}

export const DEFAULT_PROJECTS_DB: DatabaseConfig = {
  id: 'Projeler',
  name: 'Projeler & Görevler',
  icon: '🏺',
  description: 'Her satır/kart Vault içindeki gerçek bir .md notudur. YAML frontmatter üzerinden senkronize edilir.',
  defaultView: 'kanban',
  groupBy: 'status',
  dateProperty: 'dueDate',
  properties: [
    {
      key: 'status',
      label: 'Durum',
      type: 'status',
      options: [
        { value: 'Planlandı', color: 'slate' },
        { value: 'Devam Ediyor', color: 'terracotta' },
        { value: 'İncelemede', color: 'ochre' },
        { value: 'Tamamlandı', color: 'sage' },
      ],
    },
    {
      key: 'priority',
      label: 'Öncelik',
      type: 'priority',
      options: [
        { value: 'Yüksek', color: 'crimson' },
        { value: 'Orta', color: 'ochre' },
        { value: 'Düşük', color: 'sage' },
      ],
    },
    {
      key: 'dueDate',
      label: 'Hedef Tarih',
      type: 'date',
    },
    {
      key: 'assignee',
      label: 'Sorumlu',
      type: 'text',
    },
    {
      key: 'done',
      label: 'Bitti',
      type: 'checkbox',
    },
    {
      key: 'tags',
      label: 'Etiketler',
      type: 'tags',
    },
  ],
};

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getStarterVaultFiles(): StarterFile[] {
  return [
    {
      relativePath: 'Hoş Geldin.md',
      content: `---
title: Terracota'ya Hoş Geldin
icon: 🏺
cover: terracotta
tags: [başlangıç, rehber, terracota]
created: ${offsetDate(0)}
---

Terracota, **Obsidian.md**'nin yerel Markdown Vault ve bilgi grafiği yaklaşımını, **Notion**'ın blok tabanlı editör ve veritabanı esnekliğiyle birleştiren masaüstü çalışma alanındır.

> [!tip] Hızlı İpucu
> Editörde \`/\` yazarak blok menüsünü açabilir, \`[[\` yazarak diğer notlara bağlantı verebilir ve \`Cmd+K\` ile tüm Vault içinde anında arama yapabilirsin.

## Temel Yetenekler

- [x] **Yerel Markdown Vault:** Tüm notların standart \`.md\` dosyaları ve YAML frontmatter olarak diske kaydedilir.
- [x] **Çift Yönlü Bağlantılar:** [[Bilgi Ağı Felsefesi]] ve [[Tasarım Sistemi]] gibi sayfaları birbirine bağla, sağ panelden geri bağlantıları (Backlinks) gör.
- [x] **Etkileşimli Graph View:** Sol menüden veya üst araç çubuğundan Graph görünümünü açarak notların arasındaki bağlantıları keşfet.
- [x] **Canlı Veritabanları:** Sol menüdeki **Projeler & Görevler** veritabanına tıkla — Tablo, Kanban ve Takvim görünümlerindeki her kart gerçek bir Markdown notudur!

## Hızlı Bağlantılar

| Alan | Bağlantı | Açıklama |
| --- | --- | --- |
| Felsefe | [[Bilgi Ağı Felsefesi]] | Zettelkasten ve çift yönlü düşünme |
| Tasarım | [[Tasarım Sistemi]] | Terracotta renk paleti ve tipografi |
| Günlük | [[Günlük Not]] | Günün odakları ve notları |
| Proje | [[Blok Editör Mimari]] | Hibrit editör teknik notları |

<details>
<summary>Klavye Kısayolları</summary>

- **Cmd/Ctrl + K:** Hızlı Arama & Komut Paleti
- **Cmd/Ctrl + N:** Yeni Not Oluştur
- **Cmd/Ctrl + G:** Graph View Aç/Kapat
- **/** (Editörde): Slash Blok Menüsü
- **[[** (Editörde): Wikilink Otomatik Tamamlama

</details>

#başlangıç #terracota
`,
    },
    {
      relativePath: 'Bilgi Ağı Felsefesi.md',
      content: `---
title: Bilgi Ağı Felsefesi
icon: 🕸️
cover: kiln
tags: [felsefe, zettelkasten, obsidian]
created: ${offsetDate(-2)}
---

Klasik hiyerarşik klasörler notları tek bir kutuya hapseder. Oysa insan düşüncesi bağlantılarla çalışır. Terracota'da hem düzenli klasörleri hem de organik bağlantıları birlikte kullanırsın.

> [!note] İki Dünyanın Birleşimi
> Bir not hem **Projeler & Görevler** veritabanında bir Kanban kartı olabilir, hem de [[Hoş Geldin]] ve [[Tasarım Sistemi]] ile bağlantılı bir bilgi düğümü olarak Graph View'da parlayabilir.

## Atomik Notlar

Her not tek bir fikre veya kavrama odaklandığında yeniden kullanılabilir hale gelir:

1. Kısa ve net bir başlık seç.
2. İlgili kavramlara \`[[Wikilink]]\` ile bağlan: [[Tasarım Sistemi]], [[Blok Editör Mimari]].
3. Ortak temaları etiketle: #zettelkasten #bilgi-yönetimi.

## Neden Yerel Markdown?

Dosyaların herhangi bir bulut formatına kilitlenmez. İstediğin an başka bir metin editöründe açabilir, Git ile versiyonlayabilir ve ömür boyu kendi diskinde saklayabilirsin.
`,
    },
    {
      relativePath: 'Tasarım Sistemi.md',
      content: `---
title: Terracotta Tasarım Sistemi
icon: 🎨
cover: desert
tags: [tasarım, tema, ui]
created: ${offsetDate(-1)}
---

Terracota'nın görsel dili Akdeniz kili, sıcak parşömen kağıdı ve fırınlanmış toprak tonlarından ilham alır.

> [!warning] Göz Yorgunluğunu Azaltan Kontrast
> Saf beyaz (\`#FFFFFF\`) ve saf siyah (\`#000000\`) yerine, uzun okuma ve yazma seansları için yumuşatılmış sıcak nötr tonlar tercih edilir.

## Renk Paleti

- **Pişmiş Toprak (Terracotta):** Birincil vurgu, bağlantılar ve aktif durumlar.
- **Adaçayı (Sage):** Tamamlanan görevler ve başarı rozetleri.
- **Toprak Sarısı (Ochre):** Uyarılar, vurgular ve orta öncelikli işler.
- **Kil Kömürü (Kiln Dark):** Gece çalışma seansları için koyu tema yüzeyi.

İlgili notlar: [[Hoş Geldin]], [[Bilgi Ağı Felsefesi]], [[Graph View Fizik Motoru]].

#tasarım #terracota
`,
    },
    {
      relativePath: 'Günlükler/Günlük Not.md',
      content: `---
title: Günlük Not
icon: ☀️
cover: sage
tags: [günlük, odak]
dueDate: ${offsetDate(0)}
created: ${offsetDate(0)}
---

Bugünün odak noktalarını ve hızlı fikirleri burada topla.

## Bugünün Hedefleri

- [x] Terracota çalışma alanını kur
- [ ] [[Blok Editör Mimari]] notundaki görevleri gözden geçir
- [ ] [[Graph View Fizik Motoru]] ayarlarını test et

## Düşünce Akışı

[[Bilgi Ağı Felsefesi]] üzerine düşünürken, veritabanı kayıtlarının düz Markdown olması büyük özgürlük sağlıyor. Her kartı açtığımda normal bir doküman gibi yazabiliyorum.

#günlük #odak
`,
    },
    {
      relativePath: 'Projeler/.terracota-db.json',
      content: JSON.stringify(DEFAULT_PROJECTS_DB, null, 2),
    },
    {
      relativePath: 'Projeler/Blok Editör Mimari.md',
      content: `---
title: Blok Editör Mimari
icon: ✍️
status: Tamamlandı
priority: Yüksek
dueDate: ${offsetDate(-1)}
assignee: Uluç
done: true
tags: [editör, tiptap, markdown]
---

TipTap tabanlı hibrit blok editör, arka planda temiz Markdown dosyalarıyla çift yönlü senkronize çalışır.

> [!tip] Kaynak Modu
> Üst çubuktaki **Markdown** düğmesine tıklayarak bu notun ham YAML frontmatter + Markdown halini anında düzenleyebilirsin.

## Desteklenen Bloklar

- [x] Başlıklar (H1, H2, H3)
- [x] Slash (\`/\`) komut menüsü
- [x] \`[[Wikilink]]\` otomatik tamamlama ve tıklanabilir çipler
- [x] Obsidian tarzı Callout blokları (\`> [!note]\`, \`> [!tip]\`, \`> [!warning]\`)
- [x] Katlanabilir Toggle blokları
- [x] Markdown tabloları

İlgili: [[Hoş Geldin]], [[Tasarım Sistemi]]
`,
    },
    {
      relativePath: 'Projeler/Graph View Fizik Motoru.md',
      content: `---
title: Graph View Fizik Motoru
icon: ✨
status: Devam Ediyor
priority: Yüksek
dueDate: ${offsetDate(2)}
assignee: Uluç
done: false
tags: [graph, canvas, görselleştirme]
---

HTML5 Canvas üzerinde 60fps çalışan force-directed bilgi ağı görselleştirmesi.

## Özellikler

- [x] Global ve Local Graph (aktif notun komşuları) modları
- [x] Düğüm sürükleme, yakınlaştırma ve kaydırma (pan & zoom)
- [x] Etiket düğümlerini göster/gizle seçeneği
- [ ] Kümelenme renklendirmesi

Bağlantılar: [[Bilgi Ağı Felsefesi]], [[Tasarım Sistemi]]
`,
    },
    {
      relativePath: 'Projeler/Veritabanı Görünümleri.md',
      content: `---
title: Veritabanı Görünümleri
icon: 🗂️
status: İncelemede
priority: Orta
dueDate: ${offsetDate(4)}
assignee: Uluç
done: false
tags: [veritabanı, kanban, takvim]
---

Vault klasörlerini Notion tarzı canlı veritabanlarına dönüştüren görünüm motoru.

## Görünümler

1. **Tablo:** Hücre içi doğrudan düzenleme, sıralama ve arama.
2. **Kanban:** Duruma göre gruplanmış kartlar ve sürükle-bırak ile anında frontmatter güncelleme.
3. **Takvim:** \`dueDate\` alanına göre aylık takvim yerleşimi.

Bağlantılar: [[Hoş Geldin]], [[Blok Editör Mimari]]
`,
    },
    {
      relativePath: 'Projeler/Klavye Odaklı Hızlı Arama.md',
      content: `---
title: Klavye Odaklı Hızlı Arama
icon: ⌘
status: Planlandı
priority: Düşük
dueDate: ${offsetDate(7)}
assignee: Uluç
done: false
tags: [arama, verimlilik]
---

\`Cmd+K\` komut paleti ile tüm notlarda, etiketlerde ve veritabanlarında anında geçiş.

- [ ] Tam metin içerik skorlaması
- [ ] Hızlı not oluşturma aksiyonu
- [ ] Tema ve görünüm geçiş komutları

Bağlantılar: [[Hoş Geldin]]
`,
    },
  ];
}
