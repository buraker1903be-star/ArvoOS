/*
  PANELDEN ÜRÜN TANIMI (29.11.2026).

  Bugüne kadar ürün listesi YALNIZCA kodda vardı (lib/products.ts →
  PRODUCTS, dört satır) ve ürün kodu tabloların `check` kısıtlarında
  tek tek yazılıydı. Beşinci bir ürün eklemek üç iş demekti: kodu
  değiştir, kısıtları genişleten bir migration yaz, dağıt. Yani ürün
  eklemek bir mühendislik işiydi; oysa adı, rozeti, açıklaması ve
  adresi birer veri.

  Bu migration ürün kataloğunu tabloya alır ve kısıtları o tabloya
  bakan YABANCI ANAHTARLARA çevirir. Kısıt genişletmek için migration
  gerekmiyor artık: kataloğa satır eklemek yeterli, çünkü kısıt
  "şu dört kod" demek yerine "katalogda olan bir kod" diyor.

  ---------------------------------------------------------------
  KOD HANGİ KATMANDA SABİT KALIYOR (karar, gerekçesiyle)
  ---------------------------------------------------------------

  `ProductCode` birliği (lib/products.ts) KALIYOR ve hâlâ dört kodu
  taşıyor. Sebebi: bu dört kodun üzerinde KOD DALLANIYOR —

    - köprüler (lib/arvolab.ts, arc-bridge.ts, randevu-bridge.ts) ve
      yansıtma kararı (lib/yansitma-hatasi.ts → KOPRULER),
    - fiyat basamakları (lib/site/pricing.ts), kota alanları
      (lib/urun-kotasi.ts → URUN_KOTALARI),
    - kartla ödeme (KARTLA_ODENEBILEN, paytr_otomatik_yenileme kısıtı),
    - bireysel abonelik (product_plans / product_subscribers).

  Bu dallanmaların her biri ürüne özel KOD ister; veritabanından gelen
  bir kod için yazılabilecek bir gövdesi yok. Tipi `string`e açmak
  derleyicinin bu dalları denetlemesini bitirir ve kazancı olmaz.

  Panelden tanımlanan ürün bu yüzden DALLANMAYAN yollardan geçiyor:
  lisans (organization_product_licenses), ödeme isteği
  (organization_payment_requests), proforma (platform_proformalari),
  faturalama ikizleri, ödeme bağlantısı ve WhatsApp kaydı. Bu yollarda
  ürün kodu taşınan bir DEĞER; hiçbiri "hangi ürün" diye sormuyor.
  Kodun ekranlarda okunan hâli lib/urun-katalogu.ts'te: kodda tanımlı
  ürünün adı/rozeti kodda kalır (arka plan işleri ve e-postalar
  veritabanına gitmeden ada ulaşabilmeli), panelden tanımlananın adı
  bu tablodadır.

  AÇIKTA KALAN (bilerek): bireysel abonelik, kartla ödeme ve ürün
  köprüsüyle lisans yansıtma panelden tanımlanan üründe YOK —
  product_plans / product_subscribers / paytr_otomatik_yenileme
  kısıtları bu yüzden olduğu gibi bırakıldı. Üçü de ürünün kendi
  veritabanına şema bilgisiyle yazmayı ya da ürüne özel plan/deneme
  kurgusunu gerektiriyor. Panelden tanımlanan ürün KURUMA lisanslanır,
  havale/EFT ile ödenir ve proforması kesilir.

  ---------------------------------------------------------------
  TABLODA SIR YOK
  ---------------------------------------------------------------

  Köprü ayarı olarak adres ve ORTAM DEĞİŞKENİNİN ADI tutuluyor,
  değeri değil (`kopru_sir_degiskeni`). Sırlar ortam değişkenlerinde
  kalır (AGENTS.md); anahtarın kendisini tabloya yazmak onu yedekte,
  dökümde ve her SELECT'te dolaşır hâle getirirdi. Değişken adı sır
  değil: lib/yansitma-hatasi.ts bugün de kurucuya adıyla yazıyor.

  OKUMA OTURUMU OLAN HERKESE AÇIK, yazma yalnızca kurucuda. Ad, rozet,
  açıklama ve adres zaten pazarlama sitesinde; kiracının kendi
  faturalama ekranı da aldığı ürünün adını yazmak zorunda. Köprü
  sütunları da bu okumaya giriyor — bilerek: adres ürünün genel alan
  adı, öteki sütun yalnızca bir değişken ADI. RLS satır düzeyinde
  çalıştığı için "kurucuya bütün sütunlar, kiracıya bir kısmı" tek
  politikayla söylenemiyordu; sütunu sakladığımız bir şey olmadığı için
  tabloyu ikiye bölmenin karşılığı yok. Gerçek anahtar ortamda.
*/

