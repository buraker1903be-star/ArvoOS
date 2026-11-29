/*
  TAHSİLAT ÖZETİ: PARA BİRİMİ KIRILIMI (28.11.2026).

  Özet tek bir `toplam` döndürüyordu ve ekran onu tek simgeyle
  yazıyordu. Bütün tahsilat TRY olduğu sürece doğruydu; USD açılınca
  100 ₺ ile 100 $ toplanıp "₺200,00" olur. Ekran bugün bunu
  "birimler" listesinden anlayıp bir uyarı yazıyor ama RAKAM yine
  yanlış: karışık olduğunu söyleyip yanlış toplamı göstermek, yanlış
  toplamı sessizce göstermekten çok farklı değil.

  Çözüm toplamayı değil, AYIRMAYI öğretmek: `birim_kirilimi` her para
  birimi için ayrı adet/toplam/bu_ay veriyor. Ekran iki rakamı yan
  yana yazıyor ("₺12.500,00 · 850,00 USD"), hiçbir yerde toplamıyor.

  ESKİ ANAHTARLAR DURUYOR (adet, toplam, bu_ay, birimler). Dağıtım ile
  migration arasında uygulamanın eski sürümü bu özeti okumaya devam
  ediyor; anahtarları kaldırmak o aralıkta ekranı boşaltırdı. Eski
  sürüm bugünkü gibi davranmayı sürdürüyor (hepsi TRY olduğu sürece
  doğru), yeni sürüm kırılımı okuyor.

  Boş değer ve yazım: `currency` artık ISO kısıtlı (20261128133418),
  ama özet geçmiş satırları da okuyor; coalesce/btrim eskisi gibi
  duruyor ki tek bir eski satır bütün kırılımı bozmasın.
*/
create or replace function public.platform_tahsilat_ozeti()
returns jsonb
language sql
stable
set search_path to ''
as $function$
  with musteri as (
    select id from public.organizations
    where coalesce(kind, 'customer') <> 'internal' and not grup_markasi
  ),
  hepsi as (
    select r.amount, coalesce(nullif(btrim(r.currency), ''), 'TRY') as birim, r.reviewed_at as tarih
    from public.organization_payment_requests r
    join musteri m on m.id = r.organization_id
    where r.status = 'approved'
    union all
    select s.amount, coalesce(nullif(btrim(s.currency), ''), 'TRY') as birim, s.paid_at as tarih
    from public.subscriber_payments s
  ),
  kirilim as (
    select
      birim,
      count(*) as adet,
      sum(amount) as toplam,
      coalesce(sum(amount) filter (
        where tarih is not null
          and timezone('Europe/Istanbul', tarih) >= date_trunc('month', timezone('Europe/Istanbul', now()))
      ), 0) as bu_ay
    from hepsi
    group by birim
  )
  select jsonb_build_object(
    'adet', (select count(*) from hepsi),
    'toplam', coalesce((select sum(amount) from hepsi), 0),
    'bu_ay', coalesce((select sum(amount) from hepsi
                       where tarih is not null
                         and timezone('Europe/Istanbul', tarih)
                             >= date_trunc('month', timezone('Europe/Istanbul', now()))), 0),
    'birimler', coalesce((select jsonb_agg(distinct birim) from hepsi), '[]'::jsonb),
    'birim_kirilimi', coalesce((
      select jsonb_agg(jsonb_build_object('birim', birim, 'adet', adet, 'toplam', toplam, 'bu_ay', bu_ay)
                       order by birim)
      from kirilim
    ), '[]'::jsonb)
  )
$function$;

revoke all on function public.platform_tahsilat_ozeti() from public, anon;
grant execute on function public.platform_tahsilat_ozeti() to authenticated, service_role;
