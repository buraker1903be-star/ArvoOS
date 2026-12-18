/*
  SATIŞ TEMSİLCİSİ KENDİ İŞLERİNİ TAKİP EDER (08.12.2026).

  Eskiden satış temsilcisi, kendi sattığı sözleşmeden açılan operasyon
  işini hiç göremiyordu: işin okunması arvo_can_access_workflow'a bağlı
  (yönetici, işin sorumlusu, ek sorumlu). Devri temsilcinin kendisi
  yapsa bile "İşe git" 404 veriyordu; müşteri "işim ne durumda" diye
  sorduğunda temsilci operasyona sormak zorundaydı.

  KURAL: erişim işi DEVREDENE göre değil, sözleşmenin SATIŞ TEMSİLCİSİNE
  göre. İşin bağlı olduğu sözleşmenin fırsatında assigned_employee_id
  olarak yazan, kurumda etkin personel kaydı ve üyeliği olan kullanıcı
  işi takip eder. İşi bir yönetici devretmiş olsa da aynı. Temsilci
  fırsatta değişirse takip yeni temsilciye geçer.

  YALNIZCA OKUMA. Yeni politikaların hepsi SELECT: iş, görevler, ek
  sorumlular ve devir kaydı. UPDATE/INSERT/DELETE politikaları
  arvo_can_access_workflow'da kalıyor; takipçinin görev, termin, durum,
  öncelik ya da sorumlu değiştirme isteği RLS'te 0 satıra düşer,
  uygulama da bunu "yetkiniz yok" diye reddeder.

  DOLAYLI GENİŞLEME KAPATILDI. activity_logs_select_operations "işi
  görebilen işin kayıtlarını görür" diye EXISTS(operation_workflows)
  ile yazılmıştı; iş tablosuna takip okuması eklenince kayıt geçmişi de
  sessizce takipçiye açılacaktı. Kayıt geçmişi kendi kuralına tabi
  kalsın diye politikaya arvo_can_access_workflow açıkça eklendi; bugün
  için anlamı aynı (işin tek okuma politikası oydu). Müşteri mesajları
  (kurum üyesi okur) ve kurum içi yorumlar (fırsat erişimi) zaten ayrı
  kurallarla; onlara dokunulmadı. Ekip dosyalarının depo politikaları
  arvo_can_access_workflow'u açıkça soruyor (20261013065421), takipçi
  ekip dosyalarını görmez.

  arvo_is_erisim_kipleri: uygulama sayfayı salt okunur çizmek ve
  müşteri mesajını okundu işaretleme / yanıt gibi kurum düzeyinde RLS'i
  olan yazmaları reddetmek için kullanıcının işlerdeki kipini soruyor
  ('tam' | 'takip'; erişimi olmayan iş listede yok).
*/

create or replace function private.arvo_can_follow_workflow(target_workflow uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.operation_workflows w
    join public.crm_contracts c
      on c.organization_id = w.organization_id
     and (c.workflow_id = w.id or c.id = w.contract_id)
    join public.crm_opportunities o
      on o.id = c.opportunity_id and o.organization_id = c.organization_id
    join public.hr_employees e
      on e.id = o.assigned_employee_id and e.organization_id = o.organization_id and e.employment_status = 'active'
    join public.organization_memberships m
      on m.organization_id = w.organization_id and m.user_id = (select auth.uid()) and m.is_active = true
    where w.id = target_workflow
      and e.user_id = (select auth.uid())
  )
$$;

revoke all on function private.arvo_can_follow_workflow(uuid) from public;
grant execute on function private.arvo_can_follow_workflow(uuid) to authenticated, service_role;

create or replace function public.arvo_is_erisim_kipleri(p_isler uuid[])
returns table (workflow_id uuid, kip text)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id,
         case when private.arvo_can_access_workflow(w.id) then 'tam' else 'takip' end
  from public.operation_workflows w
  where w.id = any (coalesce(p_isler, '{}'::uuid[]))
    and (private.arvo_can_access_workflow(w.id) or private.arvo_can_follow_workflow(w.id))
  limit 500
$$;

revoke all on function public.arvo_is_erisim_kipleri(uuid[]) from public, anon;
grant execute on function public.arvo_is_erisim_kipleri(uuid[]) to authenticated, service_role;

drop policy if exists satis_temsilcisi_isi_takip_eder on public.operation_workflows;
create policy satis_temsilcisi_isi_takip_eder on public.operation_workflows for select to authenticated
  using (private.arvo_can_follow_workflow(id));

drop policy if exists satis_temsilcisi_gorevleri_takip_eder on public.operation_steps;
create policy satis_temsilcisi_gorevleri_takip_eder on public.operation_steps for select to authenticated
  using (private.arvo_can_follow_workflow(workflow_id) and private.arvo_modul_acik(organization_id, 'operations'));

drop policy if exists satis_temsilcisi_sorumlulari_gorur on public.operation_workflow_assignees;
create policy satis_temsilcisi_sorumlulari_gorur on public.operation_workflow_assignees for select to authenticated
  using (private.arvo_can_follow_workflow(workflow_id));

drop policy if exists satis_temsilcisi_devri_gorur on public.operasyon_devirleri;
create policy satis_temsilcisi_devri_gorur on public.operasyon_devirleri for select to authenticated
  using (private.arvo_can_follow_workflow(workflow_id));

drop policy if exists activity_logs_select_operations on public.activity_logs;
create policy activity_logs_select_operations on public.activity_logs for select to authenticated
  using (
    entity_type = 'operation_workflow'
    and exists (
      select 1 from public.operation_workflows w
      where w.organization_id = activity_logs.organization_id
        and w.id::text = activity_logs.entity_id
        and private.arvo_can_access_workflow(w.id)
    )
  );
