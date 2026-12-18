/*
  PERSONEL OTURUMLARI (16.12.2026) · saf hesap.

  Kaynak `user_session_logs`: her satır bir TARAYICI oturumu (çerez
  `arvo_presence_session`; aynı tarayıcının sekmeleri tek satırı paylaşır,
  ikinci cihaz ya da tarayıcı ayrı satır açar). Satırı sinyal ucu
  (app/api/varlik → arvo_varlik_kaydet) açar ve dakikada bir `last_seen_at`
  yazar; "Çıkış yap" (app/panel/actions.ts → logout) `logout_at` +
  `logout_reason = 'manual'` yazar.

  Tarayıcı kapanınca ya da bağlantı kesilince HİÇBİR ŞEY yazılmaz: satır
  `logout_at` boş, `last_seen_at` eski kalır. Bu yüzden kapanış türü
  burada üç kaynaktan ayrılır ve ekranda ayrı gösterilir:
    - Çıkış yap        → kesin kapanış saati (`logout_at`);
    - çalışma alanı    → kesin (değiştirme anında yazılır), ama yalnızca
      değiştirme son sinyale yakınsa: sinyal işlevi eski satırı yeni
      girişte kapatıyor ve o giriş saatler sonra olabilir;
    - sinyal kesildi   → "Son görülme" (son sinyal) ve ondan bir sinyal
      aralığı sonrası "Tahmini kapanış". Süre son görülmeye kadar sayılır
      (görmediğimiz süreyi saymayız).

  Açık oturum süresi: aynı kişinin örtüşen oturumları (iki cihaz, iki
  tarayıcı) BİRLEŞTİRİLİP bir kez sayılır; oturumların ham toplamı ayrıca
  verilir ki fark görülebilsin. Süre seçili aralıkla ve "şimdi" ile kırpılır.

  Testi: tests/unit/personel-oturumlari.test.ts.
*/

/** Sinyal ucu dakikada bir yazar (app/panel/presence-heartbeat.tsx). */
export const SINYAL_ARALIGI_MS = 60_000;
/**
  Son sinyalden bu kadar süre geçmemişse oturum açık sayılır: bir sinyal
  aralığı + ağ gecikmesi payı. Panelin "çevrimiçi" eşiği (2 dk) ile aynı
  aileden; bir kaçan sinyal oturumu kapatmasın diye üç dakika.
*/
export const ACIK_ESIGI_MS = 3 * 60_000;

export type OturumSatiri = {
  id: string;
  user_id: string;
  login_at: string;
  last_seen_at: string;
  logout_at: string | null;
  logout_reason: string | null;
  user_agent?: string | null;
  /** Oturumun son gördüğü panel sayfası (görüntüleme bilgisi; 16.12.2026). */
  current_path?: string | null;
};

export type Kapanis =
  | { tur: "acik" }
  | { tur: "cikis"; zaman: Date }
  | { tur: "alan_degisti"; zaman: Date }
  | { tur: "kesildi"; sonGorulme: Date; tahminiKapanis: Date };

export const KAPANIS_ADI: Record<Kapanis["tur"], string> = {
  acik: "Oturum açık",
  cikis: "Çıkış yaptı",
  alan_degisti: "Çalışma alanı değişti",
  kesildi: "Bağlantı kesildi",
};

const an = (s: string) => new Date(s);

export function kapanis(s: OturumSatiri, simdi: Date): Kapanis {
  const son = an(s.last_seen_at);
  const kesildi = (): Kapanis => ({ tur: "kesildi", sonGorulme: son, tahminiKapanis: new Date(son.getTime() + SINYAL_ARALIGI_MS) });
  if (s.logout_at) {
    const z = an(s.logout_at);
    if (s.logout_reason === "manual") return { tur: "cikis", zaman: z };
    // Değiştirme son sinyale yakınsa kesin; değilse oturum çoktan kopmuştu.
    if (s.logout_reason === "workspace_switch" && z.getTime() - son.getTime() <= ACIK_ESIGI_MS) return { tur: "alan_degisti", zaman: z };
    return kesildi();
  }
  return simdi.getTime() - son.getTime() <= ACIK_ESIGI_MS ? { tur: "acik" } : kesildi();
}

