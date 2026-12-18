/*
  Detay bölümlerinin çizgi simgeleri (onaylı mockup; Lucide çizgi dili,
  24 kutu, 1.75 çizgi). Renk metinden; ekran okuyucuya kapalı.
*/
const YOL: Record<string, string[]> = {
  belge: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z", "M14 3v6h6", "M8 13h8", "M8 17h5"],
  bilgi: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M12 16v-4", "M12 8h.01"],
  kunye: ["M2 10 12 5l10 5-10 5z", "M6 12v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"],
  ucret: ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3", "M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6", "M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"],
  odeme: ["M3 6h18v12H3z", "M3 10h18", "M7 15h4"],
  takvim: ["M4 5h16v15H4z", "M4 9h16", "M8 3v4", "M16 3v4"],
  imza: ["M3 20c3-1 4-4 6-8 1.5-3 3-5 5-5 1.6 0 2 1.5 1 3-1.5 2.3-5 4-5 7 0 1.5 1 2 2.5 2 2 0 3.5-1.5 4.5-3", "M3 20h18"],
  plan: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  kisi: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8"],
  eposta: ["M3 5h18v14H3z", "m3 6 9 7 9-7"],
  telefon: ["M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"],
  kurum: ["M3 21h18", "M5 21V7l7-4 7 4v14", "M9 9h.01M15 9h.01M9 13h.01M15 13h.01M9 17h.01M15 17h.01"],
  baglanti: ["M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7", "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"],
  dis: ["M14 4h6v6", "M10 14 20 4", "M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"],
  kalem: ["M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"],
};

export function DetaySimgesi({ ad, className = "detay-simge" }: { ad: keyof typeof YOL | string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {(YOL[ad] ?? YOL.belge).map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
