import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PRODUCTS } from "../../lib/products";
import { katalogKur, type UrunKatalogSatiri } from "../../lib/urun-katalogu-cekirdek";
import { URUN_BAGIMLILIKLARI } from "../../lib/urun-tanimi";

/*
  ÜRÜN KATALOĞU: KODDA TANIMLI LİSTE + PANELDEN TANIMLANANLAR.

  Ürün eklemek 29.11.2026'ya kadar bir dağıtım işiydi. Katalog artık
  tabloda (platform_urunleri) ama kodda tanımlı dört ürünün adı ve
  rozeti kodda kaldı — arka plan işleri ve e-posta şablonları kataloğu
  okumadan ada ulaşmak zorunda (lib/products.ts'teki katman notu).

  Bu testler o ikiliğin iki kuralını sabitliyor:
   1. Kodda tanımlı üründe KOD kazanır (tablodaki satır ne derse desin).
   2. Katalog okunamazsa liste kodda tanımlı dörtle kurulur, "ürün yok"
      denmez.
*/

const satir = (artir: Partial<UrunKatalogSatiri> & { kod: string }): UrunKatalogSatiri => ({
  ad: "Ad", rozet: "XX", aciklama: "", adres: null, kopru_adresi: null, kopru_sir_degiskeni: null,
  kodda_tanimli: false, cekirdek: false, acik: true, sira: 100, ...artir,
});

test("katalog okunamazsa kodda tanımlı ürünler listede kalıyor", () => {
  const katalog = katalogKur(null);
  assert.equal(katalog.okunabildi, false);
  assert.deepEqual(katalog.hepsi.map((u) => u.kod), PRODUCTS.map((u) => u.code));
  /* Adlar da kodda: ekran "ürün yok" ya da kod yazmıyor. */
  assert.equal(katalog.ad("arvolab"), "ArvoLab");
});

test("panelden tanımlanan ürün listeye giriyor, sıraya göre", () => {
  const katalog = katalogKur([
    ...PRODUCTS.map((u, i) => satir({ kod: u.code, ad: u.name, rozet: u.badge, kodda_tanimli: true, cekirdek: u.code === "arvoos", sira: (i + 1) * 10 })),
    satir({ kod: "arvodesk", ad: "ArvoDesk", rozet: "DK", aciklama: "Masaüstü destek", sira: 25 }),
  ]);
  assert.equal(katalog.okunabildi, true);
  assert.deepEqual(katalog.hepsi.map((u) => u.kod), ["arvoos", "arvolab", "arvodesk", "arc", "randevu"]);
  assert.equal(katalog.ad("arvodesk"), "ArvoDesk");
  const desk = katalog.bul("arvodesk")!;
  assert.equal(desk.koddaTanimli, false);
  assert.equal(desk.aciklama, "Masaüstü destek");
});

/*
  TABLODAKİ AD KODDA TANIMLI ÜRÜNÜ EZEMEZ. Sebep: productName() (saf,
  eşzamanlı) cron e-postasında ve ödeme bildiriminde kullanılıyor ve
  kataloğu okumuyor. Tablo kazansaydı aynı ürün bir ekranda "X", bir
  e-postada "ArvoLab" olurdu. Panelden kodda tanımlı ürünün adını
  değiştirmek de bu yüzden kapalı (urun-tanim-actions.ts).
*/
test("kodda tanımlı üründe ad, rozet ve açıklama KODDAN gelir", () => {
  const katalog = katalogKur([
    satir({ kod: "arvolab", ad: "Baska Ad", rozet: "ZZ", aciklama: "baska", kodda_tanimli: true, sira: 20 }),
  ]);
  const lab = katalog.bul("arvolab")!;
  assert.equal(lab.ad, "ArvoLab");
  assert.equal(lab.rozet, "LB");
  assert.equal(lab.aciklama, PRODUCTS.find((u) => u.code === "arvolab")!.description);
});

test("kodda tanımlı ürün de listeden KAPATILABİLİR (satışı durdurmak bir karar)", () => {
  const katalog = katalogKur([
    satir({ kod: "arc", ad: "ArvoARC", rozet: "RC", kodda_tanimli: true, acik: false, sira: 30 }),
  ]);
  assert.ok(!katalog.hepsi.some((u) => u.kod === "arc"), "kapalı ürün açık listede olmamalı");
  /* Yönetim ekranı kapalıları da çiziyor: gizlenen satır yönetilemeyen satırdır. */
  assert.ok(katalog.tumu.some((u) => u.kod === "arc"));
});

