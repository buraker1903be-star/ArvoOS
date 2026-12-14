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
import type { KriterKurallari } from "./puan";

export type SetDurumKodu = "deneme" | "donem_belgesi" | "uzman_incelemesi" | "onayli" | "eski";
export type Ton = "neutral" | "warning" | "success" | "info" | "danger";

export const SET_DURUM_ADI: Record<SetDurumKodu, string> = {
  deneme: "Deneme",
  donem_belgesi: "Dönem belgesi bekleniyor",
  uzman_incelemesi: "Uzman incelemesi bekleniyor",
  onayli: "Onaylı",
  eski: "Eski sürüm",
};
export const SET_DURUM_TONU: Record<SetDurumKodu, Ton> = {
  deneme: "neutral", donem_belgesi: "warning", uzman_incelemesi: "info", onayli: "success", eski: "neutral",
};
/** Süzgeç sırası: kullanımdaki önce, sonra bekleyenler. */
export const SET_DURUM_SIRASI: SetDurumKodu[] = ["onayli", "uzman_incelemesi", "donem_belgesi", "deneme", "eski"];

type SetBilgisi = { tur: string; durum: string; donem: string; donem_belgesi_url: string | null; kurallar: unknown };

/** Setin hazırlandığı belgenin dönemi: yazılıysa kurallar.belge.hazirlanan_donem, değilse dönem belgesi varsa hedef dönem. */
export function kaynakDonemi(s: SetBilgisi): string | null {
  return tabloDonemi(s.kurallar) ?? (s.donem_belgesi_url ? s.donem : null);
}

export function setDurumu(s: SetBilgisi): SetDurumKodu {
  if (s.tur === "demo") return "deneme";
  if (s.durum === "dogrulandi") return "onayli";
  if (s.durum === "geri_cekildi") return "eski";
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

export function belirsizMi(r: Pick<KaynakSonucu, "kaynak">): boolean {
  return typeof r.kaynak?.belirsiz === "string" && r.kaynak.belirsiz.trim().length > 0;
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
  if (d === "donem_belgesi") return donemBelgesiNedeni(s);
  if (!ozet) return "Kurallar okunamıyor.";
  if (!ozet.toplam) return "Kural tablosu boş.";
  if (ozet.uyusmazlik) return `${ozet.uyusmazlik} kuralda belgeyle uyuşmazlık var; düzeltilmiş yeni taslak gerekir.`;
  if (ozet.eksik) return `${ozet.eksik} kuralın kaynağı eksik (sayfa, bent, alıntı ya da yüklenmiş PDF); düzeltilmiş yeni taslak gerekir.`;
  if (ozet.inceleme) return `${ozet.inceleme} kural uzman incelemesi bekliyor${ozet.belirsiz ? ` (${ozet.belirsiz} belirsiz değer)` : ""}.`;
  return null;
}

/* ---------------- Kuralın değeri (çekmecedeki "Puan / koşul" sütunu) ---------------- */

const sayi = (n: number) => String(n).replace(".", ",");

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
  return "—";
}
