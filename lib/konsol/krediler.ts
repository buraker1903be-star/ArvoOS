/*
  ARVOLAB KREDİ SATIRLARI (30.11.2026).

  Üç kaynağı tek satırda birleştirme kuralı: ArvoLab lisansı
  (organization_product_licenses), kurumun adı ve paketi
  (organizations.plan_code) ve satılan ek krediler (ai_credit_orders).
  CANLI bakiye burada yok — o ArvoLab'ın kendi projesinden, satır
  başına okunuyor (lib/arvolab.ts · arvolabKrediDurumu).

  Saf modül; testi tests/unit/konsol-krediler.test.ts.

  YÜKLENEN ve BEKLEYEN kredi AYRI toplanıyor. İkisini tek "satın
  alınan" sayısında toplamak, ödemesi alınıp ArvoLab'a geçmemiş
  krediyi müşterinin elinde varmış gibi gösterirdi — kredi yüklemesi
  köprü üzerinden ve arıza anında geride kalabiliyor
  (lib/ai-kredi-yukleme.ts · bekleyenKrediler aynı boşluğu kapatıyor).
*/

export type KrediSatiri = {
  kurumId: string;
  ad: string;
  /** ArvoOS paketi (plan_code); aylık hak buna bağlı. */
  paket: string | null;
  /** Paketin aylık kredi hakkı; paket tanınmıyorsa null. */
  paketHakki: number | null;
  durum: string | null;
  /** ArvoLab'a yüklenmiş ek kredi toplamı. */
  yuklenenKredi: number;
  /** Ödemesi alınmış ama yüklenmemiş kredi toplamı. */
  bekleyenKredi: number;
  /** En son yükleme anı; hiç yükleme yoksa null. */
  sonYukleme: string | null;
};

export function krediSatirlari(kaynak: {
  lisanslar: { kurumId: string; durum: string | null }[];
  kurumlar: { id: string; ad: string; paket: string | null }[];
  siparisler: { kurumId: string | null; kredi: number; yuklendi: string | null; olusturuldu?: string | null }[];
  paketHakki: (paket: string | null) => number | null;
}): KrediSatiri[] {
  const kurum = new Map(kaynak.kurumlar.map((k) => [k.id, k]));
  /*
    Aynı kuruma iki ArvoLab lisans satırı olmamalı ama olursa TEK satır
    yazılıyor: liste müşteri listesi, lisans listesi değil. İkinci satır
    kredi toplamını da ikiye katlardı.
  */
  const lisans = new Map<string, string | null>();
  for (const l of kaynak.lisanslar) {
    if (!lisans.has(l.kurumId)) lisans.set(l.kurumId, l.durum);
  }

  const toplam = new Map<string, { yuklenen: number; bekleyen: number; sonYukleme: string | null }>();
  for (const s of kaynak.siparisler) {
    if (!s.kurumId) continue;
    const kredi = Number.isFinite(s.kredi) ? Math.max(0, Math.round(s.kredi)) : 0;
    const birikim = toplam.get(s.kurumId) ?? { yuklenen: 0, bekleyen: 0, sonYukleme: null };
    if (s.yuklendi) {
      birikim.yuklenen += kredi;
      if (!birikim.sonYukleme || Date.parse(s.yuklendi) > Date.parse(birikim.sonYukleme)) birikim.sonYukleme = s.yuklendi;
    } else {
      birikim.bekleyen += kredi;
    }
    toplam.set(s.kurumId, birikim);
  }

  const satirlar: KrediSatiri[] = [];
  for (const [kurumId, durum] of lisans) {
    const k = kurum.get(kurumId);
    /* Haritada olmayan kurum (Arvo'nun kendi kurumu ya da silinmiş
       kayıt) atlanıyor: adsız bir satır yazmak listeye kendi
       kurumlarımızı geri sokmanın sessiz yolu olurdu. */
    if (!k) continue;
    const birikim = toplam.get(kurumId);
    satirlar.push({
      kurumId,
      ad: k.ad,
      paket: k.paket,
      paketHakki: kaynak.paketHakki(k.paket),
      durum,
      yuklenenKredi: birikim?.yuklenen ?? 0,
      bekleyenKredi: birikim?.bekleyen ?? 0,
      sonYukleme: birikim?.sonYukleme ?? null,
    });
  }
  /*
    SIRALAMA: yüklenmeyen krediye sahip müşteri önce (iş bekliyor),
    sonra ada göre. "En çok satın alan önce" bir iş sırası değil.
  */
  return satirlar.sort((a, b) =>
    (b.bekleyenKredi ? 1 : 0) - (a.bekleyenKredi ? 1 : 0) || a.ad.localeCompare(b.ad, "tr"));
}
