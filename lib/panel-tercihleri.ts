/*
  PANELİM: KULLANICI TERCİHLERİ (12.12.2026, Ayarlar yönetim merkezi).

  Kişi + kurum başına bir satır (public.panel_kullanici_tercihleri). Bu
  dosya saf: veritabanından gelen ham nesneyi DOĞRULAYIP kişinin izinli
  kümeleriyle kesiştiriyor, menü sırasını uyguluyor. Birim testi
  tests/unit/panel-tercihleri.test.ts.

  Değişmez: tercih yalnızca GÖRÜNÜM. Menüde gizlenen modül hâlâ açılır
  (adresle, Ctrl+K'dan, bağlantıdan); paket ve rol izinleri sunucuda ve
  RLS'te ayrıca uygulanıyor. Bu yüzden kişi-başı modül gizleme
  (panel-context → hiddenModuleKeys) ile KARIŞTIRILMAZ: o bir erişim
  kuralı (assertModuleAccess onu okur), bu bir menü tercihi. Bir modülü
  menüden gizleyen kişi o modülün sayfasında "erişiminiz yok" görmemeli.

  Kayıtta olup artık izni olmayan anahtar (modül kapandı, kart yetkisi
  gitti) sessizce düşer; kişi yeniden izin alınca varsayılanla döner.
*/
import { TEMA_TERCIHLERI, type TemaTercihi } from "./konsol-giris/tema";

export const YOGUNLUKLAR = [
  { kod: "rahat", ad: "Rahat" },
  { kod: "standart", ad: "Standart" },
  { kod: "siki", ad: "Sıkı" },
] as const;
export type Yogunluk = (typeof YOGUNLUKLAR)[number]["kod"];

/*
  Vurgu renkleri sabit bir paletten: serbest renk seçimi okunmaz bir
  vurgu (beyaz zeminde açık sarı) üretebiliyordu; tenantTheme çok açık
  rengi koyultsa da paletin her rengi iki temada da AA kontrastı veriyor.
  "kurum": kurumun marka rengi (seçilmemişse panelin kendi vurgusu).
*/
export const VURGU_RENKLERI = [
  { kod: "kurum", ad: "Kurum rengi", hex: null },
  { kod: "lacivert", ad: "Lacivert", hex: "#1f3a6d" },
  { kod: "zumrut", ad: "Zümrüt", hex: "#1f6f5c" },
  { kod: "mor", ad: "Mor", hex: "#5b3f9e" },
  { kod: "bordo", ad: "Bordo", hex: "#8f2741" },
  { kod: "bakir", ad: "Bakır", hex: "#a2531f" },
  { kod: "grafit", ad: "Grafit", hex: "#3d4757" },
] as const;
export type VurguKodu = (typeof VURGU_RENKLERI)[number]["kod"];

/* Ana ekran kartları; hangisinin kişiye görüneceğini yine sayfanın kendi yetki kuralı söyler. */
export const ANA_KARTLAR = [
  { kod: "sayilar", ad: "Özet sayılar" },
  { kod: "oncelikler", ad: "Öncelikler" },
  { kod: "teslimler", ad: "Yaklaşan teslimler" },
  { kod: "talep_hareketi", ad: "Talep hareketi" },
  { kod: "etkinlikler", ad: "Son etkinlikler" },
] as const;
export type AnaKartKodu = (typeof ANA_KARTLAR)[number]["kod"];

/* Menüde gizlenemeyen girişler: Ana ekran ve Ayarlar (tercihi geri almanın yolu Ayarlar'da). */
export const SABIT_MENU = ["home", "settings"] as const;

export type PanelTercihleri = {
  /** Kayıtlı değilse undefined: cihazın kendi seçimi (localStorage) korunur. */
  tema?: TemaTercihi;
  vurgu: VurguKodu;
  yogunluk: Yogunluk;
  /** Panel açılışında gidilecek adres; izinli başlangıçlardan biri. */
  baslangic: string;
  /** Kişinin modül sırası (uygulama anahtarları). Boş: varsayılan sıra. */
  menuSirasi: string[];
  menuGizli: string[];
  anaKartlarGizli: AnaKartKodu[];
  /** Yeni posta geldiğinde üst çubukta açılan uyarı. */
  postaUyarisi: boolean;
};

export const VARSAYILAN_TERCIHLER: PanelTercihleri = {
  vurgu: "kurum",
  yogunluk: "standart",
  baslangic: "/panel",
  menuSirasi: [],
  menuGizli: [],
  anaKartlarGizli: [],
  postaUyarisi: true,
};

/** Kişinin izinli kümeleri; verilmezse yalnızca biçim doğrulanır. */
export type TercihBaglami = {
  uygulamalar?: readonly string[];
  baslangiclar?: readonly string[];
  kartlar?: readonly string[];
};

