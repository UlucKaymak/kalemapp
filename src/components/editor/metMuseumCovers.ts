export type MetCoverCategory = 'all' | 'impressionism' | 'european' | 'american' | 'world';

export interface MetMuseumCover {
  id: string;
  title: string;
  artist: string;
  date: string;
  dateEn?: string;
  category: Exclude<MetCoverCategory, 'all'>;
  imageUrl: string;
  thumbUrl: string;
  metObjectId?: number;
}

export const MET_COVER_CATEGORIES: { id: MetCoverCategory; label: string; labelEn: string }[] = [
  { id: 'all', label: 'Tümü (100)', labelEn: 'All (100)' },
  { id: 'impressionism', label: 'Empresyonizm', labelEn: 'Impressionism' },
  { id: 'european', label: 'Avrupa Klasikleri', labelEn: 'European Classics' },
  { id: 'american', label: 'Amerikan', labelEn: 'American' },
  { id: 'world', label: 'Asya & Dünya', labelEn: 'Asia & World' },
];

/**
 * The Metropolitan Museum of Art — Top 100 Iconic Public Domain (CC0) Masterpieces.
 * Ranked by global popularity and curated from The Met Open Access Collection.
 */
export const MET_MUSEUM_TOP_100: MetMuseumCover[] = [
  {
    "id": "wd-Q252485",
    "title": "The Great Wave off Kanagawa",
    "artist": "Katsushika Hokusai",
    "date": "1830",
    "category": "world",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Katsushika%20Hokusai%20-%20The%20Great%20Wave%20off%20the%20Coast%20of%20Kanagawa%20LCCN2008660568.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Katsushika%20Hokusai%20-%20The%20Great%20Wave%20off%20the%20Coast%20of%20Kanagawa%20LCCN2008660568.jpg?width=480"
  },
  {
    "id": "436105",
    "title": "The Death of Socrates",
    "artist": "Jacques Louis David",
    "date": "1787",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-13139-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-13139-001.jpg",
    "metObjectId": 436105
  },
  {
    "id": "436575",
    "title": "View of Toledo",
    "artist": "El Greco (Domenikos Theotokopoulos)",
    "date": "ca. 1599–1600",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP349564.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP349564.jpg",
    "metObjectId": 436575
  },
  {
    "id": "336228",
    "title": "Melencolia I",
    "artist": "Albrecht Dürer",
    "date": "1514",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Albrecht%20D%C3%BCrer%20-%20Melencolia%20I%20-%20Google%20Art%20Project%20%28427760%29.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Albrecht%20D%C3%BCrer%20-%20Melencolia%20I%20-%20Google%20Art%20Project%20%28427760%29.jpg?width=480",
    "metObjectId": 336228
  },
  {
    "id": "12127",
    "title": "Madame X (Virginie Amélie Avegno Gautreau)",
    "artist": "John Singer Sargent",
    "date": "1883–84",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DP-29006-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DP-29006-001.jpg",
    "metObjectId": 12127
  },
  {
    "id": "435809",
    "title": "The Harvesters",
    "artist": "Pieter Bruegel the Elder",
    "date": "1565",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP119115.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP119115.jpg",
    "metObjectId": 435809
  },
  {
    "id": "437133",
    "title": "Garden at Sainte-Adresse",
    "artist": "Claude Monet",
    "date": "1867",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%20-%20Jardin%20%C3%A0%20Sainte-Adresse.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%20-%20Jardin%20%C3%A0%20Sainte-Adresse.jpg?width=480",
    "metObjectId": 437133
  },
  {
    "id": "11417",
    "title": "Washington Crossing the Delaware",
    "artist": "Emanuel Leutze",
    "date": "1851",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DP215410.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DP215410.jpg",
    "metObjectId": 11417
  },
  {
    "id": "435844",
    "title": "The Musicians",
    "artist": "Caravaggio (Michelangelo Merisi)",
    "date": "1597",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-687-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-687-001.jpg",
    "metObjectId": 435844
  },
  {
    "id": "436002",
    "title": "Woman with a Parrot",
    "artist": "Gustave Courbet",
    "date": "1866",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Woman%20with%20a%20Parrot%20MET%20DT43.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Woman%20with%20a%20Parrot%20MET%20DT43.jpg?width=480",
    "metObjectId": 436002
  },
  {
    "id": "437881",
    "title": "Young Woman with a Water Pitcher",
    "artist": "Johannes Vermeer",
    "date": "ca. 1662",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP353257.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP353257.jpg",
    "metObjectId": 437881
  },
  {
    "id": "437394",
    "title": "Aristotle with a Bust of Homer",
    "artist": "Rembrandt (Rembrandt van Rijn)",
    "date": "1653",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-30758-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-30758-001.jpg",
    "metObjectId": 437394
  },
  {
    "id": "436004",
    "title": "The Woman in the Waves",
    "artist": "Gustave Courbet",
    "date": "1868",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/The%20Woman%20in%20the%20Waves%20MET%20DT887.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/The%20Woman%20in%20the%20Waves%20MET%20DT887.jpg?width=480",
    "metObjectId": 436004
  },
  {
    "id": "14521",
    "title": "Beauty Revealed",
    "artist": "Sarah Goodridge",
    "date": "1828",
    "category": "american",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Sarah%20Goodridge%20Beauty%20Revealed%20The%20Metropolitan%20Museum%20of%20Art.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Sarah%20Goodridge%20Beauty%20Revealed%20The%20Metropolitan%20Museum%20of%20Art.jpg?width=480",
    "metObjectId": 14521
  },
  {
    "id": "436535",
    "title": "Wheat Field with Cypresses",
    "artist": "Vincent van Gogh",
    "date": "1889",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-42549-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-42549-001.jpg",
    "metObjectId": 436535
  },
  {
    "id": "436528",
    "title": "Irises",
    "artist": "Vincent van Gogh",
    "date": "1890",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP346474.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP346474.jpg",
    "metObjectId": 436528
  },
  {
    "id": "436532",
    "title": "Self-Portrait with a Straw Hat (obverse: The Potato Peeler)",
    "artist": "Vincent van Gogh",
    "date": "1887",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT1502_cropped2.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT1502_cropped2.jpg",
    "metObjectId": 436532
  },
  {
    "id": "437879",
    "title": "Study of a Young Woman",
    "artist": "Johannes Vermeer",
    "date": "ca. 1665–67",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP353256.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP353256.jpg",
    "metObjectId": 437879
  },
  {
    "id": "437397",
    "title": "Self-Portrait",
    "artist": "Rembrandt (Rembrandt van Rijn)",
    "date": "1660",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-16323-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-16323-001.jpg",
    "metObjectId": 437397
  },
  {
    "id": "438817",
    "title": "The Dance Class",
    "artist": "Edgar Degas",
    "date": "1874",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-20101-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-20101-001.jpg",
    "metObjectId": 438817
  },
  {
    "id": "437430",
    "title": "By the Seashore",
    "artist": "Auguste Renoir",
    "date": "1883",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-14936-039.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-14936-039.jpg",
    "metObjectId": 437430
  },
  {
    "id": "435882",
    "title": "Still Life with Apples and a Pot of Primroses",
    "artist": "Paul Cézanne",
    "date": "ca. 1890",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT47.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT47.jpg",
    "metObjectId": 435882
  },
  {
    "id": "435868",
    "title": "The Card Players",
    "artist": "Paul Cézanne",
    "date": "1890–92",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP231550.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP231550.jpg",
    "metObjectId": 435868
  },
  {
    "id": "435876",
    "title": "Madame Cézanne (Hortense Fiquet, 1850–1922) in a Red Dress",
    "artist": "Paul Cézanne",
    "date": "1888–90",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP320128.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP320128.jpg",
    "metObjectId": 435876
  },
  {
    "id": "437854",
    "title": "Whalers",
    "artist": "Joseph Mallord William Turner",
    "date": "ca. 1845",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-13360-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-13360-001.jpg",
    "metObjectId": 437854
  },
  {
    "id": "437654",
    "title": "Circus Sideshow (Parade de cirque)",
    "artist": "Georges Seurat",
    "date": "1887–88",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP375450_cropped.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP375450_cropped.jpg",
    "metObjectId": 437654
  },
  {
    "id": "437658",
    "title": "Study for \"A Sunday on La Grande Jatte\"",
    "artist": "Georges Seurat",
    "date": "1884",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP259921.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP259921.jpg",
    "metObjectId": 437658
  },
  {
    "id": "436504",
    "title": "The Adoration of the Magi",
    "artist": "Giotto di Bondone",
    "date": "possibly ca. 1320",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-31416-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-31416-001.jpg",
    "metObjectId": 436504
  },
  {
    "id": "436947",
    "title": "Boating",
    "artist": "Edouard Manet",
    "date": "1874",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-25466-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-25466-001.jpg",
    "metObjectId": 436947
  },
  {
    "id": "437326",
    "title": "Blind Orion Searching for the Rising Sun",
    "artist": "Nicolas Poussin",
    "date": "1658",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP148490.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP148490.jpg",
    "metObjectId": 437326
  },
  {
    "id": "436545",
    "title": "Manuel Osorio Manrique de Zuñiga (1784–1792)",
    "artist": "Goya (Francisco de Goya y Lucientes)",
    "date": "1787–88",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP287624.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP287624.jpg",
    "metObjectId": 436545
  },
  {
    "id": "10154",
    "title": "The Rocky Mountains, Lander's Peak",
    "artist": "Albert Bierstadt",
    "date": "1863",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DT82.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DT82.jpg",
    "metObjectId": 10154
  },
  {
    "id": "10481",
    "title": "Heart of the Andes",
    "artist": "Frederic Edwin Church",
    "date": "1859",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DT78.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DT78.jpg",
    "metObjectId": 10481
  },
  {
    "id": "10497",
    "title": "View from Mount Holyoke, Northampton, Massachusetts, after a Thunderstorm—The Oxbow",
    "artist": "Thomas Cole",
    "date": "1836",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DP-12550-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DP-12550-001.jpg",
    "metObjectId": 10497
  },
  {
    "id": "11122",
    "title": "The Gulf Stream",
    "artist": "Winslow Homer",
    "date": "1899; reworked by 1906",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DP-20821-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DP-20821-001.jpg",
    "metObjectId": 11122
  },
  {
    "id": "435739",
    "title": "The Toilette of Venus",
    "artist": "François Boucher",
    "date": "1751",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-411-01.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-411-01.jpg",
    "metObjectId": 435739
  },
  {
    "id": "437532",
    "title": "Rubens, Helena Fourment (1614–1673), and Their Son Frans (1633–1678)",
    "artist": "Peter Paul Rubens",
    "date": "ca. 1635",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-14286-003.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-14286-003.jpg",
    "metObjectId": 437532
  },
  {
    "id": "436839",
    "title": "The Penitent Magdalen",
    "artist": "Georges de La Tour",
    "date": "ca. 1640",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-27910-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-27910-001.jpg",
    "metObjectId": 436839
  },
  {
    "id": "437891",
    "title": "Mars and Venus United by Love",
    "artist": "Paolo Veronese (Paolo Caliari)",
    "date": "1570s",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP167124.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP167124.jpg",
    "metObjectId": 437891
  },
  {
    "id": "436658",
    "title": "Hermann von Wedigh III (died 1560)",
    "artist": "Hans Holbein the Younger",
    "date": "1532",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP164836.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP164836.jpg",
    "metObjectId": 436658
  },
  {
    "id": "437153",
    "title": "Oedipus and the Sphinx",
    "artist": "Gustave Moreau",
    "date": "1864",
    "category": "world",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-14201-023.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-14201-023.jpg",
    "metObjectId": 437153
  },
  {
    "id": "437549",
    "title": "Wheat Fields",
    "artist": "Jacob van Ruisdael",
    "date": "ca. 1670",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP145911.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP145911.jpg",
    "metObjectId": 437549
  },
  {
    "id": "436121",
    "title": "A Woman Seated beside a Vase of Flowers (Madame Paul Valpinçon?)",
    "artist": "Edgar Degas",
    "date": "1865",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-25460-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-25460-001.jpg",
    "metObjectId": 436121
  },
  {
    "id": "436944",
    "title": "The Spanish Singer",
    "artist": "Edouard Manet",
    "date": "1860",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/dp130799.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/dp130799.jpg",
    "metObjectId": 436944
  },
  {
    "id": "436896",
    "title": "Portrait of a Woman with a Man at a Casement",
    "artist": "Fra Filippo Lippi",
    "date": "ca. 1440",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP159891.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP159891.jpg",
    "metObjectId": 436896
  },
  {
    "id": "437056",
    "title": "Tommaso di Folco Portinari",
    "artist": "Hans Memling",
    "date": "ca. 1470",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-44362-005.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-44362-005.jpg",
    "metObjectId": 437056
  },
  {
    "id": "437490",
    "title": "The Annunciation",
    "artist": "Hans Memling",
    "date": "ca. 1465–70",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP240360.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP240360.jpg",
    "metObjectId": 437490
  },
  {
    "id": "437097",
    "title": "Haystacks: Autumn",
    "artist": "Jean-François Millet",
    "date": "ca. 1874",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP124093.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP124093.jpg",
    "metObjectId": 437097
  },
  {
    "id": "437878",
    "title": "A Maid Asleep",
    "artist": "Johannes Vermeer",
    "date": "ca. 1656–57",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP355525.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP355525.jpg",
    "metObjectId": 437878
  },
  {
    "id": "436576",
    "title": "Opening of the Fifth Seal",
    "artist": "El Greco",
    "date": "1610",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/El%20Greco%2C%20The%20Vision%20of%20Saint%20John%20%281608-1614%29.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/El%20Greco%2C%20The%20Vision%20of%20Saint%20John%20%281608-1614%29.jpg?width=480",
    "metObjectId": 436576
  },
  {
    "id": "377282",
    "title": "Knight, Death, and the Devil",
    "artist": "Albrecht Dürer",
    "date": "1513",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Albrecht%20D%C3%BCrer%2C%20Knight%2C%20Death%20and%20Devil%2C%201513%2C%20NGA%206637.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Albrecht%20D%C3%BCrer%2C%20Knight%2C%20Death%20and%20Devil%2C%201513%2C%20NGA%206637.jpg?width=480",
    "metObjectId": 377282
  },
  {
    "id": "wd-Q2997010",
    "title": "Blue Qur'an",
    "artist": "The Met",
    "date": "1000",
    "category": "world",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Folio%20Blue%20Quran%20Met%202004.88.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Folio%20Blue%20Quran%20Met%202004.88.jpg?width=480"
  },
  {
    "id": "470304",
    "title": "Mérode Altarpiece",
    "artist": "The Met",
    "date": "1500",
    "category": "world",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Robert%20Campin%20-%20Triptych%20with%20the%20Annunciation%2C%20known%20as%20the%20%22Merode%20Altarpiece%22%20-%20Google%20Art%20Project.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Robert%20Campin%20-%20Triptych%20with%20the%20Annunciation%2C%20known%20as%20the%20%22Merode%20Altarpiece%22%20-%20Google%20Art%20Project.jpg?width=480",
    "metObjectId": 470304
  },
  {
    "id": "437877",
    "title": "Allegory of the Catholic Faith",
    "artist": "Johannes Vermeer",
    "date": "1670",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Johannes%20Vermeer%2C%20Allegory%20of%20the%20Catholic%20Faith%2C%20The%20Metropolitan%20Museum%20of%20Art.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Johannes%20Vermeer%2C%20Allegory%20of%20the%20Catholic%20Faith%2C%20The%20Metropolitan%20Museum%20of%20Art.jpg?width=480",
    "metObjectId": 437877
  },
  {
    "id": "437869",
    "title": "Portrait of Juan de Pareja",
    "artist": "Diego Velázquez",
    "date": "1650",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Retrato%20de%20Juan%20Pareja%2C%20by%20Diego%20Vel%C3%A1zquez.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Retrato%20de%20Juan%20Pareja%2C%20by%20Diego%20Vel%C3%A1zquez.jpg?width=480",
    "metObjectId": 437869
  },
  {
    "id": "wd-Q3114572",
    "title": "Shahnameh of Shah Tahmasp",
    "artist": "The Met",
    "date": "1600",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Khalili%20Collection%20Islamic%20Art%20MSS%201030-731a.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Khalili%20Collection%20Islamic%20Art%20MSS%201030-731a.jpg?width=480"
  },
  {
    "id": "39901",
    "title": "Night-Shining White",
    "artist": "Han Gan",
    "date": "800",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/%E5%94%90%20%E9%9F%93%E5%B9%B9%20%E7%85%A7%E5%A4%9C%E7%99%BD%E5%9C%96%20%E5%8D%B7-Night-Shining%20White%20MET%20DP153679.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/%E5%94%90%20%E9%9F%93%E5%B9%B9%20%E7%85%A7%E5%A4%9C%E7%99%BD%E5%9C%96%20%E5%8D%B7-Night-Shining%20White%20MET%20DP153679.jpg?width=480",
    "metObjectId": 39901
  },
  {
    "id": "488977",
    "title": "September Morn",
    "artist": "Paul Émile Chabas",
    "date": "1912",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Paul%20Chabas%20September%20Morn%20The%20Metropolitan%20Museum%20of%20Art.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Paul%20Chabas%20September%20Morn%20The%20Metropolitan%20Museum%20of%20Art.jpg?width=480",
    "metObjectId": 488977
  },
  {
    "id": "436022",
    "title": "The Source",
    "artist": "Gustave Courbet",
    "date": "1862",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Gustave%20Courbet%20-%20La%20Font%20%281862%29.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Gustave%20Courbet%20-%20La%20Font%20%281862%29.jpg?width=480",
    "metObjectId": 436022
  },
  {
    "id": "435702",
    "title": "The Horse Fair",
    "artist": "Rosa Bonheur",
    "date": "1853",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Rosa%20Bonheur%2C%20The%20Horse%20Fair%2C%201852%E2%80%9355.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Rosa%20Bonheur%2C%20The%20Horse%20Fair%2C%201852%E2%80%9355.jpg?width=480",
    "metObjectId": 435702
  },
  {
    "id": "544227",
    "title": "William the Hippopotamus",
    "artist": "The Met",
    "date": "1920 MÖ",
    "dateEn": "1920 BCE",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Standing%20Hippopotamus%20MET%20DP248993.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Standing%20Hippopotamus%20MET%20DP248993.jpg?width=480",
    "metObjectId": 544227
  },
  {
    "id": "437880",
    "title": "Woman with a Lute",
    "artist": "Johannes Vermeer",
    "date": "1662",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Vermeer%20-%20Woman%20with%20a%20Lute%20near%20a%20window.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Vermeer%20-%20Woman%20with%20a%20Lute%20near%20a%20window.jpg?width=480",
    "metObjectId": 437880
  },
  {
    "id": "437135",
    "title": "La Grenouillère",
    "artist": "Claude Monet",
    "date": "1869",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%20La%20Grenouill%C3%A9re.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%20La%20Grenouill%C3%A9re.jpg?width=480",
    "metObjectId": 437135
  },
  {
    "id": "547802",
    "title": "Temple of Dendur",
    "artist": "The Met",
    "date": "14 MÖ",
    "dateEn": "14 BCE",
    "category": "world",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/The%20Temple%20of%20Dendur%20MET%20DP240337.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/The%20Temple%20of%20Dendur%20MET%20DP240337.jpg?width=480",
    "metObjectId": 547802
  },
  {
    "id": "459055",
    "title": "Annunciation",
    "artist": "Hans Memling",
    "date": "1480",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Annunciation%20Memling.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Annunciation%20Memling.jpg?width=480",
    "metObjectId": 459055
  },
  {
    "id": "436282",
    "title": "Crucifixion and Last Judgement diptych",
    "artist": "Jan van Eyck",
    "date": "1437",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Jan%20van%20Eyck%20-%20Diptych%20-%20WGA07587.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Jan%20van%20Eyck%20-%20Diptych%20-%20WGA07587.jpg?width=480",
    "metObjectId": 436282
  },
  {
    "id": "437136",
    "title": "Regatta at Sainte-Adresse",
    "artist": "Claude Monet",
    "date": "1867",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%2C%201867%2C%20Regatta%20at%20Sainte-Adresse%2C%20Metropolitan%20Museum%20of%20Art.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%2C%201867%2C%20Regatta%20at%20Sainte-Adresse%2C%20Metropolitan%20Museum%20of%20Art.jpg?width=480",
    "metObjectId": 437136
  },
  {
    "id": "438821",
    "title": "Ia Orana Maria",
    "artist": "Paul Gauguin",
    "date": "1891",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Paul%20Gauguin%20Ia%20Orana%20Maria%20%28Hail%20Mary%29%20The%20Metropolitan%20Museum%20of%20Art1.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Paul%20Gauguin%20Ia%20Orana%20Maria%20%28Hail%20Mary%29%20The%20Metropolitan%20Museum%20of%20Art1.jpg?width=480",
    "metObjectId": 438821
  },
  {
    "id": "436446",
    "title": "Two Tahitian Women",
    "artist": "Paul Gauguin",
    "date": "1899",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Paul%20Gauguin%20-%20Deux%20Tahitiennes.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Paul%20Gauguin%20-%20Deux%20Tahitiennes.jpg?width=480",
    "metObjectId": 436446
  },
  {
    "id": "435896",
    "title": "Portrait of a Carthusian",
    "artist": "Petrus Christus",
    "date": "1446",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Christus%20carthusian.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Christus%20carthusian.jpg?width=480",
    "metObjectId": 435896
  },
  {
    "id": "wd-Q2626769",
    "title": "The Hunt of the Unicorn",
    "artist": "The Met",
    "date": "1500",
    "category": "world",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/The%20Unicorn%20in%20Captivity%20-%20detail%20head.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/The%20Unicorn%20in%20Captivity%20-%20detail%20head.jpg?width=480"
  },
  {
    "id": "wd-Q6470337",
    "title": "Lady Lilith",
    "artist": "Dante Gabriel Rossetti",
    "date": "1866",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Rossetti%20lady%20lilith%201867.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Rossetti%20lady%20lilith%201867.jpg?width=480"
  },
  {
    "id": "436106",
    "title": "Portrait of Antoine-Laurent Lavoisier and his wife",
    "artist": "Jacques-Louis David",
    "date": "1788",
    "category": "european",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/David%20-%20Portrait%20of%20Monsieur%20Lavoisier%20and%20His%20Wife.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/David%20-%20Portrait%20of%20Monsieur%20Lavoisier%20and%20His%20Wife.jpg?width=480",
    "metObjectId": 436106
  },
  {
    "id": "438815",
    "title": "Madame Georges Charpentier and her Children",
    "artist": "Pierre-Auguste Renoir",
    "date": "1878",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Pierre-Auguste%20Renoir%20094.jpg?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Pierre-Auguste%20Renoir%20094.jpg?width=480",
    "metObjectId": 438815
  },
  {
    "id": "wd-Q733458",
    "title": "Poplars",
    "artist": "Claude Monet",
    "date": "1891",
    "category": "impressionism",
    "imageUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%20-%20Poplars%20%28Wind%20effect%29.JPG?width=2560",
    "thumbUrl": "https://commons.wikimedia.org/wiki/Special:FilePath/Claude%20Monet%20-%20Poplars%20%28Wind%20effect%29.JPG?width=480"
  },
  {
    "id": "436524",
    "title": "Sunflowers",
    "artist": "Vincent van Gogh",
    "date": "1887",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-41223-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-41223-001.jpg",
    "metObjectId": 436524
  },
  {
    "id": "436533",
    "title": "Shoes",
    "artist": "Vincent van Gogh",
    "date": "1888",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT1947.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT1947.jpg",
    "metObjectId": 436533
  },
  {
    "id": "436530",
    "title": "Oleanders",
    "artist": "Vincent van Gogh",
    "date": "1888",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT1494.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT1494.jpg",
    "metObjectId": 436530
  },
  {
    "id": "436529",
    "title": "L'Arlésienne: Madame Joseph-Michel Ginoux (Marie Julien, 1848–1911)",
    "artist": "Vincent van Gogh",
    "date": "1888–89",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT1396.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT1396.jpg",
    "metObjectId": 436529
  },
  {
    "id": "436526",
    "title": "First Steps, after Millet",
    "artist": "Vincent van Gogh",
    "date": "1890",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP124808.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP124808.jpg",
    "metObjectId": 436526
  },
  {
    "id": "436525",
    "title": "Bouquet of Flowers in a Vase",
    "artist": "Vincent van Gogh",
    "date": "1890",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT7098.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT7098.jpg",
    "metObjectId": 436525
  },
  {
    "id": "45434",
    "title": "Under the Wave off Kanagawa",
    "artist": "Katsushika Hokusai",
    "date": "ca. 1830–32",
    "category": "world",
    "imageUrl": "https://images.metmuseum.org/CRDImages/as/original/DP130155.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/as/web-large/DP130155.jpg",
    "metObjectId": 45434
  },
  {
    "id": "56908",
    "title": "Crested Yellow Bird and Hibiscus",
    "artist": "Utagawa Hiroshige",
    "date": "ca. 1832",
    "category": "world",
    "imageUrl": "https://images.metmuseum.org/CRDImages/as/original/DP121355.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/as/web-large/DP121355.jpg",
    "metObjectId": 56908
  },
  {
    "id": "55469",
    "title": "American Family with a Dancing Daughter",
    "artist": "Utagawa Yoshikazu",
    "date": "1861 (Bunkyu 1, 2nd month)",
    "category": "world",
    "imageUrl": "https://images.metmuseum.org/CRDImages/as/original/DP147695.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/as/web-large/DP147695.jpg",
    "metObjectId": 55469
  },
  {
    "id": "437432",
    "title": "Tilla Durieux (Ottilie Godeffroy, 1880–1971)",
    "artist": "Auguste Renoir",
    "date": "1914",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-25036-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-25036-001.jpg",
    "metObjectId": 437432
  },
  {
    "id": "437853",
    "title": "Venice, from the Porch of Madonna della Salute",
    "artist": "Joseph Mallord William Turner",
    "date": "ca. 1835",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP169568.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP169568.jpg",
    "metObjectId": 437853
  },
  {
    "id": "436965",
    "title": "The Monet Family in Their Garden at Argenteuil",
    "artist": "Edouard Manet",
    "date": "1874",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-25465-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-25465-001.jpg",
    "metObjectId": 436965
  },
  {
    "id": "11133",
    "title": "Prisoners from the Front",
    "artist": "Winslow Homer",
    "date": "1866",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/DT83.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/DT83.jpg",
    "metObjectId": 11133
  },
  {
    "id": "10412",
    "title": "Length",
    "artist": "John Scott Bradstreet",
    "date": "ca. 1905",
    "category": "american",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ad/original/ADA3385.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ad/web-large/ADA3385.jpg",
    "metObjectId": 10412
  },
  {
    "id": "435922",
    "title": "Salisbury Cathedral from the Bishop's Grounds",
    "artist": "John Constable",
    "date": "ca. 1825",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP164837.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP164837.jpg",
    "metObjectId": 435922
  },
  {
    "id": "436000",
    "title": "Madame Frederic Breyer (Fanny Hélène Van Bruyssel, 1830–1894)",
    "artist": "Gustave Courbet",
    "date": "1858",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-17408-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-17408-001.jpg",
    "metObjectId": 436000
  },
  {
    "id": "436527",
    "title": "The Flowering Orchard",
    "artist": "Vincent van Gogh",
    "date": "1888",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-14936-045.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-14936-045.jpg",
    "metObjectId": 436527
  },
  {
    "id": "436531",
    "title": "Peasant Woman Cooking by a Fireplace",
    "artist": "Vincent van Gogh",
    "date": "1885",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT2163.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT2163.jpg",
    "metObjectId": 436531
  },
  {
    "id": "436534",
    "title": "Roses",
    "artist": "Vincent van Gogh",
    "date": "1890",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP346475.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP346475.jpg",
    "metObjectId": 436534
  },
  {
    "id": "436485",
    "title": "Vanitas Still Life",
    "artist": "Jacques de Gheyn II",
    "date": "1603",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP143209.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP143209.jpg",
    "metObjectId": 436485
  },
  {
    "id": "437984",
    "title": "La Berceuse (Woman Rocking a Cradle; Augustine-Alix Pellicot Roulin, 1851–1930)",
    "artist": "Vincent van Gogh",
    "date": "1889",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-19279-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-19279-001.jpg",
    "metObjectId": 437984
  },
  {
    "id": "435848",
    "title": "The Birth of the Virgin",
    "artist": "Fra Carnevale (Bartolomeo di Giovanni Corradini)",
    "date": "1467",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP109484.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP109484.jpg",
    "metObjectId": 435848
  },
  {
    "id": "436449",
    "title": "The Siesta",
    "artist": "Paul Gauguin",
    "date": "ca. 1892–94",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DT1952.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DT1952.jpg",
    "metObjectId": 436449
  },
  {
    "id": "436536",
    "title": "Women Picking Olives",
    "artist": "Vincent van Gogh",
    "date": "1889",
    "category": "impressionism",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP-17161-001.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP-17161-001.jpg",
    "metObjectId": 436536
  },
  {
    "id": "437589",
    "title": "Ferry near Gorinchem",
    "artist": "Salomon van Ruysdael",
    "date": "1646",
    "category": "european",
    "imageUrl": "https://images.metmuseum.org/CRDImages/ep/original/DP146477.jpg",
    "thumbUrl": "https://images.metmuseum.org/CRDImages/ep/web-large/DP146477.jpg",
    "metObjectId": 437589
  }
];