/** Oturumun sayılan aralığı: giriş → kesin kapanış / şimdi (açık) / son görülme (kesildi). */
export function sayilanAralik(s: OturumSatiri, simdi: Date): { bas: Date; son: Date; kapanis: Kapanis } {
  const k = kapanis(s, simdi);
  const bas = an(s.login_at);
  const son = k.tur === "acik" ? simdi : k.tur === "kesildi" ? k.sonGorulme : k.zaman;
  return { bas, son: son < bas ? bas : son, kapanis: k };
}

/** Aralıkları [alt, ust] ile kırpar, örtüşenleri birleştirir ve toplam ms döndürür. */
export function birlesikSure(araliklar: { bas: Date; son: Date }[], alt: Date, ust: Date): number {
  const kirpik = araliklar
    .map((a) => [Math.max(a.bas.getTime(), alt.getTime()), Math.min(a.son.getTime(), ust.getTime())] as const)
    .filter(([b, s]) => s > b)
    .sort((x, y) => x[0] - y[0]);
  let toplam = 0;
  let acikBas = -1, acikSon = -1;
  for (const [b, s] of kirpik) {
    if (b > acikSon) {
      if (acikSon > acikBas) toplam += acikSon - acikBas;
      acikBas = b; acikSon = s;
    } else if (s > acikSon) acikSon = s;
  }
  if (acikSon > acikBas) toplam += acikSon - acikBas;
  return toplam;
}

export type PersonelDurumu = "acik" | "kapali" | "girmedi";
export const PERSONEL_DURUM_ADI: Record<PersonelDurumu, string> = {
  acik: "Oturum açık",
  kapali: "Oturum kapalı",
  girmedi: "Bugün giriş yapmadı",
};

export type OturumAyrintisi = {
  id: string;
  giris: Date;
  kapanis: Kapanis;
  /** Seçili aralıkta sayılan süre (kırpılmış, bu oturum tek başına). */
  sureMs: number;
  cihaz: string;
  sonSayfa: string | null;
};

export type PersonelOzeti = {
  durum: PersonelDurumu;
  sonGiris: Date | null;
  sonEtkinlik: Date | null;
  /** En son oturumun kapanışı (açıksa tur "acik"). */
  sonKapanis: Kapanis | null;
  /** Örtüşmeler bir kez sayılmış toplam. */
  acikOturumSuresiMs: number;
  /** Oturumların tek tek toplamı (örtüşme iki kez); farkı göstermek için. */
  hamToplamMs: number;
  /** Seçili aralığa düşen oturumlar, yeniden eskiye. */
  oturumlar: OturumAyrintisi[];
};

/**
  Bir kişinin oturumlarından liste satırı. `alt`/`ust` seçili aralık;
  `bugunBas` Türkiye gününün başı (durum "bugün"e göre, aralıktan bağımsız).
*/
export function personelOzeti(satirlar: readonly OturumSatiri[], aralik: { alt: Date; ust: Date }, bugunBas: Date, simdi: Date): PersonelOzeti {
  const ust = aralik.ust > simdi ? simdi : aralik.ust;
  const hepsi = satirlar.map((s) => ({ s, ...sayilanAralik(s, simdi) }));
  const aralikta = hepsi.filter((x) => x.son > aralik.alt && x.bas < ust);
  let durum: PersonelDurumu = "girmedi";
  if (hepsi.some((x) => x.kapanis.tur === "acik")) durum = "acik";
  else if (hepsi.some((x) => x.son >= bugunBas)) durum = "kapali";
  const enSon = [...hepsi].sort((x, y) => y.bas.getTime() - x.bas.getTime())[0] ?? null;
  const sonEtkinlik = hepsi.reduce<Date | null>((m, x) => {
    const e = x.kapanis.tur === "acik" ? an(x.s.last_seen_at) : x.son;
    return !m || e > m ? e : m;
  }, null);
  const tek = (x: (typeof hepsi)[number]) => birlesikSure([x], aralik.alt, ust);
  return {
    durum,
    sonGiris: enSon?.bas ?? null,
    sonEtkinlik,
    sonKapanis: enSon?.kapanis ?? null,
    acikOturumSuresiMs: birlesikSure(aralikta, aralik.alt, ust),
    hamToplamMs: aralikta.reduce((t, x) => t + tek(x), 0),
    oturumlar: aralikta
      .sort((x, y) => y.bas.getTime() - x.bas.getTime())
      .map((x) => ({ id: x.s.id, giris: x.bas, kapanis: x.kapanis, sureMs: tek(x), cihaz: cihazAdi(x.s.user_agent ?? null), sonSayfa: x.s.current_path ?? null })),
  };
}

