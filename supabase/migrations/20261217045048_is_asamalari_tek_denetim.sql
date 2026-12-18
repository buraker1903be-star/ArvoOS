/*
  İŞLER LİSTESİNİN AŞAMALARI: GÖREV BAŞINA DEĞİL İŞ BAŞINA DENETİM
  (17.12.2026, performans turu 3).

  İşler listesi sayfadaki işlerin görevlerini (operation_steps) yalnızca
  iki şey için okuyor: işin aşama seçenekleri ve güncel aşaması
  (lib/operasyon-panosu.ts → isAsamalari). Doğrudan tablo okumasında
  görevin SELECT politikası her GÖREV satırı için ayrı işliyor:

    members_read_assigned_operation_steps:
      arvo_can_access_workflow(workflow_id) AND arvo_modul_acik(organization_id, 'operations')
    satis_temsilcisi_gorevleri_takip_eder (20261208151500):
      arvo_can_follow_workflow(workflow_id) AND arvo_modul_acik(organization_id, 'operations')

  Bir işin bütün görevleri aynı workflow_id ve organization_id'yi taşıdığı
  için sonuç iş içinde hep aynı; yine de 51 işlik bir sayfada 267 görev
  için ikişer-üçer denetim çağrısı gidiyordu. Önizlemede (PGlite) ölçüldü:
  aynı okuma RLS'li 130 ms, RLS'siz 16 ms, iş başına bir denetimle ~26 ms.
  Sayfanın en yavaş ikinci okumasıydı.

  operasyon_is_asamalari aynı koşulu (iki politikanın VEYA'sı, modül kapısı
  dahil) her (iş, kurum) çifti için BİR kez işletir ve yalnızca listenin
  kullandığı sütunları döndürür. Kapsam politikayla birebir: işi tam
  erişimle ya da satış takipçisi olarak görebilen ve Operasyon modülü açık
  olan kullanıcı o işin görevlerini görür; gerisi hiçbir satır görmez.
  Denetim işlevleri yalnızca auth.uid()'e bakıyor (current_user'a değil),
  yani security definer içinden çağrılmaları sonucu değiştirmez.
  tests/db/is-asamalari.test.mjs işlevin çıktısını AYNI kullanıcının
  RLS'li tablo okumasıyla karşılaştırıyor (sahip, atanmış personel,
  atanmamış personel, satış takipçisi, modülü kapalı personel, başka kurum).

  Politikalar DEĞİŞMEDİ: tabloyu doğrudan okuyan her yol (iş detayı, pano,
  çekmece) eskisi gibi satır satır denetleniyor. Uygulama işlev yoksa
  (migration canlıya uygulanmadan) eski tablo okumasına döner.
*/

create or replace function public.operasyon_is_asamalari(p_isler uuid[])
returns table (workflow_id uuid, title text, phase_title text, sort_order integer, is_completed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with ciftler as materialized (
    select distinct s.workflow_id, s.organization_id
    from public.operation_steps s
    where s.workflow_id = any (coalesce(p_isler, '{}'::uuid[]))
  ),
  izinli as materialized (
    select c.workflow_id, c.organization_id
    from ciftler c
    where private.arvo_modul_acik(c.organization_id, 'operations')
      and (private.arvo_can_access_workflow(c.workflow_id) or private.arvo_can_follow_workflow(c.workflow_id))
  )
  select s.workflow_id, s.title, s.phase_title, s.sort_order, s.is_completed
  from public.operation_steps s
  join izinli z on z.workflow_id = s.workflow_id and z.organization_id = s.organization_id
  where s.workflow_id = any (coalesce(p_isler, '{}'::uuid[]))
  order by s.workflow_id, s.sort_order, s.id
$$;

revoke all on function public.operasyon_is_asamalari(uuid[]) from public, anon;
grant execute on function public.operasyon_is_asamalari(uuid[]) to authenticated, service_role;
