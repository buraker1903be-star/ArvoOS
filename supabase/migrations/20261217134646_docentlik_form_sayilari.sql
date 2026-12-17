/*
  DOÇENTLİK SEKME SAYILARI TEK TARAMADA (17.12.2026, performans turu 4).

  Aday formları sekmesi eskiden docentlik_formlari'nı ALTI kez okuyordu:
  liste + dört sekme sayısı (Tümü / Açık / Teslim / Kapalı, her biri ayrı
  `head` sorgusu) + "puanı oluşmamış teslim" sayısı; Kriter setleri ve
  Aydınlatma sekmeleri ise yalnızca "Aday formları (N)" etiketi için beş
  kez. Bu işlev aynı süzgeçleri tek taramada sayar.

  Süzgeçler sayfadakiyle (app/panel/docentlik/page.tsx → suz) BİREBİR aynı
  olmalı — liste bir şey, rozet başka sayı göstermesin (AGENTS.md "Şerit
  sayıları listeyle AYNI süzgeç kümesinden"). Null davranışı da aynı:
  PostgREST `or(iptal_at.not.is.null,son_gecerlilik.lte.X)` null
  karşılaştırmayı yanlış sayar; burada da `null or null` sayılmaz.
  tests/db/docentlik-form-sayilari.test.mjs iki yolu karşılaştırır.

  security INVOKER: RLS (talebi görebilen + hesaplayıcı açık) çağıranın
  yetkisiyle işler; satış temsilcisi yalnızca kendi taleplerinin
  formlarını sayar, tıpkı listede gördüğü gibi.
*/
create or replace function public.docentlik_form_sayilari(p_org uuid, p_an timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'tumu', count(*),
    'acik', count(*) filter (where f.teslim_at is null and f.iptal_at is null and f.son_gecerlilik > p_an),
    'teslim', count(*) filter (where f.teslim_at is not null),
    'kapali', count(*) filter (where f.teslim_at is null and (f.iptal_at is not null or f.son_gecerlilik <= p_an)),
    'puansiz', count(*) filter (where f.teslim_at is not null and f.kriter_durumu = 'bekleniyor')
  )
  from public.docentlik_formlari f
  where f.organization_id = p_org
$$;

revoke all on function public.docentlik_form_sayilari(uuid, timestamptz) from public, anon;
grant execute on function public.docentlik_form_sayilari(uuid, timestamptz) to authenticated, service_role;
