/*
  TALEP KONUSU SÜTUNU (30.11.2026, onaylı AkademikMerkez CRM mockup'ı).

  Talepler listesinde öne çıkan bilgi artık konu ("Yüksek lisans tezi
  analiz desteği"), altında hizmet türü. Eskiden (11.10.2026'ya kadar)
  bir "Konu" sütunu vardı ve kaldırılmıştı: başlık çoğu kayıtta hizmet
  türünün tekrarıydı ve satırı boşuna iki katına çıkarıyordu. Mockup
  konuyu geri istedi; tekrarın kendisi burada ayıklanıyor — başlık
  hizmet türüyle aynıysa (büyük/küçük harf ve boşluk farkı dahil) alt
  satır yazılmıyor. Başlık boşsa hizmet türü başlığa çıkıyor.
*/
const sade = (metin: string) => metin.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

export function talepKonusu(baslik?: string | null, hizmet?: string | null): { konu: string; alt: string | null; bos: boolean } {
  const b = baslik?.trim() ?? "";
  const h = hizmet?.trim() ?? "";
  if (!b) return h ? { konu: h, alt: null, bos: false } : { konu: "Konu belirtilmedi", alt: null, bos: true };
  return { konu: b, alt: h && sade(h) !== sade(b) ? h : null, bos: false };
}
