/*
  DOÇENTLİK ÜAK DEĞERLENDİRME RAPORU VE EK SORU RAPORU (14.12.2026).

  Satışçının açtığı ekran ile indirdiği PDF AYNI satırları buradan alır;
  satırlar teslimde KAYDEDİLMİŞ hesaptan (docentlik_formlari.on_puan),
  teslimdeki beyandan ve o hesabı üreten DONDURULMUŞ kriter setinden
  (doğrulanan set değiştirilemez) türetilir. Puan burada yeniden
  hesaplanmaz: ekranın ve PDF'in sayısı kayıttaki sayıdır. Eskiden rapor
  yoktu; satışçı yalnızca toplam ön puanı ve ilk dört eksiği görüyordu,
  hangi beyanın hangi ÜAK bendinden kaç puan aldığı ekranda yazmıyordu.

  Belirsiz veri SIFIR DEĞİLDİR. Q dilimi, yayın tarihi ya da doktora
  bitiş tarihi bilinmeyen satır "Bilgi bekleniyor" olarak yazılır, puan
  sütununa 0 yazılmaz ve toplam "bilgi bekleyen satırlar hariç" diye
  etiketlenir. Kriter seti doğrulanmamışsa hiçbir satıra puan yazılmaz:
  "Kriter doğrulaması bekleniyor".

  Ek sorular her eksik için: ÜAK maddesi, eksik bilgi/belge, adaya
  gidecek hazır soru ve cevabın neden önemli olduğu. Satışçı soruyu
  düzenleyip mevcut müşteri soru akışıyla gönderir. ArvoAI'a giden ek
  soru isteği YALNIZCA eksik alanı ve kriteri taşır (ekSoruGirdisi):
  adayın adı, iletişim bilgisi ve belgeleri gönderilmez.

  Saf modül: tests/unit/docentlik-rapor.test.ts.
*/
import {
  DIL_SINAVLARI, FAALIYET_ALANLARI, INDEKSLER, YAYIN_DURUMLARI, YAYIN_TURLERI, gunYazisi,
  type AdayBeyani, type AdayYayini,
} from "./beyan";
import { puanYazisi, yayinSiniflandir, type Kaynak, type KriterKurallari, type OnPuan } from "./puan";
import { DURUM_ADI, type HesapDurumu } from "./on-hesap";

/* "disarida" (17.12.2026): satırın maddesi Kısmi ön hesaplamada toplama girmedi; puan yazılmaz, olası puan ve gerekçe nottadır. */
export type SatirDurumu = "sayildi" | "sayilmadi" | "bilgi_bekleniyor" | "kriter_bekleniyor" | "disarida";

export type RaporSatiri = {
  bolum: "Yayın" | "Atıf" | "Faaliyet";
  beyan: string;
  /** "m1 · 1. Uluslararası makale" — madde kodu ve adı; puanlanmayan satırda null. */
  madde: string | null;
  /** ÜAK bendi ("Madde 1 a"); kaynağı olmayan kuralda null. */
  bent: string | null;
  hesaplama: string;
  /** Kayıttaki puan; bilgi bekleyen ya da kriter bekleyen satırda null (0 DEĞİL). */
  puan: number | null;
  durum: SatirDurumu;
  not: string | null;
  kaynak: { url: string; sayfa: number } | null;
};

export type RaporMaddesi = {
  kod: string; ad: string; ham: number; sayilan: number; tavan: number | null; bent: string | null; kaynak: { url: string; sayfa: number } | null;
  /** Kısmi ön hesaplamada toplama girmediyse nedeni ve olası puanı (yalnız bilgi). */
  disarida: string | null; olasi: number | null;
};
/** Toplama girmeyen madde: rapordaki ayrı tablo (gerekçe + olası puan + kaynak). */
export type RaporDisarida = { kod: string; ad: string; neden: string; olasi: number; bent: string | null; kaynak: { url: string; sayfa: number } | null };
export type RaporKosulu = { kod: string; ad: string; karsilaniyor: boolean; mevcut: string; eksik: string | null; bent: string | null; kaynak: { url: string; sayfa: number } | null };

