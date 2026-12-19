/*
  ALIŞ FATURASI ↔ GİDER BAĞLANTISI (19.12.2026, kurum sahibinin talimatı
  "Tedarikçi faturası ve gider bağlantısı").

  #361 maliyet seçilmeden kaydedilen alış faturası için aynı tutarda genel
  gider açıyor (faturaKaydet), ama ikisi arasında bir işaret yoktu:
  faturanın tutarı ya da vadesi düzeltilince gider eski tutarda kalıyor,
  tedarikçi ekstresinde aynı borç "belge ₺X" farkıyla görünüyordu. Gideri
  olmayan eski fatura da ödenemiyordu (ödeme yalnızca maliyete yazılır).

    1. finans_faturalari.gider_faturadan: gider bu faturadan AÇILDI. Yalnız
       bu gider faturayla eşitlenir (finans_kayit_duzelt, aynı işlem);
       elle bağlanan gider ya da iş maliyeti değişmez, fark gösterilir.
       Faturadan açılan giderin tutarı/vadesi gider ekranından
       düzeltilemez; fatura silinirse (ödeme yoksa) gider iptal edilir.
    2. public.alis_faturasi_gidere_bagla: maliyete bağlı olmayan alış
       faturasını aynı tedarikçinin uygun bir giderine bağlar ya da
       faturadan yeni genel gider açar. Fatura satırı kilitlenir; tekrar
       ya da eşzamanlı istek ikinci gider açmaz (ikincisi bağlı faturayı
       görüp mevcut bağı döndürür).
    3. Yetki #358 ile aynı: Kurum Sahibi / Yönetici (arvo_finans_yoneticisi),
       finans modülü açık, kurum kapsamı satırdan. SECURITY INVOKER (RLS
       aynen işler). Her bağlama ve eşitleme activity_logs'a yazılır.

  İşlev gövdeleri 20261218113733'ün canlıdaki gövdeleri üzerine yazıldı.
*/

alter table public.finans_faturalari add column if not exists gider_faturadan boolean not null default false;
comment on column public.finans_faturalari.gider_faturadan is
  'Gider bu faturadan açıldı (faturaKaydet ya da alis_faturasi_gidere_bagla). Yalnız bu gider faturanın tutarı ve vadesiyle eşitlenir.';

-- Faturadan açılan giderin tanınması: #361'in faturaKaydet'i aynı istekte, aynı tutar ve "Alış faturası <no>" başlığıyla açıyordu.
update public.finans_faturalari f set gider_faturadan = true
  from public.finance_transactions g
 where g.id = f.gider_id and f.yon = 'alis' and not f.gider_faturadan
   and g.category = 'Alış faturası' and g.amount = f.toplam
   and left(g.title, char_length('Alış faturası ' || f.fatura_no)) = 'Alış faturası ' || f.fatura_no
   and g.created_at between f.created_at - interval '2 minutes' and f.created_at + interval '2 minutes';

create index if not exists finans_faturalari_gider on public.finans_faturalari (gider_id) where gider_id is not null;

