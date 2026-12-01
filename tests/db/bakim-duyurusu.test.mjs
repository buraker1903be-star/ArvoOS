// PLANLI BAKIM DUYURUSU (30.11.2026): tablonun kendi uyguladığı üç
// kural ve kim okuyabildiği.
//
// Ekran ve sunucu işlemi yetkiyi ayrıca doğruluyor, ama RLS asıl
// katman: duyuru ve teslim kayıtları kurucudan başka kimseye
// görünmemeli. Tekillik kısıtları da burada sınanıyor çünkü
// yinelenen bildirimi önleyen şey onlar: çift tıklama ikinci duyuru
// açmasın diye `istek_anahtari`, işin yeniden denenmesi aynı alıcıya
// ikinci bildirim yazmasın diye (duyuru, kanal, hedef).
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000bd001";
const SAHIP = "00000000-0000-4000-8000-0000000bd002";
const ARVO = "00000000-0000-4000-8000-0000000bd0a0";
const MUSTERI = "00000000-0000-4000-8000-0000000bd0a1";
const DUYURU = "00000000-0000-4000-8000-0000000bd0d1";

let db;
before(async () => { db = await veritabani(); });

const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values
      ('${KURUCU}', 'kurucu.bd@example.com'),
      ('${SAHIP}', 'sahip.bd@example.com');
    insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict do nothing;
    insert into public.organizations (id, name, slug, status, plan_code) values
      ('${ARVO}', 'Arvo BD', 'arvo-os', 'active', 'starter'),
      ('${MUSTERI}', 'Müşteri BD', 'musteri-bd', 'active', 'starter');
    insert into public.organization_memberships (organization_id, user_id, role) values
      ('${ARVO}', '${KURUCU}', 'owner'),
      ('${MUSTERI}', '${SAHIP}', 'owner');
  `);
}

describe("planlı bakım duyurusu", () => {
  before(tohum);

  test("geçersiz aralık ve tanınmayan ürün veritabanında reddediliyor", async () => {
    await islem(db, async () => {
      await rol(db, "postgres");
      /* Bitiş başlangıca eşit ya da ondan önceyse kayıt açılmıyor:
         sunucu işlemi de reddediyor (bakimDogrula) ama kısıt son söz. */
      await reddedilir(db, `
        insert into public.platform_bakim_duyurulari (istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values (gen_random_uuid(), 'Ters aralık', 'metin', '2026-12-03T04:00:00+03', '2026-12-03T02:00:00+03', array['arvolab'], '${KURUCU}')
      `, [], /platform_bakim_araligi/);
      await reddedilir(db, `
        insert into public.platform_bakim_duyurulari (istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values (gen_random_uuid(), 'Boş hedef', 'metin', '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array[]::text[], '${KURUCU}')
      `, [], /platform_bakim_urunleri/);
      /* Kod adı: ürün ArvoCal, kodu 'randevu' (AGENTS.md). Metinden
         gelen 'arvocal' kabul edilmiyor — yazım hatası sessizce
         kimseye ulaşmayan bir duyuru üretirdi. */
      await reddedilir(db, `
        insert into public.platform_bakim_duyurulari (istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values (gen_random_uuid(), 'Yanlış kod', 'metin', '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvocal'], '${KURUCU}')
      `, [], /platform_bakim_urunleri/);
    });
  });

  test("aynı istek anahtarı ikinci duyuru açmıyor (çift tıklama)", async () => {
    await islem(db, async () => {
      await rol(db, "postgres");
      await db.exec(`
        insert into public.platform_bakim_duyurulari (id, istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values ('${DUYURU}', '11111111-1111-4111-8111-111111111111', 'ArvoLab bakımı', 'metin',
                '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab','randevu'], '${KURUCU}');
      `);
      await reddedilir(db, `
        insert into public.platform_bakim_duyurulari (istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values ('11111111-1111-4111-8111-111111111111', 'ArvoLab bakımı', 'metin',
                '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab'], '${KURUCU}')
      `, [], /istek_anahtari/);
    });
  });

  test("aynı alıcıya aynı kanaldan ikinci gönderim yazılamıyor", async () => {
    await islem(db, async () => {
      await rol(db, "postgres");
      await db.exec(`
        insert into public.platform_bakim_duyurulari (id, istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values ('${DUYURU}', gen_random_uuid(), 'ArvoLab bakımı', 'metin',
                '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab','randevu'], '${KURUCU}');
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum, kurum_id)
        values ('${DUYURU}', 'panel', '${MUSTERI}', 'tamam', '${MUSTERI}');
      `);
      /* İKİ HEDEF ÜRÜNDE BULUNAN ALICI: duyuru 'arvolab' ve 'randevu'
         hedefli, kurum ikisine de abone. Aynı kanalda ikinci satır
         açılamıyor — kişi aynı duyuruyu iki kez almıyor. */
      await reddedilir(db, `
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum, kurum_id)
        values ('${DUYURU}', 'panel', '${MUSTERI}', 'gonderiliyor', '${MUSTERI}')
      `, [], /platform_bakim_gonderim_tekil/);
      /* Kanal AYRI: panelden gitmiş olması e-postayı engellemiyor. */
      await db.exec(`
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum, kurum_id)
        values ('${DUYURU}', 'eposta', '${MUSTERI}', 'hata', '${MUSTERI}');
      `);
      const sayim = await tek(`select count(*)::int as n from public.platform_bakim_gonderimleri where duyuru_id = '${DUYURU}'`);
      assert.equal(sayim.n, 2);
    });
  });

  test("duyuruyu ve teslim özetini yalnızca kurucu okuyor", async () => {
    await islem(db, async () => {
      await rol(db, "postgres");
      await db.exec(`
        insert into public.platform_bakim_duyurulari (id, istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values ('${DUYURU}', gen_random_uuid(), 'ArvoLab bakımı', 'metin',
                '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab'], '${KURUCU}');
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum, kurum_id) values
          ('${DUYURU}', 'panel', '${MUSTERI}', 'tamam', '${MUSTERI}'),
          ('${DUYURU}', 'eposta', '${MUSTERI}', 'hata', '${MUSTERI}');
      `);

      await rol(db, "authenticated", KURUCU);
      const kurucu = await tek(`select count(*)::int as n from public.platform_bakim_duyurulari where id = '${DUYURU}'`);
      assert.equal(kurucu.n, 1);
      /* Özet GÖRÜNÜMÜ security_invoker: kurucunun yetkisiyle işliyor
         ve kanal başına tek satır veriyor — ekran gönderim
         satırlarının tamamını çekmiyor. */
      const ozet = (await db.query(`select kanal, tamam, hata, suruyor from public.platform_bakim_ozeti where duyuru_id = '${DUYURU}' order by kanal`)).rows;
      assert.deepEqual(ozet, [
        { kanal: "eposta", tamam: 0, hata: 1, suruyor: 0 },
        { kanal: "panel", tamam: 1, hata: 0, suruyor: 0 },
      ]);

      /* Kiracının Kurum Sahibi: bakım kayıtları konsolun verisi,
         kiracıya kapalı. Görünüm invoker olmasaydı tablo RLS'ini
         atlar ve teslim sayıları buraya sızardı. */
      await rol(db, "authenticated", SAHIP);
      const sahip = await tek(`select count(*)::int as n from public.platform_bakim_duyurulari`);
      assert.equal(sahip.n, 0);
      const sahipOzet = await tek(`select count(*)::int as n from public.platform_bakim_ozeti`);
      assert.equal(sahipOzet.n, 0);
      const sahipGonderim = await tek(`select count(*)::int as n from public.platform_bakim_gonderimleri`);
      assert.equal(sahipGonderim.n, 0);
    });
  });

  test("teslim kaydını kurucu bile elle yazamıyor ya da düzeltemiyor", async () => {
    await islem(db, async () => {
      await rol(db, "postgres");
      await db.exec(`
        insert into public.platform_bakim_duyurulari (id, istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
        values ('${DUYURU}', gen_random_uuid(), 'ArvoLab bakımı', 'metin',
                '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab'], '${KURUCU}');
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum, kurum_id)
        values ('${DUYURU}', 'eposta', '${MUSTERI}', 'hata', '${MUSTERI}');
      `);
      /* Teslim durumu bir ÖLÇÜM: düşen bir kanalı "tamam" yapmak,
         ekranın gerçek sonucu yansıtmasını bitirirdi. Satırları
         yalnızca sunucu anahtarı yazıyor. */
      await rol(db, "authenticated", KURUCU);
      /* YETKİ KATMANI ÖNCE DEVREYE GİRİYOR (20261130223346'dan beri).
         Eskiden bu UPDATE sessizce SIFIR SATIR döndürüyordu: hak
         authenticated'ta duruyordu (Supabase varsayılanı) ve satırı
         yalnızca RLS eliyordu. Artık hak alındığı için sorgu 42501
         ile reddediliyor — "sildim ama silinmedi" izlenimi veren
         sessiz eleme yerine açık ret. */
      await reddedilir(db,
        `update public.platform_bakim_gonderimleri set durum = 'tamam' where duyuru_id = $1`,
        [DUYURU], /permission denied for table platform_bakim_gonderimleri/);
      await reddedilir(db, `
        insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum)
        values ('${DUYURU}', 'panel', '${MUSTERI}', 'tamam')
      `, [], /row-level security|permission denied/);
    });
  });
});
