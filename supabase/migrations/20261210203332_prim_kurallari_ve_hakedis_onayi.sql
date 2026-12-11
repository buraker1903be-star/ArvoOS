/*
  İK PRİM KURALLARI VE HAKEDİŞ ONAYI (10.12.2026, #346 · önizleme).

  Eskiden prim iki sabit oranla hesaplanıyordu (personel kartındaki satış
  ve operasyon oranı): satış primi tahsilattan, fırsatın BUGÜNKÜ
  temsilcisine; operasyon primi işin tamamlandığı anda asıl sorumluya
  (accrue_operation_commission). Kural yoktu, dönem onayı yoktu, prim
  Hakedişler'e hiç girmiyordu. Bu migration kural tabanlı hesabın
  veritabanı tarafını kurar; hesabın kendisi saf modülde
  (lib/prim-motoru.ts), çünkü taslak döküm sayfada üretilip yetkili
  onaylayınca yazılıyor.

  Eski oran tabanlı yapı (hr_operation_commissions, hr_commission_payments,
  personel detayındaki prim penceresi) DOKUNULMADAN kalıyor: mevcut kayıtlar
  ve ödemeler bozulmasın. Yeni yol kural → taslak → onay → hakediş.

  Kaynak verideki dört boşluk da burada kapanıyor:
  1. Operasyon atama geçmişi yoktu (yalnızca adla yazılan, bazı yollarda
     hiç yazılmayan etkinlik kaydı). "Ay içinde asıl sorumlu olarak atanan
     iş" için atama anı gerekiyor → operasyon_atama_gecmisi, tetikleyiciyle.
     Eski işlerin atama anı tahmin edilmez; elle doğrulama personel, atama
     tarihi ve dayanakla → operasyon_atamasini_dogrula +
     operasyon_atama_dogrulamalari (11.12.2026).
  2. Sözleşme imzalandığı andaki satış temsilcisi tutulmuyordu; fırsatın
     temsilcisi sonradan değişince prim de kayıyordu → imza_temsilcisi_id.
     Talebin atama geçmişi de yoktu → crm_talep_atama_gecmisi (tetikleyiciyle).
     Elle doğrulama dayanakla ve kayıtla → imza_temsilcisini_dogrula +
     crm_imza_temsilcisi_dogrulamalari.
  3. İade, iade ettiği tahsilata bağlı değildi → account_entries.iade_kaynak_id.
  4. Hakediş tek para birimliydi (TL) ve kaynağı belli değildi → para_birimi,
     kaynak, prim_* sütunları.

  GERİ ALMA (önizleme dışına çıkmadan önce gerekirse; bu dosya canlıya
  UYGULANMADI):
    drop function if exists public.prim_hesabini_onayla(uuid, date, jsonb, jsonb, text);
    drop function if exists public.kendi_prim_satirlarim(uuid, date);
    drop table if exists public.hr_prim_satirlari, public.hr_prim_hesaplari, public.hr_prim_kurallari;
    alter table public.hr_hakedisler drop column if exists prim_hesap_id, drop column if exists prim_donem,
      drop column if exists prim_ekip, drop column if exists kaynak, drop column if exists para_birimi;
    drop trigger if exists arvo_iade_kaynagi_tutarli on public.account_entries;
    drop function if exists private.arvo_iade_kaynagi_tutarli();
    alter table public.account_entries drop column if exists iade_kaynak_id;
    drop function if exists public.imza_temsilcisini_dogrula(uuid, uuid, text);
    drop table if exists public.crm_imza_temsilcisi_dogrulamalari;
    drop function if exists private.imza_temsilcilerini_gecmisten_yaz();
    drop trigger if exists arvo_talep_atama_gecmisi on public.crm_opportunities;
    drop function if exists private.arvo_talep_atama_gecmisi();
    drop table if exists public.crm_talep_atama_gecmisi;
    drop trigger if exists arvo_imza_temsilcisi on public.crm_contracts;
    drop function if exists private.arvo_imza_temsilcisi();
    alter table public.crm_contracts drop column if exists imza_temsilcisi_id;
    drop function if exists public.operasyon_atamasini_dogrula(uuid, uuid, date, text);
    drop table if exists public.operasyon_atama_dogrulamalari;
    drop trigger if exists arvo_operasyon_atama_gecmisi on public.operation_workflows;
    drop function if exists private.arvo_operasyon_atama_gecmisi();
    drop table if exists public.operasyon_atama_gecmisi;
    drop function if exists public.prim_tahsilat_hareketleri(uuid);
    -- ardından 20261209035723 yeniden uygulanır: prim_tahsilat_hareketleri'nin önceki dönüş tipi oradaki tanımla kurulur
    -- (dönüş tipi değiştiği için drop'suz "create or replace" düşüyor; gerçek PG17'de ölçüldü).
*/

-- ─── 1. Operasyon atama geçmişi ────────────────────────────────────────────
/*
  ESKİ İŞLERİN ATAMASI TAHMİN EDİLMEZ (11.12.2026). Eskiden geçmişi olmayan
  her işe "ilk atama = işin açıldığı an" (created_at) satırı yazılıyordu:
  bir ay açılıp ertesi ay atanan, sonra devredilen işin atama primi açıldığı
  aya ve BUGÜNKÜ sorumlusuna yazılıyordu; tahmin "doğrulanmış" kayıttan
  ayırt edilemiyordu. Atama anı için güvenilir eski kayıt yok (etkinlik
  kaydı panelden yazılabiliyor ve bazı yollarda hiç yazılmıyor; talep
  geçmişindeki notla aynı).

  Kapsam migration anında BAŞLIYOR: her işe o anki sorumlusuyla (boş da
  olabilir) bir "başlangıç" satırı (basladi = now()) yazılır. Bu satır
  "migration anında sorumlu buydu" der, "o gün atandı" DEMEZ; ilk ataması
  başlangıç satırı olan işin atama primi "Atama bilgisi doğrulanamadı"
  olarak hesap dışında kalır (lib/prim-motoru.ts) ve yalnız prim onay
  yetkilisi, personel + atama tarihi + dayanakla doğrular
  (operasyon_atamasini_dogrula → operasyon_atama_dogrulamalari).
  Doğrulama satırı (kaynak 'dogrulama') bir ANDIR (basladi = bitti):
  "o tarihte bu kişiye atandı"; o tarihten migration'a kadar kimin
  sorumlu olduğunu söylemez.

  Migration'dan sonra her atama ve devir tetikleyiciyle yazılır; atanmamış
  aralık da (employee_id boş) — işin açıldığı an ile ilk atama arasındaki
  boşluk böyle görünür.
*/
create table if not exists public.operasyon_atama_gecmisi (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_id uuid not null references public.operation_workflows(id) on delete cascade,
  -- Boş = iş o aralıkta kimseye atanmamıştı. Personel silinirse satır gider: kapsamda boşluk = doğrulanamaz (güvenli yön).
  employee_id uuid references public.hr_employees(id) on delete cascade,
  basladi timestamptz not null default now(),
  bitti timestamptz,
  kaynak text not null default 'tetikleyici' check (kaynak in ('tetikleyici', 'baslangic', 'dogrulama')),
  check (bitti is null or bitti >= basladi),
  -- Doğrulama bir an kaydıdır ve bir kişiye aittir.
  check (kaynak <> 'dogrulama' or (bitti = basladi and employee_id is not null))
);
create index if not exists operasyon_atama_gecmisi_is_idx on public.operasyon_atama_gecmisi (organization_id, workflow_id, basladi);
create unique index if not exists operasyon_atama_gecmisi_acik_tek on public.operasyon_atama_gecmisi (workflow_id) where bitti is null;

