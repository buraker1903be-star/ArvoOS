/*
  PARA BİRİMİ SÜTUNLARINA ISO KISITI (28.11.2026).

  Arvo'nun KENDİ satış ve tahsilat tablolarında `currency` serbest
  metindi: `not null` ama kısıtsız. Yani "TL", "tl", "usd", "EURO" ya
  da boş olmayan herhangi bir şey yazılabiliyordu. Sonucu ekranda
  görünmüyor, ödeme onayında çıkıyor: `private.para_birimi_coz`
  tanımadığı bir birimle karşılaşınca işlemi düşürüyor, yani kayıt
  yazıldıktan GÜNLER sonra "lisans açılamıyor" hâline dönüşüyor.

  Kapsam BİLEREK dar: yalnızca Arvo'nun kendi ürün satışı ve
  tahsilatı. Kiracının kendi müşterilerine kestiği belgeler
  (crm_*, account_entries, hr_*) bu işin dışında — onlar TL çalışıyor
  ve kural değişmedi.

  CANLI VERİ ÖNCE SAYILDI (28.11.2026, salt okunur):
    billing_invoices            37 satır, hepsi 'TRY'
    platform_bank_accounts       1 satır, 'TRY'
    organization_payment_requests, billing_subscriptions,
    subscriber_payments          0 satır
  Yani hiçbir satır kısıtı çiğnemiyor; dönüştürülen veri yok.

  VARSAYILAN 'TRY' DÜŞÜRÜLÜYOR — YALNIZCA ÖDEME BİLDİRİMİNDE.
  `organization_payment_requests.currency`'nin varsayılanı vardı:
  birimi yazmayan bir istek sessizce TRY oluyordu. Para birimi artık
  bir KARAR (seçilen banka hesabından geliyor), varsayılanı olamaz —
  USD bir havale, birimi unutulduğu için TL diye kütüğe girmemeli.
  Tek yazan yol (app/panel/billing/actions.ts) birimi zaten her zaman
  yazıyor.

  Öteki tabloların varsayılanı DURUYOR, bilerek:
   - billing_invoices ve billing_subscriptions'a kiracının kendi CRM
     akışları da yazıyor (sözleşme imzası, iş akışı otomasyonu) ve o
     yollar TRY çalışıyor; varsayılanı düşürmek kapsam dışı bir akışı
     kırardı. Kısıt onları etkilemiyor: canlıda hepsi 'TRY'.
   - platform_bank_accounts'ta hesabı kurucu açıyor ve form birimi
     her zaman gönderiyor.

  subscriber_payments AYRI ELE ALINDI. O tabloya ArvoLab tarafındaki
  PayTR akışı yazıyor ve PayTR'ın kendi yazımı "TL" (lib/paytr.ts,
  lib/paytr-direkt.ts). Dışarıdan gelen bir yazmayı kısıtla düşürmek
  tahsilatı kaybetmek olurdu; bu yüzden önce NORMALLEŞTİREN bir
  tetikleyici var: "TL" → "TRY", küçük harf → büyük harf. Tanınmayan
  bir birim yine reddediliyor — sessizce TRY'ye çevirmek, yanlış
  birimdeki bir tahsilatı doğru gibi yazmak olurdu.
*/

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_currency_check;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_currency_check check (currency in ('TRY', 'USD'));
alter table public.organization_payment_requests alter column currency drop default;

alter table public.billing_subscriptions
  drop constraint if exists billing_subscriptions_currency_check;
alter table public.billing_subscriptions
  add constraint billing_subscriptions_currency_check check (currency in ('TRY', 'USD'));

alter table public.billing_invoices
  drop constraint if exists billing_invoices_currency_check;
alter table public.billing_invoices
  add constraint billing_invoices_currency_check check (currency in ('TRY', 'USD'));

alter table public.platform_bank_accounts
  drop constraint if exists platform_bank_accounts_currency_check;
alter table public.platform_bank_accounts
  add constraint platform_bank_accounts_currency_check check (currency in ('TRY', 'USD'));

/* Sağlayıcının yazımını ISO'ya çeviren tek nokta. */
create or replace function private.arvo_abone_odemesi_birimi()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  new.currency := upper(coalesce(nullif(trim(new.currency), ''), 'TRY'));
  if new.currency = 'TL' then new.currency := 'TRY'; end if;
  if new.currency not in ('TRY', 'USD') then
    raise exception 'Tanınmayan para birimi: %', new.currency;
  end if;
  return new;
end
$$;

revoke all on function private.arvo_abone_odemesi_birimi() from public, anon, authenticated;

drop trigger if exists arvo_abone_odemesi_birimi on public.subscriber_payments;
create trigger arvo_abone_odemesi_birimi
  before insert or update of currency on public.subscriber_payments
  for each row execute function private.arvo_abone_odemesi_birimi();

alter table public.subscriber_payments
  drop constraint if exists subscriber_payments_currency_check;
alter table public.subscriber_payments
  add constraint subscriber_payments_currency_check check (currency in ('TRY', 'USD'));
