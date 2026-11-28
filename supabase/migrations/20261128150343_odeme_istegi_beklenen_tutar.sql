/*
  BEKLENTİYİ SUNUCU BELİRLER (28.11.2026).

  Bugünkü havale akışı tersten işliyordu: müşteri tutarı KENDİSİ
  yazıyor, bildirim o tutarla kütüğe giriyor ve beklenen tutar
  yalnızca onay ekranında, o anki fiyattan yeniden hesaplanıyordu.
  İki sonucu var:

   1. "Beklenen" kayan bir sayı. Müşteri bildirimi gönderdikten sonra
      fiyat yayımlanırsa, kurucunun ekranında karşılaştırılan tutar
      müşterinin gördüğü tutar DEĞİL. Hangi fiyattan satın alındığı
      hiçbir yerde yazmıyordu.
   2. Para birimi bildirimin kendi işi oluyordu. Seçilen banka
      hesabından okunuyor (20261128120350 sonrası), ama neye karşı
      doğru olduğu — hangi isteğin birimi olduğu — sorulamıyordu.

  Bu migration isteği ÖNCE oluşturulan bir kayda çeviriyor:

    beklenen_tutar        sunucunun yayımlanmış fiyattan hesapladığı
                          tutar (küçük birim). Müşteri yazmaz.
    beklenen_para_birimi  o fiyatın birimi (TRY/USD).
    fiyat_basamagi        beklentinin hesaplandığı basamak kodu
                          ("arvolab-arastirmaci"). `plan_code` sütunu
                          kaba bir enum (starter/professional/
                          enterprise) ve ArvoOS dışındaki ürünlerde
                          canlıda hepsi 'enterprise'; hangi basamaktan
                          satın alındığı oradan okunamıyordu.
    beklenen_adet         kişi başı planlarda kullanıcı sayısı; beklenen
                          tutarın nasıl çıktığı okunabilsin diye ayrı
                          sütun ("4.990 × 3"), yoksa kurucu rakamı
                          doğrulayamıyor.
    beklenti_sabitlendi   beklentinin dondurulduğu an.
    status 'awaiting_receipt'  istek açıldı, dekont henüz gelmedi.

  BEKLENTİ DEĞİŞMEZ. `private.arvo_guard_odeme_beklentisi` açılmış bir
  isteğin beklenen tutarını ve birimini kilitliyor: fiyat sonradan
  değişse de o isteğin karşılığı sabit kalıyor. Sözleşme imzası
  korumasıyla (`arvo_guard_contract_signature`) aynı sınıf bir kural:
  RLS "kim yazabilir"i söyler, "neyi"yi söylemez (AGENTS.md).

  ESKİ SATIRLAR: beklenen_* NULL kalıyor ve hiçbir şey dönüştürülmüyor.
  NULL beklenti "beklenti kaydedilmemiş" demek; onay yolu o satırlarda
  eskisi gibi lisansın birimine bakıyor.

  `transfer_fields` KISITI GEVŞETİLDİ: dekont ve banka hesabı artık
  yalnızca dekont gelmiş satırlarda zorunlu. 'awaiting_receipt'
  durumundaki bir istekte ikisi de henüz yok — kısıt olduğu gibi
  kalsaydı isteği hiç açamazdık.
*/

alter table public.organization_payment_requests
  add column if not exists beklenen_tutar bigint,
  add column if not exists beklenen_para_birimi text,
  add column if not exists fiyat_basamagi text,
  add column if not exists beklenen_adet integer,
  add column if not exists beklenti_sabitlendi timestamptz;

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_beklenen_adet_check;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_beklenen_adet_check
  check (beklenen_adet is null or beklenen_adet between 1 and 10000);

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_beklenen_birim_check;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_beklenen_birim_check
  check (beklenen_para_birimi is null or beklenen_para_birimi in ('TRY', 'USD'));

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_beklenen_tutar_check;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_beklenen_tutar_check
  check (beklenen_tutar is null or beklenen_tutar > 0);

/* Beklenti ya tam yazılır ya hiç: yarım bir kayıt "tutar var, birim
   yok" demek olurdu ve karşılaştırma sessizce TRY varsayardı. */
alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_beklenti_butun;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_beklenti_butun
  check ((beklenen_tutar is null) = (beklenen_para_birimi is null));

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_status_check;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_status_check
  check (status in ('awaiting_receipt', 'pending', 'approved', 'rejected', 'canceled'));

alter table public.organization_payment_requests
  drop constraint if exists organization_payment_requests_transfer_fields;
alter table public.organization_payment_requests
  add constraint organization_payment_requests_transfer_fields
  check (
    payment_method <> 'bank_transfer'
    or status = 'awaiting_receipt'
    or (receipt_path is not null and bank_account_id is not null)
  );

/*
  BEKLENTİ KİLİDİ. Açılmış bir isteğin beklenen tutarı ve birimi
  değiştirilemez; beklentisi olan bir istekten beklenti SİLİNEMEZ.
  Beklentisi olmayan eski bir satıra sonradan beklenti yazmak serbest
  (bir kez): tarihsel kayıtlar elle tamamlanabilsin.

  security INVOKER: koruma çağıranın rolüne bakmıyor, herkese aynı
  şekilde uygulanıyor — kurucu da değiştiremez.
*/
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
  return new;
end
$$;

revoke all on function private.arvo_guard_odeme_beklentisi() from public, anon, authenticated;

drop trigger if exists arvo_guard_odeme_beklentisi on public.organization_payment_requests;
create trigger arvo_guard_odeme_beklentisi
  before update on public.organization_payment_requests
  for each row execute function private.arvo_guard_odeme_beklentisi();

/* Kurumun açık isteğini bulmak sık yapılan okuma. */
create index if not exists organization_payment_requests_acik_istek_idx
  on public.organization_payment_requests (organization_id, product, status)
  where status = 'awaiting_receipt';