test("ek ürünler çekirdeği dışlıyor (organization_product_licenses'ın kümesi)", () => {
  const katalog = katalogKur([
    ...PRODUCTS.map((u, i) => satir({ kod: u.code, ad: u.name, rozet: u.badge, kodda_tanimli: true, cekirdek: u.code === "arvoos", sira: (i + 1) * 10 })),
    satir({ kod: "arvodesk", ad: "ArvoDesk", rozet: "DK", sira: 50 }),
  ]);
  assert.ok(!katalog.ek.some((u) => u.cekirdek));
  assert.ok(!katalog.ek.some((u) => u.kod === "arvoos"));
  assert.ok(katalog.ek.some((u) => u.kod === "arvodesk"));
});

test("katalogda olmayan kod için ad = kodun kendisi (boş etiket yok)", () => {
  assert.equal(katalogKur([]).ad("yokboyle"), "yokboyle");
});

test("panelden girilen adresin host'u ayrıştırılıyor; bozuk adres yok sayılıyor", () => {
  const katalog = katalogKur([
    satir({ kod: "arvodesk", adres: "https://desk.arvo-os.com/giris" }),
    satir({ kod: "bozuk", rozet: "BZ", adres: "desk.arvo-os.com" }),
  ]);
  assert.equal(katalog.bul("arvodesk")!.adres?.host, "desk.arvo-os.com");
  assert.equal(katalog.bul("bozuk")!.adres, null);
});

test("köprü ayarı yalnızca adres girildiğinde var sayılıyor", () => {
  const katalog = katalogKur([
    satir({ kod: "a", rozet: "A1", kopru_sir_degiskeni: "A_SECRET" }),
    satir({ kod: "b", rozet: "B1", kopru_adresi: "https://b.arvo-os.com/k", kopru_sir_degiskeni: "B_SECRET" }),
  ]);
  /* Adres olmadan anahtar bir köprü değil: yoklanacak bir uç yok. */
  assert.equal(katalog.bul("a")!.kopru, null);
  assert.deepEqual(katalog.bul("b")!.kopru, { adres: "https://b.arvo-os.com/k", sirDegiskeni: "B_SECRET" });
});

/*
  MIGRATION'DAKİ TOHUM KODDAKİ LİSTEYLE AYNI OLMALI.

  Tohum satırları yabancı anahtarların dayanağı; adları da kodla aynı
  yazıldı ki SQL'den okuyan bir rapor kodla aynı adı görsün. Ayrışırsa
  aynı ürün iki yerde iki adla durur — bu depoda tam bu sınıf hata
  (ArvoCal / randevu) bir kez yaşandı.
*/
test("migration tohumu = kodda tanımlı ürün listesi", () => {
  const klasor = path.resolve(import.meta.dirname, "../../supabase/migrations");
  const dosya = readdirSync(klasor).find((ad) => ad.endsWith("_panelden_urun_tanimi.sql"))!;
  const metin = readFileSync(path.join(klasor, dosya), "utf8");
  const tohum = metin.slice(metin.indexOf("insert into public.platform_urunleri (kod, ad, rozet"));
  for (const urun of PRODUCTS) {
    const satirDeseni = new RegExp(`'${urun.code}',\\s*'${urun.name}',\\s*'${urun.badge}',\\s*'${urun.description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}'`);
    assert.match(tohum, satirDeseni, `${urun.code} tohumu kodla uyuşmuyor`);
  }
});

/*
  SİLME ENGELİ, YABANCI ANAHTARLARIN TAMAMINI KAPSAMALI (AGENTS.md:
  silme engeli kaskat yüzeyi kadar geniş olmalı). Liste eksik kalırsa
  kurucu yabancı anahtarın çıplak hatasıyla karşılaşır ve hangi kaydın
  engellediğini öğrenemez.
*/
test("silme engelinin listesi = migration'daki yabancı anahtarlar", () => {
  const klasor = path.resolve(import.meta.dirname, "../../supabase/migrations");
  const dosya = readdirSync(klasor).find((ad) => ad.endsWith("_panelden_urun_tanimi.sql"))!;
  const metin = readFileSync(path.join(klasor, dosya), "utf8");
  const tablolar = [...metin.matchAll(/alter table public\.(\w+)\s*\n\s*add constraint \w+_urun_fkey/g)].map((m) => m[1]);
  assert.ok(tablolar.length >= 7, "yabancı anahtarlar bulunamadı");
  assert.deepEqual([...tablolar].sort(), URUN_BAGIMLILIKLARI.map((b) => b.tablo).sort());
});
