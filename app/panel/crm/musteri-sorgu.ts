/*
  MÜŞTERİ SORGULA (Talepler çekmecesi, 02.12.2026) — SAF KARARLAR.

  Sunucu işlemi (musteri-sorgu-actions.ts) Talepler, Teklifler ve
  Sözleşmeler'in liste görünümlerini KULLANICININ KENDİ OTURUMUYLA okuyor
  (security_invoker, RLS): sonuçlar ve kayıt sayıları kullanıcının
  erişebildiği kayıtlardan çıkıyor; kısıtlı satışçı yalnızca kendine
  atanmış kayıtları görüyor ve sayıyor. Buradaki iki karar React'e de
  Supabase'e de dokunmuyor, birim testi aynı kodu sınar
  (tests/unit/musteri-sorgu.test.ts):

  1) Sorgu türü: e-posta ("@" içeriyor), telefon (harf yok, en az 3
     rakam) ya da ad. Liste aramalarının kuralıyla aynı (lib/liste-arama).
  2) Gruplama: üç görünümden gelen satırlar müşteriye toplanıyor. Anahtar
     telefon (en az 7 rakam), yoksa e-posta, yoksa ad. Telefonsuz satır,
     adı ya da e-postası TEK bir telefona bağlanıyorsa o müşteriye katılır
     (crm_customer_units'in kuralı); eski müşteri sorgulamasıyla aynı.
*/
import { aramaDeseni, telefonAnahtari } from "@/lib/liste-arama";
import { nameKey, phoneKey } from "./customer-history-keys";

export type MusteriSorguTuru =
  | { tur: "eposta"; desen: string }
  | { tur: "telefon"; rakam: string; desen: string }
  | { tur: "ad"; desen: string }
  | { tur: "kisa"; ipucu: "telefon" | "metin" };

export function sorguTuru(ham: string): MusteriSorguTuru | null {
  const metin = (ham ?? "").trim().slice(0, 120);
  if (!metin) return null;
  if (metin.includes("@")) {
    const desen = aramaDeseni(metin);
    return desen && desen.replace("@", "").length >= 2 ? { tur: "eposta", desen } : { tur: "kisa", ipucu: "metin" };
  }
  if (!/\p{L}/u.test(metin)) {
    const rakam = telefonAnahtari(metin);
    return rakam ? { tur: "telefon", rakam, desen: rakam } : { tur: "kisa", ipucu: "telefon" };
  }
  const desen = aramaDeseni(metin);
  return desen ? { tur: "ad", desen } : { tur: "kisa", ipucu: "metin" };
}

export type KayitTuru = "talep" | "teklif" | "sozlesme";

export type SorguSatiri = {
  tur: KayitTuru;
  id: string;
  ad: string | null;
  telefon: string | null;
  eposta: string | null;
  tarih: string | null;
  /** Talep ayrıntısındaki künye (üniversite, bölüm, düzey, dil); yalnızca ön doldurma için. */
  kunye?: Record<string, unknown> | null;
};

export type SorguMusterisi = {
  anahtar: string;
  ad: string;
  telefon: string | null;
  eposta: string | null;
  sayilar: Record<KayitTuru, number>;
  sonTarih: string | null;
  kunye: Partial<Record<(typeof KUNYE_ALANLARI)[number], string>>;
};

/** Ön doldurulan künye alanları: formdaki adlarla aynı (request-entry-form.tsx). */
export const KUNYE_ALANLARI = ["university", "department", "academic_level", "language"] as const;

const epostaAnahtari = (deger: string | null) => (deger ?? "").trim().toLocaleLowerCase("tr-TR");

/** Satırın müşteri anahtarı; kural bütün satır kümesine bakıyor (ad/e-posta → tek telefon). */
export function anahtarlayici(satirlar: SorguSatiri[]): (s: SorguSatiri) => string | null {
  // Ad ve e-posta, tek bir telefona bağlanıyorsa o telefonun müşterisi.
  const adTelefon = new Map<string, Set<string>>();
  const epostaTelefon = new Map<string, Set<string>>();
  for (const s of satirlar) {
    const pk = phoneKey(s.telefon);
    if (pk.length < 7) continue;
    const nk = nameKey(s.ad);
    const ek = epostaAnahtari(s.eposta);
    if (nk) (adTelefon.get(nk) ?? adTelefon.set(nk, new Set()).get(nk)!).add(pk);
    if (ek) (epostaTelefon.get(ek) ?? epostaTelefon.set(ek, new Set()).get(ek)!).add(pk);
  }
  const tek = (kume?: Set<string>) => (kume?.size === 1 ? [...kume][0] : null);
  return (s: SorguSatiri) => {
    const pk = phoneKey(s.telefon);
    if (pk.length >= 7) return `p:${pk}`;
    const ek = epostaAnahtari(s.eposta);
    const epTel = ek ? tek(epostaTelefon.get(ek)) : null;
    if (epTel) return `p:${epTel}`;
    const nk = nameKey(s.ad);
    const adTel = nk ? tek(adTelefon.get(nk)) : null;
    if (adTel) return `p:${adTel}`;
    if (ek) return `e:${ek}`;
    return nk ? `n:${nk}` : null;
  };
}

