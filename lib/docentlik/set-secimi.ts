/*
  ÖN HESAPLAMA SETİNİN SEÇİMİ (16.12.2026). Teslimin temel alanı ve
  dönemiyle hangi kriter setinin kullanılacağı ve kullanılamıyorsa NEDEN.
  Üç yer aynı cevabı vermeli: yeniden hesaplama (erisim.ts → onHesapSeti),
  "Puanı oluşmamış teslimleri hesapla" bildirimi ve Aday formları
  listesinin satırı. Eskiden kural erisim.ts'te gömülüydü ve neden
  yalnızca "ÜAK PDF'inden çıkarılmış kriter seti yok" diyordu: önizlemede
  Sağlık Bilimleri için set VARDI (Ekim 2026 tablosundan, Mart 2027 dönemi
  için elle girilmiş Deneme seti) ve personel neden seçilmediğini
  göremiyordu; satır yalnızca "Kriter bekleniyor" yazıyordu.

  Kural (değişmedi, yalnız tek yerde):
    - aynı alanın resmî seti; taslaksa ÜAK PDF'inden çıkarılmış olmalı
      (kaynak_sha256), onaylıysa başka dönemin seti olabilir (aynı dönemin
      onaylı seti "Onaylı setle puanla" yoludur, ön hesaplama onu ezmez);
    - önce teslimin dönemi, sonra onaylı, sonra en yeni dönem ve sürüm;
    - YENİ: Deneme seti (başka dönemin tablosu) gerçek adayın ön
      hesaplamasına girmez — onaylanamadığı ve gerçek puanda
      kullanılmadığı hâlde PDF'ten çıkarılmışsa seçilebiliyordu.

  Saf modül; testi tests/unit/docentlik-set-secimi.test.ts.
*/
import { donemAdi } from "./beyan";
import { denemeSetiMi, tabloDonemi } from "./deneme-seti";

export type SetAdayi = {
  id: string; temel_alan: string; donem: string; surum: number; ad: string;
  durum: string; tur: string; kaynak_sha256: string | null; kurallar: unknown;
};

const uygunMu = (s: SetAdayi, donem: string) =>
  !denemeSetiMi(s) && ((s.durum === "taslak" && Boolean(s.kaynak_sha256)) || (s.durum === "dogrulandi" && s.donem !== donem));

/** Ön hesaplamada denenecek setler, öncelik sırasıyla (kuralları bozuk olan çağıranda atlanır). */
export function onHesapAdaylari<T extends SetAdayi>(satirlar: T[], temelAlan: string, donem: string): T[] {
  const sira = (s: SetAdayi) => (s.donem === donem ? 0 : s.durum === "dogrulandi" ? 1 : 2);
  return satirlar
    .filter((s) => s.temel_alan === temelAlan && s.tur === "resmi" && uygunMu(s, donem))
    .sort((x, y) => sira(x) - sira(y) || y.donem.localeCompare(x.donem) || y.surum - x.surum);
}

/** Bir setin bu teslimde neden kullanılmadığı (ekranda ve bildirimde). */
function dislamaNedeni(s: SetAdayi): string {
  const ad = `${donemAdi(s.donem)} seti (sürüm ${s.surum})`;
  if (denemeSetiMi(s)) return `${ad} Deneme: ${donemAdi(tabloDonemi(s.kurallar))} tablosundan hazırlandı`;
  if (s.durum === "taslak" && !s.kaynak_sha256) return `${ad} ÜAK PDF'inden çıkarılmamış (elle girilmiş)`;
  return `${ad} kullanılamıyor`;
}

/*
  Teslim neden ön hesaplanamıyor? null: hesaplanabilir (uygun set var).
  Aynı dönemin onaylı resmî seti varsa da null değil: o teslimi uzman
  "Onaylı setle puanla" ile puanlar.
*/
export function puansizNedeni(satirlar: SetAdayi[], temelAlan: string | null, donem: string | null): string | null {
  if (!temelAlan || !donem) return "Teslimde temel alan ya da dönem yok";
  const hedef = `${temelAlan} · ${donemAdi(donem)}`;
  if (satirlar.some((s) => s.temel_alan === temelAlan && s.donem === donem && s.tur === "resmi" && s.durum === "dogrulandi" && !denemeSetiMi(s))) {
    return `${hedef} için onaylı set var; uzman "Onaylı setle puanla" ile puanlar`;
  }
  if (onHesapAdaylari(satirlar, temelAlan, donem).length) return null;
  const alanin = satirlar.filter((s) => s.temel_alan === temelAlan && s.tur === "resmi" && (s.durum === "taslak" || s.durum === "dogrulandi"));
  if (!alanin.length) return `${hedef} için kriter seti yok; ÜAK PDF'ini Kriter setleri sekmesinden yükleyin`;
  return `${hedef} için ÜAK PDF'inden hazırlanmış kriter seti yok (${alanin.map(dislamaNedeni).join("; ")})`;
}
