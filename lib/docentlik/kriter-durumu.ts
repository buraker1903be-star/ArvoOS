/*
  KRİTER SETİNİN DURUMU VE KURAL DOĞRULAMASI (14.12.2026). Kriter
  setleri sekmesinin ilk ekranı üç soruyu cevaplamalı: hangi set
  kullanımda, hangisi inceleme bekliyor, onay neden kapalı. Kararlar
  burada, saf; ekran, onay işlemi ve testler aynı yerden okur.

  Set durumu (ekrandaki ad):
    - Deneme: demo tür (örnek tablo); yalnızca test formlarını puanlar.
    - Dönem belgesi bekleniyor: resmî set ama başvuru döneminin (hedef
      dönem) belgesi yok ya da set başka bir dönemin belgesinden (kaynak
      dönem) hazırlandı. Örnek: Mart 2027 seti Ekim 2026 belgesinden
      hazırlandıysa Mart 2027 belgesi doğrulanana kadar burada kalır.
    - Uzman incelemesi bekleniyor: belge dönemle eşleşiyor, taslak.
    - Onaylı: atanmış uzmanın onayladığı set; bu alan + dönemde kullanımda.
    - Eski sürüm: yerine yeni sürüm onaylanmış set (geçmiş puanlar ona bağlı).

  Eskiden ekran "Taslak · Uzman onayı bekliyor", "Deneme" ve "Demo ·
  Resmî doğrulama bekliyor"u yan yana yazıyordu: başka dönemin belgesinden
  hazırlanan set "Deneme" diye demo setle karışıyordu ve hangisinin
  kullanımda olduğu tek bakışta görülmüyordu.

  Kural doğrulaması üç kümeye ayrılır. Eskiden her kural ya "Doğrulandı"
  ya "Sorunlu"ydu: PDF'i henüz yüklenmemiş ya da kimsenin bakmadığı bir
  kural da "Sorunlu" sayılıyordu ve gerçek bir uyuşmazlık o kalabalıkta
  görünmüyordu. Artık:
    - Uyuşmazlık: belge kuralı DOĞRULAMIYOR (alıntı sayfada yok, sayfa
      yok, kuralın sayısı alıntıda geçmiyor) ya da uzman "uyuşmuyor" dedi.
    - İnceleme bekliyor: henüz karar verilemedi — kaynak ya da alıntı
      eksik, PDF yüklenmedi, ArvoAI değeri belirsiz işaretledi ya da uzman
      henüz bakmadı. Sorunlu SAYILMAZ.
    - Doğrulandı: otomatik denetim tamam VE uzman "uygun" dedi.

  Saf modül; testi tests/unit/docentlik-kriter-durumu.test.ts.
*/
import { donemAdi } from "./beyan";
import { tabloDonemi } from "./deneme-seti";
import type { KaynakDurumu, KaynakSonucu } from "./kaynak-denetimi";
import { YAYIN_SARTI_ADI, type KriterKurallari } from "./puan";

export type SetDurumKodu = "deneme" | "donem_dogrulama" | "personel_incelemesi" | "donem_belgesi" | "uzman_incelemesi" | "onayli" | "eski";
export type Ton = "neutral" | "warning" | "success" | "info" | "danger";

export const SET_DURUM_ADI: Record<SetDurumKodu, string> = {
  deneme: "Deneme",
  donem_dogrulama: "Dönem doğrulanmalı",
  personel_incelemesi: "Taslak · personel incelemesinde",
  donem_belgesi: "Dönem belgesi bekleniyor",
  uzman_incelemesi: "Uzman incelemesi bekleniyor",
  onayli: "Onaylı",
  eski: "Eski sürüm",
};
export const SET_DURUM_TONU: Record<SetDurumKodu, Ton> = {
  deneme: "neutral", donem_dogrulama: "warning", personel_incelemesi: "neutral", donem_belgesi: "warning", uzman_incelemesi: "info", onayli: "success", eski: "neutral",
};
/** Süzgeç sırası: kullanımdaki önce, sonra bekleyenler. */
export const SET_DURUM_SIRASI: SetDurumKodu[] = ["onayli", "uzman_incelemesi", "personel_incelemesi", "donem_dogrulama", "donem_belgesi", "deneme", "eski"];

