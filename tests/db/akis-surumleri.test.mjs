/*
  İŞ AKIŞI SÜRÜMLERİ VE HİZMETE ÖZEL ALANLAR (20261212235711).

  Sınananlar:
  1. MEŞRU yol: Kurum Sahibi taslağı yayımlar (1. sürüm); yeni iş o
     sürümden doğru sıra, rol, termin ve zorunlulukla açılır ve sürümü
     saklar.
  2. Taslak düzenlenip YAYIMLANMADAN açılan iş hâlâ 1. sürümle açılır;
     2. sürüm yayımlanınca mevcut işin görevleri aynen kalır, yeni iş
     2. sürümle açılır.
  3. Hiç yayımlanmamış tür eski davranışı sürdürür (taslak liste).
  4. Yayın kuralları: aynı taslak ikinci kez yayımlanmaz, boş liste
     yayımlanmaz, personel ve anon yayımlayamaz, sürüm tablosuna
     istemciden yazılamaz.
  5. Zorunlu görev işten kaldırılamaz, zorunluluğu değiştirilemez, bitmeden
     iş "Tamamlandı"ya alınamaz; bitince alınır. İşin sürüm bağı istemciden
     değişmez.
  6. Türü değiştirmek de yayımlanan sürümü kullanır ve bağı günceller.
  7. Hizmete özel alanlar: herkes okur, yalnızca owner/admin yazar; seçim
     alanı en az iki seçenek ister.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000c901";
const SAHIP = "00000000-0000-4000-8000-00000000c911";
const YONETICI = "00000000-0000-4000-8000-00000000c912";
const PERSONEL = "00000000-0000-4000-8000-00000000c913";

let db;
/* Sonraki senaryoların üstüne kurduğu yayınlar kalıcı olmalı: işlem geri alınmaz. */
async function kalici(kullanici, isle) {
  await db.exec("begin");
  try {
    await rol(db, "authenticated", kullanici);
    const sonuc = await isle();
    await db.exec("commit");
    return sonuc;
  } catch (hata) {
    await db.exec("rollback");
    throw hata;
  } finally {
    await db.exec("reset role");
  }
}
const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const gorevler = async (is) => (await db.query(
  `select title, sorumlu_rol, zorunlu, due_date::text as termin from public.operation_steps where workflow_id = $1 order by sort_order`, [is])).rows;
