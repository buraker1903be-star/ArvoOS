/*
  ÇEVRİMİÇİ MÜŞTERİLER — PORTAL OTURUMLARINDAN (16.12.2026).

  Üst çubuktaki "Müşteri · N" sayacı ve Çevrimiçi menüsünün Müşteriler
  sekmesi bu hesaptan. Kayıt crm_portal_oturumlari'nda, portalın her
  sekmesine bir satır (migration 20261216184731).

  AÇIK OTURUM: bitmemiş (Yeni sorgu yazılmamış) VE son 90 sn'de sinyal
  vermiş. Portal sekmesi açık olduğu sürece 20 sn'de bir sinyal yolluyor
  — arka plandaki sekme de: "iki sekmede açık" müşterinin ikinci sekmesi
  çoğu zaman arkadadır. Tarayıcı arka plan sekmesinin zamanlayıcısını
  dakikada bire indiriyor; eşik bu yüzden crm_contract_portal_visits'in
  70 sn'si değil 90 sn (o gösterge yalnız ÖNDEKİ sekmeyi sayar: "şu an
  ekranda"). Sekme kapanınca ya da bağlantı kopunca ayrıca bir şey
  yazılmıyor, 90 sn sonra kendiliğinden açık sayılmıyor (zaman aşımı).

  BİR MÜŞTERİ BİR KEZ: aynı müşteri iki sekmede, iki cihazda ya da iki
  ayrı dosyasında (iki sözleşme) aynı anda açıksa sayı 1. Müşteri
  kimliği talep kaydındaki telefon (son 10 hane), yoksa e-posta, yoksa
  ad — CRM'de ayrı bir müşteri tablosu yok, aynı kişi her talepte
  yeniden yazılıyor.

  Saf modül; testi tests/unit/portal-cevrimici.test.ts.
*/
export const PORTAL_CEVRIMICI_ESIGI_MS = 90_000;

export type PortalOturumSatiri = { id: string; contract_id: string; last_seen_at: string; ended_at: string | null };
export type PortalDosyasi = { id: string; no: string | null; baslik: string | null; musteri: string | null; telefon: string | null; eposta: string | null };
export type CevrimiciMusteri = {
  anahtar: string;
  ad: string;
  dosyalar: { id: string; no: string | null; baslik: string | null; sekme: number }[];
  /** ISO; müşterinin bütün açık sekmelerindeki en son sinyal. */
  sonGorulme: string;
  sekmeSayisi: number;
};

export function acikMi(o: Pick<PortalOturumSatiri, "last_seen_at" | "ended_at">, simdi: number): boolean {
  if (o.ended_at) return false;
  const an = Date.parse(o.last_seen_at);
  return Number.isFinite(an) && simdi - an <= PORTAL_CEVRIMICI_ESIGI_MS && an - simdi <= 5_000;
}

export function musteriAnahtari(d: Pick<PortalDosyasi, "telefon" | "eposta" | "musteri" | "id">): string {
  const rakam = (d.telefon ?? "").replace(/\D/g, "");
  if (rakam.length >= 10) return `tel:${rakam.slice(-10)}`;
  const eposta = (d.eposta ?? "").trim().toLocaleLowerCase("tr");
  if (eposta) return `eposta:${eposta}`;
  const ad = (d.musteri ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");
  return ad ? `ad:${ad}` : `dosya:${d.id}`;
}

/** Açık oturumları müşteriye göre toplar; sözleşmesi okunamayan (görülemeyen) oturum sayılmaz. */
export function cevrimiciMusteriler(oturumlar: readonly PortalOturumSatiri[], dosyalar: ReadonlyMap<string, PortalDosyasi>, simdi: number): CevrimiciMusteri[] {
  const musteriler = new Map<string, CevrimiciMusteri>();
  for (const o of oturumlar) {
    if (!acikMi(o, simdi)) continue;
    const d = dosyalar.get(o.contract_id);
    if (!d) continue;
    const anahtar = musteriAnahtari(d);
    let m = musteriler.get(anahtar);
    if (!m) {
      m = { anahtar, ad: d.musteri?.trim() || "Adı kayıtlı değil", dosyalar: [], sonGorulme: o.last_seen_at, sekmeSayisi: 0 };
      musteriler.set(anahtar, m);
    }
    m.sekmeSayisi++;
    if (Date.parse(o.last_seen_at) > Date.parse(m.sonGorulme)) m.sonGorulme = o.last_seen_at;
    const dosya = m.dosyalar.find((x) => x.id === d.id);
    if (dosya) dosya.sekme++;
    else m.dosyalar.push({ id: d.id, no: d.no, baslik: d.baslik, sekme: 1 });
  }
  return [...musteriler.values()].sort((a, b) => Date.parse(b.sonGorulme) - Date.parse(a.sonGorulme) || a.ad.localeCompare(b.ad, "tr"));
}