/*
  PDF'ten yüklenen taslağın iki ek alanı (15.12.2026, 20261215…):
    - donem_durumu: "pdf" (dönem PDF'te yazıyor, kanıtıyla), "dogrulanacak"
      (PDF'te yok; personel ÜAK duyurusundan doğrulamalı), "dogrulandi"
      (personel doğruladı). Eski (elle girilen) setlerde null.
    - incelemeye_gonderildi_at: personel taslağı inceleyip uzmana
      gönderdi. PDF'ten gelmemiş eski setlerde (kaynak_sha256 yok) adım
      yoktu; onlar gönderilmiş sayılır.
*/
type SetBilgisi = {
  tur: string; durum: string; donem: string; donem_belgesi_url: string | null; kurallar: unknown;
  donem_durumu?: string | null; kaynak_sha256?: string | null; incelemeye_gonderildi_at?: string | null;
};

/** Setin hazırlandığı belgenin dönemi: yazılıysa kurallar.belge.hazirlanan_donem, değilse dönem belgesi varsa hedef dönem. */
export function kaynakDonemi(s: SetBilgisi): string | null {
  return tabloDonemi(s.kurallar) ?? (s.donem_belgesi_url ? s.donem : null);
}

export function setDurumu(s: SetBilgisi): SetDurumKodu {
  if (s.tur === "demo") return "deneme";
  if (s.durum === "dogrulandi") return "onayli";
  if (s.durum === "geri_cekildi") return "eski";
  if (s.donem_durumu === "dogrulanacak") return "donem_dogrulama";
  if (s.kaynak_sha256 && !s.incelemeye_gonderildi_at) return "personel_incelemesi";
  const kaynak = kaynakDonemi(s);
  if (!s.donem_belgesi_url || (kaynak !== null && kaynak !== s.donem)) return "donem_belgesi";
  return "uzman_incelemesi";
}

/** "Dönem belgesi bekleniyor"un nedeni, hedef ve kaynak dönem ayrı yazılarak. */
export function donemBelgesiNedeni(s: SetBilgisi): string | null {
  if (setDurumu(s) !== "donem_belgesi") return null;
  const kaynak = kaynakDonemi(s);
  if (kaynak && kaynak !== s.donem) {
    return `Set ${donemAdi(kaynak)} belgesinden hazırlandı; hedef dönem ${donemAdi(s.donem)}. ${donemAdi(s.donem)} belgesi doğrulanmadan gerçek aday puanlamasında kullanılamaz ve onaylanamaz.`;
  }
  return `${donemAdi(s.donem)} döneminin ÜAK belgesi henüz yüklenmedi; set onaylanamaz.`;
}

/* ---------------- Kural doğrulaması ---------------- */

export type UzmanKarari = "uygun" | "uyusmaz";
export type KuralIncelemesi = { karar: UzmanKarari; notu?: string | null; ad?: string | null; at?: string | null };
export type Incelemeler = Record<string, KuralIncelemesi>;
export type KuralKumesi = "dogrulandi" | "inceleme" | "uyusmazlik";

export const KUME_ADI: Record<KuralKumesi, string> = { dogrulandi: "Doğrulandı", inceleme: "İnceleme bekliyor", uyusmazlik: "Uyuşmazlık" };
export const KUME_TONU: Record<KuralKumesi, Ton> = { dogrulandi: "success", inceleme: "warning", uyusmazlik: "danger" };

/** Belgenin kuralı doğrulamadığı otomatik sonuçlar (eksik bilgi değil, çelişki). */
const CELISKI: ReadonlySet<KaynakDurumu> = new Set(["sayfa_yok", "alinti_sayfada_yok", "sayi_alintida_yok"]);

