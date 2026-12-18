/*
  İŞLER ŞERİDİ TEK TARAMADA (16.12.2026, 20261216195258).

  operasyon_is_serit_ozeti, İşler sayfasının eskiden dört taramayla
  aldığı sayıları (operasyon_is_serit + "Bu hafta teslim" + "Onay
  bekleyen") tek taramada veriyor. Kart sayısı listenin süzgecinden
  gelmek zorunda (AGENTS.md); bu test yeni işlevin ESKİ yolla birebir
  aynı sayıları verdiğini sabitliyor:
    - tum/geciken/okunmamis/durumlar = operasyon_is_serit,
    - bu_hafta = süzgeç işlevinin satırlarında tamamlanmamış + termin aralıkta,
    - onay = aktif + kimliği verilen kümede,
    - arama/sorumlu süzgeci her iki yolda aynı uygulanıyor,
    - RLS: başka kurumun üyesi sıfır görür; anon çağıramaz.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000b5a1";
const BASKA = "00000000-0000-4000-8000-00000000b5a2";
const SAHIP = "00000000-0000-4000-8000-00000000b5b1";
const YABANCI = "00000000-0000-4000-8000-00000000b5b2";
const IS = (n) => `00000000-0000-4000-8000-00000000b5c${n}`;
const BUGUN = "2026-12-16";
const HAFTA = { bas: "2026-12-16", son: "2026-12-20" };

let db;
before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','sahip@serit.test'),('${YABANCI}','yabanci@serit.test');
    insert into public.plans (code, name, description) values ('starter','B','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Şerit','serit','active','starter'),('${BASKA}','Öteki','oteki-serit','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${BASKA}','${YABANCI}','owner');
    insert into public.operation_workflows (id,organization_id,title,customer_name,status,priority,due_date,created_by) values
      ('${IS(1)}','${KURUM}','Tez analizi','Ayşe','in_progress','normal','2026-12-18','${SAHIP}'),
      ('${IS(2)}','${KURUM}','Makale','Hakan','planned','normal','2026-12-10','${SAHIP}'),
      ('${IS(3)}','${KURUM}','Tez düzeltme','Elif','blocked','normal','2026-12-20','${SAHIP}'),
      ('${IS(4)}','${KURUM}','Biten tez','Can','completed','normal','2026-12-17','${SAHIP}'),
      ('${IS(5)}','${KURUM}','Terminsiz','Deniz','planned','normal',null,'${SAHIP}'),
      ('${IS(6)}','${KURUM}','Gelecek ay','Selin','in_progress','normal','2027-01-15','${SAHIP}');
  `);
});

/* Sayfanın ESKİ yolu: şerit + iki sayım (is-listesi.tsx terminSuz "bu-hafta", onay = aktif ∩ küme). */
async function eskiYol(desen, sorumlu, onay) {
  const serit = (await db.query(`select public.operasyon_is_serit($1,$2,$3,$4) j`, [KURUM, desen, sorumlu, BUGUN])).rows[0].j;
  const hafta = (await db.query(`select count(*)::int n from public.operasyon_is_suz($1,$2,$3) w
    where w.status <> 'completed' and w.due_date is not null and w.due_date >= $4 and w.due_date <= $5`, [KURUM, desen, sorumlu, HAFTA.bas, HAFTA.son])).rows[0].n;
  const onaySay = (await db.query(`select count(*)::int n from public.operasyon_is_suz($1,$2,$3) w
    where w.status in ('planned','in_progress','blocked') and w.id = any($4::uuid[])`, [KURUM, desen, sorumlu, onay])).rows[0].n;
  return { ...serit, bu_hafta: hafta, onay: onaySay };
}
const yeniYol = async (kurum, desen, sorumlu, onay) =>
  (await db.query(`select public.operasyon_is_serit_ozeti($1,$2,$3,$4,$5,$6,$7::uuid[]) j`, [kurum, desen, sorumlu, BUGUN, HAFTA.bas, HAFTA.son, onay])).rows[0].j;

describe("operasyon_is_serit_ozeti", () => {
  for (const [ad, desen, onay] of [
    ["süzgeçsiz", null, [IS(1), IS(4)]],
    ["arama 'tez'", "tez", [IS(3)]],
    ["boş onay kümesi", null, []],
  ]) {
    test(`eski üç çağrıyla birebir aynı (${ad})`, async () => {
      const sonuc = await islem(db, async () => {
        await rol(db, "authenticated", SAHIP);
        return { eski: await eskiYol(desen, null, onay), yeni: await yeniYol(KURUM, desen, null, onay) };
      });
      assert.deepEqual(sonuc.yeni, sonuc.eski);
    });
  }

  test("beklenen sayılar (süzgeçsiz)", async () => {
    const j = await islem(db, async () => { await rol(db, "authenticated", SAHIP); return yeniYol(KURUM, null, null, [IS(1), IS(4)]); });
    // 6 iş: geciken = Makale (12-10, planlandı); bu hafta = 1 (12-18) + 3 (12-20), biten ve terminsiz hariç; onay = 1 (aktif), 4 tamamlanmış sayılmaz.
    assert.equal(j.tum, 6);
    assert.equal(j.geciken, 1);
    assert.equal(j.bu_hafta, 2);
    assert.equal(j.onay, 1);
    assert.deepEqual(j.durumlar, { planned: 2, in_progress: 2, blocked: 1, completed: 1 });
  });

  /* 17.12.2026: ana ekranın "Bu hafta teslim" ve "Geciken işler" sayıları da bu özetten
     (lib/bekleyen-sayilar → operasyonBekleyenSayilari). Eski iki sayımın koşuluyla birebir. */
  test("ana ekran sayıları eski iki sayımla aynı (buHaftaTeslimSayisi, gecikenIsSayisi)", async () => {
    const r = await islem(db, async () => {
      await rol(db, "authenticated", SAHIP);
      const j = await yeniYol(KURUM, null, null, []);
      const teslim = (await db.query(`select count(*)::int n from public.operasyon_is_suz($1,null,null) w
        where w.status <> 'completed' and w.due_date is not null and w.due_date >= $2 and w.due_date <= $3`, [KURUM, HAFTA.bas, HAFTA.son])).rows[0].n;
      const geciken = (await db.query(`select count(*)::int n from public.operasyon_is_suz($1,null,null) w
        where w.status <> 'completed' and w.due_date is not null and w.due_date < $2`, [KURUM, BUGUN])).rows[0].n;
      return { j, teslim, geciken };
    });
    assert.equal(r.j.bu_hafta, r.teslim);
    assert.equal(r.j.geciken, r.geciken);
    assert.ok(r.geciken > 0 && r.teslim > 0, "tohum iki sayıyı da sıfırdan büyük kurmalı");
  });

  test("başka kurumun üyesi sıfır görür; anon çağıramaz", async () => {
    const j = await islem(db, async () => { await rol(db, "authenticated", YABANCI); return yeniYol(KURUM, null, null, [IS(1)]); });
    assert.equal(j.tum, 0);
    assert.equal(j.onay, 0);
    await islem(db, async () => {
      await rol(db, "anon");
      await reddedilir(db, `select public.operasyon_is_serit_ozeti($1,null,null,$2,$2,$2,'{}'::uuid[])`, [KURUM, BUGUN], /permission denied/);
    });
  });
});
