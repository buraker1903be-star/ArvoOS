/*
  ROTA BAŞINA ORTAK KONTROL KAYDI (29.11.2026, 2. tur).

  Brief her rota için hangi ortak bileşenlerin kullanıldığının
  kaydedilmesini istiyor. Liste ELLE YAZILMIYOR: kaynaktan çıkarılıyor,
  yoksa bir sonraki değişiklikte sessizce yalan söyler.

  İki ayrı şey sayılıyor ve ayrı sütunlarda gösteriliyor:

    BİLEŞEN  — rotanın kendi dosyalarında çağrılan React bileşeni
               (KArama, KDugme, KSecici, KGirdi, KSecim, KIkonDugme).
               Bunlar davranış da taşıyor: etiket/hata/aria bağı,
               gruplu açılır liste, ikonlu kutu.
    AİLE     — eski adlarla (panel-primary, panel-secondary, …) ya da
               çıplak input/select ile yazılmış, ama konsol kapsamında
               ortak kontrol kuralını ALAN öğeler
               (konsol-bilesen.css'teki bağlama katmanı).

  Üçüncü sütun ORTAK KABUK: bütün rotalar üst çubuğu, sol gezinmeyi ve
  liste–panel düzenini (KonsolArac / KonsolFiltreler) paylaşıyor.

  Kullanım: node scripts/kontrol-envanteri.mjs [cikti.md]
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const fs = req("fs"), path = req("path");

const KOK = "app/panel/platform";
const cikti = process.argv[2];

const BILESENLER = {
  KArama: /<KArama\b/g,
  KSecici: /<KSecici\b/g,
  KSecim: /<KSecim\b/g,
  KGirdi: /<KGirdi\b/g,
  KDugme: /<KDugme\b/g,
  KDugmeBaglanti: /<KDugmeBaglanti\b/g,
  KIkonDugme: /<KIkonDugme\b/g,
};
const AILE = {
  "düğme": /className="[^"]*\bpanel-(primary|secondary|danger|text-link)\b/g,
  "girdi": /<input(?![^>]*type="(checkbox|radio|hidden|range|file|color)")/g,
  "seçim": /<select\b/g,
  "metin alanı": /<textarea\b/g,
};
/* Ortak kabuk bileşenleri: rotanın kendi dosyasında çağrılıyorsa yazılır. */
const KABUK = {
  KonsolArac: /<KonsolArac\b/g,
  KonsolFiltreler: /<KonsolFiltreler\b/g,
  PanelDrawer: /<PanelDrawer\b/g,
};

/* Rota = içinde page.tsx olan dizin; o dizinin KENDİ dosyaları sayılıyor
   (alt rotalar kendi satırında). */
const rotalar = [];
(function gez(d) {
  const girdiler = fs.readdirSync(d, { withFileTypes: true });
  if (girdiler.some((e) => e.isFile() && e.name === "page.tsx")) rotalar.push(d);
  for (const e of girdiler) if (e.isDirectory()) gez(path.join(d, e.name));
})(KOK);

/* page.tsx'i olmayan ama rotaya ait yardımcı dizinler (licenses gibi) en yakın rotaya sayılır. */
const yardimci = [];
(function gez2(d) {
  const girdiler = fs.readdirSync(d, { withFileTypes: true });
  if (!girdiler.some((e) => e.isFile() && e.name === "page.tsx") && girdiler.some((e) => e.isFile() && e.name.endsWith(".tsx"))) yardimci.push(d);
  for (const e of girdiler) if (e.isDirectory()) gez2(path.join(d, e.name));
})(KOK);

const dosyalar = (d) => fs.readdirSync(d, { withFileTypes: true })
  .filter((e) => e.isFile() && (e.name.endsWith(".tsx") || e.name.endsWith(".ts")))
  .map((e) => path.join(d, e.name));

const say = (metin, desenler) => {
  const bulunan = {};
  for (const [ad, dz] of Object.entries(desenler)) {
    const n = (metin.match(dz) || []).length;
    if (n) bulunan[ad] = n;
  }
  return bulunan;
};
const yaz = (o) => Object.entries(o).map(([a, n]) => (n > 1 ? `${a}×${n}` : a)).join(", ") || "—";

const rota = (d) => "/" + d.replace("app/panel/", "").replace(/\/page\.tsx$/, "");
const satirlar = [];
for (const d of [...rotalar].sort()) {
  const metin = dosyalar(d).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  /* Yardımcı dizinleri en yakın üst rotaya ekle. */
  const ekler = yardimci.filter((y) => y.startsWith(d + "/") && !rotalar.some((r) => r !== d && y.startsWith(r + "/")));
  const tam = metin + "\n" + ekler.flatMap(dosyalar).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  satirlar.push({
    rota: rota(d),
    bilesen: say(tam, BILESENLER),
    aile: say(tam, AILE),
    kabuk: say(tam, KABUK),
    ekler: ekler.map((e) => e.replace(KOK + "/", "")),
  });
}

const md = [
  "| Rota | Bileşen (davranış taşıyan) | Aile (bağlama katmanı) | Ortak kabuk |",
  "|---|---|---|---|",
  ...satirlar.map((s) => `| \`${s.rota}\`${s.ekler.length ? ` <br><small>+ ${s.ekler.join(", ")}</small>` : ""} | ${yaz(s.bilesen)} | ${yaz(s.aile)} | ${yaz(s.kabuk)} |`),
].join("\n");

const toplamB = satirlar.reduce((n, s) => n + Object.values(s.bilesen).reduce((a, b) => a + b, 0), 0);
const toplamA = satirlar.reduce((n, s) => n + Object.values(s.aile).reduce((a, b) => a + b, 0), 0);
const ozet = `\n${satirlar.length} rota · ${toplamB} bileşen çağrısı · ${toplamA} öğe bağlama katmanından.`;
if (cikti) { fs.writeFileSync(cikti, md + "\n" + ozet + "\n"); console.log("yazıldı:", cikti); }
console.log(md);
console.log(ozet);