/** Veritabanından gelen incelemeleri güvenle oku (bozuk satır yok sayılır, "uygun" sanılmaz). */
export function incelemeleriOku(v: unknown): Incelemeler {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Incelemeler = {};
  for (const [yer, x] of Object.entries(v as Record<string, unknown>)) {
    const k = (x as { karar?: unknown } | null)?.karar;
    if (k === "uygun" || k === "uyusmaz") {
      const o = x as { notu?: unknown; ad?: unknown; at?: unknown };
      out[yer] = { karar: k, notu: typeof o.notu === "string" ? o.notu : null, ad: typeof o.ad === "string" ? o.ad : null, at: typeof o.at === "string" ? o.at : null };
    }
  }
  return out;
}

/** Okunamayan (belirsiz) ya da çelişkili işaretli kural: otomatik denetim geçse de uzman kararı ister. */
export function belirsizMi(r: Pick<KaynakSonucu, "kaynak">): boolean {
  const dolu = (x: unknown) => typeof x === "string" && x.trim().length > 0;
  return dolu(r.kaynak?.belirsiz) || dolu(r.kaynak?.celiski);
}

/** Uzmanın henüz çözmediği desteklenmeyen kuralların kodları. */
export function cozulmemisDesteklenmeyen(k: KriterKurallari | null): string[] {
  return (k?.desteklenmeyen ?? []).filter((d) => !d.cozum || !["elle", "kapsam_disi"].includes(d.cozum.karar) || (d.cozum.notu ?? "").trim().length < 3).map((d) => d.kod);
}

export function kuralKumesi(r: KaynakSonucu, inceleme: KuralIncelemesi | undefined): KuralKumesi {
  if (CELISKI.has(r.durum) || inceleme?.karar === "uyusmaz") return "uyusmazlik";
  if (r.durum === "tamam" && inceleme?.karar === "uygun") return "dogrulandi";
  return "inceleme";
}

/*
  `eksik`: inceleme kümesindeki kuralların, uzmanın "uygun" demesiyle
  kapanamayanları (kaynak, bent ya da alıntı yok, PDF yüklenmedi). Onay
  engelinde ayrı yazılır: uzmana "incele" demek orada yanlış yönlendirir.
*/
export type DogrulamaOzeti = { toplam: number; dogrulandi: number; inceleme: number; uyusmazlik: number; belirsiz: number; incelenmemis: number; eksik: number };

export function dogrulamaOzeti(sonuclar: KaynakSonucu[], incelemeler: Incelemeler): DogrulamaOzeti {
  const o: DogrulamaOzeti = { toplam: sonuclar.length, dogrulandi: 0, inceleme: 0, uyusmazlik: 0, belirsiz: 0, incelenmemis: 0, eksik: 0 };
  for (const r of sonuclar) {
    const kume = kuralKumesi(r, incelemeler[r.yer]);
    o[kume]++;
    if (kume === "inceleme" && r.durum !== "tamam") o.eksik++;
    if (belirsizMi(r)) o.belirsiz++;
    if (!incelemeler[r.yer]) o.incelenmemis++;
  }
  return o;
}

/** Tablo hücresindeki kısa yazı: "38/40 doğrulandı · 2 uyuşmazlık". */
export function ozetYazisi(o: DogrulamaOzeti): string {
  const ek = [o.uyusmazlik ? `${o.uyusmazlik} uyuşmazlık` : "", o.inceleme ? `${o.inceleme} inceleme bekliyor` : ""].filter(Boolean);
  return `${o.dogrulandi}/${o.toplam} doğrulandı${ek.length ? ` · ${ek.join(" · ")}` : ""}`;
}

