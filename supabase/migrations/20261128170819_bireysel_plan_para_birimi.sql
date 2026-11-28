/*
  BİREYSEL PLANIN PARA BİRİMİ (28.11.2026).

  `product_plans.individual_monthly_fee` bireysel abonenin aylık
  ücreti ve sütunun PARA BİRİMİ YOKTU. Konsolun Bireysel aboneler
  ekranı bu tutarları topluyor ve ₺ ile yazıyordu; ArvoLab bireysel
  aboneliği USD'ye geçtiğinde rakam sessizce yanlış olacaktı.

  Eksik birimi "herhalde TRY'dir" diye varsaymak bu işin en tehlikeli
  yanı: bugün doğru, yarın yanlış ve arada hiçbir belirti yok. Sütun
  AÇIKÇA yazılıyor; mevcut üç satır TRY'dir ve öyle kalıyor
  (varsayılan 'TRY', hiçbir tutar çevrilmiyor).

  `platform_subscription_requests.currency` zaten var ve not null;
  orada yeni bir sütuna gerek yok — ekran onu okumuyordu, kod
  düzeltildi.
*/

alter table public.product_plans
  add column if not exists para_birimi text not null default 'TRY';

alter table public.product_plans
  drop constraint if exists product_plans_para_birimi_check;
alter table public.product_plans
  add constraint product_plans_para_birimi_check check (para_birimi in ('TRY', 'USD'));
