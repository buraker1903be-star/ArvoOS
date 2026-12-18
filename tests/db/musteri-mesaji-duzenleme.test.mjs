/*
  MÜŞTERİ MESAJINI DÜZENLEME / SİLME (20261207095555).

  Kural sunucuda, iki security definer işlevde (edit_/delete_customer_file_message):
  personel YALNIZCA KENDİ gönderdiği
  mesajı, İLK GÖNDERİMDEN sonraki 5 dakika içinde değiştirebilir; süre
  düzenlemeyle sıfırlanmaz; süre dolunca son hâli kalıcıdır. Okundu
  işareti eskisi gibi serbest.

  authenticated'ın tabloda güncelleyebildiği tek sütun read_at (sütun
  grant'i); gövde, edited_at ve deleted_at'e API'den doğrudan yazılamadığı
  da burada sabit. Meşru yollar da (kendi mesajı, okundu işareti, takip
  ekranının okuması) burada.

  İkinci yüz: KURUM İÇİ YORUMLAR müşteriye kapalı. Müşterinin takip
  ekranı oturumsuz (anon) ya da sunucuda service_role ile yalnızca takip
  işlevlerini çağırıyor; ikisinden de yorum tablosuna yol olmamalı.
*/
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { islem, reddedilir, rol, veritabani } from "./ortam.mjs";

const KURUM = "00000000-0000-4000-8000-0000000007a1";
const SAHIP = "00000000-0000-4000-8000-0000000007a2";
const UZMAN = "00000000-0000-4000-8000-0000000007a3";
const DIGER = "00000000-0000-4000-8000-0000000007a4";

let db;
before(async () => { db = await veritabani(); });

const tek = async (sql, p = []) => (await db.query(sql, p)).rows[0];

async function tohum() {
  await rol(db, "postgres");
  await db.exec(`
    insert into auth.users (id,email) values ('${SAHIP}','s@m.com'),('${UZMAN}','u@m.com'),('${DIGER}','d@m.com');
    insert into public.plans (code,name,description) values ('starter','Başlangıç','') on conflict do nothing;
    insert into public.organizations (id,name,slug,status,plan_code) values ('${KURUM}','Mesaj Kurumu','mesaj-kurumu','active','starter');
    insert into public.organization_memberships (organization_id,user_id,role) values
      ('${KURUM}','${SAHIP}','owner'),('${KURUM}','${UZMAN}','member'),('${KURUM}','${DIGER}','member');
  `);
  const firsat = await tek(`insert into public.crm_opportunities (organization_id,title,customer_name,created_by,estimated_value) values ($1,'Tez','Müşteri',$2,1000) returning id`, [KURUM, SAHIP]);
  const teklif = await tek(`insert into public.crm_proposals (organization_id,opportunity_id,proposal_no,title,access_token_hash,created_by,status,amount) values ($1,$2,'TKF-M','Tez','h-m',$3,'accepted',1000) returning id`, [KURUM, firsat.id, SAHIP]);
  const soz = await tek(`insert into public.crm_contracts (organization_id,opportunity_id,proposal_id,contract_no,title,access_token_hash,amount,status,start_date,created_by) values ($1,$2,$3,'SOZ-M','Tez','ch-m',1000,'signed',current_date,$4) returning id, tracking_code`, [KURUM, firsat.id, teklif.id, SAHIP]);
  const mesaj = async (tur, kisi, govde, dk = 0) => (await tek(
    `insert into public.customer_file_messages (organization_id,contract_id,sender_type,sender_user_id,sender_name,body,created_at)
     values ($1,$2,$3,$4,$5,$6, now() - make_interval(mins => $7)) returning id`,
    [KURUM, soz.id, tur, kisi, tur === "customer" ? "Müşteri" : "Personel", govde, dk])).id;
  await db.query(`insert into public.crm_internal_comments (organization_id,opportunity_id,context_type,context_id,body,created_by) values ($1,$2,'request',$2,'Gizli ekip notu',$3)`, [KURUM, firsat.id, SAHIP]);
  return { soz, firsat: firsat.id, mesaj };
}

