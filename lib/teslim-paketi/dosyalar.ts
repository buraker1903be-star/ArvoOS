/*
  Teslim paketindeki dosyalar (14.12.2026). Çekmece (istemci) ile paket
  üreticisi (sunucu) aynı listeyi gösterip üretsin diye ayrı ve bağımlılıksız
  bir modülde: paket.ts node:zlib/crypto kullandığı için istemciye giremez.
*/
export const TESLIM_DOSYALARI = [
  { ad: "Metin.docx", tur: "Word" },
  { ad: "Metin.pdf", tur: "PDF" },
  { ad: "Metin (erişilebilir).html", tur: "Erişilebilir HTML" },
  { ad: "Metin.md", tur: "Markdown (düz metin)" },
  { ad: "Teslim bilgisi.txt", tur: "Sürüm ve dosya özetleri" },
] as const;
