/*
  YENİDEN DENEMEDE EŞZAMANLILIK (30.11.2026).

  "İşin yeniden denenmesi yinelenen bildirim üretmesin" kuralının
  yarış hâli. Yayımlamada satır INSERT ile açılıyor ve benzersizlik
  kısıtı ikinci isteği eliyor; YENİDEN DENEMEDE satır zaten açık, yani
  "düşenleri oku, gönder" iki tıklamada aynı adrese iki posta
  gönderirdi. Karar bu yüzden tek bir UPDATE ... RETURNING'de
  (`public.bakim_gonderim_talebi`, 20261130135545).

  PGlite TEK BAĞLANTILI: iki oturum arasındaki kilit orada
  ölçülemez — "iki oturum" diye yazılan bir test aslında tek oturumda
  koşar ve yeşil kalır (AGENTS.md). Bu yüzden gerçek bir PostgreSQL
  kümesinde iki ayrı psql oturumu.
*/
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { Oturum, POSTGRES_YOK, kumeyiKur } from "./ortam-pg.mjs";

const KURUCU = "00000000-0000-4000-8000-0000000be001";
const ARVO = "00000000-0000-4000-8000-0000000be0a0";
const MUSTERI = "00000000-0000-4000-8000-0000000be0a1";
const DUYURU = "00000000-0000-4000-8000-0000000be0d1";
const ADRES = "dusen@ornek.test";

describe("bakım yeniden denemesi · iki bağımsız oturum", { skip: POSTGRES_YOK ?? false }, () => {
  let kume;
  let S; let A; let B;

  before(async () => {
    kume = await kumeyiKur();
    S = new Oturum(kume.soket, "S");
    A = new Oturum(kume.soket, "A");
    B = new Oturum(kume.soket, "B");
    const kurulum = await S.calistir(`
      insert into auth.users (id, email) values ('${KURUCU}', 'kurucu.be@arvo-os.com');
      insert into public.plans (code, name, description) values ('starter', 'Başlangıç', '')
        on conflict (code) do nothing;
      insert into public.organizations (id, name, slug, status, plan_code) values
        ('${ARVO}', 'ArvoOS BE', 'arvo-os', 'active', 'starter'),
        ('${MUSTERI}', 'Müşteri BE', 'musteri-bakim-esanzamanli', 'active', 'starter');
      insert into public.platform_bakim_duyurulari
        (id, istek_anahtari, baslik, mesaj, baslangic, bitis, urunler, olusturan)
      values ('${DUYURU}', gen_random_uuid(), 'Eşzamanlı deneme', 'metin',
              '2026-12-03T02:00:00+03', '2026-12-03T04:00:00+03', array['arvolab'], '${KURUCU}');
      insert into public.platform_bakim_gonderimleri (duyuru_id, kanal, hedef, durum, hata, kurum_id)
      values ('${DUYURU}', 'eposta', '${ADRES}', 'hata', 'sağlayıcı düştü', '${MUSTERI}');
    `);
    assert.equal(kurulum.hata, null, `tohum kurulamadı: ${kurulum.hata}`);
  });

  after(() => {
    for (const o of [S, A, B]) o?.kapat();
    kume?.kapat();
  });

  test("EŞZAMANLI iki yeniden deneme: düşen alıcıyı yalnızca biri alıyor", async () => {
    const cagri = `select coalesce(string_agg(hedef, ','), 'BOS') from public.bakim_gonderim_talebi('${DUYURU}', 'eposta');`;
    await A.calistir("begin;");
    await B.calistir("begin;");
    /*
      SIRA ÖNEMLİ (ödeme bildirimi testinde öğrenildi): A çağrısını
      BİTİRİYOR ama commit etmiyor, satır kilidi onda; B aynı anda
      çağırıp kilitte BEKLİYOR. İki çağrı da beklemeden gönderilirse
      kilidi B kapar, A ona takılır ve kimse commit etmediği için test
      30 saniye donar — kurgu hatası, uygulama hatası değil.
    */
    const a = await A.calistir(cagri);
    const bSozu = B.baslat(cagri);
    assert.ok(await Oturum.bekliyorMu(bSozu), "B beklemedi: satır kilidi hiç oluşmamış, senaryo kurulamadı");
    await A.calistir("commit;");
    const b = await bSozu;
    await B.calistir("commit;");

    assert.equal(a.satirlar[0], ADRES, `A düşen alıcıyı almalıydı: ${JSON.stringify(a)}`);
    /* B'nin eli boş dönmesi şart: aksi hâlde aynı adrese İKİNCİ posta. */
    assert.equal(b.satirlar[0], "BOS", `B de alıcıyı aldı, iki posta giderdi: ${JSON.stringify(b)}`);

    const { satirlar } = await S.calistir(
      `select durum || ':' || count(*) from public.platform_bakim_gonderimleri where duyuru_id = '${DUYURU}' group by durum;`);
    assert.deepEqual(satirlar, ["gonderiliyor:1"], `gönderim satırları beklenmedik: ${JSON.stringify(satirlar)}`);
  });

  test("bayat 'gonderiliyor' satırı yeniden denenebiliyor, tazesi denenemiyor", async () => {
    /* Gönderim ortasında düşen bir işlem satırı 'gonderiliyor'da
       bırakır; o alıcı bir daha hiç denenmezdi. Eşik, eşzamanlı
       ikinci tıklamayı eleyecek kadar uzun. */
    const taze = await S.calistir(`select coalesce(string_agg(hedef, ','), 'BOS') from public.bakim_gonderim_talebi('${DUYURU}', 'eposta');`);
    assert.equal(taze.satirlar[0], "BOS", `taze 'gonderiliyor' satırı yeniden alındı: ${JSON.stringify(taze)}`);

    await S.calistir(`update public.platform_bakim_gonderimleri set guncellendi = now() - interval '30 minutes' where duyuru_id = '${DUYURU}';`);
    const bayat = await S.calistir(`select coalesce(string_agg(hedef, ','), 'BOS') from public.bakim_gonderim_talebi('${DUYURU}', 'eposta');`);
    assert.equal(bayat.satirlar[0], ADRES, `bayat satır alınamadı: ${JSON.stringify(bayat)}`);
  });

  test("fonksiyon anon ve authenticated'a kapalı", async () => {
    /* Satırları yalnızca sunucu anahtarı yazıyor; teslim durumu bir
       ölçüm (AGENTS.md · her fonksiyonun ardından revoke). */
    for (const rol of ["anon", "authenticated"]) {
      const sonuc = await S.calistir(`
        begin; set local role ${rol};
        select * from public.bakim_gonderim_talebi('${DUYURU}', 'eposta');
        rollback;`);
      assert.match(sonuc.hata ?? "", /permission denied/i, `${rol} fonksiyonu çağırabildi: ${JSON.stringify(sonuc)}`);
    }
  });
});