export type EkSoru = {
  /** Benzersiz ve sabit anahtar (aynı eksik iki kez listelenmesin). */
  anahtar: string;
  /** ÜAK maddesi ve bendi, ekranda gösterilir. */
  madde: string;
  /** Eksik bilgi ya da belge. */
  eksik: string;
  /** Adaya gidecek hazır soru (en çok 300 karakter: müşteri soru akışının sınırı). */
  soru: string;
  /** Cevabın puana etkisi; adaya gitmez. */
  neden: string;
};

export type DocentlikRaporu = {
  /*
    "on_hesap" (17.12.2026): uzman onayı bekleyen, ÜAK PDF'inden çıkarılmış
    setle yapılan ön hesaplama rapora AYNI kayıttan geçer. Eskiden rapor
    onu "kriter doğrulaması bekleniyor" sayıyordu: aday detayı 88 (Kısmi)
    derken aynı adayın PDF'i hiçbir puan göstermiyordu.
  */
  kriterDurumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor";
  /** Kayıttaki hesap durumu (Ön hesaplama / Kısmi / İnceleme gerekli / Doğrulandı); hesap bilgisi yoksa null. */
  hesapDurumu: HesapDurumu | null;
  disarida: RaporDisarida[];
  kriter: OnPuan["kriter"] | null;
  satirlar: RaporSatiri[];
  maddeler: RaporMaddesi[];
  kosullar: RaporKosulu[];
  toplam: number | null;
  doktoraSonrasi: number | null;
  /** Puanı bilgi bekleyen satır sayısı; >0 ise toplam "bu satırlar hariç". */
  bilgiBekleyen: number;
  uyarilar: string[];
  ekSorular: EkSoru[];
};

const SORU_SINIRI = 300;
const ad = (liste: readonly (readonly [string, string])[], k: string) => liste.find(([x]) => x === k)?.[1] ?? k;
const kisalt = (m: string, n: number) => (m.length > n ? m.slice(0, n - 1).trimEnd() + "…" : m);
const kaynakYeri = (k: Kaynak | undefined | null) => (k && k.url && k.sayfa >= 1 ? { url: k.url, sayfa: k.sayfa } : null);
const katsayiYazisi = (k: number) => (Math.abs(k - 1) < 1e-9 ? "1" : puanYazisi(Math.round(k * 10000) / 10000));

function yayinBeyani(y: AdayYayini): string {
  const parca = [
    ad(YAYIN_TURLERI, y.tur),
    ad(INDEKSLER, y.indeks) + (y.q ? ` Q${y.q}` : ""),
    ad(YAYIN_DURUMLARI, y.durum),
    y.yazar_sayisi > 1 ? `${y.yazar_sayisi} yazar, ${y.sira}. sıra${y.sorumlu ? ", sorumlu yazar" : ""}` : "tek yazar",
    y.tezden ? "tezden üretildi" : null,
    y.tarih ? gunYazisi(y.tarih) : "tarih yok",
  ].filter(Boolean);
  return `“${kisalt(y.baslik, 120)}” — ${parca.join(" · ")}`;
}

/** SCIE/SSCI makale/derlemede Q dilimi yoksa ve tablo dilime göre puanlıyorsa puan BELİRSİZDİR. */
function qBekleniyorMu(k: KriterKurallari, y: AdayYayini): boolean {
  if (y.q || !["scie", "ssci"].includes(y.indeks) || !["mak", "der"].includes(y.tur)) return false;
  return k.yayin_puanlari.some((r) => r.turler.includes(y.tur) && r.indeksler.includes(y.indeks) && r.q !== undefined
    && (r.tezden === undefined || r.tezden === y.tezden));
}

/** Q dilimi bilinmeyen makalenin hangi maddeye gireceği (dilimli satırlardan ilki); soru metninde madde gösterilir. */
function dilimliKural(k: KriterKurallari, y: AdayYayini) {
  return k.yayin_puanlari.find((r) => r.turler.includes(y.tur) && r.indeksler.includes(y.indeks) && r.q !== undefined
    && (r.tezden === undefined || r.tezden === y.tezden)) ?? null;
}

