/*
  anon VE authenticated'DAN TRUNCATE, REFERENCES VE TRIGGER ALINIYOR
  (01.12.2026, yenilenen dökümde ölçüldü).

  Eskiden: döküm 01.12.2026'da ilk kez tablo yetkilerini taşıyınca
  görüldü ki canlıda 113 tablo/görünümde istemci rollerinin elinde bu
  üç hak duruyor — authenticated'da 113'ünde, anon'da 78'inde.
  Aralarında platform_faturalari, platform_proformalari,
  billing_invoices, finance_transactions var. Kaynak, bakım tablolarında
  (20261130223346) bulunanın aynısı: Supabase `public` şemasında yeni
  nesneye varsayılan olarak ALL veriyor (pg_default_acl) ve kuran
  migration'ların temizlik satırları ya hiç yoktu ya authenticated'ı
  kapsamıyordu.

  BU BİR AÇIK DEĞİLDİ, AMA KORUMA TEK KATMANDAYDI. TRUNCATE RLS'e tabi
  değil; bugün onu çalıştıracak bir yol yok (PostgREST yalnızca
  select/insert/update/delete konuşuyor, istemciye ham SQL açık değil).
  Korumanın tamamını "o yoldan SQL çalıştırılamıyor" varsayımına
  bırakmak, AGENTS.md'deki "yetki üç yerdedir" kuralının tersi.

  NEDEN YALNIZCA BU ÜÇ HAK. Üçünün de istemci rolünde meşru kullanımı
  yok: TRUNCATE tabloyu boşaltır, REFERENCES yabancı anahtar
  KURMAK, TRIGGER tetikleyici KURMAK içindir — ikisi de DDL, istemci
  DDL yazmıyor. Koddan doğrulandı: depoda TRUNCATE yazan tek yer
  arc_categorize_supplier_products, o da SECURITY DEFINER (sahibinin
  yetkisiyle koşuyor) ve kendi geçici tablosunu boşaltıyor; bu
  migration ona dokunmuyor. Sunucu anahtarıyla yapılan işler
  service_role'la koşuyor, ona da dokunulmuyor.

  BİLEREK KAPSAM DIŞI:
   - anon'un 77 tablodaki INSERT/UPDATE/DELETE hakları. Onları RLS
     tutuyor ve bazı akışlar (kamusal formlar) anon yazmasına dayanıyor;
     her tablonun gereken yetkisini koddan okumadan kısmak meşru bir
     akışı kırabilir (19.09.2026 teklif dondurma dersi). Ayrı iş.
   - MAINTAIN (PostgreSQL 17'de geldi). tests/pg CI'da PostgreSQL 16
     kuruyor ve düzenek bu dosyanın yetki satırlarını orada da
     oynatıyor: `revoke maintain` 16'da sözdizimi hatası verip bütün
     kurulumu düşürür. MAINTAIN veri erişimi değil (vacuum/analyze).
   - pg_default_acl kuralının kendisi: bütün şemayı etkileyen ayrı bir
     karar. O değişmediği sürece YENİ tablo yine ALL ile doğar; yeni
     tablo yazan migration authenticated'ı da temizlik satırına katmalı.

  SATIRLAR TEK TEK, DO BLOĞU DEĞİL: tests/db düzeneği bekleyen
  migration'ların yalnızca `grant`/`revoke` satırlarını toplu grant'in
  ÜSTÜNE yeniden oynatıyor (tests/db/ortam.mjs → yetkileriKur). Döngü
  içinde `execute` edilen bir revoke orada görünmez ve test bu
  migration'ı hiç ölçmezdi. Liste yenilenen dökümden üretildi: anon
  ya da authenticated'da bu üç haktan biri olan her nesne. Elinde
  olmayan bir hakkı revoke etmek Postgres'te hata vermez, satır
  sessizce hiçbir şey yapmaz.
*/
revoke truncate, references, trigger on table public.account_entries from anon, authenticated;
revoke truncate, references, trigger on table public.account_parties from anon, authenticated;
revoke truncate, references, trigger on table public.activity_logs from anon, authenticated;
revoke truncate, references, trigger on table public.ai_credit_orders from anon, authenticated;
revoke truncate, references, trigger on table public.analitik_siteler from anon, authenticated;
revoke truncate, references, trigger on table public.arc_customer_addresses from anon, authenticated;
revoke truncate, references, trigger on table public.arc_import_batches from anon, authenticated;
revoke truncate, references, trigger on table public.arc_import_errors from anon, authenticated;
revoke truncate, references, trigger on table public.arc_inventory_movements from anon, authenticated;
revoke truncate, references, trigger on table public.arc_order_events from anon, authenticated;
revoke truncate, references, trigger on table public.arc_order_items from anon, authenticated;
revoke truncate, references, trigger on table public.arc_orders from anon, authenticated;
revoke truncate, references, trigger on table public.arc_products from anon, authenticated;
revoke truncate, references, trigger on table public.arc_product_variants from anon, authenticated;
revoke truncate, references, trigger on table public.arc_return_requests from anon, authenticated;
revoke truncate, references, trigger on table public.arc_store_settings from anon, authenticated;
revoke truncate, references, trigger on table public.arc_suppliers from anon, authenticated;
revoke truncate, references, trigger on table public.arvo_modules from anon, authenticated;
revoke truncate, references, trigger on table public.bank_transactions from anon, authenticated;
revoke truncate, references, trigger on table public.billing_customers from anon, authenticated;
revoke truncate, references, trigger on table public.billing_events from anon, authenticated;
revoke truncate, references, trigger on table public.billing_invoices from anon, authenticated;
revoke truncate, references, trigger on table public.billing_subscriptions from anon, authenticated;
revoke truncate, references, trigger on table public.cari_liste from anon, authenticated;
revoke truncate, references, trigger on table public.contract_cost_items from anon, authenticated;
revoke truncate, references, trigger on table public.crm_appointments from anon, authenticated;
revoke truncate, references, trigger on table public.crm_automation_runs from anon, authenticated;
revoke truncate, references, trigger on table public.crm_contracts from anon, authenticated;
revoke truncate, references, trigger on table public.crm_internal_comments from anon, authenticated;
revoke truncate, references, trigger on table public.crm_opportunities from anon, authenticated;
revoke truncate, references, trigger on table public.crm_proposals from anon, authenticated;
revoke truncate, references, trigger on table public.crm_requests from anon, authenticated;
revoke truncate, references, trigger on table public.crm_sozlesme_liste from anon, authenticated;
revoke truncate, references, trigger on table public.crm_talep_liste from anon, authenticated;
revoke truncate, references, trigger on table public.crm_teklif_liste from anon, authenticated;
revoke truncate, references, trigger on table public.customer_file_messages from anon, authenticated;
revoke truncate, references, trigger on table public.document_access_logs from anon, authenticated;
revoke truncate, references, trigger on table public.document_number_sequences from anon, authenticated;
revoke truncate, references, trigger on table public.finance_transactions from anon, authenticated;
revoke truncate, references, trigger on table public.garanti_payment_attempts from anon, authenticated;
revoke truncate, references, trigger on table public.hr_commission_payments from anon, authenticated;
revoke truncate, references, trigger on table public.hr_confidentiality_agreements from anon, authenticated;
revoke truncate, references, trigger on table public.hr_departments from anon, authenticated;
revoke truncate, references, trigger on table public.hr_employee_commission_rates from anon, authenticated;
revoke truncate, references, trigger on table public.hr_employee_documents from anon, authenticated;
revoke truncate, references, trigger on table public.hr_employees from anon, authenticated;
revoke truncate, references, trigger on table public.hr_hakedisler from anon, authenticated;
revoke truncate, references, trigger on table public.hr_leave_requests from anon, authenticated;
revoke truncate, references, trigger on table public.hr_maaslar from anon, authenticated;
revoke truncate, references, trigger on table public.hr_operation_commissions from anon, authenticated;
revoke truncate, references, trigger on table public.hr_personel_hedefleri from anon, authenticated;
revoke truncate, references, trigger on table public.hr_sales_commissions from anon, authenticated;
revoke truncate, references, trigger on table public.internal_messages from anon, authenticated;
revoke truncate, references, trigger on table public.mail_drafts from anon, authenticated;
revoke truncate, references, trigger on table public.mail_labels from anon, authenticated;
revoke truncate, references, trigger on table public.mail_messages from anon, authenticated;
revoke truncate, references, trigger on table public.mail_templates from anon, authenticated;
revoke truncate, references, trigger on table public.mail_threads from anon, authenticated;
revoke truncate, references, trigger on table public.member_capability_permissions from anon, authenticated;
revoke truncate, references, trigger on table public.member_module_permissions from anon, authenticated;
revoke truncate, references, trigger on table public.message_channel_members from anon, authenticated;
revoke truncate, references, trigger on table public.message_channels from anon, authenticated;
revoke truncate, references, trigger on table public.message_read_states from anon, authenticated;
revoke truncate, references, trigger on table public.notifications from anon, authenticated;
revoke truncate, references, trigger on table public.notification_user_dismissals from anon, authenticated;
revoke truncate, references, trigger on table public.notification_user_reads from anon, authenticated;
revoke truncate, references, trigger on table public.operasyon_is_liste from anon, authenticated;
revoke truncate, references, trigger on table public.operation_steps from anon, authenticated;
revoke truncate, references, trigger on table public.operation_workflow_assignees from anon, authenticated;
revoke truncate, references, trigger on table public.operation_workflow_comments from anon, authenticated;
revoke truncate, references, trigger on table public.operation_workflows from anon, authenticated;
revoke truncate, references, trigger on table public.organization_bank_accounts from anon, authenticated;
revoke truncate, references, trigger on table public.organization_crm_stages from anon, authenticated;
revoke truncate, references, trigger on table public.organization_document_texts from anon, authenticated;
revoke truncate, references, trigger on table public.organization_form_templates from anon, authenticated;
revoke truncate, references, trigger on table public.organization_invitations from anon, authenticated;
revoke truncate, references, trigger on table public.organization_licenses from anon, authenticated;
revoke truncate, references, trigger on table public.organization_memberships from anon, authenticated;
revoke truncate, references, trigger on table public.organization_modules from anon, authenticated;
revoke truncate, references, trigger on table public.organization_onboarding from anon, authenticated;
revoke truncate, references, trigger on table public.organization_payment_requests from anon, authenticated;
revoke truncate, references, trigger on table public.organization_product_licenses from anon, authenticated;
revoke truncate, references, trigger on table public.organizations from anon, authenticated;
revoke truncate, references, trigger on table public.organization_service_types from anon, authenticated;
revoke truncate, references, trigger on table public.organization_step_templates from anon, authenticated;
revoke truncate, references, trigger on table public.organization_step_template_sets from anon, authenticated;
revoke truncate, references, trigger on table public.organization_vertical_profiles from anon, authenticated;
revoke truncate, references, trigger on table public.payment_installments from anon, authenticated;
revoke truncate, references, trigger on table public.payment_plans from anon, authenticated;
revoke truncate, references, trigger on table public.plans from anon, authenticated;
revoke truncate, references, trigger on table public.platform_bank_accounts from anon, authenticated;
revoke truncate, references, trigger on table public.platform_cron_durumu from anon, authenticated;
revoke truncate, references, trigger on table public.platform_duyurulari from anon, authenticated;
revoke truncate, references, trigger on table public.platform_faturalari from anon, authenticated;
revoke truncate, references, trigger on table public.platform_hazir_yanitlar from anon, authenticated;
revoke truncate, references, trigger on table public.platform_kiraci_liste from anon, authenticated;
revoke truncate, references, trigger on table public.platform_musteri_notlari from anon, authenticated;
revoke truncate, references, trigger on table public.platform_proformalari from anon, authenticated;
revoke truncate, references, trigger on table public.platform_urun_para_ayarlari from anon, authenticated;
revoke truncate, references, trigger on table public.product_plans from anon, authenticated;
revoke truncate, references, trigger on table public.product_subscribers from anon, authenticated;
revoke truncate, references, trigger on table public.profiles from anon, authenticated;
revoke truncate, references, trigger on table public.provisioning_audit_logs from anon, authenticated;
revoke truncate, references, trigger on table public.role_capability_permissions from anon, authenticated;
revoke truncate, references, trigger on table public.role_module_permissions from anon, authenticated;
revoke truncate, references, trigger on table public.subscriber_payments from anon, authenticated;
revoke truncate, references, trigger on table public.support_messages from anon, authenticated;
revoke truncate, references, trigger on table public.support_tickets from anon, authenticated;
revoke truncate, references, trigger on table public.user_presence from anon, authenticated;
revoke truncate, references, trigger on table public.user_session_logs from anon, authenticated;
revoke truncate, references, trigger on table public.whatsapp_conversation_state from anon, authenticated;
revoke truncate, references, trigger on table public.whatsapp_messages from anon, authenticated;
revoke truncate, references, trigger on table public.whatsapp_quick_replies from anon, authenticated;
