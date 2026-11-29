/*
  ARVOLAB KONTROL REFERANSI (29.11.2026).

  Brief üç sütun istiyor; bu betik BİRİNCİ sütunu üretiyor: ArvoLab'ın
  kontrolleri, ArvoLab'ın KENDİ CSS'iyle ve kendi kaynak dosyalarındaki
  markup'la. ArvoLab'ın sunucusu çalıştırılmıyor: o rotalar oturum ve
  Supabase istiyor, referans için ikisi de gereksiz — ölçülen şey
  kontrolün geometrisi ve durumları.

  Markup nereden (elle uydurulmadı):
    arama satırı      app/dashboard/editor/project-filters.tsx
    bağlam seçicisi   app/dashboard/_components/secici.tsx (os5 görünümü)
    form alanı        app/_components/ui/{alan,girdi}.tsx
    düğmeler          app/_components/ui/dugme.tsx

  CSS nereden: ArvoLab deposundaki dosyaların kendisi (kopya yok).
  Açılır liste normalde `popover` ile üst katmanda ve konumu JS'ten
  geliyor; burada JS yok, bu yüzden liste statik olarak düğmenin
  altına konuluyor — ÖLÇÜ ve GÖRÜNÜM aynı, yalnızca konumlandırma
  elle.

  Kullanım: node scripts/arvolab-kontrol-referansi.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

const OS = process.cwd();
const LAB = process.env.LAB ?? path.resolve(OS, "../ArvoLab");
const cikti = process.argv[2];
if (!cikti) { console.error("Kullanım: node scripts/arvolab-kontrol-referansi.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

const oku = (p) => fs.readFileSync(p, "utf8");
const labCss = [
  "app/styles/tokens.css",
  "app/styles/os5-tokens.css",
  "app/styles/os5-bilesenler.css",
  "app/styles/components.css",
].map((f) => oku(path.join(LAB, f))).join("\n");

/* Kareler: konsol sütunlarıyla AYNI dört başlık. */
const KARELER = {
  "1-arac": `
    <div class="ref-kutu">
      <form class="project-filters" role="search">
        <label class="project-filter-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input type="search" placeholder="Başlık ya da üniversite ara" />
        </label>
        <button type="button" class="projects-filter-button">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/></svg>
          Filtreler
        </button>
        <button type="button" class="os5-dugme os5-dugme--birincil">Yeni çalışma</button>
      </form>
    </div>`,
  "2-secici": `
    <div class="ref-kutu ref-uzun">
      <div class="secici os5-secici" data-acik>
        <button type="button" class="secici-dugme" role="combobox" aria-expanded="true">
          <span class="secici-onek">Durum</span>
          <span class="secici-deger">Tüm durumlar</span>
          <svg class="secici-ok" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <ul class="secici-liste ref-liste" role="listbox">
          <li role="presentation" class="secici-grup"><ul role="group">
            <li role="option" aria-selected="true" class="secici-secenek"><span class="secici-secenek-ad">Tüm durumlar</span>
              <svg class="secici-isaret" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 6 9 17l-5-5"/></svg></li>
            <li role="option" aria-selected="false" class="secici-secenek" data-etkin><span class="secici-nokta" data-tone="accent"></span><span class="secici-secenek-ad">Aktif (teslim edilmemiş)</span></li>
          </ul></li>
          <li role="presentation" class="secici-grup"><span class="secici-grup-baslik">Teslim</span><ul role="group">
            <li role="option" aria-selected="false" class="secici-secenek"><span class="secici-nokta" data-tone="danger"></span><span class="secici-secenek-ad">Teslimi geçmiş</span></li>
            <li role="option" aria-selected="false" class="secici-secenek"><span class="secici-nokta" data-tone="warning"></span><span class="secici-secenek-ad">7 gün içinde teslim</span></li>
          </ul></li>
        </ul>
      </div>
    </div>`,
  "3-form-odak": `
    <div class="ref-kutu ref-form">
      <div class="os5-alan">
        <label class="os5-etiket" for="r1">Çalışma adı<span class="os5-zorunlu">*</span></label>
        <input id="r1" class="os5-girdi ref-odak" value="Deneme çalışması" />
      </div>
      <div class="os5-alan">
        <label class="os5-etiket" for="r2">Atıf stili</label>
        <span class="os5-secim-kap">
          <select id="r2" class="os5-secim"><option>APA 7</option></select>
          <svg class="os5-secim-ok" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>
        </span>
      </div>
      <div class="ref-eylem">
        <button type="button" class="os5-dugme os5-dugme--ikincil">Geri</button>
        <button type="button" class="os5-dugme os5-dugme--birincil">Devam</button>
      </div>
    </div>`,
  "4-form-hata": `
    <div class="ref-kutu ref-form">
      <div class="os5-alan">
        <label class="os5-etiket" for="r3">Çalışma adı<span class="os5-zorunlu">*</span></label>
        <input id="r3" class="os5-girdi" value="Deneme çalışması" />
      </div>
      <div class="os5-alan">
        <label class="os5-etiket" for="r4">E-posta adresi<span class="os5-zorunlu">*</span></label>
        <input id="r4" class="os5-girdi" aria-invalid="true" aria-describedby="r4-hata" value="ad@" />
        <span class="os5-hata-metni" id="r4-hata">Geçerli bir e-posta adresi yazın.</span>
      </div>
      <div class="ref-eylem">
        <button type="button" class="os5-dugme os5-dugme--ikincil">Geri</button>
        <button type="button" class="os5-dugme os5-dugme--birincil">Devam</button>
      </div>
    </div>`,
};