/*
  Üst çubuktaki çevrimiçi ekip için: kişinin şu an AÇIK oturumları kaç
  cihaz/tarayıcıda ve en erkeni ne zamandan beri açık. Aynı özetten
  türetilir ki üst çubuk ile Personel Oturumları ekranı aynı kişiyi
  aynı anda "açık" saysın.
*/
export function acikOturumBilgisi(o: PersonelOzeti): { cihazSayisi: number; beri: Date | null } {
  const acik = o.oturumlar.filter((x) => x.kapanis.tur === "acik");
  const beri = acik.reduce<Date | null>((m, x) => (!m || x.giris < m ? x.giris : m), null);
  return { cihazSayisi: acik.length, beri };
}

/** "2 sa 05 dk", "12 dk", "45 sn". Saniye yalnızca bir dakikanın altında. */
export function sureYazisi(ms: number): string {
  if (ms <= 0) return "0 dk";
  const sn = Math.floor(ms / 1000);
  if (sn < 60) return `${sn} sn`;
  const dk = Math.floor(sn / 60);
  const sa = Math.floor(dk / 60);
  return sa ? `${sa} sa ${String(dk % 60).padStart(2, "0")} dk` : `${dk} dk`;
}

/** Tarayıcı kimliğinden kısa cihaz adı ("Chrome · Windows"); tanınmazsa "Bilinmeyen tarayıcı". */
export function cihazAdi(ua: string | null): string {
  if (!ua) return "Bilinmeyen tarayıcı";
  const tarayici = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const sistem = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : null;
  return [tarayici, sistem].filter(Boolean).join(" · ") || "Bilinmeyen tarayıcı";
}

export type AralikSecimi = { kod: "bugun" | "7" | "30" | "ozel"; alt: Date; ust: Date; bas: string; bit: string; ad: string };
export const ARALIKLAR = [
  { kod: "bugun", ad: "Bugün" },
  { kod: "7", ad: "Son 7 gün" },
  { kod: "30", ad: "Son 30 gün" },
  { kod: "ozel", ad: "Özel aralık" },
] as const;

const GUN = /^\d{4}-\d{2}-\d{2}$/;
const gunEkle = (gun: string, n: number) => new Date(Date.parse(`${gun}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
  Adres değişkenlerinden Türkiye günlerine göre aralık. "Son 7 gün" bugün
  dahil 7 takvim günü. Özel aralıkta iki gün de dahil; ters girilirse
  çevrilir, 366 günden uzunsa başlangıç kısaltılır, bozuksa "Bugün"e düşer.
*/
export function aralikCoz(q: { aralik?: string; bas?: string; bit?: string }, bugun: string): AralikSecimi {
  const kur = (kod: AralikSecimi["kod"], bas: string, bit: string): AralikSecimi => ({
    kod, bas, bit,
    alt: new Date(`${bas}T00:00:00+03:00`),
    ust: new Date(`${gunEkle(bit, 1)}T00:00:00+03:00`),
    ad: kod === "ozel" ? `${gunYazisi(bas)} – ${gunYazisi(bit)}` : ARALIKLAR.find((a) => a.kod === kod)!.ad,
  });
  if (q.aralik === "7") return kur("7", gunEkle(bugun, -6), bugun);
  if (q.aralik === "30") return kur("30", gunEkle(bugun, -29), bugun);
  if (q.aralik === "ozel" && q.bas && q.bit && GUN.test(q.bas) && GUN.test(q.bit)) {
    let [b, s] = q.bas <= q.bit ? [q.bas, q.bit] : [q.bit, q.bas];
    if (s > bugun) s = bugun;
    if (b > s) b = s;
    if (Date.parse(s) - Date.parse(b) > 365 * 86_400_000) b = gunEkle(s, -365);
    return kur("ozel", b, s);
  }
  return kur("bugun", bugun, bugun);
}

function gunYazisi(gun: string) {
  const [y, a, g] = gun.split("-");
  return `${g}.${a}.${y}`;
}