create table if not exists public.platform_urunleri (
  /*
    Kod DEĞİŞMEZ. Lisans, abonelik, ödeme isteği, proforma ve WhatsApp
    satırları bu kodu taşıyor; "ArvoCal'ın kodu bilerek randevu"
    (AGENTS.md) tam bu yüzden: ürün üç kez yeniden adlandırıldı, kodu
    hiç değişmedi. Adı değişebilir, kodu değişemez — tetikleyici de
    bunu uyguluyor (kodda tanımlı üründe adı da kod söyler,
    lib/urun-katalogu-cekirdek.ts).
  */
  kod text primary key,
  ad text not null,
  /*
    İki harflik rozet, listede simge olarak. Baş harften türetilemiyor:
    ürün adlarının hepsi "Arvo" ile başladığı için dördü de "AR"
    veriyordu ve hiçbir şey ayırt etmiyordu (lib/products.ts, 15.10.2026).
    Benzersiz: iki ürünün aynı harfleri alması düzeltilen hatanın kendisi.
  */
  rozet text not null,
  aciklama text not null default '',
  /** Ürünün kendi giriş adresi; listede "Bağlantı" sütunu. */
  adres text,
  /** Köprü yoklama adresi (https) — lisans yansıtma değil, yalnızca "ayakta mı". */
  kopru_adresi text,
  /** Köprü anahtarını taşıyan ORTAM DEĞİŞKENİNİN ADI; değeri burada tutulmaz. */
  kopru_sir_degiskeni text,
  /*
    Kodda tanımlı mı (lib/products.ts → PRODUCTS). Bu satırlar panelden
    silinemez ve kodları değişemez: kod onlara isimle başvuruyor.
  */
  kodda_tanimli boolean not null default false,
  /*
    Çekirdek ürün: aboneliği organization_licenses'ta, ötekiler
    organization_product_licenses'ta (lib/products.ts). Yalnızca ArvoOS.
  */
  cekirdek boolean not null default false,
  /** Kapalı ürün listelerde ve lisans formunda görünmez; satırları kalır. */
  acik boolean not null default true,
  sira integer not null default 100,
  olusturan uuid references auth.users(id) on delete set null,
  guncelleyen uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

/* Kod küçük harf, rakam ve alt çizgi: adreste, form alanında ve
   kısıtlarda geçiyor; boşluklu ya da büyük harfli bir kod her birinde
   ayrı bir sürpriz olurdu. */
alter table public.platform_urunleri drop constraint if exists platform_urunleri_kod_check;
alter table public.platform_urunleri add constraint platform_urunleri_kod_check
  check (kod ~ '^[a-z][a-z0-9_]{1,30}$');

alter table public.platform_urunleri drop constraint if exists platform_urunleri_ad_check;
alter table public.platform_urunleri add constraint platform_urunleri_ad_check
  check (char_length(btrim(ad)) between 1 and 60);

alter table public.platform_urunleri drop constraint if exists platform_urunleri_rozet_check;
alter table public.platform_urunleri add constraint platform_urunleri_rozet_check
  check (rozet ~ '^[A-Z0-9]{2}$');

alter table public.platform_urunleri drop constraint if exists platform_urunleri_aciklama_check;
alter table public.platform_urunleri add constraint platform_urunleri_aciklama_check
  check (char_length(aciklama) <= 200);

/*
  ADRESLER YALNIZCA https VE GENEL ALAN ADI.

  Köprü adresini SUNUCU çağırıyor. IP, localhost ve iç alan adları açık
  kalsa kurucu hesabını ele geçiren biri sunucunun ağındaki bir servisi
  yoklatabilirdi (bulut üst verisi 169.254.169.254, iç ağdaki bir
  servis). Aynı kural posta imzasının logo adresinde de var; TS karşılığı
  `genelHttpsAdresMi` (lib/genel-adres.ts) ve birim testi ikisini aynı
  girdilerle karşılaştırıyor (tests/unit/genel-adres.test.ts).

  Kural İŞLEVDE, iki ayrı `check` ifadesinde değil: `adres` ile
  `kopru_adresi` aynı kuralı taşıyor ve kopyalanan ifadenin biri
  düzeltilip öteki unutulurdu. İşlev immutable olduğu için kısıtta
  kullanılabiliyor.
*/
create or replace function public.arvo_genel_https_adres(p_adres text)
returns boolean
language sql
immutable
set search_path to ''
as $$
  select p_adres is not null
    /* https + makine adı (son etiket HARF, yani IP değil) + isteğe bağlı
       port ve yol. Boşluk yok: kısıt boşluklu bir yolu da reddediyor. */
    and p_adres ~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}(:[0-9]{1,5})?(/[^[:space:]]*)?$'
    /* İç ağ son ekleri (TS'teki OZEL_ADLAR'ın aynısı). */
    and p_adres !~ '^https://([a-z0-9-]+\.)*(localhost|local|internal|intranet|home|lan)(:|/|$)'
