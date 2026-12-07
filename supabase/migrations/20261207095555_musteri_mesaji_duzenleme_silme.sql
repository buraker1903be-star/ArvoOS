/*
  MÜŞTERİ MESAJINI DÜZENLEME VE SİLME (07.12.2026, iş detayı sohbeti).

  Personel müşteriye gönderdiği mesajı İLK GÖNDERİMDEN sonraki 5 dakika
  içinde düzenleyebilir ya da silebilir. Süre düzenlemeyle sıfırlanmaz
  (created_at değişmez); süre dolunca mesajın son hâli kalıcıdır.
  Düzenlenen mesajda "Düzenlendi", silinen mesajın yerinde iki tarafta da
  (panel ve müşterinin takip ekranı) "Bu mesaj silindi" yazar.

  YAZMA İKİ İŞLEVDEN, SÜTUN YETKİSİ DEĞİŞMEDİ. authenticated rolünün bu
  tabloda güncelleyebildiği tek sütun read_at (okundu işareti; sütun
  düzeyinde grant). Gövdeye UPDATE açıp kuralı tetikleyiciye yazmak
  yerine düzenleme ve silme security definer işlevlerle yapılıyor:
    - çağıran mesajı GÖNDEREN personel olmalı (sender_user_id = auth.uid())
      ve kurumun etkin üyesi olmalı — kurum sahibi de başkasının
      mesajını değiştiremez, kural rol değil gönderen;
    - süre veritabanının saatiyle ölçülüyor (now() < created_at + 5 dk);
      istemcinin saatine ya da gönderdiği damgaya güvenilmiyor;
    - edited_at / deleted_at damgalarını işlev yazıyor.
  Yeni sütunlara authenticated'ın yazma yetkisi yok: API'den doğrudan
  "edited_at = null" ya da "deleted_at" yazılamaz.

  Silinen mesajın metni tutulmuyor: gövde boşaltılıyor. Kısıt buna göre
  genişletildi: boş gövde YALNIZCA silinmiş satırda geçerli.
*/

alter table public.customer_file_messages
  add column if not exists edited_at timestamp with time zone,
  add column if not exists deleted_at timestamp with time zone;

alter table public.customer_file_messages drop constraint if exists customer_file_messages_body_check;
alter table public.customer_file_messages add constraint customer_file_messages_body_check
  check ((deleted_at is not null and body = '') or (char_length(body) >= 1 and char_length(body) <= 2000));

/* Ortak denetim: satırı kilitleyip kuralları uygular, satırı döndürür. */
create or replace function private.arvo_degistirilebilir_musteri_mesaji(p_message_id uuid)
returns public.customer_file_messages
language plpgsql
security definer
set search_path to ''
as $function$
declare
  satir public.customer_file_messages;
  kullanici uuid := (select auth.uid());
begin
  if kullanici is null then
    raise exception 'Oturum bulunamadı.' using errcode = '42501';
  end if;
  select * into satir from public.customer_file_messages where id = p_message_id for update;
  if not found then
    raise exception 'Mesaj bulunamadı.' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = satir.organization_id and m.user_id = kullanici and m.is_active = true
  ) then
    raise exception 'Mesaj bulunamadı.' using errcode = 'P0002';
  end if;
  if satir.sender_type <> 'staff' or satir.sender_user_id is null or satir.sender_user_id <> kullanici then
    raise exception 'Yalnızca kendi gönderdiğiniz mesajı değiştirebilirsiniz.' using errcode = '42501';
  end if;
  if satir.deleted_at is not null then
    raise exception 'Silinmiş mesaj değiştirilemez.' using errcode = '42501';
  end if;
  if now() >= satir.created_at + interval '5 minutes' then
    raise exception 'Mesaj gönderileli 5 dakikadan fazla oldu; artık değiştirilemez.' using errcode = '42501';
  end if;
  return satir;
end;
$function$;

revoke all on function private.arvo_degistirilebilir_musteri_mesaji(uuid) from public, anon, authenticated;

create or replace function public.edit_customer_file_message(p_message_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  satir public.customer_file_messages := private.arvo_degistirilebilir_musteri_mesaji(p_message_id);
  temiz text := btrim(coalesce(p_body, ''));
begin
  if char_length(temiz) < 2 or char_length(temiz) > 2000 then
    raise exception 'Mesaj 2–2000 karakter olmalı.' using errcode = '22023';
  end if;
  if temiz = satir.body then
    return;
  end if;
  update public.customer_file_messages set body = temiz, edited_at = now() where id = satir.id;
end;
$function$;

create or replace function public.delete_customer_file_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  satir public.customer_file_messages := private.arvo_degistirilebilir_musteri_mesaji(p_message_id);
begin
  update public.customer_file_messages set body = '', deleted_at = now() where id = satir.id;
end;
$function$;

revoke all on function public.edit_customer_file_message(uuid, text) from public, anon;
revoke all on function public.delete_customer_file_message(uuid) from public, anon;
grant execute on function public.edit_customer_file_message(uuid, text) to authenticated;
grant execute on function public.delete_customer_file_message(uuid) to authenticated;

/*
  Takip ekranının okuma işlevi düzenlendi/silindi bilgisini de veriyor.
  Dönüş tipi değiştiği için düşürülüp yeniden yaratılıyor; yetkisi
  eskisiyle aynı (yalnızca service_role — takip ekranı sunucuda,
  kodla erişim doğrulandıktan sonra çağırıyor). Silinmiş mesajın gövdesi
  zaten boş; yine de burada da boş döndürülüyor.
*/
drop function if exists public.list_customer_file_messages(text);
create function public.list_customer_file_messages(p_tracking_code text)
 returns table(sender_type text, sender_name text, body text, created_at timestamp with time zone, edited boolean, deleted boolean)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select message.sender_type, message.sender_name,
         case when message.deleted_at is null then message.body else '' end,
         message.created_at,
         message.edited_at is not null and message.deleted_at is null,
         message.deleted_at is not null
  from public.crm_contracts contract
  join public.customer_file_messages message on message.contract_id = contract.id
  where contract.tracking_code = upper(regexp_replace(trim(p_tracking_code), '[^A-Za-z0-9]', '', 'g'))
    and private.arvo_contract_tracking_open(contract.status, contract.tracking_open_before_signature)
  order by message.created_at asc
  limit 200;
$function$;

revoke all on function public.list_customer_file_messages(text) from public, anon, authenticated;
grant execute on function public.list_customer_file_messages(text) to service_role;
