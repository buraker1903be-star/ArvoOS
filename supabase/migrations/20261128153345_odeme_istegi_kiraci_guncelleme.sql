/*
  KİRACI KENDİ AÇIK İSTEĞİNİ GÜNCELLEYEBİLSİN (28.11.2026).

  Ödeme isteği artık dekonttan ÖNCE açılıyor (20261128150343) ve
  dekont o isteğe BAĞLANIYOR — yani kurum sahibi kendi satırını
  güncellemek zorunda. Tabloda yalnızca üç politika vardı: kurucu her
  şeyi yapar, üye kendi kurumunun satırlarını OKUR, sahip/yönetici
  satır EKLER. UPDATE politikası hiç yoktu: dekont ekleme ve isteği
  iptal etme sessizce SIFIR SATIR güncelliyordu (ölçüldü, önizleme —
  ekran "istek hâlâ dekont bekliyor" diyordu ve hata da yoktu).

  Politika DAR: yalnızca kendi kurumunun, yalnızca 'awaiting_receipt'
  durumundaki satırı, yalnızca owner/admin. Onaylanmış ya da
  reddedilmiş bir satıra kiracı dokunamıyor.

  NE YAZILABİLECEĞİ POLİTİKANIN İŞİ DEĞİL (AGENTS.md: "RLS kim
  yazabilir'i söyler, neyi'yi söylemez"). Sütun koruması tetikleyicide:
   - beklenen tutar/birim/adet ve basamak zaten kilitli (150343),
   - kurum ve ürün değiştirilemez,
   - kurucu olmayan bir çağıran satırı 'approved'/'rejected' yapamaz;
     'awaiting_receipt' yalnızca 'pending' ya da 'canceled' olabilir.
  Sonuncusu olmasaydı kurum sahibi kendi isteğini onaylayıp lisansı
  kendisi açabilirdi — politika UPDATE'e izin verdiği an bu kapı
  açılıyordu.
*/

drop policy if exists owners_update_own_open_payment_request on public.organization_payment_requests;
create policy owners_update_own_open_payment_request on public.organization_payment_requests
  as permissive for update to authenticated
  using (
    status = 'awaiting_receipt'
    and exists (
      select 1 from public.organization_memberships m
       where m.organization_id = organization_payment_requests.organization_id
         and m.user_id = (select auth.uid())
         and m.is_active = true
         and m.role = any (array['owner'::membership_role, 'admin'::membership_role])
    )
  )
  with check (
    exists (
      select 1 from public.organization_memberships m
       where m.organization_id = organization_payment_requests.organization_id
         and m.user_id = (select auth.uid())
         and m.is_active = true
         and m.role = any (array['owner'::membership_role, 'admin'::membership_role])
    )
  );

create or replace function private.arvo_guard_odeme_beklentisi()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if old.beklenen_tutar is not null
     and (new.beklenen_tutar is distinct from old.beklenen_tutar
          or new.beklenen_para_birimi is distinct from old.beklenen_para_birimi
          or new.beklenen_adet is distinct from old.beklenen_adet
          or new.fiyat_basamagi is distinct from old.fiyat_basamagi) then
    raise exception 'Açık ödeme isteğinin beklenen tutarı ve para birimi değiştirilemez (istek %).', old.id
      using hint = 'Fiyat değiştiyse yeni bir ödeme isteği açın; açık istek kendi fiyatını taşır.';
  end if;

  /* Kurum ve ürün isteğin kimliği: değişirse beklenti başka bir şeyin
     karşılığı olur. */
  if new.organization_id is distinct from old.organization_id
     or new.product is distinct from old.product then
    raise exception 'Ödeme isteğinin kurumu ve ürünü değiştirilemez (istek %).', old.id;
  end if;

  /*
    DURUM GEÇİŞİ. Kurucu her geçişi yapabilir (onay/ret onun işi).
    Kurucu olmayan bir çağıran yalnızca kendi açık isteğini dekonta
    bağlayabilir ya da iptal edebilir; 'approved'/'rejected' yazamaz.
  */
  if new.status is distinct from old.status and not (select private.is_arvoos_founder()) then
    if old.status <> 'awaiting_receipt' or new.status not in ('pending', 'canceled') then
      raise exception 'Bu durum değişikliği için kurucu yetkisi gerekiyor (% → %).', old.status, new.status;
    end if;
  end if;

  return new;
end
$$;

revoke all on function private.arvo_guard_odeme_beklentisi() from public, anon, authenticated;
