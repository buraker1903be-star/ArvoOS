import type { KayitEylemi } from "../crm-kayit-eylemleri";

/*
  FİNANS SATIRLARININ İŞLEM MENÜSÜ (09.12.2026). Dişli ve satıra sağ tık
  AYNI menüyü açıyor (crm/kayit-menusu, CRM ve İşler ile ortak). Hangi
  işlemin kime ve hangi durumda görüneceği burada, saf işlevde: sayfa
  yalnızca adresleri ve yetki bayraklarını veriyor. Testi
  tests/unit/finans-satir-eylemleri.test.ts.

  Her işlem ekranda zaten var olan bir işlem ve AYNI koşulla:
   - Arşivle: finance.cari.yonet + açık bakiye yok (musteriArsiv aynı
     kuralı sunucuda da uyguluyor; açık bakiyede reddediyor).
   - Tahsilat kaydet: finance.cari.yonet + kalan > 0 + TRY (tahsilat
     formu yalnızca TRY kalemleri kabul ediyor, YeniTahsilatCekmecesi).
   - Maliyet/ödeme ekranları zaten finance.maliyet.yonet ister.
  Yetki üç yerde (AGENTS.md): RLS + sunucu işlemi + burada gizleme.
*/

const e = (anahtar: string, etiket: string, ek: Partial<KayitEylemi> = {}): KayitEylemi => ({ anahtar, etiket, ton: "normal", ...ek });

export type MusteriMenuGirdisi = {
  partyId: string;
  cekmece: (sekme?: "ekstre" | "kayitlar") => string;
  tahsilatAdresi: string;
  cariYonetir: boolean;
  acikBakiye: number;
  arsivde: boolean;
};
export function musteriEylemleri(g: MusteriMenuGirdisi): KayitEylemi[] {
  const l = [
    e("ac", "Müşteriyi aç", { href: g.cekmece() }),
    e("ekstre", "Cari ekstre", { href: g.cekmece("ekstre") }),
    e("kaynak", "Bağlı kayıtlar", { href: g.cekmece("kayitlar") }),
    e("musteri", "Müşteri sayfası", { href: `/panel/finance/musteri/${g.partyId}` }),
  ];
  if (g.cariYonetir && !g.arsivde && g.acikBakiye > 0) l.push(e("tahsilat", "Tahsilat kaydet", { href: g.tahsilatAdresi }));
  if (g.cariYonetir) {
    if (g.arsivde) l.push(e("geri", "Arşivden çıkar", { alanlar: { party_id: g.partyId, islem: "geri" } }));
    else if (g.acikBakiye <= 0) l.push(e("arsivle", "Arşivle", {
      ton: "tehlike", alanlar: { party_id: g.partyId, islem: "arsivle" },
      onay: { baslik: "Müşteri arşivlensin mi?", metin: "Müşteri listeden kalkar, kayıtları ve geçmişi korunur. Arşiv sekmesinden geri alınabilir." },
    }));
  }
  return l;
}

export type AlacakMenuGirdisi = {
  alacakAdresi: string | null;
  ekstreAdresi: string;
  sozlesmeId: string | null;
  tahsilatAdresi: string;
  cariYonetir: boolean;
  kalan: number;
  paraBirimi: string;
};
export function alacakEylemleri(g: AlacakMenuGirdisi): KayitEylemi[] {
  const l: KayitEylemi[] = [];
  if (g.alacakAdresi) l.push(e("ac", "Alacağı aç", { href: g.alacakAdresi }));
  l.push(e("ekstre", "Cari ekstre", { href: g.ekstreAdresi }));
  if (g.sozlesmeId) l.push(e("sozlesme", "Sözleşmeyi aç", { href: `/panel/crm/contracts/${g.sozlesmeId}` }));
  if (g.cariYonetir && g.kalan > 0 && g.paraBirimi === "TRY") l.push(e("tahsilat", "Tahsilat kaydet", { href: g.tahsilatAdresi }));
  return l;
}

