/*
  UYGULAMALAR PENCERESİ (13.12.2026, müşteri paneli): modül listesi,
  seçili modülün sayfaları, arama ve Arvo ürünleri sekmesi.

  Sayfalar Ctrl+K ile AYNI kaynaktan (os-apps.ts · osSayfalari): iki
  arama ayrı listeden beslenseydi biri bir sayfayı bulup öteki
  bulamazdı. Yetki burada hesaplanmıyor; `uygulamalar` dizisi
  osUygulamalari'nden yetkiye göre süzülmüş geliyor, bölümleri de
  os-bolumler.ts'te yetkiyle süzülmüş. Listede olmayan bir sayfa
  aramada da çıkmaz.

  Saf modül (Next/React/Supabase yok): birim testi
  tests/unit/uygulama-penceresi.test.ts.
*/
import { aramaAnahtari, osSayfalari, type OsUygulama } from "./os-apps";
import { PRODUCTS } from "../../../lib/products";
import { ARC_APP, PRODUCT_APPS } from "../../../lib/site/routes";

/** Penceredeki modüller: profil menüsündekiler (Ayarlar) hariç. */
export function pencereModulleri(uygulamalar: OsUygulama[]): OsUygulama[] {
  return uygulamalar.filter((u) => !u.profilMenusunde);
}

export type PencereSayfasi = { label: string; href: string };

/*
  Bir modülün sağ sütunda listelenen sayfaları. Bölümü olan modülde
  bölümler; Ana ekranın kendisi bir bölüm olmadığı için listenin
  başına eklenir (Bildirimler ve Kullanım kılavuzu osSayfalari'nde
  Ana ekranın altında). Hiç sayfası olmayan bir modül kendi adresini
  gösterir: sağ sütun boş kalsaydı modüle buradan girilemezdi.
*/
export function modulSayfalari(uygulamalar: OsUygulama[], key: string): PencereSayfasi[] {
  const modul = uygulamalar.find((u) => u.key === key);
  if (!modul || modul.profilMenusunde) return [];
  const sayfalar = osSayfalari(uygulamalar)
    .filter((s) => s.uygulama === key)
    .map((s) => ({ label: s.bolum ?? s.label, href: s.href }));
  const kendisi = { label: modul.label, href: modul.href };
  if (key === "home") return [kendisi, ...sayfalar];
  return sayfalar.length ? sayfalar : [kendisi];
}