export function musteriGrupla(satirlar: SorguSatiri[], sinir = 8): SorguMusterisi[] {
  const anahtarOf = anahtarlayici(satirlar);
  const gruplar = new Map<string, { satirlar: SorguSatiri[] }>();
  for (const s of satirlar) {
    const anahtar = anahtarOf(s);
    if (!anahtar) continue;
    (gruplar.get(anahtar) ?? gruplar.set(anahtar, { satirlar: [] }).get(anahtar)!).satirlar.push(s);
  }

  const zaman = (t: string | null) => (t ? Date.parse(t) || 0 : 0);
  return [...gruplar.entries()]
    .map(([anahtar, { satirlar: liste }]) => {
      const sirali = [...liste].sort((a, b) => zaman(b.tarih) - zaman(a.tarih));
      const ilk = <K extends "ad" | "telefon" | "eposta">(alan: K) => sirali.find((s) => (s[alan] ?? "").trim())?.[alan] ?? null;
      const kunye: SorguMusterisi["kunye"] = {};
      for (const alan of KUNYE_ALANLARI) {
        const deger = sirali.map((s) => s.kunye?.[alan]).find((v) => typeof v === "string" && v.trim());
        if (typeof deger === "string") kunye[alan] = deger.trim();
      }
      const sayilar: Record<KayitTuru, number> = { talep: 0, teklif: 0, sozlesme: 0 };
      for (const s of liste) sayilar[s.tur] += 1;
      return { anahtar, ad: (ilk("ad") ?? "").trim() || "İsimsiz müşteri", telefon: ilk("telefon"), eposta: ilk("eposta"), sayilar, sonTarih: sirali[0]?.tarih ?? null, kunye };
    })
    .sort((a, b) => {
      const toplam = (m: SorguMusterisi) => m.sayilar.talep + m.sayilar.teklif + m.sayilar.sozlesme;
      return toplam(b) - toplam(a) || zaman(b.sonTarih) - zaman(a.sonTarih);
    })
    .slice(0, sinir);
}

/*
  Kayıt kartının açtığı liste araması: telefonu varsa rakamları, yoksa
  e-postası, yoksa adı. Liste aynı görünümü aynı süzgeçle (ad, e-posta,
  telefon rakamları) aradığı için kartın sayısı listede görünen kayıtla
  aynı; yalnızca adla kurulan müşteride benzer adlar da listede çıkabilir.
*/
export function listeAramaDegeri(m: Pick<SorguMusterisi, "telefon" | "eposta" | "ad">): string {
  const rakam = telefonAnahtari(m.telefon ?? "");
  if (rakam && rakam.length >= 7) return rakam;
  if (m.eposta?.trim()) return m.eposta.trim();
  return m.ad;
}

/** "H. Öztürk" → "HÖ" */
export function basHarfler(ad: string): string {
  return (
    ad
      .trim()
      .split(/[\s.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => Array.from(p)[0])
      .join("")
      .toLocaleUpperCase("tr-TR") || "?"
  );
}

/*
  İKİNCİ ADIM: MÜŞTERİNİN BÜTÜN KAYITLARI (02.12.2026). İlk arama yalnızca
  aranan alana uyan satırları buluyor: e-postayla aranan müşterinin
  e-postasız eski talebi ilk adımda yok, sayı aramanın türüne göre
  değişiyordu (ölçüldü: H. Öztürk telefonla 2 talep + 1 teklif, e-postayla
  1 talep). Eşleşen müşterilerin telefonu, e-postası ya da adı üzerinden
  ikinci bir okuma yapılıyor (yine kullanıcının oturumu, RLS) ve sayılar
  ondan çıkıyor. Koşullar PostgREST `or` parçaları; değerler
  aramaDeseni'nden geçiyor (virgül ve parantez yok).
*/
export function genisletmeKosullari(musteriler: Pick<SorguMusterisi, "telefon" | "eposta" | "ad">[]): string[] {
  const kosullar = new Set<string>();
  for (const m of musteriler) {
    const rakam = telefonAnahtari(m.telefon ?? "");
    if (rakam && rakam.length >= 7) kosullar.add(`telefon_rakamlari.ilike.*${rakam}*`);
    const eposta = aramaDeseni(m.eposta ?? "");
    if (eposta && eposta.includes("@")) kosullar.add(`contact_email.ilike.${eposta}`);
    const ad = aramaDeseni(m.ad);
    if (ad && !rakam) kosullar.add(`customer_name.ilike.${ad}`);
  }
  return [...kosullar];
}

/*
  İkinci adımın satırları ilk adımın satırlarıyla birleşip yeniden
  gruplanıyor; yalnızca İLK adımda bulunan bir satırı içeren gruplar
  tutuluyor (telefonu aynı ama aranmayan başka biri listeye girmesin), ilk
  adımdaki sırayla.
*/
export function eslesenGruplar(ilk: SorguMusterisi[], ilkSatirlar: SorguSatiri[], ekSatirlar: SorguSatiri[]): SorguMusterisi[] {
  const tekil = new Map<string, SorguSatiri>();
  for (const s of [...ilkSatirlar, ...ekSatirlar]) tekil.set(`${s.tur}:${s.id}`, s);
  const birlesik = [...tekil.values()];
  const yeniAnahtar = anahtarlayici(birlesik);
  const eskiAnahtar = anahtarlayici(ilkSatirlar);
  const gruplar = new Map(musteriGrupla(birlesik, Number.MAX_SAFE_INTEGER).map((g) => [g.anahtar, g]));
  const sonuc: SorguMusterisi[] = [];
  for (const m of ilk) {
    const satir = ilkSatirlar.find((s) => eskiAnahtar(s) === m.anahtar);
    const anahtar = satir ? yeniAnahtar(satir) : null;
    const g = (anahtar && gruplar.get(anahtar)) || m;
    if (!sonuc.some((x) => x.anahtar === g.anahtar)) sonuc.push(g);
  }
  return sonuc;
}