create or replace function private.arvo_operasyon_atama_gecmisi()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'UPDATE' and new.assigned_employee_id is not distinct from old.assigned_employee_id then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    update public.operasyon_atama_gecmisi set bitti = now()
      where workflow_id = new.id and bitti is null;
  end if;
  -- Atanmamış aralık da yazılır: "iş açıldı, henüz kimse yok" de bir bilgi.
  insert into public.operasyon_atama_gecmisi (organization_id, workflow_id, employee_id)
    values (new.organization_id, new.id, new.assigned_employee_id);
  return new;
end;
$$;
revoke all on function private.arvo_operasyon_atama_gecmisi() from public, anon, authenticated;

drop trigger if exists arvo_operasyon_atama_gecmisi on public.operation_workflows;
create trigger arvo_operasyon_atama_gecmisi
  after insert or update of assigned_employee_id on public.operation_workflows
  for each row execute function private.arvo_operasyon_atama_gecmisi();

-- Kapsam başlangıcı: mevcut işler o anki sorumluyla, ŞİMDİDEN başlar (öncesi bilinmiyor, tahmin edilmez).
insert into public.operasyon_atama_gecmisi (organization_id, workflow_id, employee_id, basladi, kaynak)
select w.organization_id, w.id, w.assigned_employee_id, now(), 'baslangic'
from public.operation_workflows w
where not exists (select 1 from public.operasyon_atama_gecmisi g where g.workflow_id = w.id and g.bitti is null);

