/*
  CRM TABLOLARI VE DİŞLİ MENÜSÜ (02.12.2026).

  1) Sütun tercihi (20261202144931): her çalışan yalnızca KENDİ satırını
     görür ve yazar; başka bir çalışanın adına ya da üyesi olmadığı bir
     kuruma satır yazamaz; iki çalışanın tercihi birbirini etkilemez.
  2) Dişli menüsünden temsilci atama mevcut işlemi (assignOpportunity)
     kullanıyor. Burada veritabanının o işlemin arkasındaki davranışı
     sınanıyor:
       • kayıt erişimi YENİ atamayı izliyor (eski satışçı talebi artık
         görmüyor, yeni satışçı görüyor);
       • bildirim yalnızca yeni temsilciye gidiyor (eski satışçıya,
         artık göremediği bir kayıt hakkında bildirim yazılmıyor);
       • talebe bağlı açık hatırlatıcının sorumlusu DEĞİŞMİYOR;
       • satışçı (member) temsilci değiştiremiyor (tetikleyici).
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-000000000301";
const BASKA_KURUM = "00000000-0000-4000-8000-000000000302";
const SAHIP = "00000000-0000-4000-8000-000000000303";
const SEF = "00000000-0000-4000-8000-000000000304";
const SATISCI = "00000000-0000-4000-8000-000000000305";
const YENI = "00000000-0000-4000-8000-000000000306";
const FIRSAT = "00000000-0000-4000-8000-000000000307";

let db;
before(async () => {
  db = await veritabani();
});

const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const satirlar = async (sql, p = []) => (await db.query(sql, p)).rows;

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values
      ('${SAHIP}','sahip@tt.com'),('${SEF}','sef@tt.com'),('${SATISCI}','satisci@tt.com'),('${YENI}','yeni@tt.com');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values
      ('${KURUM}','Akademik Merkez','akademik-merkez-tt','active','starter'),
      ('${BASKA_KURUM}','Başka','baska-kurum-tt','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${SEF}','manager'),
      ('${KURUM}','${SATISCI}','member'),('${KURUM}','${YENI}','member');
  `);
  const personel = async (kullanici, ad) => (await tek(
    `insert into public.hr_employees (organization_id,user_id,full_name,employment_type,employment_status,can_receive_sales_requests)
     values ($1,$2,$3,'full_time','active',true) returning id`, [KURUM, kullanici, ad])).id;
  const satisci = await personel(SATISCI, "Merve Arslan");
  const yeni = await personel(YENI, "Emre Kaya");
  const sef = await personel(SEF, "Selin Aydın");
  await db.query(
    `insert into public.crm_opportunities (id,organization_id,title,customer_name,source,created_by,assigned_employee_id,owner_user_id)
     values ($1,$2,'Tez analizi','Hakan Öztürk','Web sitesi',$3,$4,$5)`, [FIRSAT, KURUM, SAHIP, satisci, SATISCI]);
  return { satisci, yeni, sef };
}

describe("tablo sütun tercihi", () => {
  test("her çalışan kendi satırını yazar ve görür; iki çalışan birbirini etkilemez", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SATISCI);
      await db.query(`insert into public.panel_tablo_tercihleri (organization_id,user_id,tablo,gizli,genislik) values ($1,$2,'crm_talepler','{temsilci}','{"musteri":240}')`, [KURUM, SATISCI]);
      await rol(db, "authenticated", YENI);
      await db.query(`insert into public.panel_tablo_tercihleri (organization_id,user_id,tablo,gizli) values ($1,$2,'crm_talepler','{teslim}')`, [KURUM, YENI]);
      const yeniGorur = await satirlar(`select user_id, gizli from public.panel_tablo_tercihleri`);
      assert.deepEqual(yeniGorur.map((r) => [r.user_id, r.gizli]), [[YENI, ["teslim"]]], "başkasının satırı görünmemeli");
      const guncelle = await db.query(`update public.panel_tablo_tercihleri set gizli = '{}' where user_id = $1`, [SATISCI]);
      assert.equal(guncelle.affectedRows, 0, "başkasının tercihini değiştiremez");
      const sil = await db.query(`delete from public.panel_tablo_tercihleri where user_id = $1`, [SATISCI]);
      assert.equal(sil.affectedRows, 0, "başkasının tercihini silemez");
      await rol(db, "authenticated", SATISCI);
      const kendi = await tek(`select gizli, genislik from public.panel_tablo_tercihleri where tablo = 'crm_talepler'`);
      assert.deepEqual([kendi.gizli, kendi.genislik], [["temsilci"], { musteri: 240 }]);
      /* Eklenebilir sütun ve sıra (acik, sira) da kendi satırında yazılıyor. */
      await db.query(`update public.panel_tablo_tercihleri set acik = '{yorum}', sira = '{musteri,no}' where tablo = 'crm_talepler'`);
      const ek = await tek(`select acik, sira from public.panel_tablo_tercihleri where tablo = 'crm_talepler'`);
      assert.deepEqual([ek.acik, ek.sira], [["yorum"], ["musteri", "no"]]);
    }));

  test("başkası adına ya da üyesi olmadığı kuruma yazılamaz; anon erişemez", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "authenticated", SATISCI);
      await reddedilir(db, `insert into public.panel_tablo_tercihleri (organization_id,user_id,tablo) values ($1,$2,'crm_talepler')`, [KURUM, YENI], /row-level security/);
      await reddedilir(db, `insert into public.panel_tablo_tercihleri (organization_id,user_id,tablo) values ($1,$2,'crm_talepler')`, [BASKA_KURUM, SATISCI], /row-level security/);
      await reddedilir(db, `insert into public.panel_tablo_tercihleri (organization_id,user_id,tablo) values ($1,$2,'Tablo; drop')`, [KURUM, SATISCI], /panel_tablo_tercihleri_tablo_check/);
      await rol(db, "anon");
      await reddedilir(db, `select * from public.panel_tablo_tercihleri`, [], /permission denied/);
    }));
});