/*
  Onay neden kapalı (boşsa onaylanabilir). Sıra kullanıcının düzeltme
  sırası: önce dönem belgesi, sonra kaynaklar, sonra uzmanın kural kural
  incelemesi. Veritabanı (docentlik_kriter_setini_dogrula + inceleme
  tetikleyicisi) aynı kuralları ayrıca uygular; bu yalnızca nedenini yazar.
*/
export function onayEngeli(s: SetBilgisi, ozet: DogrulamaOzeti | null): string | null {
  const d = setDurumu(s);
  if (d === "deneme") return "Deneme (örnek) set onaylanamaz; yalnızca test formlarını puanlar.";
  if (d === "onayli" || d === "eski") return null;
  if (d === "donem_dogrulama") return "Başvuru dönemi PDF'te yazmıyor; personel dönemi ÜAK duyurusundan doğrulamalı.";
  if (d === "personel_incelemesi") return "Taslak henüz uzman onayına gönderilmedi.";
  if (d === "donem_belgesi") return donemBelgesiNedeni(s);
  if (!ozet) return "Kurallar okunamıyor.";
  if (!ozet.toplam) return "Kural tablosu boş.";
  if (ozet.uyusmazlik) return `${ozet.uyusmazlik} kuralda belgeyle uyuşmazlık var; düzeltilmiş yeni taslak gerekir.`;
  if (ozet.eksik) return `${ozet.eksik} kuralın kaynağı eksik (sayfa, bent, alıntı ya da yüklenmiş PDF); düzeltilmiş yeni taslak gerekir.`;
  if (ozet.inceleme) return `${ozet.inceleme} kural uzman incelemesi bekliyor${ozet.belirsiz ? ` (${ozet.belirsiz} belirsiz ya da çelişkili değer)` : ""}.`;
  const acik = cozulmemisDesteklenmeyen(okunanKurallar(s.kurallar));
  if (acik.length) return `Puan motorunun hesaplamadığı ${acik.length} kural çözülmedi (${acik.slice(0, 4).join(", ")}): uzman “elle değerlendirilir” ya da “kapsam dışı” demeli.`;
  return null;
}

function okunanKurallar(v: unknown): KriterKurallari | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as KriterKurallari) : null;
}

/* ---------------- Kuralın değeri (çekmecedeki "Puan / koşul" sütunu) ---------------- */

const sayi = (n: number) => String(n).replace(".", ",");
/** "m3" → "3" (ekranda "madde 3"). */
const maddeNo = (kod: string) => kod.replace(/^m/, "");

