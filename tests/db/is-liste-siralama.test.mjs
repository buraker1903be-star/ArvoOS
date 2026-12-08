/*
  İŞLER LİSTESİNİN SIRALAMA ANAHTARLARI (08.12.2026, 20261208102141).

  Öncelik, Aşama, İlerleme ve Sorumlu sütunları sıralanabilir oldu;
  sıralama süzgece uyan bütün kayıtlar üzerinde, kaydırdıkça yüklenen
  gruplar ayrılmadan önce veritabanında yapılıyor. Burada sınanan:

  1. oncelik_sirasi iş önceliği sırasında (metin sırası değil).
  2. asama_sirasi güncel aşamanın iş akışındaki sırası: tamamlanmamış ilk
     görevin aşaması; aynı adlı görevler tek aşama; bitmiş iş aşama
     sayısı + 1; görevsiz iş boş.
  3. ilerleme_yuzdesi yuvarlanmış yüzde (görev yoksa 0).
  4. sorumlu_adlari asıl + ek sorumlular alfabetik; atanmamış boş.
  5. operasyon_is_suz yeni sütunları taşıyor ve onlarla sıralanabiliyor.
*/
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-00000000e1a1";
const SAHIP = "00000000-0000-4000-8000-00000000e1b1";
const IS = (n) => `00000000-0000-4000-8000-00000000e1c${n}`;

let db;
const satirlar = async (sql, p = []) => (await db.query(sql, p)).rows;

before(async () => {
  db = await veritabani();
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id, email) values ('${SAHIP}','sahip@x.com');
    insert into public.plans (code, name, description) values ('starter','B','');
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','AM','am','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values ('${KURUM}','${SAHIP}','owner');
  `);
  const kisi = async (ad) => (await db.query(`insert into public.hr_employees (organization_id, full_name, employment_status) values ($1,$2,'active') returning id`, [KURUM, ad])).rows[0].id;
  const zeynep = await kisi("Zeynep Kaya");
  const ahmet = await kisi("Ahmet Demir");
  const mehmet = await kisi("Mehmet Can");
  const is = (n, oncelik, sorumlu) => db.query(
    `insert into public.operation_workflows (id,organization_id,title,status,priority,assigned_employee_id,created_by,created_at,updated_at,waiting_party)
     values ($1,$2,$3,'in_progress',$4,$5,$6,now(),now(),'us')`, [IS(n), KURUM, `İş ${n}`, oncelik, sorumlu, SAHIP]);
  await is(1, "urgent", zeynep);
  await is(2, "low", null);
  await is(3, "high", mehmet);
  await is(4, "normal", null);
  // İş 1: üç aşama (Hazırlık ×2 görev, Yazım, Teslim); ilk iki görev bitti → güncel Yazım = 2. aşama, %50.
  // İş 3: hepsi bitti → aşama sayısı + 1 = 3, %100. İş 2: görev yok → boş, %0.
  // İş 4: aşama adı yok, görev adı kullanılıyor; ilk görev açık → 1, %0.
  const adim = (n, baslik, asama, bitti, sira) => db.query(
    `insert into public.operation_steps (id,organization_id,workflow_id,title,phase_title,is_completed,sort_order) values (gen_random_uuid(),$1,$2,$3,$4,$5,$6)`,
    [KURUM, IS(n), baslik, asama, bitti, sira]);
  // Yeni iş varsayılan şablonun adımlarıyla açılıyor (tetikleyici); senaryonun adımları yalnızca aşağıdakiler.
  await db.query(`delete from public.operation_steps where organization_id = $1`, [KURUM]);
  await adim(1, "Kaynak", "Hazırlık", true, 10);
  await adim(1, "Plan", " hazırlık ", true, 20);
  await adim(1, "Taslak", "Yazım", false, 30);
  await adim(1, "Gönder", "Teslim", false, 40);
  await adim(3, "Okuma", "Bir", true, 10);
  await adim(3, "Yazma", "İki", true, 20);
  await adim(4, "Görüşme", null, false, 10);
  await adim(4, "Rapor", null, false, 20);
  // İş 1: asıl Zeynep + ek Ahmet; İş 3: asıl Mehmet + ek Zeynep; İş 4: yalnız ek Ahmet.
  await db.query(`insert into public.operation_workflow_assignees (workflow_id, employee_id, organization_id, created_at) values
    ($1,$2,$5,now()), ($3,$4,$5,now()), ($6,$2,$5,now())`, [IS(1), ahmet, IS(3), zeynep, KURUM, IS(4)]);
});

test("öncelik iş önceliği sırasında (düşük < normal < yüksek < acil)", async () => {
  const r = await satirlar(`select title, oncelik_sirasi from public.operasyon_is_liste where organization_id = $1 order by oncelik_sirasi`, [KURUM]);
  assert.deepEqual(r.map((x) => [x.title, x.oncelik_sirasi]), [["İş 2", 1], ["İş 4", 2], ["İş 3", 3], ["İş 1", 4]]);
});

test("aşama: güncel aşamanın iş akışındaki sırası; bitmiş iş sonda, görevsiz boş", async () => {
  const r = Object.fromEntries((await satirlar(`select title, asama_sirasi from public.operasyon_is_liste where organization_id = $1`, [KURUM])).map((x) => [x.title, x.asama_sirasi]));
  // "Hazırlık" ile " hazırlık " aynı aşama (boşluk ve büyük/küçük harf): Yazım ikinci.
  assert.deepEqual(r, { "İş 1": 2, "İş 2": null, "İş 3": 3, "İş 4": 1 });
});

test("ilerleme yuvarlanmış yüzde, görev yoksa 0", async () => {
  const r = Object.fromEntries((await satirlar(`select title, ilerleme_yuzdesi from public.operasyon_is_liste where organization_id = $1`, [KURUM])).map((x) => [x.title, x.ilerleme_yuzdesi]));
  assert.deepEqual(r, { "İş 1": 50, "İş 2": 0, "İş 3": 100, "İş 4": 0 });
});

test("sorumlu adları asıl + ek, alfabetik; atanmamış boş", async () => {
  const r = Object.fromEntries((await satirlar(`select title, sorumlu_adlari from public.operasyon_is_liste where organization_id = $1`, [KURUM])).map((x) => [x.title, x.sorumlu_adlari]));
  assert.deepEqual(r, { "İş 1": "Ahmet Demir, Zeynep Kaya", "İş 2": null, "İş 3": "Mehmet Can, Zeynep Kaya", "İş 4": "Ahmet Demir" });
});

test("operasyon_is_suz yeni anahtarları taşıyor ve onlarla sıralanıyor (boşlar sonda)", async () => {
  const r = await satirlar(`select title from public.operasyon_is_suz($1, null, null) order by sorumlu_adlari asc nulls last, id`, [KURUM]);
  assert.deepEqual(r.map((x) => x.title), ["İş 4", "İş 1", "İş 3", "İş 2"]);
  const a = await satirlar(`select title from public.operasyon_is_suz($1, null, null) order by asama_sirasi desc nulls last, id`, [KURUM]);
  assert.deepEqual(a.map((x) => x.title), ["İş 3", "İş 1", "İş 4", "İş 2"]);
});