describe("dişli menüsünden temsilci değiştirme", () => {
  test("erişim yeni atamayı izliyor, bildirim yalnızca yeni temsilciye, hatırlatıcının sorumlusu değişmiyor", () =>
    islem(db, async () => {
      const k = await tohum();
      /* Satışçının kendi talebine kendi hatırlatıcısı. */
      await rol(db, "authenticated", SATISCI);
      const hatirlatici = await tek(
        `insert into public.crm_appointments (organization_id,employee_id,title,starts_at,created_by,opportunity_id,kayit_turu,kayit_id)
         values ($1,$2,'Analiz kapsamını teyit et',now() + interval '1 day',$3,$4,'talep',$4) returning id`, [KURUM, k.satisci, SATISCI, FIRSAT]);
      assert.equal((await satirlar(`select id from public.crm_opportunities where id = $1`, [FIRSAT])).length, 1);

      /* Satışçı temsilciyi kendisi değiştiremez (arvo_guard_opportunity_assignment). */
      await reddedilir(db, `update public.crm_opportunities set assigned_employee_id = $2, owner_user_id = $3 where id = $1`, [FIRSAT, k.yeni, YENI], /yalnızca yöneticiler/);

      await rol(db, "postgres");
      const sayac = async (kullanici) => Number((await tek(`select count(*)::int as n from public.notifications where organization_id = $1 and category = 'sales_assignment' and user_id = $2`, [KURUM, kullanici])).n);
      const eskiOnce = await sayac(SATISCI);

      /* Satış şefi (manager, crm.kayit.ata varsayılanı) atıyor — assignOpportunity'nin yazdığı alanlar. */
      await rol(db, "authenticated", SEF);
      const atama = await db.query(`update public.crm_opportunities set assigned_employee_id = $2, owner_user_id = $3, updated_at = now() where id = $1 returning id`, [FIRSAT, k.yeni, YENI]);
      assert.equal(atama.rows.length, 1);

      await rol(db, "authenticated", SATISCI);
      assert.equal((await satirlar(`select id from public.crm_opportunities where id = $1`, [FIRSAT])).length, 0, "eski satışçı artık görmemeli");
      await rol(db, "authenticated", YENI);
      assert.equal((await satirlar(`select id from public.crm_opportunities where id = $1`, [FIRSAT])).length, 1, "yeni satışçı görmeli");
      assert.equal((await satirlar(`select id from public.crm_talep_liste where id = $1`, [FIRSAT])).length, 1, "liste görünümü de yeni atamayı izlemeli");

      await rol(db, "postgres");
      assert.equal(await sayac(YENI), 1, "yeni temsilciye bir bildirim gitmeli");
      assert.equal(await sayac(SEF), 0, "atayan kendine bildirim almaz");
      assert.equal(await sayac(SATISCI), eskiOnce, "eski satışçıya, artık göremediği kayıt hakkında bildirim yazılmamalı");

      const h = await tek(`select employee_id, status from public.crm_appointments where id = $1`, [hatirlatici.id]);
      assert.deepEqual([h.employee_id, h.status], [k.satisci, "planned"], "hatırlatıcının sorumlusu sessizce değişmemeli");
      /*
        Bilinen sonuç (raporda yazılı): eski satışçı artık göremediği
        talebe bağlı hatırlatıcıyı erteleyemiyor/tamamlayamıyor —
        20261202113602'nin restrictive güncelleme politikası kaydı
        okuyabilmeyi şart koşuyor. Kurumun tamamını gören yönetici
        kapatabiliyor; sorumlusu kendiliğinden taşınmıyor.
      */
      await rol(db, "authenticated", SATISCI);
      await reddedilir(db, `update public.crm_appointments set status = 'done' where id = $1`, [hatirlatici.id], /crm_appointments_kayit_erisimi_guncelle/);
      await rol(db, "authenticated", SEF);
      const sefKapatir = await db.query(`update public.crm_appointments set status = 'done' where id = $1`, [hatirlatici.id]);
      assert.equal(sefKapatir.affectedRows, 1);
    }));
});