const isAc = async (baslik, tur, baslangic = "2027-01-04") => (await tek(
  `insert into public.operation_workflows (organization_id, title, status, created_by, step_template_set, start_date)
   values ($1, $2, 'planned', $3, $4, $5) returning id`, [KURUM, baslik, SAHIP, tur, baslangic])).id;

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${SAHIP}','s@x.com'),('${YONETICI}','y@x.com'),('${PERSONEL}','p@x.com');
    insert into public.plans (code,name,description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${YONETICI}','admin'),('${KURUM}','${PERSONEL}','member');
    insert into public.organization_step_template_sets (organization_id, code, name, sort_order, is_default, is_active) values
      ('${KURUM}','web','Web Sitesi',10,true,true),('${KURUM}','eski','Eski Tür',20,false,true),('${KURUM}','bos','Boş',30,false,true);
    insert into public.organization_step_templates (organization_id, set_code, code, title, phase_title, sort_order, day_offset, hedef_sure_gun, sorumlu_rol, zorunlu, is_active) values
      ('${KURUM}','web','kesif','Keşif görüşmesi','Hazırlık',10,2,2,'member',true,true),
      ('${KURUM}','web','tasarim','Tasarım','Üretim',20,7,5,'operasyoncu',false,true),
      ('${KURUM}','web','kontrol','Kalite kontrol','Teslim',30,8,1,'manager',true,true),
      ('${KURUM}','eski','e1','Eski görev','Hazırlık',10,null,null,null,false,true);
  `);
});

describe("yayın ve yeni iş", () => {
  test("Kurum Sahibi yayımlar; yeni iş 1. sürümden sıra, rol, termin ve zorunlulukla açılır", async () => {
    const s = await kalici(SAHIP, async () => (await db.query(`select public.akis_surumu_yayinla('web', 'İlk yayın') as s`)).rows[0].s);
    assert.equal(s.surum, 1);
    assert.equal(s.adim_sayisi, 3);

    const is = await isAc("Kurumsal site", "web");
    assert.deepEqual(await gorevler(is), [
      { title: "Keşif görüşmesi", sorumlu_rol: "member", zorunlu: true, termin: "2027-01-06" },
      { title: "Tasarım", sorumlu_rol: "operasyoncu", zorunlu: false, termin: "2027-01-11" },
      { title: "Kalite kontrol", sorumlu_rol: "manager", zorunlu: true, termin: "2027-01-12" },
    ]);
    const bag = await tek(`select v.surum from public.operation_workflows w join public.organization_akis_surumleri v on v.id = w.akis_surum_id where w.id = $1`, [is]);
    assert.equal(bag.surum, 1);
  });

  test("yayımlanmamış taslak yeni işe inmez; 2. sürüm mevcut işe dokunmaz, yeni işe iner", async () => {
    const ilkIs = (await tek(`select id from public.operation_workflows where title = 'Kurumsal site'`)).id;
    const once = await gorevler(ilkIs);
    await db.exec(`
      update public.organization_step_templates set title = 'Tasarım ve onay', sorumlu_rol = 'admin' where organization_id = '${KURUM}' and code = 'tasarim';
      insert into public.organization_step_templates (organization_id, set_code, code, title, phase_title, sort_order, day_offset, sorumlu_rol, zorunlu, is_active)
        values ('${KURUM}','web','yayin','Canlıya alma','Teslim',40,10,'operasyoncu',true,true);
    `);
    const araIs = await isAc("Taslak arası iş", "web");
    assert.deepEqual((await gorevler(araIs)).map((g) => g.title), ["Keşif görüşmesi", "Tasarım", "Kalite kontrol"], "taslak yayımlanmadan yeni işe inmemeli");

    const s = await kalici(YONETICI, async () => (await db.query(`select public.akis_surumu_yayinla('web', null) as s`)).rows[0].s);
    assert.equal(s.surum, 2, "Yönetici de yayımlayabilir (taslak yazma kuralıyla aynı)");

    assert.deepEqual(await gorevler(ilkIs), once, "başlamış işin görevleri değişmemeli");
    const yeniIs = await isAc("Yeni site", "web");
    const yeni = await gorevler(yeniIs);
    assert.deepEqual(yeni.map((g) => [g.title, g.sorumlu_rol]), [
      ["Keşif görüşmesi", "member"], ["Tasarım ve onay", "admin"], ["Kalite kontrol", "manager"], ["Canlıya alma", "operasyoncu"],
    ]);
    const surumler = (await db.query(`select w.title, v.surum from public.operation_workflows w join public.organization_akis_surumleri v on v.id = w.akis_surum_id where w.organization_id = $1 order by w.created_at, w.title`, [KURUM])).rows;
    assert.deepEqual(Object.fromEntries(surumler.map((r) => [r.title, r.surum])), { "Kurumsal site": 1, "Taslak arası iş": 1, "Yeni site": 2 });
  });

  test("hiç yayımlanmamış tür taslak listeyle açılır, sürüm bağı boş kalır", async () => {
    const is = await isAc("Eski türde iş", "eski");
    assert.deepEqual((await gorevler(is)).map((g) => g.title), ["Eski görev"]);
    assert.equal((await tek(`select akis_surum_id from public.operation_workflows where id = $1`, [is])).akis_surum_id, null);
  });
});

describe("yayın kuralları", () => {
  test("aynı taslak ikinci kez yayımlanmaz", async () =>
    islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `select public.akis_surumu_yayinla('web', null)`, [], /2\. sürümle aynı/);
    }));

  test("boş liste yayımlanmaz", async () =>
    islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `select public.akis_surumu_yayinla('bos', null)`, [], /listesi boş/);
    }));

  test("personel yayımlayamaz", async () =>
    islem(db, async () => {
      await rol(db, "authenticated", PERSONEL);
      await reddedilir(db, `select public.akis_surumu_yayinla('web', null)`, [], /yetkiniz yok/);
    }));

  test("anon işlevi çağıramaz", async () =>
    islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select public.akis_surumu_yayinla('web', null)`, [], /permission denied/);
    }));

  test("sürüm tablosuna istemciden yazılamaz, sürüm değiştirilemez", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `insert into public.organization_akis_surumleri (organization_id, set_code, surum, adimlar, adim_sayisi) values ($1,'web',9,'[{"title":"x"}]',1)`, [KURUM], /permission denied/);
    });
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `update public.organization_akis_surumleri set yayin_notu = 'değişti' where organization_id = $1`, [KURUM], /permission denied/);
    });
    await islem(db, async () => {
      await rol(db, "authenticated", PERSONEL);
      const { rows } = await db.query(`select surum from public.organization_akis_surumleri where organization_id = $1 order by surum`, [KURUM]);
      assert.deepEqual(rows.map((r) => r.surum), [1, 2], "kurum üyesi sürümleri okuyabilir");
    });
  });
});