$$;

/*
  AGENTS.md: her yeni işlevin ardından revoke + yalnızca gerekene grant.

  KISIT İÇİNDE ÇALIŞAN İŞLEV EXECUTE İSTİYOR: Postgres kısıt ifadesini
  YAZAN rolün yetkisiyle değerlendiriyor, yani `grant` olmadan
  authenticated'ın her INSERT'i "permission denied for function" ile
  düşer (ölçüldü, tests/db/urun-katalogu.test.mjs). anon'a verilmiyor:
  bu tabloya yazamıyor zaten.

  İşlev sır taşımıyor ve veri okumuyor — verilen dizgeyi biçime göre
  sınıyor; açık olması bir şey sızdırmıyor.
*/
revoke all on function public.arvo_genel_https_adres(text) from public, anon;
grant execute on function public.arvo_genel_https_adres(text) to authenticated, service_role;

alter table public.platform_urunleri drop constraint if exists platform_urunleri_adres_check;
alter table public.platform_urunleri add constraint platform_urunleri_adres_check
  check (adres is null or public.arvo_genel_https_adres(adres));

alter table public.platform_urunleri drop constraint if exists platform_urunleri_kopru_adresi_check;
alter table public.platform_urunleri add constraint platform_urunleri_kopru_adresi_check
  check (kopru_adresi is null or public.arvo_genel_https_adres(kopru_adresi));

/* Ortam değişkeni adı: büyük harf, rakam, alt çizgi (process.env böyle
   okunuyor). `NEXT_PUBLIC_` ile başlayan bir ad REDDEDİLİYOR — o önek
   değeri tarayıcıya veriyor ve sır olmaktan çıkarıyor (AGENTS.md). */
alter table public.platform_urunleri drop constraint if exists platform_urunleri_kopru_degisken_check;
alter table public.platform_urunleri add constraint platform_urunleri_kopru_degisken_check
  check (
    kopru_sir_degiskeni is null
    or (kopru_sir_degiskeni ~ '^[A-Z][A-Z0-9_]{2,60}$' and kopru_sir_degiskeni not like 'NEXT\_PUBLIC\_%')
  );

/* Çekirdek yalnızca ArvoOS olabilir: "çekirdek değil" demek
   organization_product_licenses'a girebilmek demek ve o tablonun
   kısıtı `product <> 'arvoos'` ile yazıldı. İkisi birbirine bağlı. */
alter table public.platform_urunleri drop constraint if exists platform_urunleri_cekirdek_check;
alter table public.platform_urunleri add constraint platform_urunleri_cekirdek_check
  check (not cekirdek or kod = 'arvoos');