-- ── Giderin ödeme durumu ödemelerden (tedarikçi ödemesi tetikleyicisiyle aynı kural) ──
create or replace function private.arvo_gider_odeme_durumu(p_gider uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_odenen bigint;
  v_son date;
begin
  select coalesce(sum(tutar), 0), max(odeme_tarihi) into v_odenen, v_son from public.tedarikci_odemeleri where gider_id = p_gider;
  update public.finance_transactions
     set status = case when v_odenen >= amount and v_odenen > 0 then 'paid' else 'planned' end,
         paid_at = case when v_odenen >= amount and v_odenen > 0 then (v_son::timestamp at time zone 'Europe/Istanbul') else null end,
         updated_at = now()
   where id = p_gider and status <> 'canceled';
end
$$;
revoke all on function private.arvo_gider_odeme_durumu(uuid) from public, anon;
grant execute on function private.arvo_gider_odeme_durumu(uuid) to authenticated;

-- ── Etki (20261218113733 gövdesi + faturadan gider ve tutar farkı) ──
create or replace function public.finans_kayit_etkisi(p_tur text, p_id uuid)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  v_org uuid;
  v_baslik text;
  v_degerler jsonb := '{}'::jsonb;
  v_bag jsonb := '[]'::jsonb;
  v_duzenle text;
  v_sil text;
  v_sil_etiket text := 'Sil';
  v_party uuid;
  v_contract uuid;
  v_sayi integer;
  v_toplam bigint;
  e public.account_entries;
  k public.contract_cost_items;
  g public.finance_transactions;
  o public.tedarikci_odemeleri;
  f public.finans_faturalari;
  m public.account_parties;
  t record;
  v_kaynak text;
begin
  if p_tur in ('tahsilat', 'iade', 'ek-hizmet') then
    select * into e from public.account_entries where id = p_id;
    v_org := e.organization_id;
  elsif p_tur = 'maliyet' then
    select * into k from public.contract_cost_items where id = p_id;
    v_org := k.organization_id;
  elsif p_tur = 'gider' then
    select * into g from public.finance_transactions where id = p_id and transaction_type = 'expense';
    v_org := g.organization_id;
  elsif p_tur = 'odeme' then
    select * into o from public.tedarikci_odemeleri where id = p_id;
    v_org := o.organization_id;
  elsif p_tur = 'fatura' then
    select * into f from public.finans_faturalari where id = p_id;
    v_org := f.organization_id;
  elsif p_tur = 'musteri' then
    select * into m from public.account_parties where id = p_id and party_type <> 'supplier';
    v_org := m.organization_id;
  else
    raise exception 'Bu kayıt türü düzeltilemez.' using errcode = 'P0001';
  end if;
  if v_org is null then
    -- Satır RLS'ten görünmüyorsa: yönetici olmayan için "bulunamadı" değil
    -- yetki reddi (finans personeli neden yapamadığını bilsin).
    if not exists (select 1 from public.organization_memberships mm
                    where mm.user_id = (select auth.uid()) and mm.is_active and mm.role::text in ('owner', 'admin')) then
      raise exception 'Finans kaydını düzenleme ve silme yalnızca Kurum Sahibi ve Yönetici içindir.' using errcode = '42501';
    end if;
    raise exception 'Kayıt bulunamadı.' using errcode = 'P0001';
  end if;
  -- Rol + kurum + modül: okuma RLS'i daha geniş olabilir (account_entries finans üyelerine açık).
  if not private.arvo_finans_yoneticisi(v_org) or not private.arvo_modul_acik(v_org, 'finance') then
    raise exception 'Finans kaydını düzenleme ve silme yalnızca Kurum Sahibi ve Yönetici içindir.' using errcode = '42501';
  end if;

  if p_tur in ('tahsilat', 'iade', 'ek-hizmet') then
    v_party := e.party_id;
    v_baslik := case p_tur when 'tahsilat' then 'Tahsilat' when 'iade' then 'İade' else 'Ek hizmet' end
      || ' · ' || to_char(e.transaction_date, 'DD.MM.YYYY') || ' · ' || private.arvo_finans_tl(e.amount);
    v_degerler := jsonb_build_object('tutar', e.amount, 'tarih', e.transaction_date, 'vade', e.due_date,
      'aciklama', case when p_tur = 'ek-hizmet' then regexp_replace(e.description, '^Ek hizmet · ', '')
                       when p_tur = 'iade' then regexp_replace(e.description, '^Müşteri iadesi · ', '') else e.description end,
      'odeme_yontemi', e.odeme_yontemi, 'para_birimi', e.currency);
    v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'musteri', 'kimlik', e.party_id,
      'etiket', coalesce((select name from public.account_parties where id = e.party_id), 'Müşteri'), 'etki', 'Cari ekstre ve bakiye yeniden hesaplanır'));
    if private.arvo_finans_hareket_turu(e) is distinct from p_tur then
      v_duzenle := 'Bu hareket elle girilmemiş (sözleşme borcu, PayTR, taksit tahsili ya da fatura tahsilatı); kaynağına bağlı olduğu için değiştirilemez. Düzeltme ters kayıtla (iade) yapılır.';
      v_sil := v_duzenle;
    end if;
    if e.contract_id is not null then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'sozlesme', 'kimlik', e.contract_id,
        'etiket', coalesce((select contract_no from public.crm_contracts where id = e.contract_id), 'Sözleşme'), 'etki', 'Sözleşmenin alacak durumu yeniden hesaplanır'));
    end if;
    if p_tur = 'tahsilat' then
      if e.uygulanan_taksit_id is not null then
        v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'taksit', 'kimlik', e.uygulanan_taksit_id,
          'etiket', (select coalesce(c.contract_no || ' · ', '') || i.installment_no || '. taksit' from public.payment_installments i
                      join public.payment_plans p on p.id = i.payment_plan_id left join public.crm_contracts c on c.id = p.contract_id where i.id = e.uygulanan_taksit_id),
          'etki', 'Tahsilatın uygulandığı kalem'));
      end if;
      if v_sil is null then
        for t in select * from private.arvo_finans_acilacak_taksitler(v_org, v_party, e.amount) loop
          v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'taksit', 'kimlik', t.taksit_id,
            'etiket', coalesce(t.sozlesme_no || ' · ', '') || t.taksit_no || '. taksit · ' || private.arvo_finans_tl(t.tutar),
            'etki', case when t.prim_var then 'Silinirse ödendi işareti kalkar; bu taksit için prim tahakkuk etmiş, İK → Primler''de gözden geçirin'
                         else 'Silinirse ödendi işareti kalkar, taksit yeniden açılır' end));
        end loop;
      end if;
    elsif p_tur = 'ek-hizmet' then
      if e.payment_plan_id is not null then
        v_duzenle := coalesce(v_duzenle, 'Bu ek hizmet sözleşme taksitlerine dağıtılmış; önce ayrıntısından taksitlerden çıkarın.');
        v_sil := coalesce(v_sil, 'Bu ek hizmet sözleşme taksitlerine dağıtılmış; önce ayrıntısından taksitlerden çıkarın.');
      end if;
      select count(*), coalesce(sum(amount), 0) into v_sayi, v_toplam from public.account_entries
       where uygulanan_hareket_id = e.id and entry_type = 'credit';
      if v_sayi > 0 then
        v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'tahsilat', 'kimlik', null,
          'etiket', v_sayi || ' tahsilat · ' || private.arvo_finans_tl(v_toplam), 'etki', 'Bu kaleme uygulanmış; tutar bunun altına inemez'));
        v_sil := coalesce(v_sil, 'Bu ek hizmete ' || private.arvo_finans_tl(v_toplam) || ' tahsilat uygulanmış. Önce tahsilatı düzeltin ya da silin.');
      end if;
      v_degerler := v_degerler || jsonb_build_object('uygulanan', v_toplam);
      if e.kaynak_maliyet_id is not null then
        v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'maliyet', 'kimlik', e.kaynak_maliyet_id,
          'etiket', coalesce((select description from public.contract_cost_items where id = e.kaynak_maliyet_id), 'Maliyet'),
          'etki', 'Yansıtılan maliyet: maliyetteki yansıtma tutarı güncellenir (silinirse sıfırlanır)'));
      end if;
    end if;

  elsif p_tur = 'maliyet' then
    v_contract := k.contract_id;
    v_baslik := 'Maliyet · ' || k.description || ' · ' || private.arvo_finans_tl(k.amount);
    v_degerler := jsonb_build_object('aciklama', k.description, 'kategori', k.category, 'tarih', k.cost_date, 'tutar', k.amount, 'para_birimi', 'TRY');
    v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'sozlesme', 'kimlik', k.contract_id,
      'etiket', coalesce((select contract_no from public.crm_contracts where id = k.contract_id), 'Sözleşme'), 'etki', 'Sözleşmenin maliyet özeti ve iş kârlılığı yeniden hesaplanır'));
    select count(*), coalesce(sum(tutar), 0) into v_sayi, v_toplam from public.tedarikci_odemeleri where maliyet_kalemi_id = k.id;
    v_degerler := v_degerler || jsonb_build_object('odenen', v_toplam);
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'odeme', 'kimlik', null,
        'etiket', v_sayi || ' tedarikçi ödemesi · ' || private.arvo_finans_tl(v_toplam), 'etki', 'Tutar ödenenin altına inemez'));
      v_sil := 'Bu maliyete ' || v_sayi || ' ödeme kaydı bağlı (' || private.arvo_finans_tl(v_toplam) || '). Önce Ödemeler''den ödeme kayıtlarını silin.';
    end if;
    if k.yansitma_hareketi_id is not null then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'ek-hizmet', 'kimlik', k.yansitma_hareketi_id,
        'etiket', 'Müşteriye yansıtılan · ' || private.arvo_finans_tl(k.musteriye_yansitilan), 'etki', 'Müşterinin carisinde alacak'));
      v_sil := coalesce(v_sil, 'Bu maliyet müşteriye yansıtılmış. Önce müşterinin carisindeki yansıtma hareketini silin.');
    end if;
    select count(*), string_agg(fatura_no, ', ') into v_sayi, v_kaynak from public.finans_faturalari where maliyet_kalemi_id = k.id;
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'fatura', 'kimlik', null, 'etiket', 'Alış faturası · ' || v_kaynak, 'etki', 'Belge bu maliyete bağlı'));
      v_sil := coalesce(v_sil, 'Bu maliyete alış faturası bağlı (' || v_kaynak || '). Önce faturayı silin.');
    end if;

  elsif p_tur = 'gider' then
    v_baslik := 'Genel gider · ' || g.title || ' · ' || private.arvo_finans_tl(g.amount);
    v_sil_etiket := 'İptal et';
    v_degerler := jsonb_build_object('aciklama', g.title, 'kategori', g.category, 'vade', g.due_date, 'tutar', g.amount, 'para_birimi', g.currency);
    if g.status = 'canceled' then
      v_duzenle := 'Bu gider iptal edilmiş.';
      v_sil := v_duzenle;
    elsif coalesce(g.category, '') = 'Hizmet maliyeti' then
      v_duzenle := 'Bu satır sözleşmenin maliyet özeti; kalemleri İş Maliyetleri''nden düzeltin.';
      v_sil := v_duzenle;
    end if;
    select count(*), coalesce(sum(tutar), 0) into v_sayi, v_toplam from public.tedarikci_odemeleri where gider_id = g.id;
    v_degerler := v_degerler || jsonb_build_object('odenen', v_toplam);
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'odeme', 'kimlik', null,
        'etiket', v_sayi || ' tedarikçi ödemesi · ' || private.arvo_finans_tl(v_toplam), 'etki', 'Tutar ödenenin altına inemez'));
      v_sil := coalesce(v_sil, 'Bu gidere ' || v_sayi || ' ödeme kaydı bağlı (' || private.arvo_finans_tl(v_toplam) || '). Önce Ödemeler''den ödeme kayıtlarını silin.');
    end if;
    select count(*), string_agg(fatura_no, ', ') into v_sayi, v_kaynak from public.finans_faturalari where gider_id = g.id;
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'fatura', 'kimlik', null, 'etiket', 'Alış faturası · ' || v_kaynak, 'etki', 'Belge bu gidere bağlı'));
      v_sil := coalesce(v_sil, 'Bu gidere alış faturası bağlı (' || v_kaynak || '). Önce faturayı silin.');
    end if;
    -- 19.12.2026: faturadan açılan giderin tutarı ve vadesi faturanın; burada yalnızca başlık ve kategori değişir.
    select f2.id, f2.fatura_no into f.id, f.fatura_no from public.finans_faturalari f2 where f2.gider_id = g.id and f2.gider_faturadan limit 1;
    if f.id is not null then
      v_degerler := v_degerler || jsonb_build_object('faturadan', true, 'fatura_id', f.id);
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'fatura', 'kimlik', f.id, 'etiket', 'Alış faturası · ' || f.fatura_no,
        'etki', 'Bu gider faturadan açıldı: tutarı ve vadesi faturadan düzeltilir, gider kendiliğinden eşitlenir'));
    end if;

  elsif p_tur = 'odeme' then
    if o.maliyet_kalemi_id is not null then
      select description, amount into v_kaynak, v_toplam from public.contract_cost_items where id = o.maliyet_kalemi_id;
    else
      select title, amount into v_kaynak, v_toplam from public.finance_transactions where id = o.gider_id;
    end if;
    v_baslik := 'Tedarikçi ödemesi · ' || coalesce(v_kaynak, '—') || ' · ' || private.arvo_finans_tl(o.tutar);
    v_degerler := jsonb_build_object('tutar', o.tutar, 'tarih', o.odeme_tarihi, 'odeme_yontemi', o.odeme_yontemi, 'aciklama', o.aciklama,
      'kaynak_tutari', v_toplam, 'para_birimi', 'TRY',
      'diger_odemeler', (select coalesce(sum(tutar), 0) from public.tedarikci_odemeleri x
                          where x.id <> o.id and (x.maliyet_kalemi_id = o.maliyet_kalemi_id or x.gider_id = o.gider_id)));
    v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', case when o.maliyet_kalemi_id is not null then 'maliyet' else 'gider' end,
      'kimlik', coalesce(o.maliyet_kalemi_id, o.gider_id), 'etiket', coalesce(v_kaynak, 'Maliyet') || ' · ' || private.arvo_finans_tl(v_toplam),
      'etki', 'Ödenen, kalan ve durum (Ödendi / Kısmi / Planlandı) yeniden hesaplanır'));

  elsif p_tur = 'fatura' then
    v_baslik := case f.yon when 'satis' then 'Satış faturası' else 'Alış faturası' end || ' · ' || f.fatura_no || ' · ' || private.arvo_finans_tl(f.toplam);
    v_degerler := jsonb_build_object('fatura_no', f.fatura_no, 'belge_tarihi', f.belge_tarihi, 'vade', f.vade_tarihi,
      'ara_toplam', f.ara_toplam, 'kdv_orani', f.kdv_orani, 'aciklama', f.aciklama, 'yon', f.yon, 'pdf', f.pdf_yolu is not null, 'para_birimi', 'TRY');
    if f.party_id is not null then
      -- Alış faturası 19.12.2026'dan beri tedarikçi carisinde borç (bağlıysa bağlı kaynağın belgesi); eskiden iki yönde de "bakiyeye dokunmaz" yazıyordu.
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', case f.yon when 'satis' then 'musteri' else 'tedarikci' end, 'kimlik', f.party_id,
        'etiket', coalesce((select name from public.account_parties where id = f.party_id), 'Cari'),
        'etki', case when f.yon = 'satis' then 'Fatura bakiyeye dokunmaz; yalnızca belge kaydı'
                     when f.maliyet_kalemi_id is null and f.gider_id is null then 'Maliyete bağlı değil: tedarikçi carisinde kendi tutarıyla borç'
                     else 'Tedarikçi borcu bağlı kaynakta; fatura onun belgesi, ikinci kez sayılmaz' end));
    end if;
    if f.contract_id is not null then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'sozlesme', 'kimlik', f.contract_id,
        'etiket', coalesce((select contract_no from public.crm_contracts where id = f.contract_id), 'Sözleşme'), 'etki', 'Bağlı kaynak'));
    end if;
    /*
      Bağlı kaynak (19.12.2026). Faturadan açılan gider (gider_faturadan)
      faturayla eşitlenir: tutar ve vade düzeltmesi aynı işlemde gidere de
      yazılır, ödenenin altına inemez; fatura silinirse gider iptal edilir
      (ödeme yoksa). Elle bağlanan gider/maliyet kendiliğinden DEĞİŞMEZ:
      tutar farkı burada ve ekranlarda gösterilir. Eskiden bağlı kaynak
      yalnızca "Bağlı kaynak" diye listeleniyordu.
    */
    if f.gider_id is not null then
      select * into g from public.finance_transactions where id = f.gider_id;
      select count(*), coalesce(sum(tutar), 0) into v_sayi, v_toplam from public.tedarikci_odemeleri where gider_id = f.gider_id;
      v_degerler := v_degerler || jsonb_build_object('gider_id', f.gider_id, 'gider_otomatik', f.gider_faturadan, 'kaynak_tutari', g.amount, 'odenen', v_toplam);
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'gider', 'kimlik', f.gider_id,
        'etiket', coalesce(g.title, 'Genel gider') || ' · ' || private.arvo_finans_tl(g.amount),
        'etki', case
          when f.gider_faturadan then 'Faturadan açılan gider: tutar ve vade faturayla birlikte güncellenir'
            || case when v_toplam > 0 then '; ödenen ' || private.arvo_finans_tl(v_toplam) || ', fatura toplamı bunun altına inemez' else '' end
          when g.amount is distinct from f.toplam then 'Elle bağlanan gider; tutar farkı: fatura ' || private.arvo_finans_tl(f.toplam) || ', gider ' || private.arvo_finans_tl(g.amount) || ' (gider kendiliğinden değişmez)'
          else 'Elle bağlanan gider (gider kendiliğinden değişmez)' end));
      if f.gider_faturadan then
        if v_sayi > 0 then
          v_sil := 'Faturadan açılan gidere ' || v_sayi || ' ödeme yazılmış (' || private.arvo_finans_tl(v_toplam) || '). Önce Ödemeler''den ödeme kayıtlarını silin.';
        else
          v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'gider', 'kimlik', f.gider_id, 'etiket', 'Silinirse', 'etki', 'faturadan açılan gider de iptal edilir'));
        end if;
      end if;
    elsif f.maliyet_kalemi_id is not null then
      select * into k from public.contract_cost_items where id = f.maliyet_kalemi_id;
      v_degerler := v_degerler || jsonb_build_object('kaynak_tutari', k.amount);
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'maliyet', 'kimlik', f.maliyet_kalemi_id,
        'etiket', coalesce(k.description, 'Maliyet') || ' · ' || private.arvo_finans_tl(k.amount),
        'etki', case when k.amount is distinct from f.toplam then 'Elle bağlanan maliyet; tutar farkı: fatura ' || private.arvo_finans_tl(f.toplam) || ', maliyet ' || private.arvo_finans_tl(k.amount) || ' (maliyet kendiliğinden değişmez)'
                     else 'Bağlı maliyet (kendiliğinden değişmez)' end));
    end if;
    if f.pdf_yolu is not null then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'pdf', 'kimlik', null, 'etiket', 'Fatura PDF’i (e-belge)',
        'etki', 'Silinirse PDF de silinir. PDF’li faturada fatura no, tarih ve tutarlar değiştirilemez'));
    end if;

  elsif p_tur = 'musteri' then
    v_baslik := 'Müşteri · ' || m.name;
    v_degerler := jsonb_build_object('ad', m.name, 'musteri_tipi', m.musteri_tipi, 'telefon', m.phone, 'eposta', m.email,
      'vergi_no', m.tax_number, 'vergi_dairesi', m.tax_office, 'adres', m.address);
    select count(*) into v_sayi from public.account_entries where party_id = m.id;
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'hareket', 'kimlik', null, 'etiket', v_sayi || ' cari hareket', 'etki', 'Ekstre'));
      v_sil := 'Cari hareketi olan müşteri silinmez (ekstre ve raporlar bozulur). Arşivleyin.';
    end if;
    select count(*), string_agg(contract_no, ', ') into v_sayi, v_kaynak from public.crm_contracts where party_id = m.id and organization_id = v_org;
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'sozlesme', 'kimlik', null, 'etiket', 'Sözleşme · ' || v_kaynak, 'etki', 'Müşteriye bağlı'));
      v_sil := coalesce(v_sil, 'Sözleşmesi olan müşteri silinmez (' || v_kaynak || '). Arşivleyin.');
    end if;
    select count(*) into v_sayi from public.payment_plans where party_id = m.id and organization_id = v_org;
    if v_sayi > 0 then v_sil := coalesce(v_sil, 'Ödeme planı olan müşteri silinmez. Arşivleyin.'); end if;
    select count(*), string_agg(fatura_no, ', ') into v_sayi, v_kaynak from public.finans_faturalari where party_id = m.id;
    if v_sayi > 0 then
      v_bag := v_bag || jsonb_build_array(jsonb_build_object('tur', 'fatura', 'kimlik', null, 'etiket', 'Fatura · ' || v_kaynak, 'etki', 'Müşteriye bağlı'));
      v_sil := coalesce(v_sil, 'Faturası olan müşteri silinmez (' || v_kaynak || '). Arşivleyin.');
    end if;
    select count(*) into v_sayi from public.bank_transactions where matched_party_id = m.id and organization_id = v_org;
    if v_sayi > 0 then v_sil := coalesce(v_sil, 'Eşleşmiş banka hareketi olan müşteri silinmez. Arşivleyin.'); end if;
  end if;

  return jsonb_build_object('tur', p_tur, 'id', p_id, 'organization_id', v_org, 'baslik', v_baslik, 'degerler', v_degerler,
    'baglantilar', v_bag, 'duzenleme_engeli', v_duzenle, 'silme_engeli', v_sil, 'sil_etiketi', v_sil_etiket);