const duzenle = (id, govde) => db.query(`select public.edit_customer_file_message($1, $2)`, [id, govde]);
const sil = (id) => db.query(`select public.delete_customer_file_message($1)`, [id]);
const DUZENLE = `select public.edit_customer_file_message($1, 'Değiştirilmiş metin')`;
const SIL = `select public.delete_customer_file_message($1)`;
const oku = (id) => tek(`select body, edited_at, deleted_at, created_at from public.customer_file_messages where id=$1`, [id]);

describe("müşteri mesajı: 5 dakikada düzenle / sil", () => {
  test("kendi mesajını ilk 5 dakikada düzenliyor: gövde değişir, edited_at sunucuda yazılır, created_at aynı", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "İlk hâli", 2);
      const once = await oku(id);
      await rol(db, "authenticated", UZMAN);
      await duzenle(id, "Düzeltilmiş hâli");
      await rol(db, "postgres");
      const sonra = await oku(id);
      assert.equal(sonra.body, "Düzeltilmiş hâli");
      assert.ok(sonra.edited_at, "edited_at sunucuda yazıldı");
      assert.equal(String(sonra.created_at), String(once.created_at));
    }));

  test("kendi mesajını ilk 5 dakikada siliyor: gövde boşalır, deleted_at yazılır", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "Yanlış mesaj", 1);
      await rol(db, "authenticated", UZMAN);
      await sil(id);
      await rol(db, "postgres");
      const s = await oku(id);
      assert.equal(s.body, "");
      assert.ok(s.deleted_at);
    }));

  test("5 dakika dolunca düzenleme ve silme reddediliyor; son hâli kalıcı", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "Kalıcı hâl", 6);
      await rol(db, "authenticated", UZMAN);
      await reddedilir(db, DUZENLE, [id], /5 dakikadan fazla/);
      await reddedilir(db, SIL, [id], /5 dakikadan fazla/);
      await rol(db, "postgres");
      assert.equal((await oku(id)).body, "Kalıcı hâl");
    }));

  test("düzenleme süreyi SIFIRLAMIYOR: 6 dk önce gönderilip 1 dk önce düzenlenen mesaj artık değişmez", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "İkinci hâl", 6);
      await db.query(`update public.customer_file_messages set edited_at = now() - interval '1 minute' where id=$1`, [id]);
      await rol(db, "authenticated", UZMAN);
      await reddedilir(db, DUZENLE, [id], /5 dakikadan fazla/);
      await rol(db, "postgres");
    }));

  test("başka personelin mesajı ve müşterinin mesajı değiştirilemiyor (5 dakika içinde bile)", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const baskasinin = await mesaj("staff", DIGER, "Diğerinin mesajı", 1);
      const musterinin = await mesaj("customer", null, "Müşterinin mesajı", 1);
      await rol(db, "authenticated", UZMAN);
      await reddedilir(db, DUZENLE, [baskasinin], /kendi gönderdiğiniz/);
      await reddedilir(db, SIL, [baskasinin], /kendi gönderdiğiniz/);
      await reddedilir(db, DUZENLE, [musterinin], /kendi gönderdiğiniz/);
      /* Kurum sahibi de başkasının mesajını değiştiremez: kural rol değil, gönderen. */
      await rol(db, "authenticated", SAHIP);
      await reddedilir(db, DUZENLE, [baskasinin], /kendi gönderdiğiniz/);
      await rol(db, "postgres");
      assert.equal((await oku(baskasinin)).body, "Diğerinin mesajı");
      assert.equal((await oku(musterinin)).body, "Müşterinin mesajı");
    }));

  test("API'den doğrudan yazılamıyor: gövde, damgalar ve süre (created_at) sütun yetkisinin dışında", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "Mesaj", 1);
      await rol(db, "authenticated", UZMAN);
      for (const sutun of ["body = 'x y'", "edited_at = null", "deleted_at = now()", "created_at = now()", "sender_name = 'Başkası'"]) {
        await reddedilir(db, `update public.customer_file_messages set ${sutun} where id=$1`, [id], /permission denied/);
      }
      await rol(db, "postgres");
    }));

  test("anon düzenleme/silme işlevlerini çağıramıyor", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "Mesaj", 1);
      await rol(db, "anon");
      await reddedilir(db, DUZENLE, [id], /permission denied/);
      await reddedilir(db, SIL, [id], /permission denied/);
      await rol(db, "postgres");
    }));

  test("MEŞRU YOL: okundu işareti herkes için eskisi gibi çalışıyor (eski mesajda da)", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("customer", null, "Merhaba", 60);
      await rol(db, "authenticated", DIGER);
      const { rows } = await db.query(`update public.customer_file_messages set read_at = now() where id=$1 returning id`, [id]);
      await rol(db, "postgres");
      assert.equal(rows.length, 1);
    }));

  test("silinmiş mesaj yeniden düzenlenemiyor", () =>
    islem(db, async () => {
      const { mesaj } = await tohum();
      const id = await mesaj("staff", UZMAN, "Silinecek", 1);
      await rol(db, "authenticated", UZMAN);
      await sil(id);
      await reddedilir(db, DUZENLE, [id], /Silinmiş mesaj/);
      await rol(db, "postgres");
    }));

  test("takip ekranının okuması: düzenlendi / silindi bilgisi, silinenin metni yok", () =>
    islem(db, async () => {
      const { soz, mesaj } = await tohum();
      const a = await mesaj("staff", UZMAN, "Düzenlenecek", 3);
      const b = await mesaj("staff", UZMAN, "Silinecek gizli metin", 2);
      await rol(db, "authenticated", UZMAN);
      await duzenle(a, "Düzenlendi hâli");
      await sil(b);
      await rol(db, "service_role");
      const { rows } = await db.query(`select body, edited, deleted from public.list_customer_file_messages($1) order by created_at`, [soz.tracking_code]);
      await rol(db, "postgres");
      assert.deepEqual(rows.map((r) => [r.body, r.edited, r.deleted]), [["Düzenlendi hâli", true, false], ["", false, true]]);
    }));

  test("takip işlevi anon ve authenticated'a kapalı (yalnızca service_role)", () =>
    islem(db, async () => {
      const { soz } = await tohum();
      await rol(db, "anon");
      await reddedilir(db, `select * from public.list_customer_file_messages($1)`, [soz.tracking_code], /permission denied/);
      await rol(db, "authenticated", UZMAN);
      await reddedilir(db, `select * from public.list_customer_file_messages($1)`, [soz.tracking_code], /permission denied/);
      await rol(db, "postgres");
    }));
});