function maddeEtiketi(k: KriterKurallari, kod: string | null | undefined): string | null {
  if (!kod) return null;
  const m = k.maddeler.find((x) => x.kod === kod);
  return m ? `${m.kod} · ${m.ad}` : kod;
}

/*
  Ek soru metinleri. Soru ADAYA gider: yalnızca eksik alanı ve onu
  gösteren belgeyi ister; adayın iletişim bilgisi, başka beyanı ya da
  puanı soruya yazılmaz.
*/
function soru(metin: string): string {
  return kisalt(metin.replace(/\s+/g, " ").trim(), SORU_SINIRI);
}

export function raporOlustur(girdi: {
  beyan: AdayBeyani;
  onPuan: OnPuan | null;
  kurallar: KriterKurallari | null;
  kriterDurumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor" | null;
}): DocentlikRaporu {
  const { beyan, onPuan } = girdi;
  const k = girdi.kurallar;
  const puanli = Boolean(onPuan && k && (girdi.kriterDurumu === "dogrulandi" || girdi.kriterDurumu === "demo" || girdi.kriterDurumu === "on_hesap"));
  /* Kısmi ön hesaplamada toplama girmeyen maddeler: o maddeye düşen satır puan değil "Toplama girmedi" yazar. */
  const disaridaMadde = new Map((puanli ? onPuan?.disarida ?? [] : []).map((d) => [d.madde, d]));
  const dayanak = (yer: string) => onPuan?.hesap?.dayanaklar?.[yer] ?? null;
  const disaridaNotu = (kod: string | null | undefined) => {
    const d = kod ? disaridaMadde.get(kod) : undefined;
    return d ? `Toplama girmedi (madde olası ${puanYazisi(d.olasi)} puan): ${d.neden}` : null;
  };
  const satirlar: RaporSatiri[] = [];
  const ekSorular: EkSoru[] = [];
  const soruEkle = (s: EkSoru) => { if (!ekSorular.some((x) => x.anahtar === s.anahtar)) ekSorular.push(s); };
  const drTarihi = beyan.kisisel.doktora_tarihi;

  beyan.yayinlar.forEach((y, i) => {
    const kisaBaslik = kisalt(y.baslik, 80);
    if (!puanli || !k || !onPuan) {
      satirlar.push({ bolum: "Yayın", beyan: yayinBeyani(y), madde: null, bent: null, hesaplama: "Kriter doğrulaması bekleniyor", puan: null, durum: "kriter_bekleniyor", not: null, kaynak: null });
      /*
        Kriter beklenirken de sorulur (14.12.2026): yayın tarihi ve SCIE/SSCI
        çeyrek dilimi HER ÜAK tablosunda gerekiyor; satışçı set onayını
        beklemeden toplayabilsin. Eskiden kriter beklenirken yayınlar için
        hiç ek soru çıkmıyordu, set onaylanınca adaya ikinci tur soru gidiyordu.
        Madde etiketi set yokken genel: hangi bendin uygulanacağı henüz belli değil.
      */
      const bekleyenMadde = "ÜAK tablosu (kriter doğrulaması bekleniyor)";
      if ((y.indeks === "scie" || y.indeks === "ssci") && !y.q && y.durum === "yay") {
        soruEkle({
          anahtar: `q:${i}`, madde: bekleyenMadde,
          eksik: `“${kisaBaslik}” için derginin JCR çeyrek dilimi (Q1–Q4)`,
          soru: soru(`“${kisaBaslik}” başlıklı makalenizin yayımlandığı yıl için derginin JCR çeyrek dilimi (Q1–Q4) nedir? Dilimi gösteren JCR sayfasını paylaşabilir misiniz?`),
          neden: "ÜAK tabloları SCIE/SSCI makaleleri çeyrek dilime göre puanlıyor; dilim olmadan makale doğru bentle puanlanamaz.",
        });
      }
      if (drTarihi && !y.tarih) {
        soruEkle({
          anahtar: `tarih:${i}`, madde: `${bekleyenMadde} · Doktora sonrası koşulu`,
          eksik: `“${kisaBaslik}” için ilk yayımlanma tarihi`,
          soru: soru(`“${kisaBaslik}” başlıklı yayınınızın ilk yayımlanma tarihi nedir? Tarihi gösteren yayın sayfasını paylaşabilir misiniz?`),
          neden: "Doktora sonrası puan, yayının doktora/uzmanlık bitiş tarihinden sonra yayımlanıp yayımlanmadığına göre hesaplanır; tarih olmadan bu yayın doktora sonrası koşuluna sayılamaz.",
        });
      }
      return;
    }
    const s = onPuan.yayinlar[i];
    const kural = yayinSiniflandir(k, y);
    const notlar: string[] = [];
    let durum: SatirDurumu;
    let puan: number | null = null;
    let hesaplama: string;
    const qYok = qBekleniyorMu(k, y);
    if (qYok) {
      const dk = dilimliKural(k, y);
      soruEkle({
        anahtar: `q:${i}`,
        madde: [maddeEtiketi(k, dk?.madde), dk?.kaynak?.bent].filter(Boolean).join(" · ") || "Uluslararası makale",
        eksik: `“${kisaBaslik}” için derginin JCR çeyrek dilimi (Q1–Q4)`,
        soru: soru(`“${kisaBaslik}” başlıklı makalenizin yayımlandığı yıl için derginin JCR çeyrek dilimi (Q1–Q4) nedir? Dilimi gösteren JCR sayfasını paylaşabilir misiniz?`),
        neden: kural
          ? "ÜAK tablosu SCIE/SSCI makaleleri çeyrek dilime göre puanlıyor; dilim girilmediği için tablonun en düşük dilimi uygulandı, gerçek dilim puanı değiştirebilir."
          : "ÜAK tablosu SCIE/SSCI makaleleri çeyrek dilime göre puanlıyor; dilim olmadan bu makale puanlanamaz ve toplamda yer almaz.",
      });
    }
    if (qYok && !kural) {
      // Motor bu satıra puan VERMEDİ (dilimsiz kural yok): 0 değil, bilgi bekleniyor.
      durum = "bilgi_bekleniyor";
      hesaplama = "Q dilimi bilinmiyor; dilime göre puanlanır";
    } else if (!kural) {
      durum = "sayilmadi";
      hesaplama = "Bu tür ve indeks seçili kriter tablosunda puanlanmıyor";
      puan = 0;
    } else {
      const birim = kural.puan;
      const kat = s?.katsayi ?? 1;
      hesaplama = `${puanYazisi(birim)} × ${katsayiYazisi(kat)} = ${puanYazisi(s?.puan ?? 0)}`;
      if (s && !s.sayildi) {
        durum = "sayilmadi";
        puan = 0;
        notlar.push("Henüz yayımlanmadı; puana katılmadı");
        soruEkle({
          anahtar: `yayim:${i}`,
          madde: [maddeEtiketi(k, kural.madde), kural.kaynak?.bent].filter(Boolean).join(" · "),
          eksik: `“${kisaBaslik}” için yayımlanma bilgisi (DOI / erken görünüm)`,
          soru: soru(`“${kisaBaslik}” başlıklı yayınınız DOI ile erken görünümde ya da basılı olarak yayımlandı mı? Yayımlandıysa yayın sayfasını paylaşabilir misiniz?`),
          neden: "Yalnızca yayımlanmış (DOI almış erken görünüm dahil) eserler puanlanır; kabul ya da hakem aşamasındaki yayın toplama girmez.",
        });
      } else {
        durum = "sayildi";
        puan = s?.puan ?? 0;
      }
    }
    if (s?.not && durum === "sayildi") notlar.push(s.not);
    const yayinDisarida = disaridaNotu(s?.madde ?? kural?.madde);
    if (yayinDisarida && durum === "sayildi") { durum = "disarida"; puan = null; notlar.push(yayinDisarida); }
    if (puanli && drTarihi && !y.tarih) {
      notlar.push("Yayın tarihi yok: doktora sonrası puana katılmadı (bilgi bekleniyor)");
      soruEkle({
        anahtar: `tarih:${i}`,
        madde: [maddeEtiketi(k, kural?.madde), "Doktora sonrası koşulu"].filter(Boolean).join(" · "),
        eksik: `“${kisaBaslik}” için ilk yayımlanma tarihi`,
        soru: soru(`“${kisaBaslik}” başlıklı yayınınızın ilk yayımlanma tarihi nedir? Tarihi gösteren yayın sayfasını paylaşabilir misiniz?`),
        neden: "Doktora sonrası puan, yayının doktora/uzmanlık bitiş tarihinden sonra yayımlanıp yayımlanmadığına göre hesaplanır; tarih olmadan bu yayın doktora sonrası koşuluna sayılamaz.",
      });
    }
    satirlar.push({
      bolum: "Yayın", beyan: yayinBeyani(y),
      madde: maddeEtiketi(k, kural?.madde ?? dilimliKural(k, y)?.madde),
      bent: (kural ?? dilimliKural(k, y))?.kaynak?.bent ?? null,
      hesaplama, puan, durum, not: notlar.join(" · ") || null,
      kaynak: kaynakYeri((kural ?? dilimliKural(k, y))?.kaynak),
    });
  });

  // Atıflar: beyan edilen sayılar × tablo birimi (madde tavanı madde satırında uygulanır).
  const a = beyan.atif;
  const atifToplami = a.wos + a.scopus + a.bkci + a.trd + a.diger;
  if (atifToplami > 0 || puanli) {
    const beyanMetni = `Doktora sonrası atıf: WoS ${a.wos}, Scopus ${a.scopus}, BKCI ${a.bkci}, TR Dizin ${a.trd}, diğer ${a.diger}`;
    if (puanli && k) {
      const t = k.atif;
      const parcalar = ([["wos", a.wos, t.wos], ["scopus", a.scopus, t.scopus], ["bkci", a.bkci, t.bkci], ["trd", a.trd, t.trd], ["diger", a.diger, t.diger]] as const)
        .filter(([, n]) => n > 0).map(([, n, b]) => `${n} × ${puanYazisi(b)}`);
      const p = a.wos * t.wos + a.scopus * t.scopus + a.bkci * t.bkci + a.trd * t.trd + a.diger * t.diger;
      const atifDisarida = disaridaNotu(t.madde);
      satirlar.push({ bolum: "Atıf", beyan: beyanMetni, madde: maddeEtiketi(k, t.madde), bent: t.kaynak?.bent ?? null, hesaplama: parcalar.length ? `${parcalar.join(" + ")} = ${puanYazisi(p)}` : "Atıf beyan edilmedi", puan: atifDisarida ? null : p, durum: atifDisarida ? "disarida" : "sayildi", not: atifDisarida, kaynak: kaynakYeri(t.kaynak) });
    } else {
      satirlar.push({ bolum: "Atıf", beyan: beyanMetni, madde: null, bent: null, hesaplama: "Kriter doğrulaması bekleniyor", puan: null, durum: "kriter_bekleniyor", not: null, kaynak: null });
    }
  }

  // Faaliyetler: beyan edilen her kalem.
  const adet = (alan: string) => alan === "ders_yariyil" ? beyan.ders.yariyil : alan === "h5" ? (beyan.faaliyet.h5 ? 1 : 0) : alan === "yurtdisi" ? (beyan.faaliyet.yurtdisi ? 1 : 0) : Number((beyan.faaliyet as Record<string, number | boolean>)[alan]) || 0;
  const faaliyetAdi = (alan: string) => alan === "ders_yariyil" ? "Doktora sonrası ders (yarıyıl)" : alan === "h5" ? "h-indeksi 5 ve üzeri" : alan === "yurtdisi" ? "İlk 300 üniversitede en az 6 ay araştırma" : ad(FAALIYET_ALANLARI, alan);
  const beyanEdilen = [...FAALIYET_ALANLARI.map(([x]) => x as string), "ders_yariyil", "h5", "yurtdisi"].filter((x) => adet(x) > 0);
  for (const alan of beyanEdilen) {
    const kurallar = puanli && k ? k.faaliyetler.filter((f) => f.alan === alan) : [];
    if (!puanli || !k) {
      satirlar.push({ bolum: "Faaliyet", beyan: `${faaliyetAdi(alan)}: ${adet(alan)}`, madde: null, bent: null, hesaplama: "Kriter doğrulaması bekleniyor", puan: null, durum: "kriter_bekleniyor", not: null, kaynak: null });
      continue;
    }
    if (!kurallar.length) {
      satirlar.push({ bolum: "Faaliyet", beyan: `${faaliyetAdi(alan)}: ${adet(alan)}`, madde: null, bent: null, hesaplama: "Seçili kriter tablosunda puanlanmıyor", puan: 0, durum: "sayilmadi", not: null, kaynak: null });
      continue;
    }
    for (const f of kurallar) {
      const n = adet(alan);
      const p = f.blok && f.blok > 1 ? Math.floor(n / f.blok) * f.puan : n * f.puan;
      const hesap = f.blok && f.blok > 1 ? `⌊${n} / ${f.blok}⌋ × ${puanYazisi(f.puan)} = ${puanYazisi(p)}` : `${n} × ${puanYazisi(f.puan)} = ${puanYazisi(p)}`;
      /* Ön hesaplamada kaynağı PDF'le doğrulanmayan faaliyet kuralı puana girmedi (on-hesap.ts): rapor da saymaz. */
      const dogrulanmadi = dayanak(`faaliyet:${alan}`)?.gecti === false;
      const faaliyetDisarida = disaridaNotu(f.madde);
      satirlar.push({
        bolum: "Faaliyet", beyan: `${faaliyetAdi(alan)}: ${n}`, madde: maddeEtiketi(k, f.madde), bent: f.kaynak?.bent ?? null, hesaplama: hesap,
        puan: faaliyetDisarida ? null : dogrulanmadi ? 0 : p, durum: faaliyetDisarida ? "disarida" : dogrulanmadi ? "sayilmadi" : "sayildi",
        not: faaliyetDisarida ?? (dogrulanmadi ? "Kural PDF'le doğrulanmadı; puan sayılmadı" : null), kaynak: kaynakYeri(f.kaynak),
      });
    }
  }

  const maddeler: RaporMaddesi[] = puanli && k && onPuan
    ? onPuan.maddeler.map((m) => {
      const km = k.maddeler.find((x) => x.kod === m.kod);
      const d = dayanak(`madde:${m.kod}`);
      return {
        kod: m.kod, ad: m.ad, ham: m.ham, sayilan: m.sayilan, tavan: m.tavan,
        bent: km?.kaynak?.bent ?? d?.bent ?? null, kaynak: kaynakYeri(km?.kaynak) ?? (d?.url && d.sayfa ? { url: d.url, sayfa: d.sayfa } : null),
        disarida: m.disarida ?? null, olasi: m.disarida ? m.olasi ?? 0 : null,
      };
    })
    : [];
  const kosullar: RaporKosulu[] = puanli && k && onPuan
    ? onPuan.kosullar.map((c) => {
      const kk = k.kosullar.find((x) => x.kod === c.kod);
      return { kod: c.kod, ad: c.ad, karsilaniyor: c.karsilaniyor, mevcut: c.mevcut, eksik: c.eksik, bent: kk?.kaynak?.bent ?? null, kaynak: kaynakYeri(kk?.kaynak) };
    })
    : [];

  // Zorunlu koşullardaki bilinmeyen bilgiler (doktora tarihi, dil sınavı).
  if (!drTarihi) {
    const kk = k?.kosullar.find((c) => JSON.stringify(c.olcut).includes("doktora"));
    soruEkle({
      anahtar: "doktora_tarihi",
      madde: [kk ? `${kk.kod} · ${kk.ad}` : "Doktora / uzmanlık unvanı", kk?.kaynak?.bent].filter(Boolean).join(" · "),
      eksik: "Doktora / uzmanlık diploma tarihi",
      soru: soru("Doktora ya da uzmanlık diplomanızın tarihi nedir? Tarihi gösteren diploma ya da mezuniyet belgesini paylaşabilir misiniz?"),
      neden: "Başvuru koşulu doktora/uzmanlık unvanıdır ve doktora sonrası puan bu tarihten sonraki faaliyetlerle hesaplanır.",
    });
  }
  const dil = beyan.dil;
  const dilKosulu = k?.kosullar.find((c) => JSON.stringify(c.olcut).includes('"dil"'));
  if (dilKosulu && (!dil.tur || !["yds", "eyds", "yokdil"].includes(dil.tur))) {
    soruEkle({
      anahtar: "dil",
      madde: [`${dilKosulu.kod} · ${dilKosulu.ad}`, dilKosulu.kaynak?.bent].filter(Boolean).join(" · "),
      eksik: !dil.tur ? "Yabancı dil sınavı puanı ve tarihi" : `${ad(DIL_SINAVLARI, dil.tur)} için ÖSYM eşdeğer puanı`,
      soru: soru(!dil.tur
        ? "YDS, e-YDS ya da YÖKDİL puanınız ve sınav tarihi nedir? Sonuç belgesini paylaşabilir misiniz?"
        : `${ad(DIL_SINAVLARI, dil.tur)} sınavınızın ÖSYM eşdeğerlik tablosundaki karşılığı nedir? Sonuç belgesini paylaşabilir misiniz?`),
      neden: "Yabancı dil puanı zorunlu başvuru koşuludur; puan ya da eşdeğerlik olmadan koşulun sağlandığı söylenemez.",
    });
  }

  const disarida: RaporDisarida[] = (puanli && onPuan ? onPuan.disarida ?? [] : []).map((d) => {
    const m = maddeler.find((x) => x.kod === d.madde);
    return { kod: d.madde, ad: d.ad, neden: d.neden, olasi: d.olasi, bent: m?.bent ?? null, kaynak: m?.kaynak ?? null };
  });
  const hesapDurumu = puanli && onPuan?.hesap ? onPuan.hesap.durum : null;

  const bilgiBekleyen = satirlar.filter((s) => s.durum === "bilgi_bekleniyor").length;
  const uyarilar = [...(puanli && onPuan ? onPuan.uyarilar : [])];
  if (bilgiBekleyen) uyarilar.unshift(`${bilgiBekleyen} satır bilgi bekliyor; toplam bu satırlar HARİÇ hesaplandı, sıfır sayılmadı.`);
  if (girdi.kriterDurumu === "on_hesap" && puanli && onPuan) {
    /* Ekrandaki "Ön hesaplama · PDF ile kontrol edin" ile aynı cümle; raporun BAŞINDA durur. */
    for (const n of [...(onPuan.hesap?.nedenler ?? [])].reverse()) uyarilar.unshift(`İnceleme gerekli: ${n}`);
    if (disarida.length) uyarilar.unshift(`${disarida.length} madde toplama girmedi (olası ${puanYazisi(disarida.reduce((t, d) => t + d.olasi, 0))} puan); gerekçeleri “Toplama girmeyen maddeler” tablosunda.`);
    uyarilar.unshift(`Ön hesaplama · PDF ile kontrol edin: kurallar ÜAK PDF'inden çıkarıldı, uzman onayı bekleniyor (${hesapDurumu ? DURUM_ADI[hesapDurumu] : DURUM_ADI.on_hesap}). Uzman onaylı puan değildir.`);
  }
  return {
    kriterDurumu: girdi.kriterDurumu ?? "bekleniyor",
    hesapDurumu, disarida,
    kriter: puanli && onPuan ? onPuan.kriter : null,
    satirlar, maddeler, kosullar,
    toplam: puanli && onPuan ? onPuan.toplam : null,
    doktoraSonrasi: puanli && onPuan ? onPuan.doktoraSonrasi : null,
    bilgiBekleyen, uyarilar, ekSorular,
  };
}

/** ArvoAI'a ek soru isteği: YALNIZCA kriter (madde) ve eksik alan. Başka alan eklemek testte düşer. */
export function ekSoruGirdisi(sorular: EkSoru[]): { madde: string; eksik: string }[] {
  return sorular.map((s) => ({ madde: s.madde, eksik: s.eksik }));
}

export const SATIR_DURUM_ADI: Record<SatirDurumu, string> = {
  sayildi: "Sayıldı",
  sayilmadi: "Sayılmadı",
  bilgi_bekleniyor: "Bilgi bekleniyor",
  kriter_bekleniyor: "Kriter doğrulaması bekleniyor",
  disarida: "Toplama girmedi",
};
