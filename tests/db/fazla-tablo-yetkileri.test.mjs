// İSTEMCİ ROLLERİNDE TRUNCATE, REFERENCES VE TRIGGER YOK (01.12.2026).
//
// Yenilenen döküm, canlıda 113 tablo/görünümde authenticated'ın (78'inde
// anon'un) bu üç hakka sahip olduğunu gösterdi; 20261201125254 onları
// alıyor. Gerekçe migration'ın başlık yorumunda.
//
// İKİ YÖNE BAKIYOR. Yetki kısan bir migration'da kolay hata fazlasını
// kapatmak (19.09.2026, teklif dondurma kuralı yalnızca saldırı
// senaryosuyla sınandı ve müşterinin onayını canlıda kırdı). Bu yüzden
// önce istemcinin GERÇEKTEN kullandığı haklar yerinde mi, sonra kapanan
// kapılar.
//
// HAK SORULUYOR, KOMUT ÇALIŞTIRILMIYOR. TRUNCATE'i denemek tabloyu
// boşaltır; has_table_privilege etkin hakkı (rol üyeliğiyle devralınan
// dahil) verir. TRUNCATE RLS'e tabi olmadığı için ölçülmesi gereken şey
// hakkın kendisi — "satır silinmedi" demek RLS'i ölçerdi.
//
// BEKÇİ GÖREVİ DE VAR. Senaryo public şemasındaki HER tabloya ve
// görünüme bakıyor, listedeki 113'üne değil. Supabase yeni nesneye hâlâ
// ALL veriyor (pg_default_acl değişmedi) ve düzenek bunu taklit ediyor:
// yeni tablo yaratan bir migration temizlik satırına authenticated'ı
// katmazsa bu test düşer. Bilerek öyle — canlıda da aynı fazlalık doğar.
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { veritabani } from "./ortam.mjs";

const KAPALI_HAKLAR = ["TRUNCATE", "REFERENCES", "TRIGGER"];
const ISTEMCI_ROLLERI = ["anon", "authenticated"];

let db;
before(async () => {
  db = await veritabani();
});

const sor = async (sql, p = []) => (await db.query(sql, p)).rows;

describe("istemci rollerinde fazla tablo yetkisi", () => {
  /*
    MEŞRU AKIŞ. Panel bu tablolarda okuyup yazıyor; dört DML hakkı
    gitseydi panelin yarısı açılmazdı. Örnekler dökümde `grant all`
    olan, kodun kullanıcı oturumuyla yazdığı tablolar.
  */
  test("authenticated okuma ve yazma haklarını koruyor", async () => {
    for (const tablo of ["crm_requests", "crm_proposals", "crm_contracts", "finance_transactions"]) {
      for (const hak of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        const [s] = await sor(`select has_table_privilege('authenticated', $1, $2) as var`, [`public.${tablo}`, hak]);
        assert.equal(s.var, true, `authenticated ${tablo} üzerinde ${hak} hakkını kaybetti`);
      }
    }
  });

  /*
    Sütun düzeyindeki haklar da yerinde kalmalı: `revoke … on table`
    yalnızca adı geçen hakları alıyor, ama user_presence'ta SELECT
    yalnızca sütun düzeyinde var ve bir sonraki "temizlik" onu kolayca
    götürebilir.
  */
  test("sütun düzeyindeki okuma hakkı yerinde", async () => {
    const satirlar = await sor(`
      select count(*)::int as n
        from information_schema.column_privileges
       where table_schema = 'public' and table_name = 'user_presence'
         and grantee = 'authenticated' and privilege_type = 'SELECT'`);
    assert.ok(satirlar[0].n > 0, "authenticated user_presence sütunlarını okuyamıyor");
  });

  test("anon ve authenticated hiçbir tablo ya da görünümde TRUNCATE, REFERENCES, TRIGGER tutmuyor", async () => {
    const acik = await sor(`
      select c.relname as nesne, r.rol, h.hak
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        cross join unnest($1::text[]) as r(rol)
        cross join unnest($2::text[]) as h(hak)
       where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p')
         and has_table_privilege(r.rol, c.oid, h.hak)
       order by 1, 2, 3`, [ISTEMCI_ROLLERI, KAPALI_HAKLAR]);
    assert.deepEqual(
      acik.map((s) => `${s.nesne} · ${s.rol} · ${s.hak}`),
      [],
      "istemci rolünde kalan fazla hak var",
    );
  });

  /*
    Sunucu anahtarı dokunulmadan kalmalı: gönderim, eşitleme ve cron
    işleri service_role'la koşuyor.
  */
  test("service_role'un hakları değişmedi", async () => {
    const [s] = await sor(`select has_table_privilege('service_role', 'public.platform_faturalari', 'TRUNCATE') as var`);
    assert.equal(s.var, true, "service_role'un hakkına dokunulmamalıydı");
  });
});