/*
  Açık sayfa hangisi. Bölümü olan modülün kararı çağıranın
  (etkinBolum: sekme ve sorgu değişkenine de bakıyor); burada yalnızca
  yolu birebir tutan sayfa aranıyor, sorgu değişkeni yok sayılarak.
*/
export function yoldanSayfa(sayfalar: PencereSayfasi[], yol: string): PencereSayfasi | null {
  const temiz = (href: string) => href.split(/[?#]/)[0]!.replace(/\/$/, "") || "/";
  const hedef = temiz(yol);
  return sayfalar.find((s) => temiz(s.href) === hedef) ?? null;
}

export type AramaSonucu = {
  id: string;
  tur: "modul" | "sayfa";
  label: string;
  /** Sayfanın üst modülü; modül sonucunda yok. */
  ust?: string;
  href: string;
  uygulama: string;
};

/*
  MODÜL VE SAYFA ADI BİRLİKTE. Yazılan her kelime "sayfa adı + üst
  modül adı" içinde aranır: "teklif" Teklifler'i, "crm teklif" de
  yalnızca CRM'in tekliflerini bulur. Türkçe harf ve aksan duyarsız
  (aramaAnahtari: İ/ı, ş/s…). Sıra: önce modüller, sonra adı aranan
  kelimeyle BAŞLAYAN sayfalar, sonra ötekiler; eşitlikte liste sırası.
*/
export function pencereAra(uygulamalar: OsUygulama[], sorgu: string): AramaSonucu[] {
  const kelimeler = aramaAnahtari(sorgu.trim()).split(/\s+/).filter(Boolean);
  if (!kelimeler.length) return [];
  const moduller = pencereModulleri(uygulamalar);
  const ad = new Map(moduller.map((u) => [u.key, u.label]));
  const tutar = (metin: string) => { const a = aramaAnahtari(metin); return kelimeler.every((k) => a.includes(k)); };

  const modulSonuclari: AramaSonucu[] = moduller
    .filter((u) => tutar(u.label))
    .map((u) => ({ id: `modul:${u.key}`, tur: "modul", label: u.label, href: u.href, uygulama: u.key }));
  const gorulen = new Set(modulSonuclari.map((m) => `${m.label}|${m.href}`));
  const sayfaSonuclari: AramaSonucu[] = moduller
    .flatMap((u) => modulSayfalari(uygulamalar, u.key).map((s) => ({ s, u })))
    /* WhatsApp gibi tek sayfalı modülde sayfa = modül; iki kez yazılmaz. */
    .filter(({ s, u }) => !(s.label === u.label && s.href === u.href) && !gorulen.has(`${s.label}|${s.href}`))
    .filter(({ s, u }) => tutar(`${s.label} ${u.label}`))
    .map(({ s, u }) => ({ id: `sayfa:${u.key}:${s.href}`, tur: "sayfa" as const, label: s.label, ust: ad.get(u.key), href: s.href, uygulama: u.key }));
  const ilk = kelimeler[0]!;
  const baslar = (r: AramaSonucu) => (aramaAnahtari(r.label).startsWith(ilk) ? 0 : 1);
  const sirali = sayfaSonuclari.map((r, i) => ({ r, i })).sort((a, b) => baslar(a.r) - baslar(b.r) || a.i - b.i).map(({ r }) => r);
  return [...modulSonuclari, ...sirali];
}

export type ArvoUrunDurumu = "burada" | "ac" | "abonelik" | "erisim-yok";

export type ArvoUrunu = {
  kod: string;
  ad: string;
  aciklama: string;
  durum: ArvoUrunDurumu;
  /** "ac" ve "abonelik"te dolu; "burada" ve "erisim-yok"ta yok. */
  href?: string;
  yeniSekme: boolean;
  /** public/brand/ altında logosu olan ürün; yoksa baş harfle çizilir. */
  marka?: "arvoos" | "arvolab" | "arc" | "yonetim";
};

/** Ürün erişimi olmayan yetkili kullanıcı paket karşılaştırmasına iner. */
export const ABONELIK_ADRESI = "/panel/billing#paketler";

/*
  ARVO ÜRÜNLERİ SEKMESİ. ArvoOS, ArvoLab ve ArvoCal her zaman görünür;
  ArvoARC sitede ürün olarak yok (lib/site/routes · ARC_APP), yalnızca
  lisansı olan kuruma çıkar. Kurucu Konsolu yalnızca platform sahibine.

  Erişim = kurumun ürün lisansı (organization_product_licenses: active,
  trialing, past_due — panel kabuğunun tek çağrısı). Lisansı olmayan
  üründe abonelik yetkisi (finance.lisans.yonet) olan Abonelik ve
  Faturalama'ya yönlendirilir, olmayana yalnızca durum yazılır: ona
  açamayacağı bir ödeme sayfası göstermek çıkmaz bir yoldur.

  Adresler tek kaynaktan: ArvoLab tek kullanımlık oturum bağlantısıyla
  (/panel/uygulama/arvolab), ArvoCal PRODUCT_APPS.randevu, ArvoARC
  ARC_APP. Eskiden ArvoCal'ın adresi layout'ta elle yazılıydı.
*/
export function arvoUrunleri({ acikUrunler, abonelikYetkisi, konsolAdresi }: {
  acikUrunler: ReadonlySet<string>;
  abonelikYetkisi: boolean;
  /** Yalnızca platform sahibine verilir (isPlatformOwner). */
  konsolAdresi?: string;
}): ArvoUrunu[] {
  const aciklama = (kod: string) => PRODUCTS.find((p) => p.code === kod)?.description ?? "";
  const kapali = (kod: string, ad: string, marka?: ArvoUrunu["marka"]): ArvoUrunu => abonelikYetkisi
    ? { kod, ad, aciklama: aciklama(kod), durum: "abonelik", href: ABONELIK_ADRESI, yeniSekme: false, ...(marka ? { marka } : {}) }
    : { kod, ad, aciklama: aciklama(kod), durum: "erisim-yok", yeniSekme: false, ...(marka ? { marka } : {}) };
  const urun = (kod: string, ad: string, href: string, marka?: ArvoUrunu["marka"]): ArvoUrunu => acikUrunler.has(kod)
    ? { kod, ad, aciklama: aciklama(kod), durum: "ac", href, yeniSekme: true, ...(marka ? { marka } : {}) }
    : kapali(kod, ad, marka);

  const liste: ArvoUrunu[] = [
    { kod: "arvoos", ad: PRODUCT_APPS.arvoos.name, aciklama: aciklama("arvoos"), durum: "burada", yeniSekme: false, marka: "arvoos" },
    urun("arvolab", PRODUCT_APPS.arvolab.name, "/panel/uygulama/arvolab", "arvolab"),
    urun("randevu", PRODUCT_APPS.randevu.name, PRODUCT_APPS.randevu.url),
  ];
  if (acikUrunler.has("arc")) liste.push(urun("arc", ARC_APP.name, ARC_APP.url, "arc"));
  if (konsolAdresi) liste.push({ kod: "yonetim", ad: "Kurucu Konsolu", aciklama: "Platform yönetimi", durum: "ac", href: konsolAdresi, yeniSekme: true, marka: "yonetim" });
  return liste;
}