create unique index if not exists platform_urunleri_rozet_key on public.platform_urunleri (rozet);
create index if not exists platform_urunleri_sira_idx on public.platform_urunleri (sira, kod);

/*
  KODDA TANIMLI SATIRLAR KORUNUYOR.

  `kod`, `kodda_tanimli` ve `cekirdek` panelden değiştirilemez; kodda
  tanımlı bir satır silinemez. Üçü de kodun isimle başvurduğu şeyler:
  'randevu' kodunu 'arvocal' yapan bir UPDATE lisansı, aboneliği ve
  köprüyü tek hamlede kopuk bırakırdı (AGENTS.md: "metinde ArvoCal,
  kodda randevu"). Yabancı anahtarlar da kodu silinmekten koruyor ama
  lisansı hiç olmayan bir ürünü silmek onlara takılmaz.

  Koruma `current_user`a bakıyor, yani security INVOKER: migration
  (tablo sahibi) kataloğu düzenleyebilir, panel düzenleyemez — imza
  korumasıyla aynı kalıp (private.arvo_guard_contract_signature).
*/
create or replace function private.arvo_guard_platform_urunu()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;

  if tg_op = 'DELETE' then
    if old.kodda_tanimli then
      raise exception 'Kodda tanımlı ürün (%) silinemez.', old.kod
        using errcode = 'insufficient_privilege';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.kod is distinct from old.kod then
      raise exception 'Ürün kodu değiştirilemez: lisans, abonelik ve ödeme satırları bu kodu taşıyor.'
        using errcode = 'insufficient_privilege';
    end if;
    if new.kodda_tanimli is distinct from old.kodda_tanimli
    or new.cekirdek is distinct from old.cekirdek then
      raise exception 'Ürünün kodda tanımlı / çekirdek işareti panelden değişmez.'
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  /* INSERT: panel yeni ürünü kodda tanımlı ya da çekirdek açamaz. */
  if new.kodda_tanimli or new.cekirdek then
    raise exception 'Yeni ürün kodda tanımlı ya da çekirdek olarak eklenemez.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke all on function private.arvo_guard_platform_urunu() from public, anon, authenticated;

drop trigger if exists platform_urunleri_koruma on public.platform_urunleri;
create trigger platform_urunleri_koruma
  before insert or update or delete on public.platform_urunleri
  for each row execute function private.arvo_guard_platform_urunu();

alter table public.platform_urunleri enable row level security;

/*
  OKUMA bütün oturumlara açık: ürünün adı, rozeti, açıklaması ve adresi
  pazarlama sitesinde zaten yazılı, kiracının kendi faturalama ekranı da
  satın aldığı ürünün adını yazmak zorunda. Tabloda sır yok (dosya
  başındaki not). anon'a kapalı: oturumsuz bir ziyaretçinin kataloğa
  ihtiyacı yok, site metinlerini kod taşıyor.
*/
drop policy if exists urun_katalogunu_okur on public.platform_urunleri;
create policy urun_katalogunu_okur on public.platform_urunleri
  for select to authenticated
  using (true);

drop policy if exists kurucu_urun_tanimlar on public.platform_urunleri;
create policy kurucu_urun_tanimlar on public.platform_urunleri
  for all to authenticated
  using ((select private.is_arvoos_founder()))
  with check ((select private.is_arvoos_founder()));

revoke all on table public.platform_urunleri from anon;
grant select, insert, update, delete on table public.platform_urunleri to authenticated;
grant all on table public.platform_urunleri to service_role;