end
$$;
revoke all on function public.finans_kayit_etkisi(text, uuid) from public, anon;
grant execute on function public.finans_kayit_etkisi(text, uuid) to authenticated;

-- ── Düzenle (+ faturadan açılan giderin eşitlenmesi) ──
create or replace function public.finans_kayit_duzelt(p_tur text, p_id uuid, p_degerler jsonb, p_gerekce text)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  v_gerekce text := private.arvo_finans_gerekce(p_gerekce);
  v_etki jsonb;
  v_once jsonb;
  v_sonra jsonb;
  v_tutar bigint;
  v_tarih date;
  v_vade date;
  v_metin text;
  v_kategori text;
  v_yontem text;
  v_bugun date := (now() at time zone 'Europe/Istanbul')::date;
  v_org uuid;
  v_party uuid;
  v_ara bigint;
  v_oran numeric;
  v_kdv bigint;
  e public.account_entries;
  k public.contract_cost_items;
  f public.finans_faturalari;
  v_odenen bigint;
  v_gider jsonb;
  v_onek text;
begin
  if jsonb_typeof(p_degerler) is distinct from 'object' then
    raise exception 'Değişiklik okunamadı.' using errcode = 'P0001';
  end if;
  -- Satır kilitlenir: iki yönetici aynı kaydı aynı anda düzeltirse ikincisi güncel hâli görür.
  if p_tur in ('tahsilat', 'iade', 'ek-hizmet') then perform 1 from public.account_entries where id = p_id for update;
  elsif p_tur = 'maliyet' then perform 1 from public.contract_cost_items where id = p_id for update;
  elsif p_tur = 'gider' then perform 1 from public.finance_transactions where id = p_id for update;
  elsif p_tur = 'odeme' then perform 1 from public.tedarikci_odemeleri where id = p_id for update;
  elsif p_tur = 'fatura' then perform 1 from public.finans_faturalari where id = p_id for update;
  elsif p_tur = 'musteri' then perform 1 from public.account_parties where id = p_id for update;
  end if;
  v_etki := public.finans_kayit_etkisi(p_tur, p_id);
  if v_etki->>'duzenleme_engeli' is not null then
    raise exception '%', v_etki->>'duzenleme_engeli' using errcode = 'P0001';
  end if;
  v_once := v_etki->'degerler';
  v_org := (v_etki->>'organization_id')::uuid;

  -- Ortak alan okuma: tutar kuruş tamsayı, tarih YYYY-AA-GG.
  if p_degerler ? 'tutar' then
    v_tutar := case when jsonb_typeof(p_degerler->'tutar') = 'number' then (p_degerler->>'tutar')::numeric else null end;
    if v_tutar is null or v_tutar <> (p_degerler->>'tutar')::numeric or v_tutar <= 0 or v_tutar > 99999999999 then
      raise exception 'Geçerli bir tutar girin.' using errcode = 'P0001';
    end if;
  end if;
  begin
    v_tarih := nullif(p_degerler->>'tarih', '')::date;
    v_vade := nullif(p_degerler->>'vade', '')::date;
  exception when others then
    raise exception 'Tarih geçersiz.' using errcode = 'P0001';
  end;
  v_metin := nullif(btrim(coalesce(p_degerler->>'aciklama', '')), '');
  v_kategori := nullif(btrim(coalesce(p_degerler->>'kategori', '')), '');
  v_yontem := nullif(p_degerler->>'odeme_yontemi', '');
  if v_yontem is not null and v_yontem not in ('nakit', 'havale_eft', 'kredi_karti', 'cek_senet', 'diger') then
    raise exception 'Ödeme yöntemi geçersiz.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(v_metin, '')) > 480 or char_length(coalesce(v_kategori, '')) > 80 then
    raise exception 'Metin çok uzun.' using errcode = 'P0001';
  end if;

  if p_tur in ('tahsilat', 'iade', 'ek-hizmet') then
    select * into e from public.account_entries where id = p_id;
    v_party := e.party_id;
    v_tutar := coalesce(v_tutar, e.amount);
    v_tarih := coalesce(v_tarih, e.transaction_date);
    if v_tarih > v_bugun then raise exception 'Tarih ileri bir gün olamaz.' using errcode = 'P0001'; end if;
    if p_tur <> 'tahsilat' and (v_metin is null or char_length(v_metin) < 2) then
      raise exception 'Açıklama en az 2 karakter olmalı.' using errcode = 'P0001';
    end if;
    if p_tur = 'ek-hizmet' and v_tutar < coalesce((v_once->>'uygulanan')::bigint, 0) then
      raise exception 'Tutar bu kaleme uygulanmış tahsilatın (%) altına inemez.', private.arvo_finans_tl((v_once->>'uygulanan')::bigint) using errcode = 'P0001';
    end if;
    -- Taksit durumları tutar değişince tetikleyiciyle yeniden hesaplanır (arvo_account_entry_reconcile_update).
    update public.account_entries set
      amount = v_tutar,
      transaction_date = v_tarih,
      due_date = case when p_tur = 'ek-hizmet' then coalesce(v_vade, due_date) else due_date end,
      odeme_yontemi = case when p_tur = 'tahsilat' then coalesce(v_yontem, odeme_yontemi) else odeme_yontemi end,
      description = case p_tur when 'ek-hizmet' then 'Ek hizmet · ' || v_metin
                               when 'iade' then 'Müşteri iadesi · ' || v_metin
                               else coalesce(v_metin, description) end
    where id = p_id;
    if p_tur = 'ek-hizmet' and e.kaynak_maliyet_id is not null then
      update public.contract_cost_items set musteriye_yansitilan = v_tutar, updated_at = now() where id = e.kaynak_maliyet_id;
    end if;
    select jsonb_build_object('tutar', amount, 'tarih', transaction_date, 'vade', due_date, 'aciklama', description, 'odeme_yontemi', odeme_yontemi)
      into v_sonra from public.account_entries where id = p_id;

  elsif p_tur = 'maliyet' then
    select * into k from public.contract_cost_items where id = p_id;
    v_tutar := coalesce(v_tutar, k.amount);
    if v_tutar < coalesce((v_once->>'odenen')::bigint, 0) then
      raise exception 'Tutar ödenen tutarın (%) altına inemez.', private.arvo_finans_tl((v_once->>'odenen')::bigint) using errcode = 'P0001';
    end if;
    if v_metin is not null and char_length(v_metin) < 2 then raise exception 'Açıklama en az 2 karakter olmalı.' using errcode = 'P0001'; end if;
    update public.contract_cost_items set
      description = coalesce(v_metin, description), category = coalesce(v_kategori, category),
      cost_date = coalesce(v_tarih, cost_date), amount = v_tutar,
      status = case when coalesce((v_once->>'odenen')::bigint, 0) >= v_tutar then 'paid' else 'planned' end,
      updated_at = now()
    where id = p_id;
    perform private.arvo_finans_maliyet_ozeti(k.contract_id);
    select jsonb_build_object('aciklama', description, 'kategori', category, 'tarih', cost_date, 'tutar', amount, 'durum', status)
      into v_sonra from public.contract_cost_items where id = p_id;

  elsif p_tur = 'gider' then
    -- Faturadan açılan giderin tutarı ve vadesi faturanın (19.12.2026); ikisi ayrışırsa aynı borç iki tutarla görünürdü.
    if coalesce((v_once->>'faturadan')::boolean, false)
       and ((v_tutar is not null and v_tutar is distinct from (v_once->>'tutar')::bigint)
            or (p_degerler ? 'vade' and v_vade is distinct from nullif(v_once->>'vade', '')::date)) then
      raise exception 'Bu gider alış faturasından açıldı; tutarı ve vadesi faturadan düzeltilir (Faturalar → Düzenle), gider kendiliğinden eşitlenir.' using errcode = 'P0001';
    end if;
    if v_tutar is not null and v_tutar < coalesce((v_once->>'odenen')::bigint, 0) then
      raise exception 'Tutar ödenen tutarın (%) altına inemez.', private.arvo_finans_tl((v_once->>'odenen')::bigint) using errcode = 'P0001';
    end if;
    if v_metin is not null and char_length(v_metin) < 2 then raise exception 'Açıklama en az 2 karakter olmalı.' using errcode = 'P0001'; end if;
    update public.finance_transactions set
      title = coalesce(v_metin, title), category = coalesce(v_kategori, category),
      due_date = case when p_degerler ? 'vade' then v_vade else due_date end,
      amount = coalesce(v_tutar, amount),
      status = case when coalesce((v_once->>'odenen')::bigint, 0) >= coalesce(v_tutar, amount) and coalesce((v_once->>'odenen')::bigint, 0) > 0 then 'paid' else 'planned' end,
      paid_at = case when coalesce((v_once->>'odenen')::bigint, 0) >= coalesce(v_tutar, amount) and coalesce((v_once->>'odenen')::bigint, 0) > 0 then paid_at else null end,
      updated_at = now()
    where id = p_id;
    select jsonb_build_object('aciklama', title, 'kategori', category, 'vade', due_date, 'tutar', amount, 'durum', status)
      into v_sonra from public.finance_transactions where id = p_id;

  elsif p_tur = 'odeme' then
    v_tutar := coalesce(v_tutar, (v_once->>'tutar')::bigint);
    if v_tutar + coalesce((v_once->>'diger_odemeler')::bigint, 0) > coalesce((v_once->>'kaynak_tutari')::bigint, 0) then
      raise exception 'Ödeme kalan tutarı aşıyor (en çok %).', private.arvo_finans_tl((v_once->>'kaynak_tutari')::bigint - (v_once->>'diger_odemeler')::bigint) using errcode = 'P0001';
    end if;
    if v_tarih is not null and v_tarih > v_bugun then raise exception 'Ödeme tarihi ileri bir gün olamaz.' using errcode = 'P0001'; end if;
    update public.tedarikci_odemeleri set
      tutar = v_tutar, odeme_tarihi = coalesce(v_tarih, odeme_tarihi), odeme_yontemi = coalesce(v_yontem, odeme_yontemi),
      aciklama = case when p_degerler ? 'aciklama' then v_metin else aciklama end
    where id = p_id;
    perform private.arvo_finans_maliyet_ozeti((select c.contract_id from public.tedarikci_odemeleri x join public.contract_cost_items c on c.id = x.maliyet_kalemi_id where x.id = p_id));
    select jsonb_build_object('tutar', tutar, 'tarih', odeme_tarihi, 'odeme_yontemi', odeme_yontemi, 'aciklama', aciklama)
      into v_sonra from public.tedarikci_odemeleri where id = p_id;

  elsif p_tur = 'fatura' then
    select * into f from public.finans_faturalari where id = p_id;
    v_ara := case when p_degerler ? 'ara_toplam' then (p_degerler->>'ara_toplam')::bigint else f.ara_toplam end;
    v_oran := case when p_degerler ? 'kdv_orani' then (p_degerler->>'kdv_orani')::numeric else f.kdv_orani end;
    if v_ara is null or v_ara < 0 or v_ara > 99999999999 or v_oran is null or v_oran < 0 or v_oran > 100 then
      raise exception 'Ara toplam ya da KDV oranı geçersiz.' using errcode = 'P0001';
    end if;
    v_metin := nullif(btrim(coalesce(p_degerler->>'fatura_no', f.fatura_no)), '');
    if v_metin is null or char_length(v_metin) > 60 then raise exception 'Fatura no 1–60 karakter olmalı.' using errcode = 'P0001'; end if;
    begin
      v_tarih := coalesce(nullif(p_degerler->>'belge_tarihi', '')::date, f.belge_tarihi);
    exception when others then raise exception 'Tarih geçersiz.' using errcode = 'P0001';
    end;
    -- PDF'li fatura (e-belge): belgedeki bilgiler kayıtla ayrışmasın.
    if f.pdf_yolu is not null and (v_metin <> f.fatura_no or v_tarih <> f.belge_tarihi or v_ara <> f.ara_toplam or v_oran <> f.kdv_orani) then
      raise exception 'PDF’li faturada fatura no, belge tarihi ve tutarlar değiştirilemez. Faturayı silip doğru belgeyle yeniden ekleyin.' using errcode = 'P0001';
    end if;
    v_kdv := round(v_ara * v_oran / 100.0);
    /*
      Faturadan açılan gider AYNI İŞLEMDE eşitlenir (19.12.2026): tutar =
      fatura toplamı, vade = faturanın vadesi (yoksa belge tarihi), başlık
      fatura numarasını izler. Ödeme varsa kalan yeniden hesaplanır; yeni
      toplam ödenenin altına inemez. Gider satırı önce kilitlenir: aynı
      anda yazılan bir ödeme ya eşitlemeden önce ya sonra sayılır.
      Elle bağlanan kaynak (gider_faturadan = false) değişmez; fark
      etki ekranında ve ekstrede gösterilir.
    */
    if f.yon = 'alis' and f.gider_id is not null and f.gider_faturadan then
      perform 1 from public.finance_transactions where id = f.gider_id for update;
      select coalesce(sum(tutar), 0) into v_odenen from public.tedarikci_odemeleri where gider_id = f.gider_id;
      if v_ara + v_kdv <= 0 then
        raise exception 'Faturadan açılan giderin tutarı sıfır olamaz.' using errcode = 'P0001';
      end if;
      if v_ara + v_kdv < v_odenen then
        raise exception 'Bu faturanın giderine % ödeme yazılmış; fatura toplamı (%) bunun altına inemez. Önce Ödemeler''den ödemeyi düzeltin.',
          private.arvo_finans_tl(v_odenen), private.arvo_finans_tl(v_ara + v_kdv) using errcode = 'P0001';
      end if;
    end if;
    update public.finans_faturalari set
      fatura_no = v_metin, belge_tarihi = v_tarih,
      vade_tarihi = case when p_degerler ? 'vade' then v_vade else vade_tarihi end,
      ara_toplam = v_ara, kdv_orani = v_oran, kdv_tutari = v_kdv, toplam = v_ara + v_kdv,
      aciklama = case when p_degerler ? 'aciklama' then nullif(btrim(p_degerler->>'aciklama'), '') else aciklama end
    where id = p_id;
    select jsonb_build_object('fatura_no', fatura_no, 'belge_tarihi', belge_tarihi, 'vade', vade_tarihi, 'ara_toplam', ara_toplam,
      'kdv_orani', kdv_orani, 'kdv_tutari', kdv_tutari, 'toplam', toplam, 'aciklama', aciklama)
      into v_sonra from public.finans_faturalari where id = p_id;
    if f.yon = 'alis' and f.gider_id is not null and f.gider_faturadan then
      v_onek := 'Alış faturası ' || f.fatura_no;
      update public.finance_transactions set
        amount = v_ara + v_kdv,
        due_date = coalesce((v_sonra->>'vade')::date, v_tarih),
        title = case when left(title, char_length(v_onek)) = v_onek then left('Alış faturası ' || v_metin || substr(title, char_length(v_onek) + 1), 300) else title end,
        updated_at = now()
      where id = f.gider_id and status <> 'canceled';
      if not found then
        raise exception 'Faturanın gideri güncellenemedi (iptal edilmiş ya da yetkiniz yok).' using errcode = 'P0001';
      end if;
      perform private.arvo_gider_odeme_durumu(f.gider_id);
      select jsonb_build_object('id', id, 'tutar', amount, 'vade', due_date, 'baslik', title, 'durum', status, 'odenen', v_odenen, 'kalan', amount - v_odenen)
        into v_gider from public.finance_transactions where id = f.gider_id;
      v_sonra := v_sonra || jsonb_build_object('gider', v_gider);
    end if;

  elsif p_tur = 'musteri' then
    v_metin := nullif(btrim(coalesce(p_degerler->>'ad', '')), '');
    if v_metin is null or char_length(v_metin) < 2 or char_length(v_metin) > 180 then
      raise exception 'Ad veya unvan 2–180 karakter olmalı.' using errcode = 'P0001';
    end if;
    if nullif(p_degerler->>'musteri_tipi', '') is not null and p_degerler->>'musteri_tipi' not in ('bireysel', 'kurumsal') then
      raise exception 'Müşteri tipi geçersiz.' using errcode = 'P0001';
    end if;
    update public.account_parties set
      name = v_metin,
      -- Gönderilmeyen alan yerinde kalır (boş gönderilen alan temizlenir).
      musteri_tipi = case when p_degerler ? 'musteri_tipi' then nullif(p_degerler->>'musteri_tipi', '') else musteri_tipi end,
      phone = case when p_degerler ? 'telefon' then left(nullif(btrim(p_degerler->>'telefon'), ''), 40) else phone end,
      email = case when p_degerler ? 'eposta' then left(nullif(btrim(p_degerler->>'eposta'), ''), 200) else email end,
      tax_number = case when p_degerler ? 'vergi_no' then left(nullif(btrim(p_degerler->>'vergi_no'), ''), 20) else tax_number end,
      tax_office = case when p_degerler ? 'vergi_dairesi' then left(nullif(btrim(p_degerler->>'vergi_dairesi'), ''), 120) else tax_office end,
      address = case when p_degerler ? 'adres' then left(nullif(btrim(p_degerler->>'adres'), ''), 500) else address end,
      updated_at = now()
    where id = p_id;
    select jsonb_build_object('ad', name, 'musteri_tipi', musteri_tipi, 'telefon', phone, 'eposta', email, 'vergi_no', tax_number,
      'vergi_dairesi', tax_office, 'adres', address) into v_sonra from public.account_parties where id = p_id;
  end if;

  if v_sonra is null then
    raise exception 'Kayıt güncellenemedi; bu işlem için yetkiniz olmayabilir.' using errcode = 'P0001';
  end if;
  perform private.arvo_finans_denetim(v_etki, 'duzelt', v_gerekce, v_sonra);
  return jsonb_build_object('tur', p_tur, 'id', p_id, 'once', v_once, 'sonra', v_sonra);