alter table public.operasyon_atama_gecmisi enable row level security;
drop policy if exists operasyon_atama_gecmisi_oku on public.operasyon_atama_gecmisi;
create policy operasyon_atama_gecmisi_oku on public.operasyon_atama_gecmisi
  for select to authenticated
  using (private.arvo_is_privileged_member(organization_id)
    or private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager']));
revoke all on table public.operasyon_atama_gecmisi from public, anon, authenticated;
grant select on table public.operasyon_atama_gecmisi to authenticated;
grant all on table public.operasyon_atama_gecmisi to service_role;

/*
  ELLE DOĞRULAMA: PERSONEL + ATAMA TARİHİ + DAYANAK + KAYIT (11.12.2026).
  Yalnız prim onay yetkilisi; yalnız ilk ataması bilinmeyen (geçmişi
  başlangıç satırıyla açılan) iş için; bir kez. Tarih işin açılışından
  önce ya da kapsam başlangıcından sonra olamaz (kapsamdan sonrası zaten
  tetikleyiciyle kayıtlı). Kişi adı ve işin o anki sorumlusu da saklanır.
*/
create table if not exists public.operasyon_atama_dogrulamalari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workflow_id uuid not null references public.operation_workflows(id) on delete cascade,
  employee_id uuid references public.hr_employees(id) on delete set null,
  employee_adi text not null,
  atama_tarihi date not null,
  -- Doğrulama anında işin bugünkü sorumlusu: devredilmiş işte seçimin neden farklı olduğunu okumak için.
  isin_sorumlusu_id uuid references public.hr_employees(id) on delete set null,
  dayanak text not null check (char_length(btrim(dayanak)) between 10 and 1000),
  dogrulayan uuid references auth.users(id) on delete set null,
  dogrulandi timestamptz not null default now(),
  unique (workflow_id)
);
create index if not exists operasyon_atama_dogrulamalari_kurum_idx on public.operasyon_atama_dogrulamalari (organization_id, dogrulandi desc);
alter table public.operasyon_atama_dogrulamalari enable row level security;
drop policy if exists operasyon_atama_dogrulamalari_oku on public.operasyon_atama_dogrulamalari;
create policy operasyon_atama_dogrulamalari_oku on public.operasyon_atama_dogrulamalari
  for select to authenticated
  using (private.arvo_is_privileged_member(organization_id)
    or private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager']));
revoke all on table public.operasyon_atama_dogrulamalari from public, anon, authenticated;
grant select on table public.operasyon_atama_dogrulamalari to authenticated;
grant all on table public.operasyon_atama_dogrulamalari to service_role;

create or replace function public.operasyon_atamasini_dogrula(p_is uuid, p_personel uuid, p_atama_tarihi date, p_dayanak text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is record;
  v_ilk record;
  v_adi text;
  v_dayanak text := btrim(coalesce(p_dayanak, ''));
  v_an timestamptz;
begin
  if v_uid is null then
    raise exception 'Oturum yok.' using errcode = '42501';
  end if;
  select w.id, w.organization_id, w.created_at, w.assigned_employee_id
    into v_is from public.operation_workflows w where w.id = p_is for update;
  if not found then
    raise exception 'İş bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.arvo_yetenek_acik(v_is.organization_id, 'hr.prim.onayla', 'hr', array['admin']) then
    raise exception 'Operasyon atamasını doğrulama yetkiniz yok.' using errcode = '42501';
  end if;
  if exists (select 1 from public.operasyon_atama_gecmisi g where g.workflow_id = v_is.id and g.kaynak = 'dogrulama') then
    raise exception 'Bu işin ilk ataması zaten doğrulanmış.' using errcode = '23505';
  end if;
  -- İşin ilk geçmiş satırı başlangıç satırı değilse ilk atama zaten tetikleyiciyle kayıtlı.
  select g.kaynak, g.basladi into v_ilk from public.operasyon_atama_gecmisi g
    where g.workflow_id = v_is.id order by g.basladi, g.id limit 1;
  if not found or v_ilk.kaynak <> 'baslangic' then
    raise exception 'Bu işin ataması kayıtlı; doğrulama gerekmiyor.' using errcode = '22023';
  end if;
  if char_length(v_dayanak) < 10 or char_length(v_dayanak) > 1000 then
    raise exception 'Dayanak 10–1000 karakter olmalı: neye dayanarak bu kişiyi ve tarihi seçtiğinizi yazın.' using errcode = '22023';
  end if;
  if p_atama_tarihi is null then
    raise exception 'Atama tarihi girilmeli.' using errcode = '22023';
  end if;
  -- Gün Türkiye takvimiyle; an öğle (gün sınırında kaymasın).
  v_an := (p_atama_tarihi + time '12:00') at time zone 'Europe/Istanbul';
  if p_atama_tarihi < (v_is.created_at at time zone 'Europe/Istanbul')::date then
    raise exception 'Atama tarihi işin açıldığı günden önce olamaz.' using errcode = '22023';
  end if;
  if p_atama_tarihi > (v_ilk.basladi at time zone 'Europe/Istanbul')::date then
    raise exception 'Atama tarihi kayıt başlangıcından sonra olamaz; sonrası atama geçmişinde kayıtlı.' using errcode = '22023';
  end if;
  if v_an > v_ilk.basladi then
    v_an := v_ilk.basladi;
  end if;
  select e.full_name into v_adi from public.hr_employees e
    where e.id = p_personel and e.organization_id = v_is.organization_id;
  if v_adi is null then
    raise exception 'Personel bu kuruma ait değil.' using errcode = '22023';
  end if;

  insert into public.operasyon_atama_gecmisi (organization_id, workflow_id, employee_id, basladi, bitti, kaynak)
    values (v_is.organization_id, v_is.id, p_personel, v_an, v_an, 'dogrulama');
  insert into public.operasyon_atama_dogrulamalari
    (organization_id, workflow_id, employee_id, employee_adi, atama_tarihi, isin_sorumlusu_id, dayanak, dogrulayan)
  values (v_is.organization_id, v_is.id, p_personel, v_adi, p_atama_tarihi, v_is.assigned_employee_id, v_dayanak, v_uid);
end;
$$;
revoke all on function public.operasyon_atamasini_dogrula(uuid, uuid, date, text) from public, anon;
grant execute on function public.operasyon_atamasini_dogrula(uuid, uuid, date, text) to authenticated;

-- ─── 2. İmza anındaki satış temsilcisi ─────────────────────────────────────
alter table public.crm_contracts
  add column if not exists imza_temsilcisi_id uuid references public.hr_employees(id) on delete set null;

/*
  İmza anında fırsatın temsilcisi yazılır; sonra değişmez. Panelden
  (authenticated/anon) bu sütun HİÇ yazılamaz: boş değeri doldurmanın tek
  yolu dayanak isteyen ve kayıt tutan `imza_temsilcisini_dogrula` işlevi
  (11.12.2026). Eskiden yetkili, boş değeri doğrudan UPDATE ile
  doldurabiliyordu; kim, neye dayanarak doldurdu hiçbir yerde kalmıyordu.
  İmza işlevleri ve doğrulama işlevi security definer olduğu için
  (current_user ≠ authenticated) kural onları engellemez.
*/
/* security INVOKER: kural çağıranın rolüne (current_user) bakıyor; definer
   olsaydı içeride current_user hep sahip olur ve koruma hiç çalışmazdı
   (AGENTS.md, arvo_guard_contract_signature'daki aynı kural). Fırsat
   okuması imza işlevlerinin (definer) bağlamında yapılıyor. */
create or replace function private.arvo_imza_temsilcisi()
returns trigger
language plpgsql
security invoker
set search_path to ''
as $$
begin
  if new.status in ('signed', 'completed') and new.imza_temsilcisi_id is null
     and (tg_op = 'INSERT' or old.status not in ('signed', 'completed')) then
    select o.assigned_employee_id into new.imza_temsilcisi_id
      from public.crm_opportunities o
      where o.id = new.opportunity_id and o.organization_id = new.organization_id;
  end if;
  if tg_op = 'UPDATE' and current_user in ('authenticated', 'anon')
     and new.imza_temsilcisi_id is distinct from old.imza_temsilcisi_id then
    if old.imza_temsilcisi_id is not null then
      raise exception 'İmza anındaki satış temsilcisi değiştirilemez.' using errcode = '42501';
    end if;
    raise exception 'İmza anındaki satış temsilcisi yalnızca dayanakla doğrulanır (Prim Hesaplama → Doğrula).' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.arvo_imza_temsilcisi() from public, anon, authenticated;

drop trigger if exists arvo_imza_temsilcisi on public.crm_contracts;
create trigger arvo_imza_temsilcisi
  before insert or update on public.crm_contracts
  for each row execute function private.arvo_imza_temsilcisi();

/*
  TALEP ATAMA GEÇMİŞİ (11.12.2026) — imza anındaki temsilcinin GÜVENİLİR
  tek kaynağı. Satırı yalnız tetikleyici yazar (security definer);
  panelin yazma hakkı yok, yani sonradan uydurulamaz ve silinemez.

  Bu migration'dan önce güvenilir bir atama geçmişi YOKTU:
  - activity_logs istemciden yazılabiliyor (INSERT politikası üyeye açık),
    hatası yutuluyor ve imza işlevleri oraya yazmıyor;
  - atama bildirimi (notify_crm_assignment) kişinin kendine aldığı
    talepte, panel kullanıcısı olmayan ya da pasif personelde YAZILMIYOR —
    "sonraki bildirim yok" "sonraki atama yok" demek değil.
  Kapsam bu yüzden migration anında BAŞLIYOR: her talebe o anki atamayla
  bir "başlangıç" satırı (basladi = now()) yazılır; daha öncesi için satır
  yok ve hiçbir şey tahmin edilmez.
*/
create table if not exists public.crm_talep_atama_gecmisi (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  opportunity_id uuid not null references public.crm_opportunities(id) on delete cascade,
  -- Boş = talep o aralıkta kimseye atanmamıştı. Personel silinirse satır gider: kapsamda boşluk = doğrulanamaz (güvenli yön).
  employee_id uuid references public.hr_employees(id) on delete cascade,
  basladi timestamptz not null default now(),
  bitti timestamptz,
  kaynak text not null default 'tetikleyici' check (kaynak in ('tetikleyici', 'baslangic')),
  check (bitti is null or bitti >= basladi)
);
create index if not exists crm_talep_atama_gecmisi_talep_idx on public.crm_talep_atama_gecmisi (organization_id, opportunity_id, basladi);
create unique index if not exists crm_talep_atama_gecmisi_acik_tek on public.crm_talep_atama_gecmisi (opportunity_id) where bitti is null;

create or replace function private.arvo_talep_atama_gecmisi()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'UPDATE' and new.assigned_employee_id is not distinct from old.assigned_employee_id then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    update public.crm_talep_atama_gecmisi set bitti = now()
      where opportunity_id = new.id and bitti is null;
  end if;
  -- Atanmamış aralık da yazılır: "imza anında kimse yoktu" de bir bilgi.
  insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id)
    values (new.organization_id, new.id, new.assigned_employee_id);
  return new;
end;
$$;
revoke all on function private.arvo_talep_atama_gecmisi() from public, anon, authenticated;

drop trigger if exists arvo_talep_atama_gecmisi on public.crm_opportunities;
create trigger arvo_talep_atama_gecmisi
  after insert or update of assigned_employee_id on public.crm_opportunities
  for each row execute function private.arvo_talep_atama_gecmisi();

-- Kapsam başlangıcı: mevcut talepler o anki atamayla, ŞİMDİDEN başlar (öncesi bilinmiyor).
insert into public.crm_talep_atama_gecmisi (organization_id, opportunity_id, employee_id, basladi, kaynak)
select o.organization_id, o.id, o.assigned_employee_id, now(), 'baslangic'
from public.crm_opportunities o
where not exists (select 1 from public.crm_talep_atama_gecmisi g where g.opportunity_id = o.id and g.bitti is null);

alter table public.crm_talep_atama_gecmisi enable row level security;
drop policy if exists crm_talep_atama_gecmisi_oku on public.crm_talep_atama_gecmisi;
create policy crm_talep_atama_gecmisi_oku on public.crm_talep_atama_gecmisi
  for select to authenticated
  using (private.arvo_is_privileged_member(organization_id)
    or private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager']));
revoke all on table public.crm_talep_atama_gecmisi from public, anon, authenticated;
grant select on table public.crm_talep_atama_gecmisi to authenticated;
grant all on table public.crm_talep_atama_gecmisi to service_role;

/*
  ESKİ İMZALI SÖZLEŞMELER (11.12.2026). Eskiden burada imza anındaki
  temsilci bilinmediği hâlde talebin BUGÜNKÜ sorumlusu yazılıyordu:
  imzadan sonra devredilmiş bir talebin satışı ve primi yeni sorumluya
  "doğrulanmış" gibi geçiyordu ve sonradan ayırt etmek imkânsızdı.

  Şimdi yalnızca atama geçmişi İMZA ANINI kapsıyorsa yazılır (imza anında
  açık olan aralığın kişisi). Kapsam migration anında başladığı için bu
  migration'ı çalıştırırken eski sözleşmelerin hiçbiri bu koşulu
  sağlamaz; hepsi boş kalır ve "İmza anındaki temsilci doğrulanamadı"
  olarak Prim Hesaplama'nın eşleştirme akışına düşer. İşlev ayrı duruyor
  çünkü kural testli (tests/db/prim-onayi) ve önizleme tohumu da aynı
  kuralla çalışıyor.
*/
create or replace function private.imza_temsilcilerini_gecmisten_yaz()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_sayi integer;
begin
  update public.crm_contracts c set imza_temsilcisi_id = g.employee_id
  from public.crm_talep_atama_gecmisi g
  where c.status in ('signed', 'completed')
    and c.imza_temsilcisi_id is null
    and c.signed_at is not null
    and g.organization_id = c.organization_id
    and g.opportunity_id = c.opportunity_id
    and g.employee_id is not null
    and g.basladi <= c.signed_at
    and (g.bitti is null or g.bitti > c.signed_at);
  get diagnostics v_sayi = row_count;
  return v_sayi;
end;
$$;
revoke all on function private.imza_temsilcilerini_gecmisten_yaz() from public, anon, authenticated;
select private.imza_temsilcilerini_gecmisten_yaz();

/*
  ELLE DOĞRULAMA: DAYANAK + KAYIT (11.12.2026). Geçmişle doğrulanamayan
  sözleşmenin temsilcisini prim onay yetkilisi seçer; neye dayandığını
  yazmak zorunda (en az 10 karakter) ve işlem bu tabloya kim/ne zaman/
  neye dayanarak diye düşer. Tablonun panelden yazma hakkı yok; tek
  yazan işlev. Kişi adı da saklanır: personel kaydı sonradan silinse de
  kaydın kime yazıldığı okunabilsin.
*/
create table if not exists public.crm_imza_temsilcisi_dogrulamalari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  contract_id uuid not null references public.crm_contracts(id) on delete cascade,
  employee_id uuid references public.hr_employees(id) on delete set null,
  employee_adi text not null,
  -- Doğrulama anında talebin bugünkü sorumlusu: devredilmiş talepte seçimin neden farklı olduğunu okumak için.
  talebin_temsilcisi_id uuid references public.hr_employees(id) on delete set null,
  dayanak text not null check (char_length(btrim(dayanak)) between 10 and 1000),
  dogrulayan uuid references auth.users(id) on delete set null,
  dogrulandi timestamptz not null default now(),
  unique (contract_id)
);
create index if not exists crm_imza_temsilcisi_dogrulamalari_kurum_idx on public.crm_imza_temsilcisi_dogrulamalari (organization_id, dogrulandi desc);
alter table public.crm_imza_temsilcisi_dogrulamalari enable row level security;
drop policy if exists crm_imza_temsilcisi_dogrulamalari_oku on public.crm_imza_temsilcisi_dogrulamalari;
create policy crm_imza_temsilcisi_dogrulamalari_oku on public.crm_imza_temsilcisi_dogrulamalari
  for select to authenticated
  using (private.arvo_is_privileged_member(organization_id)
    or private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager']));
revoke all on table public.crm_imza_temsilcisi_dogrulamalari from public, anon, authenticated;
grant select on table public.crm_imza_temsilcisi_dogrulamalari to authenticated;
grant all on table public.crm_imza_temsilcisi_dogrulamalari to service_role;

create or replace function public.imza_temsilcisini_dogrula(p_sozlesme uuid, p_personel uuid, p_dayanak text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_soz record;
  v_adi text;
  v_dayanak text := btrim(coalesce(p_dayanak, ''));
begin
  if v_uid is null then
    raise exception 'Oturum yok.' using errcode = '42501';
  end if;
  select c.id, c.organization_id, c.status, c.signed_at, c.imza_temsilcisi_id, c.opportunity_id
    into v_soz from public.crm_contracts c where c.id = p_sozlesme for update;
  if not found then
    raise exception 'Sözleşme bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.arvo_yetenek_acik(v_soz.organization_id, 'hr.prim.onayla', 'hr', array['admin']) then
    raise exception 'Satış temsilcisini doğrulama yetkiniz yok.' using errcode = '42501';
  end if;
  if v_soz.status not in ('signed', 'completed') then
    raise exception 'Yalnızca imzalı sözleşmenin temsilcisi doğrulanır.' using errcode = '22023';
  end if;
  if v_soz.imza_temsilcisi_id is not null then
    raise exception 'Sözleşmenin imza anındaki temsilcisi zaten kayıtlı.' using errcode = '23505';
  end if;
  if char_length(v_dayanak) < 10 or char_length(v_dayanak) > 1000 then
    raise exception 'Dayanak 10–1000 karakter olmalı: neye dayanarak bu kişiyi seçtiğinizi yazın.' using errcode = '22023';
  end if;
  select e.full_name into v_adi from public.hr_employees e
    where e.id = p_personel and e.organization_id = v_soz.organization_id;
  if v_adi is null then
    raise exception 'Personel bu kuruma ait değil.' using errcode = '22023';
  end if;

  update public.crm_contracts set imza_temsilcisi_id = p_personel where id = v_soz.id;
  insert into public.crm_imza_temsilcisi_dogrulamalari
    (organization_id, contract_id, employee_id, employee_adi, talebin_temsilcisi_id, dayanak, dogrulayan)
  values (v_soz.organization_id, v_soz.id, p_personel, v_adi,
    (select o.assigned_employee_id from public.crm_opportunities o where o.id = v_soz.opportunity_id),
    v_dayanak, v_uid);
end;
$$;
revoke all on function public.imza_temsilcisini_dogrula(uuid, uuid, text) from public, anon;
grant execute on function public.imza_temsilcisini_dogrula(uuid, uuid, text) to authenticated;

-- ─── 3. İadenin kaynak tahsilatı ───────────────────────────────────────────
alter table public.account_entries
  add column if not exists iade_kaynak_id uuid references public.account_entries(id) on delete set null;

create or replace function private.arvo_iade_kaynagi_tutarli()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.iade_kaynak_id is null then return new; end if;
  if not (new.entry_type = 'debit' and new.source_type = 'adjustment') then
    raise exception 'Kaynak tahsilat yalnızca iade satırına yazılır.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.account_entries k
    where k.id = new.iade_kaynak_id and k.organization_id = new.organization_id
      and k.entry_type = 'credit' and k.source_type = 'payment'
      and k.party_id is not distinct from new.party_id
  ) then
    raise exception 'İadenin kaynağı aynı müşterinin bir tahsilatı olmalı.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.arvo_iade_kaynagi_tutarli() from public, anon, authenticated;
drop trigger if exists arvo_iade_kaynagi_tutarli on public.account_entries;
create trigger arvo_iade_kaynagi_tutarli
  before insert or update of iade_kaynak_id on public.account_entries
  for each row execute function private.arvo_iade_kaynagi_tutarli();

-- Prim matrahı işlevi sözleşme, para birimi ve iade kaynağını da verir (dönüş tipi değiştiği için yeniden kuruluyor).
drop function if exists public.prim_tahsilat_hareketleri(uuid);
create function public.prim_tahsilat_hareketleri(p_org uuid)
returns table (id uuid, party_id uuid, entry_type text, amount bigint, transaction_date date, contract_id uuid, currency text, iade_kaynak_id uuid)
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if not private.arvo_yetenek_acik(p_org, 'hr.prim.gor', 'hr', array['admin', 'manager']) then
    raise exception 'Prim hesaplarını görme yetkiniz yok.' using errcode = '42501';
  end if;
  return query
    select e.id, e.party_id, e.entry_type::text, e.amount::bigint, e.transaction_date::date,
           e.contract_id, coalesce(e.currency, 'TRY')::text, e.iade_kaynak_id
    from public.account_entries e
    where e.organization_id = p_org
      and ((e.entry_type = 'credit' and e.source_type = 'payment')
        or (e.entry_type = 'debit' and e.source_type = 'adjustment'));
end;
$$;
revoke all on function public.prim_tahsilat_hareketleri(uuid) from public, anon;
grant execute on function public.prim_tahsilat_hareketleri(uuid) to authenticated;

-- ─── 4. Prim kuralları ─────────────────────────────────────────────────────
create table if not exists public.hr_prim_kurallari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  ad text not null check (char_length(btrim(ad)) between 2 and 120),
  ekip text not null check (ekip in ('satis', 'operasyon')),
  tur text not null check (tur in (
    'sozlesme_yuzde', 'satis_sabit', 'tahsilat_yuzde', 'satis_kademeli', 'satis_hedef', 'yeni_musteri',
    'atama_yuzde', 'is_sabit', 'tamamlanan_is', 'is_kademeli', 'operasyon_hedef')),
  olay text not null check (olay in ('imza', 'tahsilat', 'atama', 'tamamlanma', 'donem')),
  kapsam_personel uuid[] not null default '{}',
  kapsam_departman uuid[] not null default '{}',
  gecerli_bas date not null,
  gecerli_bit date check (gecerli_bit is null or gecerli_bit >= gecerli_bas),
  matrah text not null default 'kdv_dahil' check (matrah in ('kdv_dahil', 'kdv_haric')),
  oran numeric(6,3) check (oran is null or (oran >= 0 and oran <= 100)),
  sabit_tutar bigint check (sabit_tutar is null or sabit_tutar >= 0),
  para_birimi text not null default 'TRY' check (para_birimi ~ '^[A-Z]{3}$'),
  kademeler jsonb not null default '[]'::jsonb check (jsonb_typeof(kademeler) = 'array'),
  kademe_yontemi text check (kademe_yontemi is null or kademe_yontemi in ('asan_kisim', 'toplam')),
  hedef_esigi numeric(6,2) not null default 100 check (hedef_esigi > 0 and hedef_esigi <= 1000),
  hedef_idleri uuid[] not null default '{}',
  birlikte_kurallar uuid[] not null default '{}',
  oncelik integer not null default 100 check (oncelik between 1 and 1000),
  aktif boolean not null default true,
  aciklama text check (aciklama is null or char_length(aciklama) <= 500),
  olusturan uuid,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now(),
  check (oran is not null or sabit_tutar is not null or jsonb_array_length(kademeler) > 0)
);
create index if not exists hr_prim_kurallari_kurum_idx on public.hr_prim_kurallari (organization_id, ekip, aktif);

alter table public.hr_prim_kurallari enable row level security;
drop policy if exists hr_prim_kurallari_oku on public.hr_prim_kurallari;
create policy hr_prim_kurallari_oku on public.hr_prim_kurallari
  for select to authenticated
  using (private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager'])
    or private.arvo_yetenek_acik(organization_id, 'hr.prim.kural.yonet', 'hr', array['admin']));
drop policy if exists hr_prim_kurallari_ekle on public.hr_prim_kurallari;
create policy hr_prim_kurallari_ekle on public.hr_prim_kurallari
  for insert to authenticated
  with check (private.arvo_yetenek_acik(organization_id, 'hr.prim.kural.yonet', 'hr', array['admin']));
drop policy if exists hr_prim_kurallari_guncelle on public.hr_prim_kurallari;
create policy hr_prim_kurallari_guncelle on public.hr_prim_kurallari
  for update to authenticated
  using (private.arvo_yetenek_acik(organization_id, 'hr.prim.kural.yonet', 'hr', array['admin']))
  with check (private.arvo_yetenek_acik(organization_id, 'hr.prim.kural.yonet', 'hr', array['admin']));
drop policy if exists hr_prim_kurallari_sil on public.hr_prim_kurallari;
create policy hr_prim_kurallari_sil on public.hr_prim_kurallari
  for delete to authenticated
  using (private.arvo_yetenek_acik(organization_id, 'hr.prim.kural.yonet', 'hr', array['admin']));
revoke all on table public.hr_prim_kurallari from public, anon, authenticated;
grant select, insert, update, delete on table public.hr_prim_kurallari to authenticated;
grant all on table public.hr_prim_kurallari to service_role;

-- ─── 5. Onaylanan prim satırları ve onay kayıtları ─────────────────────────
alter table public.hr_hakedisler
  add column if not exists para_birimi text not null default 'TRY' check (para_birimi ~ '^[A-Z]{3}$'),
  add column if not exists kaynak text not null default 'manuel' check (kaynak in ('manuel', 'prim')),
  add column if not exists prim_ekip text check (prim_ekip is null or prim_ekip in ('satis', 'operasyon')),
  add column if not exists prim_donem date,
  add column if not exists prim_hesap_id uuid;

create table if not exists public.hr_prim_hesaplari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  donem date not null check (donem = date_trunc('month', donem)::date),
  filtre jsonb not null default '{}'::jsonb,
  onaylayan uuid,
  onaylandi timestamptz not null default now(),
  yeni_satir integer not null default 0,
  duzeltme integer not null default 0,
  hakedis_sayisi integer not null default 0
);
create index if not exists hr_prim_hesaplari_kurum_idx on public.hr_prim_hesaplari (organization_id, donem desc);