const dizgeListesi = (ham: unknown, izinli?: readonly string[], sinir = 30): string[] => {
  if (!Array.isArray(ham)) return [];
  const gorulen = new Set<string>();
  for (const x of ham) {
    if (typeof x !== "string" || !/^[a-z_]{2,40}$/.test(x) || gorulen.has(x)) continue;
    if (izinli && !izinli.includes(x)) continue;
    gorulen.add(x);
    if (gorulen.size >= sinir) break;
  }
  return [...gorulen];
};

/** Panel içi bir adres mi: "/panel" ya da "/panel/…"; dış adres, "//" ve şema yok. */
export const panelAdresiMi = (adres: unknown): adres is string =>
  typeof adres === "string" && adres.length <= 200 && /^\/panel(?:[/?][^\s\\]*)?$/.test(adres) && !adres.startsWith("//") && !adres.includes("..");

export function tercihleriCoz(ham: unknown, baglam: TercihBaglami = {}): PanelTercihleri {
  const n = (ham && typeof ham === "object" && !Array.isArray(ham) ? ham : {}) as Record<string, unknown>;
  const tema = (TEMA_TERCIHLERI as readonly string[]).includes(n.tema as string) ? (n.tema as TemaTercihi) : undefined;
  const vurgu = VURGU_RENKLERI.some((v) => v.kod === n.vurgu) ? (n.vurgu as VurguKodu) : VARSAYILAN_TERCIHLER.vurgu;
  const yogunluk = YOGUNLUKLAR.some((y) => y.kod === n.yogunluk) ? (n.yogunluk as Yogunluk) : VARSAYILAN_TERCIHLER.yogunluk;
  let baslangic = panelAdresiMi(n.baslangic) ? n.baslangic : VARSAYILAN_TERCIHLER.baslangic;
  if (baglam.baslangiclar && !baglam.baslangiclar.includes(baslangic)) baslangic = VARSAYILAN_TERCIHLER.baslangic;
  const menuSirasi = dizgeListesi(n.menuSirasi, baglam.uygulamalar);
  const menuGizli = dizgeListesi(n.menuGizli, baglam.uygulamalar).filter((k) => !(SABIT_MENU as readonly string[]).includes(k));
  const kartKumesi = baglam.kartlar ?? ANA_KARTLAR.map((k) => k.kod);
  const anaKartlarGizli = dizgeListesi(n.anaKartlarGizli, kartKumesi) as AnaKartKodu[];
  const postaUyarisi = typeof n.postaUyarisi === "boolean" ? n.postaUyarisi : VARSAYILAN_TERCIHLER.postaUyarisi;
  return { ...(tema ? { tema } : {}), vurgu, yogunluk, baslangic, menuSirasi, menuGizli, anaKartlarGizli, postaUyarisi };
}

/** Kaydedilecek nesne: varsayılandan farkı olmasa da tam yazılır (okuma her alanı yeniden doğrular). */
export function kayitNesnesi(t: PanelTercihleri): Record<string, unknown> {
  return { ...(t.tema ? { tema: t.tema } : {}), vurgu: t.vurgu, yogunluk: t.yogunluk, baslangic: t.baslangic, menuSirasi: t.menuSirasi, menuGizli: t.menuGizli, anaKartlarGizli: t.anaKartlarGizli, postaUyarisi: t.postaUyarisi };
}

export const vurguHex = (kod: VurguKodu): string | null => VURGU_RENKLERI.find((v) => v.kod === kod)?.hex ?? null;

/*
  Menü sırası: önce kişinin sırasındaki anahtarlar (izinli olanlar), sonra
  sırada olmayan izinli girişler VARSAYILAN sıralarıyla. Ana ekran her
  zaman başta (gezinmenin kökü), Ayarlar her zaman sonda.
*/
export function menuSirala(varsayilan: readonly string[], kisisel: readonly string[]): string[] {
  const kume = new Set(varsayilan);
  const orta = [...kisisel.filter((k) => kume.has(k)), ...varsayilan.filter((k) => !kisisel.includes(k))]
    .filter((k) => k !== "home" && k !== "settings");
  return [...(kume.has("home") ? ["home"] : []), ...orta, ...(kume.has("settings") ? ["settings"] : [])];
}

/** Menüde görünecekler, kişinin sırasıyla. Gizlenenler listeden yalnızca MENÜDE düşer. */
export function menuyuDuzenle<T extends { key: string }>(uygulamalar: readonly T[], t: Pick<PanelTercihleri, "menuSirasi" | "menuGizli">, varsayilanSira?: readonly string[]): T[] {
  const anahtarlar = uygulamalar.map((u) => u.key);
  const taban = varsayilanSira ? [...varsayilanSira.filter((k) => anahtarlar.includes(k)), ...anahtarlar.filter((k) => !varsayilanSira.includes(k))] : anahtarlar;
  const sira = menuSirala(taban, t.menuSirasi);
  const gizli = new Set(t.menuGizli.filter((k) => !(SABIT_MENU as readonly string[]).includes(k)));
  const harita = new Map(uygulamalar.map((u) => [u.key, u]));
  return sira.filter((k) => !gizli.has(k)).map((k) => harita.get(k)!).filter(Boolean);
}