end
$$;
revoke all on function public.finans_kayit_duzelt(text, uuid, jsonb, text) from public, anon;
grant execute on function public.finans_kayit_duzelt(text, uuid, jsonb, text) to authenticated;

-- ── Sil (+ faturadan açılan giderin iptali) ──
create or replace function public.finans_kayit_sil(p_tur text, p_id uuid, p_gerekce text)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  v_gerekce text := private.arvo_finans_gerekce(p_gerekce);
  v_etki jsonb;
  v_org uuid;
  v_sayi integer;
  v_pdf text;
  v_contract uuid;
  v_gider uuid;
  e public.account_entries;
begin
  if p_tur in ('tahsilat', 'iade', 'ek-hizmet') then perform 1 from public.account_entries where id = p_id for update;
  elsif p_tur = 'maliyet' then perform 1 from public.contract_cost_items where id = p_id for update;
  elsif p_tur = 'gider' then perform 1 from public.finance_transactions where id = p_id for update;
  elsif p_tur = 'odeme' then perform 1 from public.tedarikci_odemeleri where id = p_id for update;
  elsif p_tur = 'fatura' then perform 1 from public.finans_faturalari where id = p_id for update;
  elsif p_tur = 'musteri' then perform 1 from public.account_parties where id = p_id for update;
  end if;
  v_etki := public.finans_kayit_etkisi(p_tur, p_id);
  if v_etki->>'silme_engeli' is not null then
    raise exception '%', v_etki->>'silme_engeli' using errcode = 'P0001';
  end if;
  v_org := (v_etki->>'organization_id')::uuid;

  if p_tur in ('tahsilat', 'iade', 'ek-hizmet') then
    select * into e from public.account_entries where id = p_id;
    if p_tur = 'ek-hizmet' and e.kaynak_maliyet_id is not null then
      update public.contract_cost_items set musteriye_yansitilan = 0, yansitma_hareketi_id = null, updated_at = now() where id = e.kaynak_maliyet_id;
    end if;
    delete from public.account_entries where id = p_id;
    get diagnostics v_sayi = row_count;
  elsif p_tur = 'maliyet' then
    select contract_id into v_contract from public.contract_cost_items where id = p_id;
    delete from public.contract_cost_items where id = p_id;
    get diagnostics v_sayi = row_count;
    perform private.arvo_finans_maliyet_ozeti(v_contract);
  elsif p_tur = 'gider' then
    update public.finance_transactions set status = 'canceled', updated_at = now() where id = p_id and status <> 'canceled';
    get diagnostics v_sayi = row_count;
  elsif p_tur = 'odeme' then
    select c.contract_id into v_contract from public.tedarikci_odemeleri x join public.contract_cost_items c on c.id = x.maliyet_kalemi_id where x.id = p_id;
    delete from public.tedarikci_odemeleri where id = p_id;
    get diagnostics v_sayi = row_count;
    perform private.arvo_finans_maliyet_ozeti(v_contract);
  elsif p_tur = 'fatura' then
    -- Faturadan açılan gider faturayla gider (19.12.2026): ödemesi varsa silme etkide engellendi; yoksa iptal edilir.
    -- Eskiden fatura silinince gider belgesiz bir borç olarak kalıyor, aynı fatura yeniden kaydedilince borç ikileniyordu.
    select pdf_yolu, case when gider_faturadan then gider_id end into v_pdf, v_gider from public.finans_faturalari where id = p_id;
    if v_gider is not null then perform 1 from public.finance_transactions where id = v_gider for update; end if;
    delete from public.finans_faturalari where id = p_id;
    get diagnostics v_sayi = row_count;
    if v_sayi > 0 and v_gider is not null then
      if exists (select 1 from public.tedarikci_odemeleri where gider_id = v_gider) then
        raise exception 'Faturadan açılan gidere ödeme yazılmış. Önce Ödemeler''den ödeme kayıtlarını silin.' using errcode = 'P0001';
      end if;
      update public.finance_transactions set status = 'canceled', updated_at = now() where id = v_gider and status <> 'canceled';
    end if;
  elsif p_tur = 'musteri' then
    delete from public.account_parties where id = p_id;
    get diagnostics v_sayi = row_count;
  end if;

  -- RLS satırı sessizce elerse "sildim ama silinmedi" kalmasın.
  if coalesce(v_sayi, 0) = 0 then
    raise exception 'Kayıt silinemedi; bu işlem için yetkiniz olmayabilir.' using errcode = 'P0001';
  end if;
  perform private.arvo_finans_denetim(v_etki, case when p_tur = 'gider' then 'iptal' else 'sil' end, v_gerekce, null);
  return jsonb_build_object('tur', p_tur, 'id', p_id, 'pdf_yolu', v_pdf);