create table if not exists public.hr_prim_satirlari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.hr_employees(id) on delete restrict,
  donem date not null check (donem = date_trunc('month', donem)::date),
  islenen_donem date not null check (islenen_donem = date_trunc('month', islenen_donem)::date),
  ekip text not null check (ekip in ('satis', 'operasyon')),
  kural_id uuid references public.hr_prim_kurallari(id) on delete restrict,
  kural_ozeti jsonb not null check (jsonb_typeof(kural_ozeti) = 'object'),
  kaynak_turu text not null check (kaynak_turu in ('sozlesme', 'is', 'tahsilat', 'iade', 'hedef', 'donem', 'musteri')),
  kaynak_id uuid,
  kaynak_ref text check (kaynak_ref is null or char_length(kaynak_ref) <= 200),
  olay_tarihi date,
  matrah bigint not null default 0,
  oran numeric(6,3),
  sabit_tutar bigint,
  tutar bigint not null,
  para_birimi text not null default 'TRY' check (para_birimi ~ '^[A-Z]{3}$'),
  bilesenler jsonb not null default '{}'::jsonb check (jsonb_typeof(bilesenler) = 'object'),
  anahtar text not null check (char_length(anahtar) between 3 and 300),
  surum integer not null default 0 check (surum >= 0),
  duzeltilen_satir_id uuid references public.hr_prim_satirlari(id) on delete restrict,
  hesap_id uuid not null references public.hr_prim_hesaplari(id) on delete restrict,
  hakedis_id uuid references public.hr_hakedisler(id) on delete set null,
  olusturan uuid,
  olusturuldu timestamptz not null default now(),
  unique (organization_id, anahtar, surum),
  check ((surum = 0) = (duzeltilen_satir_id is null))
);
create index if not exists hr_prim_satirlari_kisi_idx on public.hr_prim_satirlari (organization_id, employee_id, donem);
create index if not exists hr_prim_satirlari_hakedis_idx on public.hr_prim_satirlari (hakedis_id) where hakedis_id is not null;