/*
  KODDA TANIMLI DÖRT ÜRÜN. Satırlar yabancı anahtarların dayanağı:
  bugünkü lisans, ödeme ve proforma satırlarının hepsi bu dört kodu
  taşıyor, tablo onları tanımadan kısıt yabancı anahtara çevrilemez.

  Ad/rozet/açıklama kodda da duruyor (lib/products.ts) ve EKRANDA
  KODDAKİ kazanıyor: arka plan işi ya da e-posta şablonu veritabanına
  gitmeden ada ulaşabilmeli. Buradaki değerler aynı değerler; birim
  testi ikisinin ayrışmasını yakalıyor (tests/unit/urun-katalogu.test.ts).
*/
insert into public.platform_urunleri (kod, ad, rozet, aciklama, adres, kodda_tanimli, cekirdek, sira)
values
  ('arvoos',  'ArvoOS',  'OS', 'Yönetim paneli',                                   'https://app.arvo-os.com/login', true, true,  10),
  ('arvolab', 'ArvoLab', 'LB', 'Akademik yazım ve editöryal kontrol',              'https://lab.arvo-os.com',       true, false, 20),
  ('arc',     'ArvoARC', 'RC', 'E-ticaret ve mağaza yönetimi',                     'https://arc.arvo-os.com',       true, false, 30),
  ('randevu', 'ArvoCal', 'CL', 'Kuaför ve güzellik salonu randevu yönetimi',       'https://cal.arvo-os.com',       true, false, 40)
on conflict (kod) do nothing;

/*
  ---------------------------------------------------------------
  KISITLAR → YABANCI ANAHTAR
  ---------------------------------------------------------------

  Her biri bugüne kadar "şu dört kod" diyen bir `check` idi. Yeni ürün
  eklemek bu kısıtları tek tek genişletmek demekti ve bir kez
  ATLANDI: 30.10.2026'da kod ArvoARC'a proforma açtı, kısıt üç ürüne
  izin veriyordu — form ArvoARC'ı sunuyor, kayıt veritabanında
  düşüyordu (20261030062700).

  Yabancı anahtar aynı işi yapıyor ve fazlasını: artık yazım hatalı bir
  kod da reddediliyor (check de reddediyordu) AMA katalogdaki bir ürün
  lisansı varken silinemiyor da (check'in yapamadığı).
*/

/* LİSANS: çekirdek bu tabloda DURMAZ — ArvoOS'un aboneliği
   organization_licenses'ta (lib/products.ts). "Çekirdek yalnızca
   ArvoOS" kısıtıyla birlikte bu, "katalogdaki çekirdek olmayan her
   ürün" demek. */
alter table public.organization_product_licenses
  drop constraint if exists organization_product_licenses_product_check;
alter table public.organization_product_licenses
  drop constraint if exists organization_product_licenses_urun_fkey;
alter table public.organization_product_licenses
  add constraint organization_product_licenses_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);
alter table public.organization_product_licenses
  drop constraint if exists organization_product_licenses_cekirdek_haric;
alter table public.organization_product_licenses
  add constraint organization_product_licenses_cekirdek_haric check (product <> 'arvoos');

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_product_check;
alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_urun_fkey;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);

alter table public.platform_proformalari
  drop constraint if exists platform_proformalari_product_check;
alter table public.platform_proformalari
  drop constraint if exists platform_proformalari_urun_fkey;
alter table public.platform_proformalari
  add constraint platform_proformalari_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);

/* Faturalama ikizleri: her kurum ödemesinin aktivasyon kaydı
   (AGENTS.md, rakam denetimi notu). Ürünü taşıyorlar, seçmiyorlar. */
alter table public.billing_invoices
  drop constraint if exists billing_invoices_product_check;
alter table public.billing_invoices
  drop constraint if exists billing_invoices_urun_fkey;
alter table public.billing_invoices
  add constraint billing_invoices_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);

alter table public.billing_subscriptions
  drop constraint if exists billing_subscriptions_product_check;
alter table public.billing_subscriptions
  drop constraint if exists billing_subscriptions_urun_fkey;
alter table public.billing_subscriptions
  add constraint billing_subscriptions_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);

alter table public.whatsapp_messages
  drop constraint if exists whatsapp_messages_product_check;
alter table public.whatsapp_messages
  drop constraint if exists whatsapp_messages_urun_fkey;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);