end
$$;
revoke all on function public.finans_kayit_sil(text, uuid, text) from public, anon;
grant execute on function public.finans_kayit_sil(text, uuid, text) to authenticated;

-- ── Gidere bağla ───────────────────────────────────────────────────
create or replace function public.alis_faturasi_gidere_bagla(p_fatura uuid, p_gider uuid, p_gerekce text)
returns jsonb
language plpgsql
set search_path to ''
as $$
declare
  v_gerekce text := private.arvo_finans_gerekce(p_gerekce);
  v_etki jsonb;
  v_gider uuid;
  v_yeni boolean := false;
  f public.finans_faturalari;
  g public.finance_transactions;
  t public.account_parties;
begin
  -- Fatura kilitlenir: aynı faturaya iki istek gelirse ikincisi birincinin bağını görür, ikinci gider açılmaz.
  perform 1 from public.finans_faturalari where id = p_fatura for update;
  -- Yetki, kurum ve varlık #358'in kuralıyla (yönetici değilse 42501, görünmüyorsa "bulunamadı").
  v_etki := public.finans_kayit_etkisi('fatura', p_fatura);
  select * into f from public.finans_faturalari where id = p_fatura;
  if f.yon is distinct from 'alis' then
    raise exception 'Yalnızca alış faturası gidere bağlanır.' using errcode = 'P0001';
  end if;
  if f.gider_id is not null then
    if p_gider is null or f.gider_id = p_gider then
      return jsonb_build_object('fatura_id', f.id, 'gider_id', f.gider_id, 'yeni', false, 'zaten', true);
    end if;
    raise exception 'Fatura zaten başka bir gidere bağlı.' using errcode = 'P0001';
  end if;
  if f.maliyet_kalemi_id is not null then
    raise exception 'Fatura bir iş maliyetine bağlı; borcu o maliyette.' using errcode = 'P0001';
  end if;
  select * into t from public.account_parties where id = f.party_id and organization_id = f.organization_id;
  if t.id is null or t.party_type not in ('supplier', 'both') then
    raise exception 'Faturanın tedarikçisi bulunamadı.' using errcode = 'P0001';
  end if;

  if p_gider is not null then
    select * into g from public.finance_transactions where id = p_gider and organization_id = f.organization_id for update;
    if g.id is null or g.transaction_type <> 'expense' then
      raise exception 'Gider bulunamadı.' using errcode = 'P0001';
    end if;
    if g.status = 'canceled' or coalesce(g.category, '') = 'Hizmet maliyeti' then
      raise exception 'Bu gider bağlanamaz (iptal edilmiş ya da sözleşme maliyet özeti).' using errcode = 'P0001';
    end if;
    if g.tedarikci_id is distinct from f.party_id then
      raise exception 'Gider bu faturanın tedarikçisine ait değil.' using errcode = 'P0001';
    end if;
    if coalesce(g.currency, 'TRY') <> coalesce(f.para_birimi, 'TRY') then
      raise exception 'Gider ve faturanın para birimi farklı.' using errcode = 'P0001';
    end if;
    update public.finans_faturalari set gider_id = g.id, gider_faturadan = false where id = f.id;
    v_gider := g.id;
  else
    if f.toplam <= 0 then
      raise exception 'Tutarı sıfır olan faturadan gider açılamaz.' using errcode = 'P0001';
    end if;
    insert into public.finance_transactions (organization_id, transaction_type, status, title, counterparty, category, amount, currency,
      due_date, tedarikci_id, party_id, created_by)
    values (f.organization_id, 'expense', 'planned', left(concat_ws(' · ', 'Alış faturası ' || f.fatura_no, f.aciklama), 300), t.name, 'Alış faturası',
      f.toplam, coalesce(f.para_birimi, 'TRY'), coalesce(f.vade_tarihi, f.belge_tarihi), t.id, t.id, (select auth.uid()))
    returning * into g;
    update public.finans_faturalari set gider_id = g.id, gider_faturadan = true where id = f.id;
    v_gider := g.id;
    v_yeni := true;
  end if;
  if not found then
    raise exception 'Fatura güncellenemedi; bu işlem için yetkiniz olmayabilir.' using errcode = 'P0001';
  end if;

  perform private.arvo_finans_denetim(v_etki, 'gidere_bagla', v_gerekce, jsonb_build_object(
    'gider', jsonb_build_object('id', g.id, 'baslik', g.title, 'tutar', g.amount, 'vade', g.due_date, 'durum', g.status),
    'yeni_gider', v_yeni, 'fatura_toplam', f.toplam, 'tutar_farki', f.toplam - g.amount));
  return jsonb_build_object('fatura_id', f.id, 'gider_id', v_gider, 'yeni', v_yeni, 'zaten', false, 'tutar_farki', f.toplam - g.amount);
end
$$;
revoke all on function public.alis_faturasi_gidere_bagla(uuid, uuid, text) from public, anon;
grant execute on function public.alis_faturasi_gidere_bagla(uuid, uuid, text) to authenticated;