describe("zorunlu görev ve sürüm bağı", () => {
  const isKimligi = async () => (await tek(`select id from public.operation_workflows where title = 'Yeni site'`)).id;

  test("Kurum Sahibi zorunlu görevi silemez, zorunlu olmayanı silebilir", async () => {
    const is = await isKimligi();
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `delete from public.operation_steps where workflow_id = $1 and title = 'Kalite kontrol'`, [is], /Zorunlu görev işten kaldırılamaz/);
    });
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      const sonuc = await db.query(`delete from public.operation_steps where workflow_id = $1 and title = 'Tasarım ve onay'`, [is]);
      assert.equal(sonuc.affectedRows, 1);
    });
  });

  test("zorunluluk ve rol işte değiştirilemez; elle eklenen görev zorunlu yazılamaz", async () => {
    const is = await isKimligi();
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `update public.operation_steps set zorunlu = false where workflow_id = $1 and title = 'Kalite kontrol'`, [is], /iş akışından gelir/);
    });
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await db.query(`insert into public.operation_steps (organization_id, workflow_id, title, sort_order, zorunlu, sorumlu_rol) values ($1,$2,'Elle görev',99,true,'admin')`, [KURUM, is]);
      const g = await tek(`select zorunlu, sorumlu_rol from public.operation_steps where workflow_id = $1 and title = 'Elle görev'`, [is]);
      assert.deepEqual(g, { zorunlu: false, sorumlu_rol: null });
    });
  });

  test("zorunlu görevler bitmeden iş tamamlanamaz; bitince tamamlanır", async () => {
    const is = await isKimligi();
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `update public.operation_workflows set status = 'completed' where id = $1`, [is], /Zorunlu görevler tamamlanmadan iş tamamlanamaz: Keşif görüşmesi, Kalite kontrol, Canlıya alma/);
    });
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await db.query(`update public.operation_steps set status = 'done' where workflow_id = $1 and zorunlu`, [is]);
      await db.query(`update public.operation_workflows set status = 'completed' where id = $1`, [is]);
      assert.equal((await tek(`select status from public.operation_workflows where id = $1`, [is])).status, "completed");
    });
  });

  test("işin sürüm bağı istemciden değiştirilemez", async () => {
    const is = await isKimligi();
    const v1 = (await tek(`select id from public.organization_akis_surumleri where organization_id = $1 and surum = 1`, [KURUM])).id;
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `update public.operation_workflows set akis_surum_id = $2 where id = $1`, [is, v1], /sürümü değiştirilemez/);
    });
  });

  test("türü değiştirmek yayımlanan sürümü kullanır ve bağı günceller", async () => {
    const is = await isAc("Tür değişecek", "eski");
    await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await db.query(`select public.arvo_is_turunu_degistir($1, 'web')`, [is]);
      await rol(db, "postgres");
      assert.deepEqual((await gorevler(is)).map((g) => g.title), ["Keşif görüşmesi", "Tasarım ve onay", "Kalite kontrol", "Canlıya alma"]);
      const bag = await tek(`select v.surum from public.operation_workflows w join public.organization_akis_surumleri v on v.id = w.akis_surum_id where w.id = $1`, [is]);
      assert.equal(bag.surum, 2);
    });
  });
});

describe("hizmete özel alanlar", () => {
  test("Yönetici ekler, personel okur ama yazamaz", async () => {
    await islem(db, async () => {
      await rol(db, "authenticated", YONETICI);
      await db.query(`insert into public.organization_hizmet_alanlari (organization_id, hizmet_adi, etiket, tur, secenekler, zorunlu, sira)
                      values ($1,'Web Tasarım','Sayfa sayısı','sayi','{}',true,10),($1,'Web Tasarım','Paket','secim','{Temel,Kurumsal}',false,20)`, [KURUM]);
      await rol(db, "authenticated", PERSONEL);
      const { rows } = await db.query(`select etiket from public.organization_hizmet_alanlari where organization_id = $1 order by sira`, [KURUM]);
      assert.deepEqual(rows.map((r) => r.etiket), ["Sayfa sayısı", "Paket"]);
      await reddedilir(db, `insert into public.organization_hizmet_alanlari (organization_id, hizmet_adi, etiket, tur) values ($1,'Web Tasarım','Not','metin')`, [KURUM], /row-level security/);
    });
  });

  test("seçim alanı en az iki seçenek ister", async () =>
    islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, `insert into public.organization_hizmet_alanlari (organization_id, hizmet_adi, etiket, tur, secenekler) values ($1,'Web Tasarım','Paket','secim','{Tek}')`, [KURUM], /secenek_check/);
    }));
});
