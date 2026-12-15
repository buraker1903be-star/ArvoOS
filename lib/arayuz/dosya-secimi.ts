/*
  DOSYA SEÇİMİNİN DENETİMİ (15.12.2026, ortak dosya seçici:
  app/panel/components/ui/dosya-secici.tsx). Saf: tarayıcıdaki File
  nesnesi değil ad/boyut/tür üçlüsü alır, birim testi bunu sabitler.

  Eskiden dosya alanları yalnızca yerel `<input type="file">` idi: seçilen
  dosyanın boyutu da, sınırı aşıp aşmadığı da ancak gönderimden sonra
  sunucunun hatasıyla öğreniliyordu (Doçentlik'te 5 MB'ı aşan PDF'ler
  ArvoAI'ya gitmeden reddediliyor ama personel bunu yükleme bitince
  görüyordu). Sunucu aynı sınırı yine kendisi uygular; buradaki denetim
  yalnızca erken söyler.
*/

export type SecilenDosya = { ad: string; boyut: number; tur: string };

export type DosyaKurali = {
  /** "pdf": türü application/pdf ya da adı .pdf ile biten dosya. Boşsa tür sorulmaz. */
  tur?: "pdf";
  enCokAdet?: number;
  /** Bayt. */
  toplamSinir?: number;
};

export type DosyaSecimiSonucu = { toplam: number; hata: string | null };

/** Türkçe boyut yazısı: 812 B, 64 KB, 2,4 MB (1024 tabanlı; sunucu sınırı da öyle). */
export function boyutYazisi(bayt: number): string {
  if (bayt < 1024) return `${bayt} B`;
  if (bayt < 1024 * 1024) return `${Math.max(1, Math.round(bayt / 1024))} KB`;
  const mb = bayt / (1024 * 1024);
  return `${(Math.round(mb * 10) / 10).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`;
}

const pdfMi = (d: SecilenDosya) => d.tur === "application/pdf" || /\.pdf$/i.test(d.ad);

/** Seçimin toplam boyutu ve (varsa) İLK hata. Boş seçim hata değildir; düğmeyi `required` kapatır. */
export function dosyaSecimiDenetle(dosyalar: SecilenDosya[], kural: DosyaKurali): DosyaSecimiSonucu {
  const toplam = dosyalar.reduce((t, d) => t + d.boyut, 0);
  if (kural.tur === "pdf") {
    const yanlis = dosyalar.filter((d) => !pdfMi(d));
    if (yanlis.length) return { toplam, hata: `Yalnızca PDF yüklenir: ${yanlis.map((d) => d.ad).join(", ")}` };
  }
  const bos = dosyalar.filter((d) => d.boyut === 0);
  if (bos.length) return { toplam, hata: `Boş dosya: ${bos.map((d) => d.ad).join(", ")}` };
  if (kural.enCokAdet != null && dosyalar.length > kural.enCokAdet) {
    return { toplam, hata: `Bir seferde en çok ${kural.enCokAdet} dosya seçilir (${dosyalar.length} seçildi).` };
  }
  if (kural.toplamSinir != null && toplam > kural.toplamSinir) {
    return { toplam, hata: `Dosyaların toplamı ${boyutYazisi(kural.toplamSinir)}'ı geçmemeli (seçilen ${boyutYazisi(toplam)}).` };
  }
  return { toplam, hata: null };
}