/*
  ÖDEME BAĞLANTISI. Ürün listesi burada BİRLEŞİK bir kısıtın içindeydi
  (`payment_links_purpose_check`): amaç ile zorunlu alanları birlikte
  denetliyor. Kısıt aynen yeniden yazılıyor, yalnızca ürün listesi
  çıkarılıp yerine yabancı anahtar konuyor — kalan dört dal harfiyen
  aynı (anlık görüntüdeki tanımdan alındı).

  product NULL olabilir: yalnızca 'subscription' amacı ürün istiyor.
*/
alter table public.payment_links drop constraint if exists payment_links_purpose_check;
alter table public.payment_links add constraint payment_links_purpose_check check (
  (purpose = 'installment' and installment_id is not null)
  or (
    purpose = 'subscription'
    and product is not null
    and ((payer_organization_id is not null and plan_code is not null) or subscriber_id is not null)
    and not (payer_organization_id is not null and subscriber_id is not null)
  )
  or (purpose = 'ai_credit' and (payer_organization_id is not null) <> (subscriber_id is not null))
  or (purpose = 'account' and party_id is not null)
);
alter table public.payment_links drop constraint if exists payment_links_urun_fkey;
alter table public.payment_links
  add constraint payment_links_urun_fkey
  foreign key (product) references public.platform_urunleri (kod);

/*
  AKTİVASYON FONKSİYONU DA KATALOĞA BAKIYOR.

  `private.arvo_activate_product_period` ürünü üç koda karşı
  sınıyordu (`p_product not in ('arvolab','arc','randevu')`): panelden
  tanımlanan bir ürünün ödemesi onaylandığında "Bilinmeyen ürün"
  diye düşerdi — lisans yazılmaz, kurucu sebebini yalnızca sunucu
  günlüğünde görürdü.

  Gövde anlık görüntüden alındı (AGENTS.md: eski migration
  dosyasından değil); değişen tek şey ilk bloktaki sınama.
*/
CREATE OR REPLACE FUNCTION private.arvo_activate_product_period(p_organization_id uuid, p_product text, p_plan_code plan_code, p_amount bigint, p_currency text, p_provider text, p_actor uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_current_end timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_period_start timestamptz;
begin
  if not exists (
    select 1 from public.platform_urunleri u where u.kod = p_product and not u.cekirdek
  ) then
    raise exception 'Bilinmeyen ürün: %', p_product;
  end if;
  select current_period_end into v_current_end
  from public.organization_product_licenses
  where organization_id = p_organization_id and product = p_product
  for update;

  v_start := greatest(now(), coalesce(v_current_end, now()));
  v_end := v_start + interval '1 month';
  v_period_start := case when v_current_end is not null and v_current_end > now() then null else now() end;

  insert into public.organization_product_licenses (
    organization_id, product, status, plan_code, current_period_start, current_period_end,
    trial_ends_at, suspended_at, suspension_reason, updated_by, updated_at
  ) values (
    p_organization_id, p_product, 'active', p_plan_code, now(), v_end,
    null, null, null, p_actor, now()
  )
  on conflict (organization_id, product) do update
  set status = 'active',
      plan_code = coalesce(excluded.plan_code, public.organization_product_licenses.plan_code),
      current_period_start = coalesce(v_period_start, public.organization_product_licenses.current_period_start, now()),
      current_period_end = v_end,
      trial_ends_at = null,
      suspended_at = null,
      suspension_reason = null,
      updated_by = p_actor,
      updated_at = now();

  insert into public.billing_subscriptions (
    organization_id, product, provider, plan_code, status, currency, unit_amount,
    interval, current_period_start, current_period_end, updated_at
  ) values (
    p_organization_id, p_product, p_provider, p_plan_code, 'active', coalesce(p_currency, 'TRY'),
    p_amount, 'month', v_start, v_end, now()
  );

  insert into public.billing_invoices (
    organization_id, product, provider, status, currency, subtotal, tax, total, due_at, paid_at
  ) values (
    p_organization_id, p_product, p_provider, 'paid', coalesce(p_currency, 'TRY'),
    p_amount, 0, p_amount, now(), now()
  );

  return v_end;
end
$function$
;

/* Fonksiyonun yetkisi anlık görüntüdekiyle aynı kalıyor: ödeme
   bildirimi onu service_role üzerinden çağırıyor, panelden
   çağrılmıyor (AGENTS.md: her fonksiyonun ardından revoke + gereken
   role grant). */
revoke all on function private.arvo_activate_product_period(uuid, text, plan_code, bigint, text, text, uuid) from public, anon, authenticated;