export function tahsilatKaydiEylemleri(g: { ekstreAdresi: string; alacakAdresi: string | null; sozlesmeId: string | null }): KayitEylemi[] {
  const l = [e("ekstre", "Cari ekstre", { href: g.ekstreAdresi })];
  if (g.alacakAdresi) l.push(e("ac", "Alacağı aç", { href: g.alacakAdresi }));
  if (g.sozlesmeId) l.push(e("sozlesme", "Sözleşmeyi aç", { href: `/panel/crm/contracts/${g.sozlesmeId}` }));
  return l;
}

export type MaliyetMenuGirdisi = {
  cekmece: string;
  kalan: number;
  isId: string | null;
  sozlesmeId: string | null;
};
/** İş Maliyetleri ve Ödemeler aynı menü: ikisi de aynı maliyet çekmecesini açıyor (fn/maliyet-cekmecesi.tsx). */
export function maliyetEylemleri(g: MaliyetMenuGirdisi): KayitEylemi[] {
  const l = [e("ac", "Maliyeti aç", { href: g.cekmece })];
  /* Ödeme formu çekmecede; ayrı bir ödeme ekranı yok (talimat: ödeme maliyet detayıyla aynı akış). */
  if (g.kalan > 0) l.push(e("odeme", "Ödeme kaydet", { href: g.cekmece }));
  if (g.isId) l.push(e("is", "İşe git", { href: `/panel/operations/${g.isId}` }));
  else if (g.sozlesmeId) l.push(e("sozlesme", "Sözleşmeyi aç", { href: `/panel/crm/contracts/${g.sozlesmeId}` }));
  return l;
}

export type FaturaMenuGirdisi = {
  cekmece: string;
  pdfVar: boolean;
  pdfAdresi: string;
  kaynak: { ad: string; href: string } | null;
  ekstreAdresi: string | null;
};
export function faturaEylemleri(g: FaturaMenuGirdisi): KayitEylemi[] {
  const l = [e("ac", "Faturayı aç", { href: g.cekmece })];
  if (g.pdfVar) l.push(e("pdf", "PDF’i aç", { href: g.pdfAdresi, yeniSekme: true }));
  if (g.kaynak) l.push(e("kaynak", "Bağlı kaynağa git", { href: g.kaynak.href }));
  if (g.ekstreAdresi) l.push(e("ekstre", "Cari ekstre", { href: g.ekstreAdresi }));
  return l;
}

/*
  RAPOR DÖKÜMÜ SATIRLARI (09.12.2026, raporlar/rapor-dokumu.tsx). Rapor
  salt okunur: menüde yalnızca kayda GİDEN adresler var, yazan işlem yok.
  Yazan bir işlem (tahsilat, arşiv) kendi ekranında, kendi yetki
  denetimiyle yapılır; rapor penceresi ikinci bir giriş açmaz.
*/
export type RaporSatiriGirdisi = {
  /** Satırın kaydı: menünün ilk maddesi ve satıra tıklamanın gittiği yer. */
  ac: { etiket: string; href: string };
  /** Cari kaydı varsa müşterinin Finans çekmecesi ve ekstresi. */
  cariId?: string | null;
  sozlesmeId?: string | null;
  isId?: string | null;
};
export function raporSatiriEylemleri(g: RaporSatiriGirdisi): KayitEylemi[] {
  const l = [e("ac", g.ac.etiket, { href: g.ac.href })];
  const gorulen = new Set([g.ac.href]);
  const ekle = (x: KayitEylemi) => { if (x.href && !gorulen.has(x.href)) { gorulen.add(x.href); l.push(x); } };
  if (g.cariId) {
    ekle(e("musteri", "Müşteriyi aç", { href: `/panel/finance?musteri=${g.cariId}` }));
    ekle(e("ekstre", "Cari ekstre", { href: `/panel/finance?musteri=${g.cariId}&sekme=ekstre` }));
  }
  if (g.sozlesmeId) ekle(e("sozlesme", "Sözleşmeyi aç", { href: `/panel/crm/contracts/${g.sozlesmeId}` }));
  if (g.isId) ekle(e("is", "İşi aç", { href: `/panel/operations/${g.isId}` }));
  return l;
}
