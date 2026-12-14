/*
  GERÇEK ArvoAI DENEMESİ (14.12.2026). Önizleme kayıtlı yanıtla çalışıyor
  (scripts/onizleme/docentlik-arvoai.ts); bu betik yeni bir ÜAK PDF'iyle
  GERÇEK model çağrısını uygulamanın kullandığı kodun aynısıyla yapar ve
  sonucu ayrı raporlar: PDF sayfa metni (lib/pdf/sayfa-metni) →
  kriterTaslagiCikar (lib/docentlik/arvoai) → kurallariDenetle →
  kaynaklariDenetle (her kural sayfa · bent · alıntı).

  Kullanım (anahtar komut satırına ya da çıktıya YAZILMAZ; dosyadan okunur):
    ARVOAI_ANAHTAR_DOSYASI=~/gizli/arvoai.key \
    npx tsx scripts/docentlik-arvoai-dene.ts \
      <tablo.pdf> <tablo_url> "<temel alan>" <çıktı.json> [kilavuz.pdf kilavuz_url]

  Anahtar yoksa çağrı yapılmaz, PDF metni yine çıkarılır ve rapor
  "anahtar yok" der. Çıktıda anahtar, istek başlıkları ya da ham yanıt
  dışında hiçbir sır yoktur.
*/
import fs from "node:fs";
import { register } from "node:module";
import { createHash } from "node:crypto";
import { pdfSayfaMetinleri } from "../lib/pdf/sayfa-metni";
import { kurallariDenetle } from "../lib/docentlik/puan";
import { kaynaklariDenetle } from "../lib/docentlik/kaynak-denetimi";

// "server-only" paketi Next'in kendi derlemesinde çözülüyor; düz Node'da yok.
// arvoai.ts'i bu betikten yükleyebilmek için yalnızca o adı boş modüle
// bağlıyoruz (uygulamadaki koruma değişmiyor).
register(
  "data:text/javascript," +
    encodeURIComponent(
      'export async function resolve(s,c,n){return s==="server-only"?{url:"data:text/javascript,",shortCircuit:true}:n(s,c)}',
    ),
);

const [tabloYolu, tabloUrl, temelAlan, cikti, kilavuzYolu, kilavuzUrl] = process.argv.slice(2);
if (!tabloYolu || !tabloUrl || !temelAlan || !cikti) {
  console.error("Kullanım: <tablo.pdf> <tablo_url> \"<temel alan>\" <çıktı.json> [kilavuz.pdf kilavuz_url]");
  process.exit(2);
}
if (process.env.ARVOAI_ANAHTAR_DOSYASI && !process.env.ARVOAI_ANTHROPIC_API_KEY) {
  process.env.ARVOAI_ANTHROPIC_API_KEY = fs.readFileSync(process.env.ARVOAI_ANAHTAR_DOSYASI, "utf8").trim();
}

async function belge(yol: string, url: string, ad: string) {
  const veri = fs.readFileSync(yol);
  if (veri.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error(`${yol} PDF değil.`);
  return { url, ad, sha256: createHash("sha256").update(veri).digest("hex"), sayfalar: pdfSayfaMetinleri(new Uint8Array(veri)).sayfalar };
}

const belgeler = [await belge(tabloYolu, tabloUrl, `ÜAK ${temelAlan} tablosu`)];
if (kilavuzYolu && kilavuzUrl) belgeler.push(await belge(kilavuzYolu, kilavuzUrl, "ÜAK başvuru kılavuzu"));
const rapor: Record<string, unknown> = {
  tarih: new Date().toISOString(), temelAlan,
  belgeler: belgeler.map((b) => ({ url: b.url, sha256: b.sha256, sayfa: b.sayfalar.length, karakter: b.sayfalar.map((s) => s.length) })),
};
const { arvoaiDurumu, kriterTaslagiCikar } = await import("../lib/docentlik/arvoai");
const durum = arvoaiDurumu();
rapor.arvoai = { acik: durum.acik, saglayici: durum.saglayici, neden: durum.neden };
if (durum.acik) {
  const bas = Date.now();
  try {
    const sonuc = await kriterTaslagiCikar({ temelAlan, belgeler });
    const { kurallar, hatalar } = kurallariDenetle(sonuc.kurallar);
    rapor.sure_ms = Date.now() - bas;
    rapor.model = sonuc.model;
    rapor.sema_hatalari = hatalar;
    if (kurallar) {
      const d = kaynaklariDenetle(kurallar, belgeler);
      rapor.ozet = { madde: kurallar.maddeler.length, kosul: kurallar.kosullar.length, kural: d.sonuclar.length, dogrulandi: d.tamam, sorunlu: d.sorunlu };
      rapor.sorunlu_kurallar = d.sonuclar.filter((r) => r.durum !== "tamam").map((r) => ({ yer: r.yer, etiket: r.etiket, kaynak: r.kaynak, aciklama: r.aciklama }));
      rapor.kurallar = kurallar;
    } else rapor.kurallar_ham = sonuc.kurallar;
  } catch (e) {
    rapor.sure_ms = Date.now() - bas;
    rapor.hata = e instanceof Error ? e.message : String(e);
  }
}
fs.writeFileSync(cikti, JSON.stringify(rapor, null, 2));
console.log(JSON.stringify({ arvoai: rapor.arvoai, belgeler: (rapor.belgeler as { sayfa: number }[]).map((b) => b.sayfa), ozet: rapor.ozet ?? null, hata: rapor.hata ?? null }));
