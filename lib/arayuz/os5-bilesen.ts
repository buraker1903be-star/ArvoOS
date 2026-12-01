/*
  MÜŞTERİ PANELİ ORTAK BİLEŞENLERİNİN SAF KARARLARI (01.12.2026).

  ArvoLab'ın aynı modülünden (lib/os5/bilesen.ts, origin/main b3fab7a4)
  birebir alındı: sınıf adları, aria bağlantısı ve sayaç kararı iki üründe
  AYNI olsun diye. Bileşenler app/panel/components/ui/ altında ve
  React'e bağlı; tests/unit React'e dokunamadığı için karar burada durur,
  test üretimle aynı kodu sınar (tests/unit/os5-bilesen.test.ts).

  Sınıflar "os5-" önekli ve YALNIZCA bu bileşenlerden gelir: ekran
  geçirilmedikçe eski görünümü değişmez. Kapsam müşteri paneli
  (docs/musteri-paneli-tasarim.md); kurucu konsolunun kendi ailesi var
  (konsol-bilesen.css, kb-*).
*/

export type DugmeTuru = "birincil" | "ikincil" | "sessiz" | "tehlike";
export type DugmeBoyutu = "normal" | "sik";

export function dugmeSinifi({
  tur = "birincil",
  boyut = "normal",
  tamGenislik = false,
  ek,
}: {
  tur?: DugmeTuru;
  boyut?: DugmeBoyutu;
  tamGenislik?: boolean;
  ek?: string;
} = {}): string {
  const siniflar = ["os5-dugme", `os5-dugme--${tur}`];
  if (boyut === "sik") siniflar.push("os5-dugme--sik");
  if (tamGenislik) siniflar.push("os5-dugme--tam");
  if (ek) siniflar.push(ek);
  return siniflar.join(" ");
}

/** Alanın açıklama ve hata metinlerinin kimlikleri; ikisi de aynı kökten türer. */
export function alanKimlikleri(kok: string) {
  return { aciklama: `${kok}-aciklama`, hata: `${kok}-hata` };
}

/*
  aria-describedby: önce hata, sonra açıklama. Ekran okuyucu ilk kimliği
  önce okur; alan hatalıyken kullanıcının önce NEYİN yanlış olduğunu duyması
  gerekir. Hiçbiri yoksa öznitelik hiç yazılmaz (boş metin geçersiz bir
  başvurudur).
*/
export function aciklamaBaglantisi(kok: string, { aciklama, hata }: { aciklama?: boolean; hata?: boolean }): string | undefined {
  const k = alanKimlikleri(kok);
  const liste = [hata ? k.hata : null, aciklama ? k.aciklama : null].filter(Boolean);
  return liste.length ? liste.join(" ") : undefined;
}

/** Karakter sayacı: sınır yoksa gösterilmez; sınıra %90'dan sonra yaklaşıldığı bildirilir. */
export function sayacDurumu(uzunluk: number, sinir?: number): { metin: string; yakin: boolean } | null {
  if (!sinir || sinir <= 0) return null;
  return { metin: `${uzunluk} / ${sinir}`, yakin: uzunluk >= Math.ceil(sinir * 0.9) };
}
