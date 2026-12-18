/*
  KURUM SAHİBİ KENDİ KURUM AYARLARINI KAYDEDER (12.12.2026).

  Eskiden public.organizations'ta UPDATE politikası yalnızca Arvo kurucusuna
  (founder_can_update_all_organizations) ve Arvo'nun kendi kurumunun
  sahibine açıktı. Müşteri kurumun sahibi Ayarlar → Kurumsal kimlik,
  Resmi bilgiler ve Alan adı formlarını gönderdiğinde güncelleme RLS'te
  sessizce 0 satır dönüyor, ekranda "bu işlem için yetkiniz yok" çıkıyordu
  (Ayarlar yönetim merkezi kabulünde ayar denetimi bunu "Başarısız" diye
  kaydetti).

  İki parça, ikisi de gerekli (AGENTS.md: "RLS kim yazabilir'i söyler,
  neyi'yi söylemez"):

  1) Politika — KİM: kurumun etkin Kurum Sahibi (owner), yalnızca KENDİ
     kurumunun satırı. Başka kurumun satırı politikada hiç görünmez.
     Yönetici (admin) bilerek dışarıda: istek kurum sahibi içindi; açmak
     gerekirse ayrı bir kararla bu politika genişletilir.

  2) Tetikleyici — NEYİ: kurucu ya da service_role DEĞİLSE yalnızca üç
     formun alanları değişebilir (kurumsal kimlik, resmi bilgiler, alan
     adı). Paket (plan_code), abonelik durumu (status), kurulum durumu,
     kurum adı/kısa adı, tür ve grup markası gibi her şey reddedilir.
     Liste bir İZİN listesi: tabloya sonradan eklenen sütun kendiliğinden
     kapalı gelir.

     Alan adı ayrıca:
     - Bağlamak yalnızca Özel kurum (enterprise) paketinde
       (lib/paket-adlari.ts → ozelAlanAdiAcikMi ile aynı kural);
       kaldırmak her pakette serbest.
     - Doğrulama durumu ve DNS kayıtları KANIT sütunudur: tarayıcıdaki
       oturum "verified" yazamaz. Alan adı değişince durum "pending",
       kayıtlar boş olur; Vercel'in sonucunu sunucu service_role ile yazar
       (app/panel/settings/actions.ts). Yoksa sahip API'den kendi alan
       adını doğrulanmış gösterebilirdi.

  Paket modülleri (organization_modules) ve lisans tabloları bu migration'da
  DEĞİŞMEDİ: onların UPDATE politikası hâlâ yalnızca kurucuda.
*/

drop policy if exists kurum_sahibi_kendi_kurumunu_gunceller on public.organizations;
create policy kurum_sahibi_kendi_kurumunu_gunceller on public.organizations
  as permissive for update to authenticated
  using (exists (
    select 1 from public.organization_memberships m
    where m.organization_id = organizations.id
      and m.user_id = (select auth.uid())
      and m.is_active = true
      and m.role = 'owner'::public.membership_role
  ))
  with check (exists (
    select 1 from public.organization_memberships m
    where m.organization_id = organizations.id
      and m.user_id = (select auth.uid())
      and m.is_active = true
      and m.role = 'owner'::public.membership_role
  ));

/*
  Security INVOKER: karar çağıranın rolüne (current_user) bakıyor; definer
  olsaydı current_user hep fonksiyonun sahibi olurdu ve sınır kimseye
  uygulanmazdı (sözleşme imza korumasıyla aynı gerekçe).
*/
create or replace function private.kurum_sahibi_guncelleme_siniri()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  izinli constant text[] := array[
    -- Kurumsal kimlik
    'logo_url', 'favicon_url', 'primary_color', 'document_footer', 'contact_email', 'contact_phone',
    'website_url', 'signature_stamp_url', 'revision_days', 'tracking_show_phases',
    -- Resmi bilgiler
    'legal_name', 'legal_address', 'legal_city', 'legal_district', 'tax_office', 'tax_number',
    'mersis_no', 'bank_name', 'bank_account_holder', 'iban',
    -- Alan adı (durum ve kayıtlar aşağıda ayrıca sınırlanıyor)
    'custom_domain', 'custom_domain_status', 'custom_domain_verification', 'custom_domain_updated_at',
    'updated_at'
  ];
begin
  -- Sunucu (service_role), veritabanı sahibi ve Arvo kurucusu sınırın dışında.
  -- İki ayrı koşul: kurucu denetimi yalnızca authenticated'a açık
  -- (service_role'de çağrılırsa "permission denied"); tek ifadede OR
  -- kısa devre garantisi yok.
  if current_user <> 'authenticated' then
    return new;
  end if;
  if (select private.is_arvoos_founder()) then
    return new;
  end if;

  if (to_jsonb(new) - izinli) is distinct from (to_jsonb(old) - izinli) then
    raise exception 'Kurum ayarlarından yalnızca kurumsal kimlik, resmi bilgiler ve alan adı değiştirilebilir.'
      using errcode = '42501';
  end if;

  if new.custom_domain is distinct from old.custom_domain then
    if new.custom_domain is not null and old.plan_code is distinct from 'enterprise' then
      raise exception 'Özel alan adı yalnızca Özel kurum paketinde kullanılabilir.' using errcode = '42501';
    end if;
    -- Yeni alan adı doğrulanmamış başlar; eski adın kanıtı taşınmaz.
    new.custom_domain_status := case when new.custom_domain is null then null else 'pending' end;
    new.custom_domain_verification := null;
  else
    if new.custom_domain_status is distinct from old.custom_domain_status
       and new.custom_domain_status is not null and new.custom_domain_status <> 'pending' then
      raise exception 'Alan adı doğrulama durumu yalnızca sunucu tarafından yazılır.' using errcode = '42501';
    end if;
    if new.custom_domain_verification is distinct from old.custom_domain_verification
       and new.custom_domain_verification is not null then
      raise exception 'Alan adı DNS kayıtları yalnızca sunucu tarafından yazılır.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.kurum_sahibi_guncelleme_siniri() from public, anon, authenticated;

drop trigger if exists kurum_sahibi_guncelleme_siniri on public.organizations;
create trigger kurum_sahibi_guncelleme_siniri
  before update on public.organizations
  for each row execute function private.kurum_sahibi_guncelleme_siniri();