describe("kurum içi yorumlar müşteriye kapalı (sunucu düzeyi)", () => {
  test("oturumsuz müşteri (anon) yorum tablosunu okuyamıyor", () =>
    islem(db, async () => {
      await tohum();
      await rol(db, "anon");
      await reddedilir(db, `select body from public.crm_internal_comments`, [], /permission denied/);
      await rol(db, "postgres");
    }));

  test("kuruma üye olmayan oturum açmış kullanıcı yorum göremiyor", () =>
    islem(db, async () => {
      await tohum();
      const DIS = "00000000-0000-4000-8000-0000000007a9";
      await db.query(`insert into auth.users (id,email) values ($1,'dis@m.com')`, [DIS]);
      await rol(db, "authenticated", DIS);
      const { rows } = await db.query(`select body from public.crm_internal_comments`);
      await rol(db, "postgres");
      assert.equal(rows.length, 0);
    }));

  test("anon'un çalıştırabildiği HİÇBİR işlev yorum tablosuna dokunmuyor; takip işlevleri de dokunmuyor", () =>
    islem(db, async () => {
      const { rows } = await db.query(`
        select p.oid::regprocedure::text as ad,
               has_function_privilege('anon', p.oid, 'execute') as anon_calisir,
               p.proname ~ '(tracking|customer_file|customer_portal|portal_)' as takip_islevi
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public','private') and p.prosrc ilike '%crm_internal_comments%'`);
      const sizanlar = rows.filter((r) => r.anon_calisir || r.takip_islevi);
      assert.deepEqual(sizanlar, [], `yorumlara dokunan ve müşteri yolundan çağrılabilen işlev: ${JSON.stringify(sizanlar)}`);
    }));
});
