/*
  İŞLER ŞERİDİ TEK TARAMADA (16.12.2026, performans turu 2).

  Operasyon → İşler sayfası şerit ve kart sayıları için süzgeç işlevini
  (operasyon_is_suz) DÖRT kez tarıyordu: operasyon_is_serit kendi içinde
  iki kez (toplam/geciken + durum dağılımı), sonra "Bu hafta teslim" ve
  "Onay bekleyen" kartları için iki ayrı sayım. Her tarama görünümün yan
  sorgularını (adım sayısı, okunmamış mesaj, müşteri bilgisi) süzgece
  uyan her iş için yeniden işliyor; sayımda sütun istenmese de lateral
  birleşimler atılamıyor. Önizlemede (73 iş) bu dört tarama sayfanın
  670 ms'lik veritabanı süresinin ~400 ms'iydi.

  operasyon_is_serit_ozeti aynı süzgeç işlevini BİR kez tarar ve hepsini
  döndürür. Süzgeç tanımı değişmiyor (AGENTS.md: kartın sayısı listenin
  süzgecinden): kart sayıları yine operasyon_is_suz'un satırlarından,
  yalnızca tek geçişte.

    tum, geciken, okunmamis, durumlar — operasyon_is_serit ile birebir
    bu_hafta — tamamlanmamış, termini [p_hafta_bas, p_hafta_son] içinde
                (is-listesi.tsx terminSuz "bu-hafta" ile aynı koşul)
    onay      — aktif (planlandı/devam/beklemede) ve kimliği p_onay içinde
                (görevi "kontrolde" olan işler; kümeyi sayfa RLS'li okuyor)

  security invoker: RLS çağıranın yetkisiyle işler, operasyon_is_serit
  gibi. Eski işlev yerinde kalıyor; uygulama yeni işlev yoksa (migration
  canlıya uygulanmadan) eski üç çağrıya döner.
*/

create or replace function public.operasyon_is_serit_ozeti(
  p_org uuid, p_desen text, p_sorumlu text, p_bugun date,
  p_hafta_bas date, p_hafta_son date, p_onay uuid[]
)
returns jsonb
language sql
stable
security invoker
as $$
  with s as (
    select w.id, w.status, w.due_date, w.okunmamis_mesaj
    from public.operasyon_is_suz(p_org, p_desen, p_sorumlu) w
  ),
  d as (
    select s.status, count(*) as adet from s group by s.status
  )
  select jsonb_build_object(
    'tum', (select count(*) from s),
    'geciken', (select count(*) from s where s.status <> 'completed' and s.due_date < p_bugun),
    'okunmamis', (select count(*) from s where s.okunmamis_mesaj > 0),
    'durumlar', coalesce((select jsonb_object_agg(d.status, d.adet) from d), '{}'::jsonb),
    'bu_hafta', (select count(*) from s where s.status <> 'completed' and s.due_date is not null
                   and s.due_date >= p_hafta_bas and s.due_date <= p_hafta_son),
    'onay', (select count(*) from s where s.status = any (array['planned','in_progress','blocked'])
               and s.id = any (coalesce(p_onay, '{}'::uuid[])))
  )
$$;

revoke all on function public.operasyon_is_serit_ozeti(uuid, text, text, date, date, date, uuid[]) from public, anon;
grant execute on function public.operasyon_is_serit_ozeti(uuid, text, text, date, date, date, uuid[]) to authenticated, service_role;
