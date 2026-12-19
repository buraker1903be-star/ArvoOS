/*
  AYNI ALIŞ FATURASINI İKİ KEZ "GİDERE BAĞLA" — İKİ BAĞIMSIZ OTURUM (19.12.2026).

  alis_faturasi_gidere_bagla (20261219121401) eski alış faturası için
  faturadan yeni genel gider açabiliyor. Çift tıklama ya da iki yöneticinin
  aynı anda bağlaması İKİNCİ bir gider (aynı borç iki kez) açmamalı. İşlev
  fatura satırını FOR UPDATE ile kilitliyor; ikinci oturum birincinin
  commit'ini bekleyip bağlı faturayı görmeli ve mevcut bağı döndürmeli.
  PGlite tek bağlantılı olduğu için bu ancak burada ölçülür (AGENTS.md).
*/
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { Oturum, POSTGRES_YOK, kumeyiKur } from "./ortam-pg.mjs";

const SAHIP = "00000000-0000-4000-8000-0000000e0001";
const YONETICI = "00000000-0000-4000-8000-0000000e0002";
const KURUM = "00000000-0000-4000-8000-0000000e00a1";
const TEDARIKCI = "00000000-0000-4000-8000-0000000e00b1";
const FATURA = "00000000-0000-4000-8000-0000000e00f1";

const kimlik = (kullanici) =>
  `set local role authenticated; select set_config('request.jwt.claims', '${JSON.stringify({ sub: kullanici, role: "authenticated" })}', true);`;

describe("alış faturasını gidere bağla · iki bağımsız oturum", { skip: POSTGRES_YOK ?? false }, () => {
  let kume;
  let S; let A; let B;

  before(async () => {
    kume = await kumeyiKur();
    S = new Oturum(kume.soket, "S");
    A = new Oturum(kume.soket, "A");
    B = new Oturum(kume.soket, "B");
    const kurulum = await S.calistir(`
      insert into auth.users (id, email) values ('${SAHIP}', 'sahip@fatura.test'), ('${YONETICI}', 'yonetici@fatura.test');
      insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '') on conflict (code) do nothing;
      insert into public.organizations (id, name, slug, status, plan_code) values ('${KURUM}', 'Fatura Kurum', 'fatura-esanzamanli', 'active', 'starter');
      insert into public.organization_memberships (organization_id, user_id, role, is_active) values
        ('${KURUM}', '${SAHIP}', 'owner', true), ('${KURUM}', '${YONETICI}', 'admin', true);
      insert into public.account_parties (id, organization_id, party_type, name, created_by) values ('${TEDARIKCI}', '${KURUM}', 'supplier', 'Atlas Çeviri', '${SAHIP}');
      insert into public.finans_faturalari (id, organization_id, yon, fatura_no, party_id, belge_tarihi, ara_toplam, kdv_orani, kdv_tutari, toplam, created_by)
        values ('${FATURA}', '${KURUM}', 'alis', 'AF-ESZ-1', '${TEDARIKCI}', '2026-11-01', 100000, 20, 20000, 120000, '${SAHIP}');
    `);
    assert.equal(kurulum.hata, null, `tohum kurulamadı: ${kurulum.hata}`);
  });

  after(() => {
    for (const o of [S, A, B]) o?.kapat();
    kume?.kapat();
  });

  test("EŞZAMANLI iki 'faturadan yeni gider' isteği: tek gider, ikinci istek mevcut bağı döndürür", async () => {
    const cagri = `select (public.alis_faturasi_gidere_bagla('${FATURA}', null, 'Eski faturanın borcu ödenebilsin'))::text;`;
    await A.calistir(`begin; ${kimlik(SAHIP)}`);
    await B.calistir(`begin; ${kimlik(YONETICI)}`);
    const a = await A.calistir(cagri);
    assert.equal(a.hata, null, `A: ${a.hata}`);
    const bSozu = B.baslat(cagri);
    assert.equal(await Oturum.bekliyorMu(bSozu), true, "B, A'nın fatura kilidinde beklemeli");
    await A.calistir("commit;");
    const b = await bSozu;
    await B.calistir("commit;");
    assert.equal(b.hata, null, `B: ${b.hata}`);

    const ra = JSON.parse(a.satirlar.at(-1));
    const rb = JSON.parse(b.satirlar.at(-1));
    assert.equal(ra.yeni, true);
    assert.equal(rb.zaten, true, `B mevcut bağı döndürmeli: ${JSON.stringify(rb)}`);
    assert.equal(rb.gider_id, ra.gider_id);

    const { satirlar } = await S.calistir(`
      select (select count(*) from public.finance_transactions where organization_id = '${KURUM}' and transaction_type = 'expense')
        || ' ' || (select count(*) from public.activity_logs where entity_id = '${FATURA}' and action = 'finans.gidere_bagla');`);
    assert.equal(satirlar[0], "1 1", `gider ve denetim sayısı: ${satirlar[0]}`);
  });
});
