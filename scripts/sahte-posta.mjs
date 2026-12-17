/*
  SAHTE E-POSTA SAĞLAYICISI (30.11.2026). Planlı bakım kabulünde
  gerçek müşterilere posta gitmeden e-posta kanalının ölçülebilmesi
  için: `lib/eposta-gonder` taban adresi RESEND_API_URL'den okuyor ve
  bu sunucu Resend'in iki ucunu taklit ediyor (/emails, /emails/batch).

  Neden sahte sağlayıcı, neden "anahtar yok" değil: anahtar yoksa
  gönderim HİÇ denenmiyor (satır bile açılmıyor) ve kanal hatası,
  yeniden deneme, aynı adrese ikinci posta gitmemesi ölçülemiyor.

  Kabul betiği gönderilenleri /__kayit'tan okuyor ve /__ayar ile bir
  adres desenini DÜŞÜRTEBİLİYOR — kanal hatası ve yeniden deneme
  senaryoları böyle kuruluyor.

  node scripts/sahte-posta.mjs [--port=3129]
*/
import { createServer } from "node:http";
import { createHash } from "node:crypto";

const bayrak = (ad, v) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : v;
};
const PORT = Number(bayrak("port", "3129"));

/** Gönderilen her mektup: { kime, konu, an }. Sıra korunuyor. */
const kayit = [];
/** Eşleşen alıcıya 500 dönülür; null ise hepsi başarılı. */
let dusenDesen = null;

const govdeOku = (istek) => new Promise((coz, dusur) => {
  let veri = "";
  istek.on("data", (p) => { veri += p; });
  istek.on("end", () => { try { coz(veri ? JSON.parse(veri) : null); } catch (h) { dusur(h); } });
  istek.on("error", dusur);
});

const dusurulurMu = (kime) => Boolean(dusenDesen) && kime.some((a) => a.includes(dusenDesen));

const sunucu = createServer(async (istek, yanit) => {
  const yol = new URL(istek.url, "http://localhost").pathname;
  const cevap = (kod, govde) => {
    yanit.writeHead(kod, { "Content-Type": "application/json" });
    yanit.end(JSON.stringify(govde));
  };
  try {
    if (yol === "/__kayit" && istek.method === "GET") return cevap(200, { kayit: kayit.map((k) => ({ ...k, ekler: (k.ekler ?? []).map((e) => ({ ad: e.ad, tur: e.tur, boyut: e.boyut, sha256: e.sha256 })) })), dusenDesen });
    if (yol === "/__ek" && istek.method === "GET") {
      const q = new URL(istek.url, "http://localhost").searchParams;
      const ek = kayit[Number(q.get("mektup"))]?.ekler?.[Number(q.get("ek") ?? 0)];
      if (!ek) return cevap(404, { message: "ek yok" });
      yanit.writeHead(200, { "Content-Type": ek.tur || "application/octet-stream" });
      return yanit.end(ek.veri);
    }
    if (yol === "/__sifirla" && istek.method === "POST") { kayit.length = 0; return cevap(200, { ok: true }); }
    if (yol === "/__ayar" && istek.method === "POST") {
      const g = await govdeOku(istek);
      dusenDesen = g?.dusen ?? null;
      return cevap(200, { dusenDesen });
    }
    if (yol === "/emails" && istek.method === "POST") {
      const g = await govdeOku(istek);
      const kime = [].concat(g?.to ?? []);
      if (dusurulurMu(kime)) return cevap(500, { message: "sahte sağlayıcı: geçici hata" });
      /* Ekler (17.12.2026, iş raporu kabulü): adı, türü, boyu ve SHA-256'sı kayıtta; içerik /__ek'ten iner. */
      const ekler = [].concat(g?.attachments ?? []).map((e) => {
        const veri = Buffer.from(String(e?.content ?? ""), "base64");
        return { ad: e?.filename ?? "", tur: e?.content_type ?? "", boyut: veri.length, sha256: createHash("sha256").update(veri).digest("hex"), veri };
      });
      kayit.push({ kime, konu: g?.konu ?? g?.subject ?? "", metin: g?.text ?? "", yanitAdresi: g?.reply_to ?? null, gonderen: g?.from ?? "", ekler, an: new Date().toISOString() });
      return cevap(200, { id: `sahte-${kayit.length}` });
    }
    if (yol === "/emails/batch" && istek.method === "POST") {
      const g = await govdeOku(istek);
      const dilim = [].concat(g ?? []);
      /* Resend toplu ucu dilimi bütün olarak kabul eder ya da
         reddeder; sahte sunucu da öyle davranıyor. */
      if (dilim.some((m) => dusurulurMu([].concat(m?.to ?? [])))) return cevap(500, { message: "sahte sağlayıcı: geçici hata" });
      for (const m of dilim) kayit.push({ kime: [].concat(m?.to ?? []), konu: m?.subject ?? "", an: new Date().toISOString() });
      return cevap(200, { data: dilim.map((_, i) => ({ id: `sahte-toplu-${i}` })) });
    }
    return cevap(404, { message: "bilinmeyen uç" });
  } catch (hata) {
    return cevap(400, { message: String(hata) });
  }
});

sunucu.listen(PORT, "127.0.0.1", () => {
  console.log(`sahte posta sağlayıcısı: http://127.0.0.1:${PORT}`);
});
