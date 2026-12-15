/*
  MÜŞTERİ TAKİP PORTALI GİRİŞİNİN MARKASI (15.12.2026).

  Giriş ekranının sol üstü (app/durum/[slug]/portal-giris.tsx) artık
  kurumun ÖZEL ALAN ADI durumuna göre çiziliyor:
    • alan adı tanımlı ve doğrulanmış (custom_domain_status = 'verified')
      → kurumun logosu (koyu zemin için açık renk sürümü varsa o; logo
      yoksa kurum adı) ve altında küçük "Powered by ArvoOS";
    • değilse → yalnızca resmî ArvoOS logosu.
  Eskiden /durum/<kurum> adresindeki kurum adı tek başına markayı
  açıyordu: her kurum, alan adı olmasa da sol üstte kendi adını
  görüyordu.

  Karar SUNUCUDA, buradaki boolean ile: istemciye alan adının kendisi ya
  da doğrulama kayıtları (custom_domain_verification) gitmiyor. Ölçüt
  panelin sol menüsüyle aynı (app/panel/layout.tsx, os-yan-marka.tsx) ve
  resolve_organization_by_domain'in kurum çözerken kullandığıyla aynı.

  Mevcut get_public_organization_branding(_by_id) işlevlerine DOKUNULMADI
  (dönüş tipini değiştirmek DROP gerektirir; slug/kimlik varlık denetimi
  ve 404 kararı onlarda kalıyor). Yeni işlev ayrı; uygulama bu işlev
  yokken (migration canlıya uygulanmadan) yalnızca ArvoOS düzenine düşer.

  logo_acik_url: lacivert/koyu zeminde okunacak beyaz ya da açık renk
  logo (Ayarlar → Kurumsal kimlik). İsteğe bağlı; yoksa giriş, asıl
  logoyu açık bir levhanın üstünde gösterir (panelin sol menüsündeki
  gibi). Logo boyanmaz: filtreyle beyaza çevirmek kurumun logosunu
  değiştirmek olur.
*/

alter table public.organizations add column if not exists logo_acik_url text;

create or replace function public.get_public_portal_branding(p_slug text default null, p_org_id uuid default null)
 returns table(slug text, name text, logo_url text, logo_acik_url text, ozel_alan_adi boolean)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select o.slug,
         coalesce(o.display_name, o.name) as name,
         o.logo_url,
         o.logo_acik_url,
         (nullif(trim(o.custom_domain), '') is not null and o.custom_domain_status = 'verified') as ozel_alan_adi
  from public.organizations o
  where (p_org_id is not null and o.id = p_org_id)
     or (p_org_id is null and p_slug is not null and o.slug = lower(trim(p_slug)))
  limit 1;
$function$;

revoke all on function public.get_public_portal_branding(text, uuid) from public;
grant execute on function public.get_public_portal_branding(text, uuid) to service_role;
grant execute on function public.get_public_portal_branding(text, uuid) to authenticated;
grant execute on function public.get_public_portal_branding(text, uuid) to anon;

/*
  KURUM SAHİBİNİN YAZABİLDİĞİ SÜTUNLAR: logo_acik_url eklendi. Liste
  izinli sütunlar dışındaki her değişikliği 42501 ile reddediyor; yeni
  sütun eklenmeseydi Ayarlar → Kurumsal kimlik'te açık renk logo
  yüklemek bütün kaydı düşürürdü. Gövde 20261212202715'teki ile aynı
  (canlı dökümde henüz yok), yalnızca izin listesine bir satır eklendi.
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
    'website_url', 'signature_stamp_url', 'revision_days', 'tracking_show_phases', 'logo_acik_url',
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
