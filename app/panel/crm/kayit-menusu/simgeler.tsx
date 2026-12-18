/*
  Dişli menüsünün çizgi simgeleri (onaylı mockup: dış bağlantı, kalem,
  zil, kişi, belge, paylaş, çöp kutusu). Lucide çizgi diliyle aynı ölçü
  (24 kutu, 1.75 çizgi); renk metinden (currentColor), koyu temada
  ayrıca tanım gerekmiyor. Ekran okuyucuya kapalı: anlamı yanındaki
  metin taşıyor.
*/
const YOLLAR: Record<string, string[]> = {
  ac: ["M14 4h6v6", "M10 14 20 4", "M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"],
  duzenle: ["M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"],
  yorum: ["M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z", "M8.5 11h7", "M8.5 14h4"],
  hatirlatici: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
  ata: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 7a4 4 0 1 0 0 .01", "M19 8v6", "M22 11h-6"],
  teklif: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z", "M14 3v6h6", "M12 18v-6", "M9 15h6"],
  sozlesme: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z", "M14 3v6h6"],
  donustur: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z", "M14 3v6h6", "M9 15h6", "M13 12l3 3-3 3"],
  gonder: ["M18 8a3 3 0 1 0 0-.01", "M6 15a3 3 0 1 0 0-.01", "M18 22a3 3 0 1 0 0-.01", "M8.6 13.5l6.8 4", "M15.4 6.5l-6.8 4"],
  /* Sözleşme linki oluştur: zincir halkası (Lucide "link"). */
  baglanti: ["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"],
  talep: ["M3 12h13", "M12 7l5 5-5 5", "M21 4v16"],
  is: ["M3 12h13", "M12 7l5 5-5 5", "M21 4v16"],
  revizyonlar: ["M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5", "M12 7v5l3 2"],
  /* İş: sorumlu değiştir (kişi) ve aşamayı güncelle (katmanlar, Lucide "layers"). */
  sorumlu: ["M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M12 7a4 4 0 1 0 0 .01"],
  asama: ["m12 2 9 5-9 5-9-5Z", "m3 12 9 5 9-5", "m3 17 9 5 9-5"],
  birak: ["M5 12h14"],
  arsivle: ["M3 4h18v4H3z", "M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8", "M10 12h4"],
  kapat: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M15 9l-6 6", "M9 9l6 6"],
  sil: ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6", "M10 11v6", "M14 11v6"],
  /* Finans satırları (09.12.2026): cari ekstre (liste belgesi), tahsilat ve ödeme (kart), müşteri (kişi), arşivden çıkar (geri ok), PDF (belge), bağlı kaynak (ok). */
  ekstre: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z", "M14 3v6h6", "M8 13h8", "M8 17h5"],
  tahsilat: ["M2 7h20v12H2z", "M2 11h20", "M6 15h4"],
  odeme: ["M2 7h20v12H2z", "M2 11h20", "M6 15h4"],
  musteri: ["M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M12 7a4 4 0 1 0 0 .01"],
  geri: ["M9 14 4 9l5-5", "M4 9h11a5 5 0 0 1 0 10h-3"],
  pdf: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z", "M14 3v6h6", "M9 15h6"],
  kaynak: ["M3 12h13", "M12 7l5 5-5 5", "M21 4v16"],
  yansit: ["M3 12h13", "M12 7l5 5-5 5", "M21 4v16"],
};

export function EylemSimgesi({ anahtar }: { anahtar: string }) {
  const yollar = YOLLAR[anahtar] ?? YOLLAR.ac;
  return (
    <svg className="kayit-menu-simge" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {yollar.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

export function DisliSimgesi() {
  return (
    <svg className="kayit-disli-simge" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