alter table public.hr_prim_hesaplari enable row level security;
drop policy if exists hr_prim_hesaplari_oku on public.hr_prim_hesaplari;
create policy hr_prim_hesaplari_oku on public.hr_prim_hesaplari
  for select to authenticated
  using (private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager']));
revoke all on table public.hr_prim_hesaplari from public, anon, authenticated;
grant select on table public.hr_prim_hesaplari to authenticated;
grant all on table public.hr_prim_hesaplari to service_role;

/* Satırları YALNIZCA prim yetkilisi okur. Yazma yalnızca onay işleviyle.
   Personel kendi satırlarını tablodan değil kendi_prim_satirlarim()'dan
   okur: satırda prim matrahı (sözleşme tutarı) ve hesap bileşenleri var,
   RLS satırı süzer ama sütunu gizleyemez — kişiye kendi satırını açan bir
   politika, matrahı API'den doğrudan okutuyordu (talimat: matrah sunucu
   tarafında korunur; teknik/operasyon personeli yalnızca SONUCU görür). */
alter table public.hr_prim_satirlari enable row level security;
drop policy if exists hr_prim_satirlari_oku on public.hr_prim_satirlari;
create policy hr_prim_satirlari_oku on public.hr_prim_satirlari
  for select to authenticated
  using (private.arvo_yetenek_acik(organization_id, 'hr.prim.gor', 'hr', array['admin', 'manager'])
    or private.arvo_yetenek_acik(organization_id, 'hr.prim.onayla', 'hr', array['admin']));
revoke all on table public.hr_prim_satirlari from public, anon, authenticated;
grant select on table public.hr_prim_satirlari to authenticated;
grant all on table public.hr_prim_satirlari to service_role;

-- Kişinin kendi onaylı prim sonuçları (matrahsız). Kimlik auth.uid()'den; başkasının satırı istenemez.
create or replace function public.kendi_prim_satirlarim(p_org uuid, p_donem date)
returns table (
  donem date, islenen_donem date, ekip text, kural_adi text, kaynak_turu text, kaynak_ref text,
  olay_tarihi date, oran numeric, sabit_tutar bigint, tutar bigint, para_birimi text, surum integer, hakedis_durumu text
)
language sql stable security definer set search_path = public, pg_temp
as $$
  select s.donem, s.islenen_donem, s.ekip, s.kural_ozeti->>'ad', s.kaynak_turu, s.kaynak_ref,
         s.olay_tarihi, s.oran, s.sabit_tutar, s.tutar, s.para_birimi, s.surum, h.durum
  from public.hr_prim_satirlari s
  join public.hr_employees e on e.id = s.employee_id and e.organization_id = s.organization_id
  left join public.hr_hakedisler h on h.id = s.hakedis_id
  where s.organization_id = p_org and e.user_id = (select auth.uid())
    and exists (select 1 from public.organization_memberships m
      where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.is_active)
    and (p_donem is null or s.donem = p_donem or s.islenen_donem = p_donem)
  order by s.donem desc, s.olay_tarihi nulls last, s.surum;
$$;
revoke all on function public.kendi_prim_satirlarim(uuid, date) from public, anon;
grant execute on function public.kendi_prim_satirlarim(uuid, date) to authenticated;

-- ─── 6. Onay: taslağı yazar, hakedişe aktarır ─────────────────────────────
/*
  p_satirlar her prim ANAHTARI için HEDEF toplamı taşır (kural + kaynak +
  personel). İşlev kilit altında mevcut toplamla kıyaslar:
    - anahtar yoksa ilk satır (sürüm 0),
    - varsa ve toplam farklıysa fark kadar DÜZELTME satırı (ilk satırın
      hakedişine bağlı),
    - toplam aynıysa hiçbir şey.
  Tekrar onay, tekrar hesaplama ve eşzamanlı iki onay bu yüzden aynı primi
  iki kez yazamaz: ikinci çağrı kilidi bekler, sonra farkı sıfır bulur.
  (organization_id, anahtar, surum) tekilliği son savunma.
  Kapsam dışı bırakılan anahtar SIFIR sayılmaz: süzgeçli bir onay, görünmeyen
  primleri iptal etmesin diye kaynağı kaybolan anahtarı hesap tarafı açıkça
  0 hedefiyle gönderir.
*/
create or replace function public.prim_hesabini_onayla(p_org uuid, p_donem date, p_satirlar jsonb, p_filtre jsonb default '{}'::jsonb, p_donem_adi text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_hesap uuid;
  v_satir jsonb;
  v_emp uuid;
  v_kural uuid;
  v_hedef bigint;
  v_toplam bigint;
  v_max integer;
  v_ilk record;
  v_grup record;
  v_hakedis uuid;
  v_yeni integer := 0;
  v_duzeltme integer := 0;
  v_hakedis_sayisi integer := 0;
  v_ad text := coalesce(nullif(btrim(p_donem_adi), ''), to_char(p_donem, 'YYYY-MM'));
begin
  if not private.arvo_yetenek_acik(p_org, 'hr.prim.onayla', 'hr', array['admin']) then
    raise exception 'Prim onaylama yetkiniz yok.' using errcode = '42501';
  end if;
  if p_donem is null or p_donem <> date_trunc('month', p_donem)::date then
    raise exception 'Dönem ayın ilk günü olmalı.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_satirlar) <> 'array' or jsonb_array_length(p_satirlar) > 5000 then
    raise exception 'Prim satırları okunamadı.' using errcode = '22023';
  end if;
  if char_length(v_ad) > 40 then v_ad := left(v_ad, 40); end if;

  perform pg_advisory_xact_lock(hashtextextended('hr_prim:' || p_org::text, 0));

  insert into public.hr_prim_hesaplari (organization_id, donem, filtre, onaylayan)
    values (p_org, p_donem, coalesce(p_filtre, '{}'::jsonb), v_uid)
    returning id into v_hesap;

  for v_satir in select value from jsonb_array_elements(p_satirlar) loop
    v_emp := (v_satir->>'employee_id')::uuid;
    v_kural := nullif(v_satir->>'kural_id', '')::uuid;
    v_hedef := (v_satir->>'tutar')::bigint;
    if not exists (select 1 from public.hr_employees e where e.id = v_emp and e.organization_id = p_org) then
      raise exception 'Personel bu kuruma ait değil.' using errcode = '42501';
    end if;
    if v_kural is not null and not exists (select 1 from public.hr_prim_kurallari k where k.id = v_kural and k.organization_id = p_org) then
      raise exception 'Prim kuralı bu kuruma ait değil.' using errcode = '42501';
    end if;
    if abs(v_hedef) > 100000000000 then
      raise exception 'Prim tutarı geçersiz.' using errcode = '22023';
    end if;

    select coalesce(sum(s.tutar), 0), coalesce(max(s.surum), -1) into v_toplam, v_max
      from public.hr_prim_satirlari s
      where s.organization_id = p_org and s.anahtar = v_satir->>'anahtar';

    if v_max = -1 then
      if v_hedef <> 0 then
        insert into public.hr_prim_satirlari (
          organization_id, employee_id, donem, islenen_donem, ekip, kural_id, kural_ozeti, kaynak_turu, kaynak_id,
          kaynak_ref, olay_tarihi, matrah, oran, sabit_tutar, tutar, para_birimi, bilesenler, anahtar, surum,
          hesap_id, olusturan)
        values (
          p_org, v_emp, (v_satir->>'donem')::date, p_donem, v_satir->>'ekip', v_kural,
          coalesce(v_satir->'kural_ozeti', '{}'::jsonb), v_satir->>'kaynak_turu', nullif(v_satir->>'kaynak_id', '')::uuid,
          left(v_satir->>'kaynak_ref', 200), nullif(v_satir->>'olay_tarihi', '')::date,
          coalesce((v_satir->>'matrah')::bigint, 0), nullif(v_satir->>'oran', '')::numeric, nullif(v_satir->>'sabit_tutar', '')::bigint,
          v_hedef, coalesce(nullif(v_satir->>'para_birimi', ''), 'TRY'), coalesce(v_satir->'bilesenler', '{}'::jsonb),
          v_satir->>'anahtar', 0, v_hesap, v_uid);
        v_yeni := v_yeni + 1;
      end if;
    elsif v_hedef <> v_toplam then
      select s.id, s.employee_id, s.hakedis_id into v_ilk
        from public.hr_prim_satirlari s
        where s.organization_id = p_org and s.anahtar = v_satir->>'anahtar' and s.surum = 0;
      if v_ilk.employee_id <> v_emp then
        raise exception 'Prim anahtarı başka bir personele ait.' using errcode = '22023';
      end if;
      insert into public.hr_prim_satirlari (
        organization_id, employee_id, donem, islenen_donem, ekip, kural_id, kural_ozeti, kaynak_turu, kaynak_id,
        kaynak_ref, olay_tarihi, matrah, oran, sabit_tutar, tutar, para_birimi, bilesenler, anahtar, surum,
        duzeltilen_satir_id, hesap_id, hakedis_id, olusturan)
      values (
        p_org, v_emp, (v_satir->>'donem')::date, p_donem, v_satir->>'ekip', v_kural,
        coalesce(v_satir->'kural_ozeti', '{}'::jsonb), v_satir->>'kaynak_turu', nullif(v_satir->>'kaynak_id', '')::uuid,
        left(v_satir->>'kaynak_ref', 200), nullif(v_satir->>'olay_tarihi', '')::date,
        coalesce((v_satir->>'matrah')::bigint, 0), nullif(v_satir->>'oran', '')::numeric, nullif(v_satir->>'sabit_tutar', '')::bigint,
        v_hedef - v_toplam, coalesce(nullif(v_satir->>'para_birimi', ''), 'TRY'),
        coalesce(v_satir->'bilesenler', '{}'::jsonb) || jsonb_build_object('onceki_toplam', v_toplam, 'yeni_toplam', v_hedef),
        v_satir->>'anahtar', v_max + 1, v_ilk.id, v_hesap, v_ilk.hakedis_id, v_uid);
      v_duzeltme := v_duzeltme + 1;
    end if;
  end loop;

  /* Hakediş: bu onayda dokunulan (personel, ekip, para birimi) grupları için
     hakedişe bağlanmamış satırlar (önceki dönemden mahsup bekleyenler dahil)
     toplanır; toplam pozitifse tek hakediş açılır. Negatif toplam (iade
     tahsilattan büyük) hakediş olamaz (tutar > 0): satırlar bekler, bir
     sonraki pozitif onayda mahsup edilir. */
  for v_grup in
    select s.employee_id, s.ekip, s.para_birimi, sum(s.tutar) as toplam
    from public.hr_prim_satirlari s
    where s.organization_id = p_org and s.hakedis_id is null
      and (s.employee_id, s.ekip, s.para_birimi) in (
        select y.employee_id, y.ekip, y.para_birimi from public.hr_prim_satirlari y
        where y.organization_id = p_org and y.hesap_id = v_hesap)
    group by s.employee_id, s.ekip, s.para_birimi
    having sum(s.tutar) > 0
  loop
    insert into public.hr_hakedisler (
      organization_id, employee_id, aciklama, tarih, tutar, stopaj, belge_turu, durum,
      kaynak, para_birimi, prim_ekip, prim_donem, prim_hesap_id, olusturan)
    values (
      p_org, v_grup.employee_id,
      (case v_grup.ekip when 'satis' then 'Satış primi' else 'Operasyon primi' end) || ' · ' || v_ad
        || case when v_grup.para_birimi <> 'TRY' then ' · ' || v_grup.para_birimi else '' end,
      (p_donem + interval '1 month' - interval '1 day')::date, v_grup.toplam, 0, 'yok', 'bekliyor',
      'prim', v_grup.para_birimi, v_grup.ekip, p_donem, v_hesap, v_uid)
    returning id into v_hakedis;
    update public.hr_prim_satirlari s set hakedis_id = v_hakedis
      where s.organization_id = p_org and s.hakedis_id is null
        and s.employee_id = v_grup.employee_id and s.ekip = v_grup.ekip and s.para_birimi = v_grup.para_birimi;
    v_hakedis_sayisi := v_hakedis_sayisi + 1;
  end loop;

  /* Hiçbir şey yazılmadıysa onay kaydı da kalmaz: "tekrar onay hiçbir şey yazmaz". Eskiden eşzamanlı ikinci onay
     (kilitte bekleyip birincinin yazdığını gören) 0 satırlı bir onay kaydı bırakıyordu (gerçek PG17'de ölçüldü). */
  if v_yeni = 0 and v_duzeltme = 0 and v_hakedis_sayisi = 0 then
    delete from public.hr_prim_hesaplari where id = v_hesap;
    return jsonb_build_object('hesap_id', null, 'yeni_satir', 0, 'duzeltme', 0, 'hakedis', 0);
  end if;

  update public.hr_prim_hesaplari
    set yeni_satir = v_yeni, duzeltme = v_duzeltme, hakedis_sayisi = v_hakedis_sayisi
    where id = v_hesap;

  return jsonb_build_object('hesap_id', v_hesap, 'yeni_satir', v_yeni, 'duzeltme', v_duzeltme, 'hakedis', v_hakedis_sayisi);
end;
$$;
revoke all on function public.prim_hesabini_onayla(uuid, date, jsonb, jsonb, text) from public, anon;
grant execute on function public.prim_hesabini_onayla(uuid, date, jsonb, jsonb, text) to authenticated;