/*
  Kuralın puanı ya da hesaplama koşulu, yer adından. Uzman bunu alıntıyla
  yan yana okur: "30 puan" ile alıntıdaki "otuz (30) puan" aynı satırda.
*/
export function kuralDegeri(k: KriterKurallari, yer: string): string {
  const [tur, ad] = yer.includes(":") ? [yer.slice(0, yer.indexOf(":")), yer.slice(yer.indexOf(":") + 1)] : [yer, ""];
  if (tur === "madde") {
    const m = k.maddeler.find((x) => x.kod === ad);
    return m ? (m.tavan == null ? "Tavan yok" : `En çok ${sayi(m.tavan)} puan`) : "—";
  }
  if (tur === "yayin") {
    const y = k.yayin_puanlari[Number(ad) - 1];
    return y ? `${sayi(y.puan)} puan${y.grup ? ` · alt tavan ${y.grup}` : ""}` : "—";
  }
  if (tur === "faaliyet") {
    const f = k.faaliyetler.find((x) => x.alan === ad);
    return f ? `${sayi(f.puan)} puan${f.blok ? ` · her ${f.blok} için` : ""}` : "—";
  }
  if (tur === "atif") {
    const a = k.atif;
    return `WoS ${sayi(a.wos)} · Scopus ${sayi(a.scopus)} · BKCI ${sayi(a.bkci)} · TR Dizin ${sayi(a.trd)} · Diğer ${sayi(a.diger)}`;
  }
  if (tur === "ortak_yazarlik") {
    const o = k.ortak_yazarlik;
    return o.kural === "esit" ? "Puan yazar sayısına eşit bölünür"
      : `İki yazarlı: başlıca ${sayi(o.iki_baslica)}, diğer ${sayi(o.iki_diger)} · çok yazarlı: başlıca ${sayi(o.cok_baslica)}, diğerleri toplam ${sayi(o.cok_diger_toplam)}`;
  }
  if (tur === "grup") {
    const t = k.grup_tavanlari?.[ad];
    return t == null ? "—" : `Alt tavan en çok ${sayi(t)} puan`;
  }
  if (tur === "kosul") return k.kosullar.find((x) => x.kod === ad)?.aciklama ?? "—";
  if (tur === "haric") return `Doktora sonrası puana katılmaz: madde ${(k.doktora_sonrasi_haric ?? []).map(maddeNo).join(", ")}`;
  if (yer === "genel:tez_yayinlari") return `Tez yayını yalnızca madde ${maddeNo(k.genel?.tez_yayinlari?.madde ?? "?")} kapsamında puanlanır; diğer maddelerde puanlanmaz`;
  if (yer === "genel:tek_bolum") return "Her yayın tek bentte puanlanır (ilk eşleşen satır)";
  /* 15.12.2026: motora alınan genel kurallar ve yayın satırı şartları. */
  const g = k.genel ?? {};
  const maddeler = (l?: string[]) => (l ?? []).map(maddeNo).join(", ");
  if (yer === "genel:aday_istisnasi" && g.aday_istisnasi) return `Yabancı uyruklu / denklik adayında "${k.kosullar.find((c) => c.kod === g.aday_istisnasi!.kosul)?.ad ?? g.aday_istisnasi.kosul}" koşulu yerine istisna ölçütü de geçerli`;
  if (yer === "genel:kitap_kisitlari" && g.kitap_kisitlari) return [g.kitap_kisitlari.ders_kitabi_haric ? "ders kitabı puanlanmaz" : "", g.kitap_kisitlari.ayni_kitap_tek_bolum ? "aynı kitaptan yalnızca bir bölüm" : ""].filter(Boolean).join("; ") + ` (madde ${maddeler(g.kitap_kisitlari.maddeler)})`;
  if (yer === "genel:ayni_toplanti_tek" && g.ayni_toplanti_tek) return `Aynı toplantıdan en çok bir çalışma (madde ${maddeler(g.ayni_toplanti_tek.maddeler)})`;
  if (yer === "genel:atif_sayimi") return "Kendine atıf sayılmaz; aynı yayındaki birden çok atıf bir sayılır (aday teyit eder)";
  if (yer === "genel:es_danisman" && g.es_danisman) return `İkinci / eş danışman puanın ${sayi(g.es_danisman.carpan)} katını alır`;
  if (yer === "genel:ansiklopedi" && g.ansiklopedi) return `Aynı ansiklopediden ${sayi(g.ansiklopedi.adet)} madde bir kitap bölümü sayılır (madde ${maddeNo(g.ansiklopedi.madde)})`;
  if (yer === "genel:kadro_yili" && g.kadro_yili) return `Doktora sonrası en az ${sayi(g.kadro_yili.asgari_yil)} yıl kadrolu: madde ${maddeNo(g.kadro_yili.madde)}'dan ${sayi(g.kadro_yili.puan)} puan almış sayılır`;
  if (yer === "genel:ders_doktora_sonrasi" && g.ders_doktora_sonrasi) return `Madde ${maddeNo(g.ders_doktora_sonrasi.madde)}: yalnız doktora sonrası dersler (aday formu yalnız doktora sonrasını sorar)`;
  if (yer === "genel:patent_kisi_bolme") return "Patent puanı buluşçu sayısına bölünür";
  if (yer === "genel:yayimlanmis_tanimi") return `Sayılan yayın durumları: ${(k.sayilan_durumlar ?? []).join(", ")}`;
  if (yer === "genel:q_tanimi") return g.q_tanimi?.aciklama ? `Q dilimi: ${g.q_tanimi.aciklama}` : "Q diliminin tanımı";
  if (tur === "nitel") return `Uzman değerlendirir: ${k.nitel_sartlar?.find((x) => x.kod === ad)?.aciklama ?? "—"}`;
  if (tur === "yayin_sart") {
    const r = k.yayin_puanlari[Number(ad) - 1];
    return r?.sart ? `${r.ad} yalnızca şu şartla puanlanır: ${YAYIN_SARTI_ADI[r.sart.beyan] ?? r.sart.beyan}` : "—";
  }
  if (tur === "destek") {
    const d = k.desteklenmeyen?.find((x) => x.kod === ad);
    if (!d) return "—";
    const c = d.cozum;
    return `Motor hesaplamıyor: ${d.aciklama}${c ? ` · Uzman: ${c.karar === "elle" ? "elle değerlendirilir" : "kapsam dışı"}` : ""}`;
  }
  return "—";
}
