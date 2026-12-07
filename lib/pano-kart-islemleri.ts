/*
  PANO KARTININ İŞLEMLERİ — tek liste (07.12.2026).

  Kartın sağ tık menüsü ile ⋯ düğmesinin menüsü AYNI listeyi çiziyor;
  liste burada, saf bir işlevde kuruluyor ki iki giriş birbirinden
  sapamasın ve sıra/yetki kuralı testle sabitlensin
  (tests/unit/pano-kart-islemleri.test.ts).

  Sıra, kartın üzerindeki işlemlerin yukarıdan aşağı, soldan sağa
  sırası: okunmamış mesaj bağlantısı → başlık (iş detayı) → "Tarih gir"
  rozeti → ← Geri al → Tamamla → ⋯ (bütün aşamalar). Yetki kuralları da
  kartın kendisiyle birebir:
  - Tarih gir: aşamanın tarihi yok, iş bitmemiş, güncel aşama var ve
    kullanıcı o işte yetkili (karttaki rozet koşulu).
  - Geri al: yetkili ve bir önceki tamamlanmış aşama var.
  - Tamamla: yetkili ve güncel aşama var.
  - Mesaj bağlantısı yalnızca okunmamış mesaj varsa; iş detayı ve bütün
    aşamalar herkese (sunucu yine kendi yetkisini uyguluyor).

  Eskiden ⋯ doğrudan hızlı bakış penceresini açıyordu ve sağ tık
  tarayıcının kendi menüsünü gösteriyordu.
*/
export type PanoKartIslemi =
  | { tur: "baglanti"; anahtar: "mesaj" | "detay"; etiket: string; adres: string }
  | { tur: "pencere"; anahtar: "tarih" | "asamalar"; etiket: string }
  | { tur: "durum"; anahtar: "geri-al" | "tamamla"; etiket: string; adimId: string; durum: "in_progress" | "done"; ipucu: string };

export interface PanoKartIslemGirdisi {
  isId: string;
  tarih: string | null;
  tamamlandi: boolean;
  guncelAsama: string | null;
  guncelAsamaId: string | null;
  oncekiAsamaId: string | null;
}

export function panoKartIslemleri(kart: PanoKartIslemGirdisi, secenek: { yetkili: boolean; okunmamis: number }): PanoKartIslemi[] {
  const { yetkili, okunmamis } = secenek;
  const liste: PanoKartIslemi[] = [];
  if (okunmamis > 0) {
    liste.push({ tur: "baglanti", anahtar: "mesaj", etiket: `${okunmamis} yeni müşteri mesajı`, adres: `/panel/operations/${kart.isId}?pencere=mesajlar` });
  }
  liste.push({ tur: "baglanti", anahtar: "detay", etiket: "İş detayını aç", adres: `/panel/operations/${kart.isId}` });
  if (!kart.tarih && !kart.tamamlandi && kart.guncelAsamaId && yetkili) {
    liste.push({ tur: "pencere", anahtar: "tarih", etiket: "Tarih gir" });
  }
  if (yetkili && kart.oncekiAsamaId) {
    liste.push({ tur: "durum", anahtar: "geri-al", etiket: "Geri al", adimId: kart.oncekiAsamaId, durum: "in_progress", ipucu: "Bir önceki aşamayı yeniden aç" });
  }
  if (yetkili && kart.guncelAsamaId) {
    liste.push({ tur: "durum", anahtar: "tamamla", etiket: "Tamamla", adimId: kart.guncelAsamaId, durum: "done", ipucu: `“${kart.guncelAsama ?? ""}” görevini tamamla` });
  }
  liste.push({ tur: "pencere", anahtar: "asamalar", etiket: "Bütün aşamalar ve tarihler" });
  return liste;
}