/* Sayfanın kendi kabuğu: ölçüye karışmayan nötr bir zemin ve boşluk. */
const SAYFA = `
  body{margin:0;padding:24px;background:var(--bg);color:var(--ink);font-family:var(--font-inter,Inter),system-ui,sans-serif}
  .ref-kutu{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
  .ref-uzun{display:block;padding-bottom:220px}
  .ref-form{display:grid;gap:20px;max-width:400px}
  .ref-eylem{display:flex;gap:12px}
  /* Odak halkası :focus-visible ile geliyor; karede sabitlensin diye aynı değer elle yazıldı. */
  .ref-odak{border-color:var(--os5-kontrol-odak);box-shadow:var(--os5-odak-halka)}
  /* Liste normalde popover + fixed; JS olmadan düğmenin altına konuluyor. */
  .ref-liste{position:absolute;top:auto;left:auto;margin-top:6px;display:block}
`;

const TEMALAR = ["light", "dark"];
const OLCULER = [{ kod: "masaustu", genislik: 1440, yukseklik: 900 }, { kod: "telefon", genislik: 390, yukseklik: 844 }];

const tarayici = await chromium.launch({ args: ["--no-sandbox"] });
for (const tema of TEMALAR) {
  for (const olcu of OLCULER) {
    const baglam = await tarayici.newContext({ viewport: { width: olcu.genislik, height: olcu.yukseklik }, deviceScaleFactor: 2, colorScheme: tema });
    const sayfa = await baglam.newPage();
    for (const [ad, govde] of Object.entries(KARELER)) {
      await sayfa.setContent(`<!doctype html><html data-theme="${tema}"><head><meta charset="utf-8"><style>${labCss}\n${SAYFA}</style></head><body>${govde}</body></html>`);
      await sayfa.waitForTimeout(250);
      const dosya = `${ad}-arvolab-${tema}-${olcu.kod}.png`;
      await sayfa.locator("body").screenshot({ path: path.join(cikti, dosya) });
      console.log("  ✓", dosya);
    }
    /* Ölçü: ArvoLab'ın arama kutusu ve düğmesi kaç piksel. */
    await sayfa.setContent(`<!doctype html><html data-theme="${tema}"><head><meta charset="utf-8"><style>${labCss}\n${SAYFA}</style></head><body>${KARELER["1-arac"]}</body></html>`);
    const h = async (s) => { const k = await sayfa.locator(s).first().boundingBox(); return k ? Math.round(k.height) : null; };
    console.log(`  ↳ ${tema}/${olcu.kod}: arama ${await h(".project-filter-search")} px · Filtreler ${await h(".projects-filter-button")} px · birincil ${await h(".os5-dugme--birincil")} px`);
    await baglam.close();
  }
}
await tarayici.close();
