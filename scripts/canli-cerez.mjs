/*
  CANLI KONTROLLERİN OTURUM ÇEREZİ (29.11.2026).

  Konsolun ekranları oturum arkasında: canlıya bakan her betik aynı
  çerezi aynı biçimlerde kabul etmeli. Mantık duman-testi.mjs'ten
  buraya alındı; orada tek tek öğrenilmiş iki ders var ve ikisi de
  burada duruyor:

  · ÇEREZ "Copy as cURL" ÇIKTISINDAN DA OKUNUR (24.10.2026). Ham
    çerez dizesini almak DevTools'ta altı adım sürüyor; kullanıcı
    denedi, pano boş kaldı ve "oturum çerezi yok" dedi — yani en çok
    işe yarayan denetim en zor çalıştırılanıydı. Tarayıcıda tek
    adımlı yol var: isteğe sağ tık → "Copy as cURL".

  · DEĞER ÖNCE SINANIR (24.10.2026). Panoda çerez yerine başka bir şey
    olduğunda (bir SQL sonucu yapıştırıldı) her istek
    `invalid header value` ile düşüyor ve betik bunu "240 SAYFA
    ÇÖKÜYOR" diye bildiriyordu; sayfaların hiçbiri denenmemişti.
    Kendinden emin biçimde yanlış sonuç söyleyen denetim, denetimin
    kendisinden kötüdür.
*/
import fs from "node:fs";

export function cerezCoz(ham) {
  const metin = (ham || "").trim();
  if (!metin) return "";
  /* cURL çıktısı: -H 'cookie: …' / -H "Cookie: …" / --header 'cookie: …'
     Tek ve çift tırnağın ikisi de (Windows'ta çift tırnak çıkıyor). */
  const basliktan = metin.match(/-{1,2}(?:H|header)\s+(['"])\s*cookie\s*:\s*([\s\S]*?)\1/i);
  if (basliktan) return basliktan[2].trim();
  /* Bazı tarayıcılar çerezi -b / --cookie ile veriyor. */
  const bayraktan = metin.match(/-{1,2}(?:b|cookie)\s+(['"])([\s\S]*?)\1/i);
  if (bayraktan) return bayraktan[2].trim();
  /* cURL komutu ama çerez yok: kullanıcıya sebebini söyle. */
  if (/^\s*curl\b/i.test(metin)) return "";
  return metin;
}

/* HTTP başlık değeri tek satırdır ve kontrol karakteri taşımaz; çerez
   de en az bir `ad=değer` çifti içerir. */
const BASLIKTA_YASAK = /[\u0000-\u001f\u007f]/;

export function cerezKusuru(cerez) {
  if (BASLIKTA_YASAK.test(cerez)) return "satır sonu ya da kontrol karakteri içeriyor (HTTP başlığına konamaz)";
  if (!cerez.includes("=")) return "`ad=değer` çifti yok";
  return null;
}

/**
 * Çerezi ortamdan ya da dosyadan çözer; kusurluysa SEBEBİNİ yazıp
 * 2 ile çıkar. `komut` hata metnindeki örnek çağrı.
 */
export function cerezAl({ cerezDosyasi, komut = "npm run duman" } = {}) {
  const ham = cerezDosyasi ? fs.readFileSync(cerezDosyasi, "utf8") : process.env.ARVO_COOKIE || "";
  const cerez = cerezCoz(ham);
  if (!cerez) {
    const curlVerildi = /^\s*curl\b/i.test((ham || "").trim());
    console.error(
      curlVerildi
        ? "✗ Verilen cURL komutunda `cookie` başlığı yok.\n"
          + "  Oturum açıkken bir PANEL isteğini kopyalayın (ör. /panel/finance);\n"
          + "  statik dosya isteklerinde çerez başlığı bulunmaz."
        : "✗ Oturum çerezi yok.\n"
          + "  EN KOLAY YOL: tarayıcıda panel açıkken DevTools → Network →\n"
          + "  bir panel isteğine sağ tık → Copy → Copy as cURL, sonra:\n"
          + `    ARVO_COOKIE="$(pbpaste)" ${komut}\n`
          + "  Ham çerez dizesi de kabul ediliyor (--cerez-dosyasi ile dosyadan).",
    );
    process.exit(2);
  }
  const kusur = cerezKusuru(cerez);
  if (kusur) {
    console.error(
      `✗ Verilen değer çerez değil: ${kusur}.\n`
      + `  Gelen (ilk 60 karakter): ${JSON.stringify(cerez.slice(0, 60))}\n`
      + "  Panoda çerez yerine başka bir şey olabilir (ör. bir sorgu sonucu).\n"
      + "  DevTools → Network → bir PANEL isteğine sağ tık → Copy → Copy as cURL.",
    );
    process.exit(2);
  }
  return cerez;
}