/**
 * Upgrades legacy low-res Met Museum `/web-large/` or Wikimedia `?width=1600`
 * cover URLs to full HD (`/original/` and `?width=2560`) automatically so
 * previously saved notes and Bases immediately render crisp high-res covers.
 */
export function resolveHdCoverUrl(url: string): string {
  if (!url) return url;
  if (url.includes('images.metmuseum.org/CRDImages/') && url.includes('/web-large/')) {
    return url.replace('/web-large/', '/original/');
  }
  if (url.includes('commons.wikimedia.org/wiki/Special:FilePath/')) {
    return url.replace(/\?width=(?:480|800|1200|1600)\b/, '?width=2560');
  }
  return url;
}

/**
 * Returns a lighter fallback URL if an `/original/` Met image fails to load.
 */
export function getFallbackCoverUrl(url: string): string | null {
  if (!url) return null;
  if (url.includes('images.metmuseum.org/CRDImages/') && url.includes('/original/')) {
    return url.replace('/original/', '/web-large/');
  }
  if (url.includes('commons.wikimedia.org/wiki/Special:FilePath/') && url.includes('?width=2560')) {
    return url.replace('?width=2560', '?width=1600');
  }
  return null;
}

export function findMetCoverByUrl(url?: string | null): MetMuseumCover | undefined {
  if (!url) return undefined;
  const hd = resolveHdCoverUrl(url);
  return MET_MUSEUM_TOP_100.find(
    (c) => c.imageUrl === url || c.thumbUrl === url || c.imageUrl === hd
  );
}
