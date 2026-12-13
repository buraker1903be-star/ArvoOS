"use server";

import { istanbulDateTime } from "@/lib/istanbul-date";
import { isErisimKipi } from "@/lib/is-takibi";

import { runPanelAction } from "@/lib/panel-action";
import { akademikKunyeyiBirlestir, iletisimiDerle, kunyeyiDerle, type Kunye } from "@/lib/musteri-kunyesi";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { PORTAL_BUCKET } from "./portal-files-shared";
import { adimZatenHedefte, isDurumAdi, isStepStatus, STEP_STATUS_LABELS } from "@/lib/is-adimlari";
import { BEKLEYEN_TARAF_ADLARI, bekleyenTarafMi, type BekleyenTaraf } from "@/lib/bekleyen-taraf";
import { tasimaPlani } from "@/lib/operasyon-panosu";
import { tarihleriDagit } from "@/lib/tarih-dagitimi";
import { logActivity, type FieldChange } from "@/lib/activity-log";
import { assertYetki } from "@/lib/yetkiler";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { alanYanitlariniOku, type AlanYaniti, type HizmetAlani } from "@/lib/is-akisi";
import { calismaTuruBul } from "@/lib/is-adimlari";
import { ekSorumluFarki, sorumluDagilimi } from "@/lib/is-sorumlulari";
import { TEAM_BUCKET } from "./team-files-shared";

// Elle seçilebilen durumlar. "archived" burada yok: arşive yalnızca
// archiveWorkflow ile (ve yalnızca tamamlanan iş) gidilir, veritabanı
// (guard_operation_workflow_archive) da aynı kuralı uygular.
const statuses = new Set(["planned", "in_progress", "blocked", "completed", "cancelled"]);
const priorities = new Set(["low", "normal", "high", "urgent"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type OperationContext = Awaited<ReturnType<typeof getPanelContext>>;

async function operationContext() {
  const context = await getPanelContext();
  if (!context.modules.some((module) => module.code === "operations")) throw new Error("Operasyon modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "operations", context.hiddenModuleKeys);
  return context;
}

// Genel bakış, işler, arşiv, pano, takvim ve iş detayı tek düzen altında:
// "layout" ile hepsi birlikte tazelenir. Ana sayfa özetleri de işleri sayıyor.
function revalidateOperations() {
  revalidatePath("/panel/operations", "layout");
  revalidatePath("/panel");
}

// Yöneticiler her işte, diğerleri yalnızca sorumlusu ya da EK SORUMLUSU
// oldukları işte yetkili (termin ve arşiv işlemleri). RLS
// (members_update_assigned_operation_workflows) da aynı kuralı uygular.
// Ek sorumlu 22.10.2026'da geldi (20261022081123): eskiden ikinci
// operasyoncu işi göremiyordu bile.
async function isManagerOrAssignee({ supabase, membership, userId, izin }: OperationContext, assignedEmployeeId: string | null, workflowId: string) {
  if (izin("operations.is.yonet")) return true;
  /*
    Personel kaydı ve işin ek sorumluları AYNI turda (22.10.2026, hız
    çalışması): eskiden önce kayıt okunuyor, sonra o kimlikle ek sorumlu
    soruluyordu — her termin/durum/atama işleminde fazladan ~170 ms.
    Bir işin ek sorumlu listesi küçük (en çok 10), tamamı okunuyor.
  */
  const [{ data: me, error: meError }, { data: ekler, error: ekError }] = await Promise.all([
    supabase.from("hr_employees").select("id").eq("organization_id", membership.organization_id).eq("user_id", userId).eq("employment_status", "active").maybeSingle(),
    supabase.from("operation_workflow_assignees").select("employee_id").eq("workflow_id", workflowId),
  ]);
  /* Okunamayan yetki "yetki yok" değil, hata: sessizce reddetmek
     kullanıcıya yanlış sebep söylerdi. */
  if (meError) throw new Error("Personel kaydınız okunamadı: " + meError.message);
  if (!me?.id) return false;
  if (me.id === assignedEmployeeId) return true;
  if (ekError) throw new Error("Ek sorumlular okunamadı: " + ekError.message);
  return (ekler ?? []).some((satir) => satir.employee_id === me.id);
}

async function createWorkflow__impl(formData: FormData) {
  const { supabase, userId, membership, yetkiler } = await operationContext();
  const title = String(formData.get("title") ?? "").trim();
  const customerName = String(formData.get("customer_name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const status = String(formData.get("status") ?? "planned");
  const priority = String(formData.get("priority") ?? "normal");
  const startDate = String(formData.get("start_date") ?? "") || null;
  const dueDate = String(formData.get("due_date") ?? "") || null;
  const assignedEmployeeId = String(formData.get("assigned_employee_id") ?? "") || null;
  let templateSet = String(formData.get("step_template_set") ?? "").trim() || null;
  const hizmetTuru = String(formData.get("hizmet_turu") ?? "").trim() || null;
  if (title.length < 2 || title.length > 180) throw new Error("İş başlığı 2–180 karakter olmalı.");
  if (!statuses.has(status) || status === "completed" || status === "cancelled") throw new Error("Geçersiz başlangıç durumu.");
  if (!priorities.has(priority)) throw new Error("Geçersiz öncelik.");
  if (startDate && dueDate && dueDate < startDate) throw new Error("Termin başlangıç tarihinden önce olamaz.");
  assertYetki(yetkiler, "operations.is.yonet");
  if (assignedEmployeeId) {
    const { data: employee } = await supabase.from("hr_employees").select("id").eq("id", assignedEmployeeId).eq("organization_id", membership.organization_id).eq("employment_status", "active").maybeSingle();
    if (!employee) throw new Error("Atanacak aktif personel bulunamadı.");
  }
  /*
    Çalışma türü işin görev listesini belirliyor (add_standard_operation_steps).
    Bileşik yabancı anahtar zaten kurumun kendi türünü zorunlu tutuyor, ama
    hata mesajı "foreign key violation" olurdu; kullanıcı ne olduğunu
    anlamalı. Boş = kurumun öntanımlı türü.
  */
  /*
    HİZMETTEN İŞ (20261212235711): hizmet kurumun kataloğunda olmalı; akış
    seçilmediyse hizmetin varsayılan akışı kullanılır (yoksa öntanımlı).
    Görevler o akışın son YAYIMLANAN sürümünden kurulur
    (add_standard_operation_steps). Hizmetin özel alanları burada denetlenip
    işe anlık görüntü olarak yazılır: alan sonradan değişse de iş girildiği
    etiketle kalır.
  */
  let hizmetAlanlari: AlanYaniti[] = [];
  if (hizmetTuru) {
    const katalog = await kurumHizmetTurleri(supabase, membership.organization_id);
    if (katalog.hata) throw new Error("Hizmet kataloğu okunamadı: " + katalog.hata);
    if (!katalog.liste.includes(hizmetTuru)) throw new Error("Seçilen hizmet katalogda bulunamadı. Sayfayı yenileyip tekrar deneyin.");
    if (!templateSet) {
      const { data: turler, error: turHatasi } = await supabase.from("organization_step_template_sets").select("*").eq("organization_id", membership.organization_id).eq("is_active", true);
      if (turHatasi) throw new Error("İş akışları okunamadı: " + turHatasi.message);
      templateSet = calismaTuruBul((turler ?? []) as { code: string; hizmet_turleri?: string[] | null }[], hizmetTuru);
    }
    const { data: alanlar, error: alanHatasi } = await supabase.from("organization_hizmet_alanlari")
      .select("id,etiket,tur,secenekler,zorunlu,sira").eq("organization_id", membership.organization_id).eq("hizmet_adi", hizmetTuru);
    if (alanHatasi) throw new Error("Hizmetin özel alanları okunamadı: " + alanHatasi.message);
    const yanit = alanYanitlariniOku((alanlar ?? []) as HizmetAlani[], (id) => {
      const deger = formData.get(`alan_${id}`);
      return deger === null ? null : String(deger);
    });
    if ("hata" in yanit) throw new Error(yanit.hata);
    hizmetAlanlari = yanit.yanitlar;
  }
  if (templateSet) {
    const { data: tur } = await supabase.from("organization_step_template_sets").select("code")
      .eq("organization_id", membership.organization_id).eq("code", templateSet).maybeSingle();
    if (!tur) throw new Error("Seçilen çalışma türü bulunamadı.");
  }
  const { error } = await supabase.from("operation_workflows").insert({
    organization_id: membership.organization_id, title, customer_name: customerName || null, description: description || null, status, priority, start_date: startDate, due_date: dueDate, assigned_employee_id: assignedEmployeeId, step_template_set: templateSet, created_by: userId,
    // Yalnızca hizmet seçildiğinde: sütunlar 20261212235711'den önce yok, hizmetsiz iş eski şemada da açılsın.
    ...(hizmetTuru ? { hizmet_turu: hizmetTuru, hizmet_alanlari: hizmetAlanlari } : {}),
  });
  if (error) throw new Error("İş akışı oluşturulamadı: " + error.message);
  revalidateOperations();
}

async function assignWorkflow__impl(formData: FormData) {
  const { supabase, membership, yetkiler } = await operationContext();
  assertYetki(yetkiler, "operations.gorev.ata");
  const workflowId = String(formData.get("workflow_id") ?? "");
  const assignedEmployeeId = String(formData.get("assigned_employee_id") ?? "") || null;
  if (assignedEmployeeId) {
    const { data: employee } = await supabase.from("hr_employees").select("id").eq("id", assignedEmployeeId).eq("organization_id", membership.organization_id).eq("employment_status", "active").maybeSingle();
    if (!employee) throw new Error("Atanacak aktif personel bulunamadı.");
  }
  const { data, error } = await supabase.from("operation_workflows").update({ assigned_employee_id: assignedEmployeeId, updated_at: new Date().toISOString() }).eq("id", workflowId).eq("organization_id", membership.organization_id).select("id").maybeSingle();
  if (error) throw new Error("Operasyon sorumlusu güncellenemedi: " + error.message);
  if (!data) throw new Error("İş akışı bulunamadı.");
  revalidateOperations();
}

/*
  EK SORUMLULAR (20261022081123). Formdan gelen liste TAM liste: işaretli
  olmayan çıkarılır, yeni işaretlenen eklenir. Asıl sorumlu listede
  olamaz — aynı kişiyi iki kez saymak "iki kişi takip ediyor" izlenimi
  verirdi. Yalnızca eklenenlere bildirim gider (veritabanı tetikleyicisi),
  yerinde kalanlara yeniden gitmez.
*/
async function setWorkflowAssistants__impl(formData: FormData) {
  const { supabase, membership, yetkiler } = await operationContext();
  assertYetki(yetkiler, "operations.gorev.ata");
  const workflowId = String(formData.get("workflow_id") ?? "");
  if (!UUID.test(workflowId)) throw new Error("İş akışı bulunamadı.");
  const istenen = [...new Set(formData.getAll("ek_sorumlu").map(String).filter((id) => UUID.test(id)))].slice(0, 10);

  const { data: workflow, error: workflowError } = await supabase.from("operation_workflows").select("id,assigned_employee_id")
    .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (workflowError) throw new Error("İş akışı okunamadı: " + workflowError.message);
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  const hedef = istenen.filter((id) => id !== workflow.assigned_employee_id);

  if (hedef.length) {
    const { data: aktif, error: aktifError } = await supabase.from("hr_employees").select("id")
      .eq("organization_id", membership.organization_id).eq("employment_status", "active").in("id", hedef);
    if (aktifError) throw new Error("Personel okunamadı: " + aktifError.message);
    if ((aktif ?? []).length !== hedef.length) throw new Error("Seçilen kişilerden biri aktif personel değil.");
  }

  const { data: mevcut, error: mevcutError } = await supabase.from("operation_workflow_assignees").select("employee_id").eq("workflow_id", workflowId);
  if (mevcutError) throw new Error("Ek sorumlular okunamadı: " + mevcutError.message);
  const simdiki = new Set((mevcut ?? []).map((satir) => satir.employee_id as string));
  const cikacak = [...simdiki].filter((id) => !hedef.includes(id));
  const girecek = hedef.filter((id) => !simdiki.has(id));

  if (cikacak.length) {
    const { error } = await supabase.from("operation_workflow_assignees").delete().eq("workflow_id", workflowId).in("employee_id", cikacak);
    if (error) throw new Error("Ek sorumlu çıkarılamadı: " + error.message);
  }
  if (girecek.length) {
    const { error } = await supabase.from("operation_workflow_assignees").insert(
      girecek.map((id) => ({ workflow_id: workflowId, employee_id: id, organization_id: membership.organization_id })));
    if (error) throw new Error("Ek sorumlu eklenemedi: " + error.message);
  }
  revalidateOperations();
}

/*
  SORUMLULAR TEK İŞLEMDE (08.12.2026, İşler listesi "Sorumlu ata /
  değiştir"). Eskiden listedeki çekmece yalnızca asıl sorumluyu
  değiştiriyordu (assignWorkflow), ek sorumlular yalnızca iş detayındaki
  ayrı formdan (setWorkflowAssistants). Çekmece artık tek bir çoklu
  seçim gönderiyor (`sorumlu` alanı, tekrarlı); asıl/ek ayrımı saf
  işlevde (lib/is-sorumlulari): mevcut asıl seçiliyse asıl kalır, yoksa
  ilk seçilen asıl olur, boş seçim "Atanmamış".

  Yetki iki eski işlemle aynı: operations.gorev.ata. Asıl sorumlunun
  değişmesini veritabanı da yalnızca yöneticiye bırakıyor
  (arvo_guard_workflow_assignee). Asıl değişmiyorsa iş satırına hiç
  yazılmıyor — tetikleyici ve updated_at boşuna çalışmasın.
*/
async function setWorkflowAssignees__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership, yetkiler } = context;
  assertYetki(yetkiler, "operations.gorev.ata");
  const workflowId = String(formData.get("workflow_id") ?? "");
  if (!UUID.test(workflowId)) throw new Error("İş akışı bulunamadı.");
  const secili = formData.getAll("sorumlu").map(String).filter((id) => UUID.test(id));

  const [{ data: workflow, error: workflowError }, { data: mevcut, error: mevcutError }] = await Promise.all([
    supabase.from("operation_workflows").select("id,status,assigned_employee_id")
      .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("operation_workflow_assignees").select("employee_id").eq("workflow_id", workflowId),
  ]);
  if (workflowError) throw new Error("İş akışı okunamadı: " + workflowError.message);
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki işin sorumlusu değiştirilemez; önce arşivden çıkarın.");
  if (mevcutError) throw new Error("Ek sorumlular okunamadı: " + mevcutError.message);

  const eskiAsil = (workflow.assigned_employee_id as string | null) ?? null;
  const { asil, ekler } = sorumluDagilimi(secili, eskiAsil);
  const hepsi = [...(asil ? [asil] : []), ...ekler];
  if (hepsi.length) {
    const { data: aktif, error: aktifError } = await supabase.from("hr_employees").select("id,full_name")
      .eq("organization_id", membership.organization_id).eq("employment_status", "active").in("id", hepsi);
    if (aktifError) throw new Error("Personel okunamadı: " + aktifError.message);
    if ((aktif ?? []).length !== hepsi.length) throw new Error("Seçilen kişilerden biri aktif personel değil.");
  }

  if (asil !== eskiAsil) {
    const { data, error } = await supabase.from("operation_workflows").update({ assigned_employee_id: asil, updated_at: new Date().toISOString() })
      .eq("id", workflowId).eq("organization_id", membership.organization_id).select("id").maybeSingle();
    if (error) throw new Error("Operasyon sorumlusu güncellenemedi: " + error.message);
    if (!data) throw new Error("Operasyon sorumlusu güncellenemedi: bu iş için yetkiniz yok.");
  }
  /* Asıl sorumlu ek listesinde olamaz: yeni asıl eskiden ek idiyse oradan çıkar. */
  const { cikacak, girecek } = ekSorumluFarki((mevcut ?? []).map((satir) => satir.employee_id as string), ekler);
  if (cikacak.length) {
    const { error } = await supabase.from("operation_workflow_assignees").delete().eq("workflow_id", workflowId).in("employee_id", cikacak);
    if (error) throw new Error("Ek sorumlu çıkarılamadı: " + error.message);
  }
  if (girecek.length) {
    const { error } = await supabase.from("operation_workflow_assignees").insert(
      girecek.map((id) => ({ workflow_id: workflowId, employee_id: id, organization_id: membership.organization_id })));
    if (error) throw new Error("Ek sorumlu eklenemedi: " + error.message);
  }
  if (asil !== eskiAsil || cikacak.length || girecek.length) {
    const adlar = await kisiAdlariPersonel(supabase, membership.organization_id, [eskiAsil, asil, ...cikacak, ...girecek]);
    const ad = (id: string | null) => (id ? adlar.get(id) ?? "Pasif personel" : "Atanmamış");
    const degisiklikler: FieldChange[] = [];
    if (asil !== eskiAsil) degisiklikler.push({ field: "assigned_employee_id", label: "Operasyon sorumlusu", from: ad(eskiAsil), to: ad(asil) });
    if (cikacak.length || girecek.length) {
      degisiklikler.push({ field: "assistants", label: "Ek sorumlular", from: cikacak.length ? cikacak.map(ad).join(", ") + " çıkarıldı" : "—", to: girecek.length ? girecek.map(ad).join(", ") + " eklendi" : "—" });
    }
    await kayitDus(context, { workflowId, action: "assign", changes: degisiklikler });
  }
  revalidateOperations();
}

async function kisiAdlariPersonel(supabase: OperationContext["supabase"], organizationId: string, idler: (string | null)[]) {
  const temiz = [...new Set(idler.filter((id): id is string => Boolean(id)))];
  if (!temiz.length) return new Map<string, string>();
  const { data, error } = await supabase.from("hr_employees").select("id,full_name").eq("organization_id", organizationId).in("id", temiz);
  /* Geçmiş satırının adları okunamazsa işlem düşmez; kayıtta "Pasif personel" yazar. hata-tamam: yalnızca etiket */
  if (error) return new Map<string, string>();
  return new Map((data ?? []).map((satir) => [satir.id as string, satir.full_name as string]));
}

/*
  İŞİ DÜZENLE TEK KAYDETLE (08.12.2026, İşler listesi). Eskiden
  çekmecede iki ayrı form vardı: termin (setWorkflowDueDate) ve durum
  (setWorkflowStatus), her biri kendi düğmesiyle; başlık, açıklama,
  öncelik ve başlangıç tarihi listeden hiç değiştirilemiyordu.

  Yetki termin ve arşivle aynı: yönetici ya da işin asıl/ek sorumlusu
  (isManagerOrAssignee); RLS (members_update_assigned_operation_workflows)
  de aynı kuralı uyguluyor. Durum kuralları setWorkflowStatus'takiyle
  aynı (arşive bu yoldan gidilmez, arşivdeki iş değişmez). Müşteri adı
  yalnızca sözleşmesiz işte yazılabilir: sözleşmeli işte ad sözleşmenin
  müşterisinden geliyor. Yalnızca DEĞİŞEN alanlar yazılır ve geçmişe
  düşer.
*/
async function updateWorkflowDetails__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  if (!UUID.test(workflowId)) throw new Error("İş akışı bulunamadı.");
  const { data: workflow, error: okumaHatasi } = await supabase.from("operation_workflows")
    .select("id,title,description,customer_name,contract_id,status,priority,start_date,due_date,assigned_employee_id,waiting_party")
    .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (okumaHatasi) throw new Error("İş akışı okunamadı: " + okumaHatasi.message);
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki iş düzenlenemez; önce arşivden çıkarın.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id, workflow.id))) throw new Error("İşi yalnızca yöneticiler ve işin sorumlusu düzenleyebilir.");

  const gun = (ad: string) => {
    const deger = String(formData.get(ad) ?? "").trim();
    if (!deger) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deger)) throw new Error("Geçerli bir tarih seçin.");
    return deger;
  };
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const status = String(formData.get("status") ?? workflow.status);
  const priority = String(formData.get("priority") ?? workflow.priority);
  const startDate = gun("start_date");
  const dueDate = gun("due_date");
  if (title.length < 2 || title.length > 180) throw new Error("İş başlığı 2–180 karakter olmalı.");
  if (description && description.length > 4000) throw new Error("Açıklama en çok 4000 karakter olabilir.");
  if (status === "archived") throw new Error("İşi arşive göndermek için “Arşivle” düğmesini kullanın.");
  if (!statuses.has(status)) throw new Error("Geçersiz durum.");
  if (!priorities.has(priority)) throw new Error("Geçersiz öncelik.");
  if (startDate && dueDate && dueDate < startDate) throw new Error("Termin başlangıç tarihinden önce olamaz.");

  const guncel: Record<string, string | null> = {};
  const degisiklikler: FieldChange[] = [];
  const degistir = (alan: string, etiket: string, eski: string | null, yeni: string | null, metin: (v: string | null) => string = (v) => v ?? "—") => {
    if ((eski ?? null) === (yeni ?? null)) return;
    guncel[alan] = yeni;
    degisiklikler.push({ field: alan, label: etiket, from: metin(eski), to: metin(yeni) });
  };
  degistir("title", "İş başlığı", workflow.title, title);
  degistir("description", "Açıklama", workflow.description, description, (v) => (v ? (v.length > 80 ? `${v.slice(0, 80)}…` : v) : "—"));
  if (!workflow.contract_id && formData.has("customer_name")) {
    const musteri = String(formData.get("customer_name") ?? "").trim().slice(0, 180) || null;
    degistir("customer_name", "Müşteri", workflow.customer_name, musteri);
  }
  degistir("status", "İş durumu", workflow.status, status, (v) => isDurumAdi(String(v)));
  degistir("priority", "Öncelik", workflow.priority, priority, (v) => ONCELIK_ADLARI[String(v)] ?? String(v));
  degistir("start_date", "Başlangıç", workflow.start_date, startDate, gunMetni);
  degistir("due_date", "Termin", workflow.due_date, dueDate, gunMetni);
  /*
    Top kimde? (08.12.2026): iş detayındaki seçiciyle aynı değerler ve aynı
    kayıt etiketi (setWaitingParty). Yetki bu işlemin başındaki
    isManagerOrAssignee, yani setWaitingParty'ninkiyle aynı. Bekleme
    başlangıcını (waiting_since) tetikleyici yazıyor. Not alanı bu formda
    yok: "Bizde"ye dönünce not temizlenir (setWaitingParty de öyle yapıyor),
    öteki geçişlerde var olan not olduğu gibi kalır.
  */
  if (formData.has("waiting_party")) {
    const bekleyen = String(formData.get("waiting_party") ?? "");
    if (!bekleyenTarafMi(bekleyen)) throw new Error("Geçersiz bekleyen taraf.");
    degistir("waiting_party", "Bekleyen taraf", workflow.waiting_party, bekleyen, (v) => BEKLEYEN_TARAF_ADLARI[v as BekleyenTaraf] ?? String(v));
    if (guncel.waiting_party === "us") guncel.waiting_note = null;
  }
  if (!degisiklikler.length) return;

  const { data, error } = await supabase.from("operation_workflows").update({ ...guncel, updated_at: new Date().toISOString() })
    .eq("id", workflowId).eq("organization_id", membership.organization_id).neq("status", "archived").select("id");
  if (error) throw new Error("İş kaydedilemedi: " + error.message);
  if (!data?.length) throw new Error("İş kaydedilemedi: bu iş için yetkiniz yok.");
  await kayitDus(context, { workflowId, action: "update", changes: degisiklikler });
  revalidateOperations();
}

const ONCELIK_ADLARI: Record<string, string> = { low: "Düşük", normal: "Normal", high: "Yüksek", urgent: "Acil" };

// Sonradan eklenen adım (tez bittikten sonra istenen sunum dosyası gibi):
// listenin sonuna gider ve isteğe bağlı bir teslim tarihi alabilir.
async function addWorkflowStep__impl(formData: FormData) {
  const { supabase, membership } = await operationContext();
  const workflowId = String(formData.get("workflow_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const dueDate = stepDueDate(formData.get("due_date"));
  if (title.length < 2 || title.length > 180) throw new Error("Adım adı 2–180 karakter olmalı.");
  const { data: workflow } = await supabase.from("operation_workflows").select("id").eq("id", workflowId).eq("organization_id", membership.organization_id).single();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  const { count } = await supabase.from("operation_steps").select("id", { count: "exact", head: true }).eq("workflow_id", workflowId);
  const { error } = await supabase.from("operation_steps").insert({ organization_id: membership.organization_id, workflow_id: workflowId, title, sort_order: (count ?? 0) * 10 + 10, due_date: dueDate });
  if (error) throw new Error("Adım eklenemedi: " + error.message);
  revalidateOperations();
}

/** Form alanından gün anahtarı; boş bırakmak "tarihi yok" demektir. */
function stepDueDate(raw: FormDataEntryValue | null) {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Geçerli bir teslim tarihi seçin.");
  return value;
}

/*
  Adımın satırı ve bağlı olduğu iş. Adım kimliği istemciden geliyor; kurum
  her iki sorguda da süzülüyor.

  İki ayrı sorgu, gömülü ilişki (operation_steps → operation_workflows)
  DEĞİL: o yön bileşik yabancı anahtar üzerinden kurulu
  (workflow_id, organization_id) ve PostgREST'in ilişkiyi hangi adla
  çözeceğine güvenmek, hata verse bile ancak canlıda görülecek bir
  bağımlılık olurdu. İki sorgu bir eylem başına; maliyeti yok.
*/
async function stepRow(supabase: OperationContext["supabase"], organizationId: string, stepId: string) {
  const { data: step } = await supabase
    // title/due_date/status/assigned_employee_id: geçmişe "neyden neye"
    // yazabilmek için ÖNCEKİ değer gerekiyor (kayitDus).
    .from("operation_steps").select("id,workflow_id,title,due_date,status,assigned_employee_id")
    .eq("id", stepId).eq("organization_id", organizationId).maybeSingle();
  if (!step) throw new Error("İş adımı bulunamadı.");
  const { data: workflow } = await supabase
    .from("operation_workflows").select("id,status,assigned_employee_id")
    .eq("id", step.workflow_id).eq("organization_id", organizationId).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki işin adımları değiştirilemez; önce arşivden çıkarın.");
  /*
    TAKİPÇİ GÖREVE DOKUNMAZ (08.12.2026). Satış temsilcisi görevi artık
    GÖRÜYOR (20261208151500), bu yüzden "adım bulunamadı" onu durdurmuyor.
    Yazmayı RLS zaten reddediyor; bu kontrol, adım zaten istenen
    durumdayken toggleWorkflowStep'in "sessiz başarı" saymasını da
    kapatıyor ve takipçiye sebebi söylüyor.
  */
  if ((await isErisimKipi(supabase, step.workflow_id as string)) !== "tam") throw new Error("Bu işi yalnızca takip ediyorsunuz; görevleri işin sorumluları günceller.");
  return {
    stepId: step.id as string,
    workflowId: step.workflow_id as string,
    assignedEmployeeId: workflow.assigned_employee_id as string | null,
    title: step.title as string,
    dueDate: (step.due_date as string | null) ?? null,
    status: step.status as string,
    stepAssigneeId: (step.assigned_employee_id as string | null) ?? null,
  };
}

/*
  Operasyon olaylarını kayıt geçmişine yazar.

  Neden ayrı yardımcı: hiçbir operasyon işlemi kayıt düşmüyordu ve iş
  detayındaki "Kayıt geçmişi" panosu bu yüzden her zaman boştu. Operasyoncunun
  takip etmek istediği şey tam olarak burada birikiyor: bir aşamanın tarihi
  kaç kez ötelendi, durumu kim değiştirdi, sorumlusu ne zaman değişti.

  Değişiklikler ELLE kuruluyor, diffFields ile değil: FIELD_LABELS'ta
  assigned_employee_id "Satış temsilcisi" diye etiketli ve operasyonda o ad
  yanlış olur. Etiketi çağrı yerinde vermek iki modülü birbirine
  bağlamaktan iyi.

  Kayıt akışı düşürmez: logActivity hatayı kendi içinde yutuyor, yani
  geçmiş yazılamazsa kullanıcının işlemi yine tamamlanır.
*/
async function kayitDus(
  context: OperationContext,
  input: { workflowId: string; action: string; changes?: FieldChange[]; note?: string; stepId?: string; stepTitle?: string },
) {
  await logActivity(context.supabase, {
    organizationId: context.membership.organization_id,
    actorUserId: context.userId,
    action: input.action,
    entityType: "operation_workflow",
    entityId: input.workflowId,
    changes: input.changes,
    note: input.note,
    stepId: input.stepId,
    stepTitle: input.stepTitle,
  });
}

/** "boş" yerine okunur bir değer: geçmişte "— → 12 Ekim" anlaşılır. */
const gunMetni = (deger: string | null) => (deger ? deger : "tarih yok");

/*
  Adımın durumu. Uygulama artık is_completed DEĞİL status yazıyor: iki
  sütundan yazılabilir olanı odur, onay kutusunu veritabanı tetikleyicisi
  dolduruyor (arvo_operation_step_status_sync). İkisini birden yazmak, ara
  durumu ("kontrolde") sessizce kaybettiren bir yol açardı.
*/
/*
  PANODA KARTI BAŞKA BİR KOLONA SÜRÜKLEMEK.

  Kartın kolonu "tamamlanmayan ilk adım"dan türüyor, dolayısıyla taşıma tek
  bir adımı değil BİR DİZİ adımı değiştiriyor: hedeften öncekiler kapanır,
  hedef ve sonrası açılır (gerekçesi lib/operasyon-panosu.ts'te). Plan
  burada YENİDEN hesaplanıyor — istemcinin gönderdiği liste kullanılmıyor,
  yoksa doğrudan çağrılan bir istek istediği adımı kapatabilirdi.

  Tek kayıt düşüyor, adım başına değil: üç aşamayı kapatan bir sürükleme
  geçmişe üç satır yazsaydı, elle yapılan tek tek işaretlemelerle
  karışırdı. Hangi adımların değiştiği kaydın kendi içinde yazılı.
*/
async function moveWorkflowToStage__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, userId, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  const hedefHam = String(formData.get("stage") ?? "");
  if (!UUID.test(workflowId)) throw new Error("Geçersiz iş kimliği.");

  const { data: workflow } = await supabase
    .from("operation_workflows").select("id,status,assigned_employee_id,title")
    .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki işin aşamaları değiştirilemez; önce arşivden çıkarın.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id as string | null, workflow.id as string))) {
    throw new Error("İşi başka aşamaya taşımayı yalnızca yöneticiler ve işin sorumlusu yapabilir.");
  }

  const { data: adimlar, error: adimHatasi } = await supabase
    .from("operation_steps").select("id,title,phase_title,sort_order,due_date,is_completed,assigned_employee_id,status")
    .eq("workflow_id", workflowId).eq("organization_id", membership.organization_id);
  if (adimHatasi) throw new Error("İş adımları okunamadı: " + adimHatasi.message);

  // "__tamamlandi__" sentinel'i panodan geliyor; başlık olarak yorumlanamaz.
  const plan = tasimaPlani((adimlar ?? []) as Parameters<typeof tasimaPlani>[0], hedefHam === "__tamamlandi__" ? null : hedefHam);
  if (!plan) throw new Error("Bu işte böyle bir aşama yok; kart bu kolona taşınamıyor.");
  if (!plan.tamamlanacak.length && !plan.acilacak.length) return;

  const adlar = new Map(((adimlar ?? []) as { id: string; title: string }[]).map((a) => [a.id, a.title]));
  /*
    İki toplu güncelleme. Sırası önemli: önce açmak, sonra kapatmak, aradaki
    bir hatada işin "hepsi bitti" görünmesini engelliyor — yarım kalan taşıma
    işi olduğundan İLERİ değil GERİ bırakır, yani kimse bitmemiş bir işi
    tamamlanmış sanmaz.
  */
  for (const [idler, status] of [[plan.acilacak, "planned"], [plan.tamamlanacak, "done"]] as const) {
    if (!idler.length) continue;
    const { data, error } = await supabase
      .from("operation_steps")
      .update({ status, completed_by: status === "done" ? userId : null })
      .in("id", idler).eq("organization_id", membership.organization_id).select("id");
    if (error) throw new Error("Aşama güncellenemedi: " + error.message);
    // RLS engellediğinde güncelleme sessizce 0 satır döner
    if (data?.length !== idler.length) throw new Error("Aşama güncellenemedi: bu iş için yetkiniz yok.");
  }

  const isim = (idler: string[]) => idler.map((id) => adlar.get(id) ?? id).join(", ");
  await kayitDus(context, {
    workflowId,
    action: "stage_move",
    stepTitle: plan.hedefAdi ?? "Tamamlandı",
    note: plan.hedefAdi ? `Pano: “${plan.hedefAdi}” aşamasına taşındı` : "Pano: tamamlandı olarak işaretlendi",
    changes: [
      ...(plan.tamamlanacak.length
        ? [{ field: "completed", label: "Tamamlanan aşamalar", from: "", to: isim(plan.tamamlanacak) }]
        : []),
      ...(plan.acilacak.length
        ? [{ field: "reopened", label: "Yeniden açılan aşamalar", from: "", to: isim(plan.acilacak) }]
        : []),
    ],
  });
  revalidateOperations();
}

/*
  AŞAMA TARİHLERİNİ İŞİN TAKVİMİNE DAĞITMAK.

  Canlıda sekiz işin sekizinde de aşama tarihi boştu; elle girmek sekiz iş
  × sekiz aşama demek ve kimse yapmıyordu. Dağıtım kuralı ve neyin
  uydurulmadığı lib/tarih-dagitimi.ts'te — ELLE GİRİLMİŞ tarihler çapa
  olarak korunuyor, tamamlanmış aşamalara ileri tarih yazılmıyor, işin
  başlangıcı ya da termini yoksa o boşluk dağıtılmıyor.

  Plan burada yeniden hesaplanıyor; istemciden tarih listesi alınmıyor.
*/
async function distributeStepDates__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  if (!UUID.test(workflowId)) throw new Error("Geçersiz iş kimliği.");

  const { data: workflow } = await supabase
    .from("operation_workflows").select("id,status,assigned_employee_id,start_date,due_date")
    .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki işin tarihleri değiştirilemez; önce arşivden çıkarın.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id as string | null, workflow.id as string))) {
    throw new Error("Aşama tarihlerini yalnızca yöneticiler ve işin sorumlusu dağıtabilir.");
  }
  if (!workflow.due_date) throw new Error("Önce işin teslim tarihini girin: aşamalar onunla işin başlangıcı arasına dağıtılıyor.");

  const { data: adimlar, error: adimHatasi } = await supabase
    .from("operation_steps").select("id,sort_order,due_date,is_completed")
    .eq("workflow_id", workflowId).eq("organization_id", membership.organization_id);
  if (adimHatasi) throw new Error("İş adımları okunamadı: " + adimHatasi.message);

  const { atamalar } = tarihleriDagit((adimlar ?? []) as Parameters<typeof tarihleriDagit>[0], {
    baslangic: (workflow.start_date as string | null) ?? null,
    termin: workflow.due_date as string,
  });
  if (!atamalar.length) throw new Error("Dağıtılacak tarihsiz aşama yok.");

  /*
    Aynı tarihe düşen aşamalar tek ifadede güncelleniyor: sekiz aşama için
    sekiz istek yerine en çok birkaç istek. Sıra önemsiz, her grup bağımsız.
  */
  const gruplar = new Map<string, string[]>();
  for (const atama of atamalar) gruplar.set(atama.tarih, [...(gruplar.get(atama.tarih) ?? []), atama.id]);
  for (const [tarih, idler] of gruplar) {
    const { data, error } = await supabase
      .from("operation_steps").update({ due_date: tarih })
      .in("id", idler).eq("organization_id", membership.organization_id).select("id");
    if (error) throw new Error("Aşama tarihi kaydedilemedi: " + error.message);
    // RLS engellediğinde güncelleme sessizce 0 satır döner
    if (data?.length !== idler.length) throw new Error("Aşama tarihi kaydedilemedi: bu iş için yetkiniz yok.");
  }

  await kayitDus(context, {
    workflowId,
    action: "step_dates",
    note: `${atamalar.length} aşamanın tarihi işin takvimine dağıtıldı`,
    changes: [{
      field: "due_date",
      label: "Dağıtılan aralık",
      from: gunMetni((workflow.start_date as string | null) ?? null),
      to: gunMetni(workflow.due_date as string),
    }],
  });
  revalidateOperations();
}

async function setStepStatus__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const stepId = String(formData.get("step_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!isStepStatus(status)) throw new Error("Geçersiz adım durumu.");
  const step = await stepRow(supabase, membership.organization_id, stepId);
  const { data, error } = await supabase.from("operation_steps").update({ status }).eq("id", stepId).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Adım durumu güncellenemedi: " + error.message);
  // RLS engellediğinde güncelleme sessizce 0 satır döner
  if (!data?.length) throw new Error("Adım durumu güncellenemedi: bu iş için yetkiniz yok.");
  if (step.status !== status) {
    await kayitDus(context, {
      workflowId: step.workflowId,
      action: "step_status",
      stepId: step.stepId,
      stepTitle: step.title,
      changes: [{
        field: "status",
        label: "Aşama durumu",
        from: STEP_STATUS_LABELS[step.status as keyof typeof STEP_STATUS_LABELS] ?? step.status,
        to: STEP_STATUS_LABELS[status] ?? status,
      }],
    });
  }
  revalidateOperations();
}

// Adımın teslim tarihi. İşin terminiyle aynı kural: yöneticiler ve işin
// sorumlusu belirler (setWorkflowDueDate ile tutarlı).
async function setStepDueDate__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const stepId = String(formData.get("step_id") ?? "");
  const dueDate = stepDueDate(formData.get("due_date"));
  const step = await stepRow(supabase, membership.organization_id, stepId);
  if (!(await isManagerOrAssignee(context, step.assignedEmployeeId, step.workflowId))) throw new Error("Adım tarihini yalnızca yöneticiler ve işin sorumlusu belirleyebilir.");
  const { data, error } = await supabase.from("operation_steps").update({ due_date: dueDate }).eq("id", stepId).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Adım tarihi kaydedilemedi: " + error.message);
  if (!data?.length) throw new Error("Adım tarihi kaydedilemedi: bu iş için yetkiniz yok.");
  /*
    Ötelenen tarih operasyoncunun en çok izlediği şey: "bu bölüm üç kez
    ertelendi" sorusunun cevabı yalnızca burada birikiyor.
  */
  if (step.dueDate !== dueDate) {
    await kayitDus(context, {
      workflowId: step.workflowId,
      action: "step_due",
      stepId: step.stepId,
      stepTitle: step.title,
      changes: [{ field: "due_date", label: "Aşama teslim tarihi", from: gunMetni(step.dueDate), to: gunMetni(dueDate) }],
    });
  }
  revalidateOperations();
}

// Adımın sorumlusu: bir tezin literatür kısmıyla analiz kısmını farklı
// kişiler yapabiliyor; işin tek sorumlusu bunu anlatmaya yetmiyordu.
async function assignStep__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  assertYetki(context.yetkiler, "operations.gorev.ata");
  const stepId = String(formData.get("step_id") ?? "");
  const employeeId = String(formData.get("assigned_employee_id") ?? "") || null;
  const step = await stepRow(supabase, membership.organization_id, stepId);
  if (employeeId) {
    const { data: employee } = await supabase.from("hr_employees").select("id").eq("id", employeeId).eq("organization_id", membership.organization_id).eq("employment_status", "active").maybeSingle();
    if (!employee) throw new Error("Atanacak aktif personel bulunamadı.");
  }
  const { data, error } = await supabase.from("operation_steps").update({ assigned_employee_id: employeeId }).eq("id", stepId).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Adım sorumlusu güncellenemedi: " + error.message);
  if (!data?.length) throw new Error("Adım sorumlusu güncellenemedi: bu iş için yetkiniz yok.");
  if (step.stepAssigneeId !== employeeId) {
    // Kimlik değil AD yazılıyor: geçmişte uuid okunmuyor.
    const adi = async (id: string | null) => {
      if (!id) return "atanmadı";
      const { data: kisi } = await supabase.from("hr_employees").select("full_name").eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
      return (kisi?.full_name as string | undefined) ?? "bilinmeyen personel";
    };
    await kayitDus(context, {
      workflowId: step.workflowId,
      action: "step_assign",
      stepId: step.stepId,
      stepTitle: step.title,
      changes: [{ field: "assigned_employee_id", label: "Aşama sorumlusu", from: await adi(step.stepAssigneeId), to: await adi(employeeId) }],
    });
  }
  revalidateOperations();
}

async function toggleWorkflowStep__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, userId, membership } = context;
  const stepId = String(formData.get("step_id") ?? "");
  const completed = String(formData.get("is_completed") ?? "") === "true";
  const step = await stepRow(supabase, membership.organization_id, stepId);
  /*
    Onay kutusu da artık status yazıyor; is_completed ondan türüyor.
    "planned"a döndürmek yerine geri alma tetikleyiciye bırakılsaydı ara
    durum korunurdu ama kullanıcı kutuyu kapattığında listede hâlâ
    "Kontrolde" görünürdü — tek dokunuşla kapatmanın anlamı "başa dön".
    completed_by yine de gönderiliyor: tetikleyici boşsa auth.uid() yazar,
    burada zaten biliniyor.
  */
  /*
    Koşullu güncelleme (10.11.2026): yalnızca durum GERÇEKTEN değişecekse.
    Eskiden çift gönderimde ikinci istek de güncelliyor ve kayıt geçmişine
    ikinci "Aşama tamamlandı" satırını yazıyordu. Koşul veritabanında
    olduğu için aynı anda gelen iki istekten yalnızca biri satırı değiştirir.
  */
  const sorgu = supabase.from("operation_steps").update({ status: completed ? "done" : "planned", completed_by: completed ? userId : null })
    .eq("id", stepId).eq("organization_id", membership.organization_id);
  const { data, error } = await (completed ? sorgu.neq("status", "done") : sorgu.eq("status", "done")).select("id");
  if (error) throw new Error("İş adımı güncellenemedi: " + error.message);
  /* Sıfır satır iki şey olabilir: adım zaten istenen durumda (çift gönderim,
     başka sekme) ya da RLS engelledi. İlki sessiz başarı, ikincisi hata. */
  if (!data?.length) {
    const { data: simdi, error: okumaHatasi } = await supabase.from("operation_steps").select("status")
      .eq("id", stepId).eq("organization_id", membership.organization_id).maybeSingle();
    if (okumaHatasi) throw new Error("İş adımı güncellenemedi: " + okumaHatasi.message);
    if (adimZatenHedefte((simdi as { status?: string } | null)?.status, completed)) {
      revalidateOperations();
      return;
    }
    throw new Error("İş adımı güncellenemedi: bu iş için yetkiniz yok.");
  }
  await kayitDus(context, {
    workflowId: step.workflowId,
    action: completed ? "step_done" : "step_undone",
    stepId: step.stepId,
    stepTitle: step.title,
    note: completed ? "Aşama tamamlandı" : "Aşama yeniden açıldı",
  });
  revalidateOperations();
}

/*
  "Top kimde". İşin durumundan (status) ayrı: 'blocked' işin ilerlemediğini
  söyler, bekleyen taraf ilerlemeyi KİMİN sürdüreceğini. Devam eden bir iş
  de müşteriden yanıt bekliyor olabilir.

  Yetki işin durumuyla aynı: yönetici ya da işin sorumlusu. Bekleyen tarafı
  değiştirmek gecikmenin kime yazıldığını değiştiriyor — herkese açık
  olsaydı bir işin gecikmesi tek tıkla müşterinin üstüne atılabilirdi.
*/
async function setWaitingParty__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  const taraf = String(formData.get("waiting_party") ?? "");
  const not = String(formData.get("waiting_note") ?? "").trim().slice(0, 200);
  if (!bekleyenTarafMi(taraf)) throw new Error("Geçersiz bekleyen taraf.");

  const { data: workflow } = await supabase
    .from("operation_workflows").select("id,status,assigned_employee_id,waiting_party")
    .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki iş güncellenemez; önce arşivden çıkarın.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id as string | null, workflow.id as string))) {
    throw new Error("Bekleyen tarafı yönetici ya da işin sorumlusu değiştirebilir.");
  }

  const { data, error } = await supabase
    .from("operation_workflows")
    // Not yalnızca beklenen taraf bizim dışımızdayken anlamlı; tetikleyici
    // 'us' durumunda zaten temizliyor.
    .update({ waiting_party: taraf, waiting_note: taraf === "us" ? null : not || null, updated_at: new Date().toISOString() })
    .eq("id", workflowId).eq("organization_id", membership.organization_id).neq("status", "archived")
    .select("id");
  if (error) throw new Error("Bekleyen taraf güncellenemedi: " + error.message);
  if (!data?.length) throw new Error("Bekleyen taraf güncellenemedi: bu iş için yetkiniz yok.");

  if (workflow.waiting_party !== taraf) {
    await kayitDus(context, {
      workflowId,
      action: "waiting_party",
      changes: [{
        field: "waiting_party",
        label: "Bekleyen taraf",
        from: BEKLEYEN_TARAF_ADLARI[workflow.waiting_party as BekleyenTaraf] ?? String(workflow.waiting_party),
        to: BEKLEYEN_TARAF_ADLARI[taraf],
      }],
      note: taraf === "us" ? undefined : not || undefined,
    });
  }
  revalidateOperations();
}

/*
  İşe özel revizyon süresi. Boş bırakılırsa kurumun varsayılanı geçerli;
  pencereyi veritabanı türetiyor (teslim anı + gün), burada yalnızca gün
  sayısı yazılıyor. Elle tarih yazdırsaydık teslim ertelendiğinde o tarih
  sessizce yanlış kalırdı.
*/
async function setRevisionDays__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  const ham = String(formData.get("revision_days") ?? "").trim();
  const gun = ham === "" ? null : Number(ham);
  if (gun !== null && (!Number.isInteger(gun) || gun < 1 || gun > 3650)) {
    throw new Error("Revizyon süresi 1 ile 3650 gün arasında olmalı; boş bırakırsanız kurum varsayılanı geçerli olur.");
  }
  const { data: workflow } = await supabase
    .from("operation_workflows").select("id,status,assigned_employee_id,revision_days")
    .eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id as string | null, workflow.id as string))) {
    throw new Error("Revizyon süresini yönetici ya da işin sorumlusu değiştirebilir.");
  }
  const { data, error } = await supabase
    .from("operation_workflows")
    .update({ revision_days: gun, updated_at: new Date().toISOString() })
    .eq("id", workflowId).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Revizyon süresi güncellenemedi: " + error.message);
  if (!data?.length) throw new Error("Revizyon süresi güncellenemedi: bu iş için yetkiniz yok.");
  if (workflow.revision_days !== gun) {
    await kayitDus(context, {
      workflowId,
      action: "revision_days",
      changes: [{
        field: "revision_days",
        label: "Revizyon süresi",
        from: workflow.revision_days ? `${workflow.revision_days} gün` : "Kurum varsayılanı",
        to: gun ? `${gun} gün` : "Kurum varsayılanı",
      }],
    });
  }
  revalidateOperations();
}

async function setWorkflowStatus__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (status === "archived") throw new Error("İşi arşive göndermek için “Arşivle” düğmesini kullanın.");
  if (!statuses.has(status)) throw new Error("Geçersiz durum.");
  const { data: workflow } = await supabase.from("operation_workflows").select("id,status").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (workflow.status === "archived") throw new Error("Arşivdeki işin durumu değiştirilemez; önce arşivden çıkarın.");
  const { data, error } = await supabase.from("operation_workflows").update({ status, updated_at: new Date().toISOString() }).eq("id", workflowId).eq("organization_id", membership.organization_id).neq("status", "archived").select("id");
  if (error) throw new Error("İş durumu güncellenemedi: " + error.message);
  if (!data?.length) throw new Error("İş durumu güncellenemedi: bu iş için yetkiniz yok.");
  if (workflow.status !== status) {
    await kayitDus(context, {
      workflowId,
      action: "status",
      changes: [{ field: "status", label: "İş durumu", from: isDurumAdi(String(workflow.status)), to: isDurumAdi(status) }],
    });
  }
  revalidateOperations();
}

// Arşiv: yalnızca tamamlanan iş arşive gider ve aktif işler tablosundan
// çıkar. Arşivlenen iş hâlâ "tamamlanmış" sayılır (prim, müşteri takibi).
// Yöneticiler ve işin sorumlusu yapabilir. updated_at'e dokunulmaz: müşteri
// takip ekranındaki "son güncelleme" arşivleme yüzünden değişmesin.
async function archiveWorkflow__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, userId, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "").slice(0, 80);
  if (!workflowId) throw new Error("İş seçilmedi.");
  const { data: workflow } = await supabase.from("operation_workflows").select("id,status,assigned_employee_id").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id, workflow.id))) throw new Error("İşi yalnızca yöneticiler ve işin sorumlusu arşivleyebilir.");
  if (workflow.status === "archived") throw new Error("Bu iş zaten arşivde.");
  if (workflow.status !== "completed") throw new Error("Yalnızca tamamlanan işler arşivlenebilir.");
  const { data, error } = await supabase.from("operation_workflows")
    .update({ status: "archived", archived_at: new Date().toISOString(), archived_by: userId })
    .eq("id", workflowId).eq("organization_id", membership.organization_id).eq("status", "completed")
    .select("id");
  if (error) throw new Error("İş arşivlenemedi: " + error.message);
  if (!data?.length) throw new Error("İş arşivlenemedi: iş artık tamamlandı durumunda değil ya da yetkiniz yok.");
  revalidateOperations();
}

async function unarchiveWorkflow__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "").slice(0, 80);
  if (!workflowId) throw new Error("İş seçilmedi.");
  const { data: workflow } = await supabase.from("operation_workflows").select("id,status,assigned_employee_id").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id, workflow.id))) throw new Error("İşi yalnızca yöneticiler ve işin sorumlusu arşivden çıkarabilir.");
  if (workflow.status !== "archived") throw new Error("Bu iş arşivde değil.");
  const { data, error } = await supabase.from("operation_workflows")
    .update({ status: "completed", archived_at: null, archived_by: null })
    .eq("id", workflowId).eq("organization_id", membership.organization_id).eq("status", "archived")
    .select("id");
  if (error) throw new Error("İş arşivden çıkarılamadı: " + error.message);
  if (!data?.length) throw new Error("İş arşivden çıkarılamadı: iş artık arşivde değil ya da yetkiniz yok.");
  revalidateOperations();
}

// Termin (teslim tarihi): termini girilmemiş işlere tarih girilebilsin diye.
// Yöneticiler ve işin atanmış sorumlusu belirleyebilir; veritabanı
// (members_update_assigned_operation_workflows) da aynı kuralı uygular.
async function setWorkflowDueDate__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  const dueDate = String(formData.get("due_date") ?? "").trim() || null;
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error("Geçerli bir termin tarihi seçin.");
  const { data: workflow } = await supabase.from("operation_workflows").select("id,start_date,assigned_employee_id,due_date").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  if (!(await isManagerOrAssignee(context, workflow.assigned_employee_id, workflow.id))) throw new Error("Termini yalnızca yöneticiler ve işin sorumlusu belirleyebilir.");
  const eskiTermin = (workflow as { due_date: string | null }).due_date;
  if (dueDate && workflow.start_date && dueDate < workflow.start_date) throw new Error("Termin başlangıç tarihinden önce olamaz.");
  const { data, error } = await supabase.from("operation_workflows").update({ due_date: dueDate, updated_at: new Date().toISOString() }).eq("id", workflowId).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Termin kaydedilemedi: " + error.message);
  // RLS engellediğinde güncelleme sessizce 0 satır döner
  if (!data?.length) throw new Error("Termin kaydedilemedi: bu iş için yetkiniz yok.");
  /*
    Kayıt geçmişine eski → yeni (08.12.2026). Eskiden işin termini
    değişince hiçbir iz kalmıyordu: görev terminleri (step_due) kayıt
    düşüyor, işin kendi termini düşmüyordu; geçmiş çekmecesinde "termini
    kim, neden kaydırdı" sorusunun cevabı yoktu.
  */
  if (eskiTermin !== dueDate) {
    const gun = (d: string | null) => (d ? istanbulDateTime(`${d}T12:00:00+03:00`, { day: "numeric", month: "long", year: "numeric" }) : "tarih yok");
    await kayitDus(context, { workflowId, action: "update", changes: [{ field: "due_date", label: "Termin", from: gun(eskiTermin), to: gun(dueDate) }] });
  }
  revalidateOperations();
}

// İş detayı açılınca müşterinin okunmamış mesajları okundu sayılır; işler
// listesindeki kırmızı belirteç söner. Sayfayı yeniden çizdirmemek için
// revalidate edilmez (liste ve genel bakış her açılışta taze okunur).
export async function markCustomerMessagesRead(workflowId: string) {
  const { supabase, membership } = await operationContext();
  const id = String(workflowId).slice(0, 80);
  // workflowId istemciden geliyor ve customer_file_messages'ın RLS'i işe değil
  // kuruma göre yazıyor: doğrulama olmadan herhangi bir üye, sorumlusu olmadığı
  // bir işin okunmamış belirtecini söndürebiliyordu.
  const { data: workflow, error: workflowError } = await supabase
    .from("operation_workflows").select("id")
    .eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (workflowError) throw new Error("İş akışı okunamadı: " + workflowError.message);
  if (!workflow) return;
  /*
    TAKİPÇİ İŞARETLEMEZ (08.12.2026). Satış temsilcisi kendi işini salt
    okunur görüyor (20261208151500); "işi görebiliyor" artık "işi
    yürütüyor" demek değil. Eskiden bu kontrol işin okunabilmesiydi:
    temsilci işi açınca müşterinin okunmamış mesajları operasyon ekibi
    görmeden okundu sayılacaktı.
  */
  if ((await isErisimKipi(supabase, id)) !== "tam") return;

  const { error } = await supabase
    .from("customer_file_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("workflow_id", id)
    .eq("organization_id", membership.organization_id)
    .eq("sender_type", "customer")
    .is("read_at", null);
  if (error) throw new Error("Mesajlar okundu olarak işaretlenemedi: " + error.message);
}

export async function addWorkflowComment(formData: FormData) {
  const { supabase, userId, membership } = await operationContext();
  const workflowId = String(formData.get("workflow_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 1 || body.length > 2000) throw new Error("Yorum 1–2000 karakter olmalı.");
  const { data: workflow } = await supabase.from("operation_workflows").select("id").eq("id", workflowId).eq("organization_id", membership.organization_id).single();
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  const { error } = await supabase.from("operation_workflow_comments").insert({ organization_id: membership.organization_id, workflow_id: workflowId, body, created_by: userId });
  if (error) throw new Error("Yorum eklenemedi: " + error.message);
  revalidatePath(`/panel/operations/${workflowId}`);
}

async function replyCustomerFileMessage__impl(formData: FormData) {
  const { supabase, userId, membership } = await operationContext();
  const workflowId = String(formData.get("workflow_id") ?? "");
  // Aşağıda .or() filtresinin içine gömülüyor; biçim doğrulanmazsa form
  // verisi PostgREST filtre söz dizimine karışır. portal-files-actions.ts
  // aynı kontrolü yapıyor.
  if (!UUID.test(workflowId)) throw new Error("İş seçilmedi.");
  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 2 || body.length > 2000) throw new Error("Yanıt 2–2000 karakter olmalı.");
  const [{ data: workflow }, { data: employee }] = await Promise.all([
    supabase.from("operation_workflows").select("id,contract_id").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("hr_employees").select("full_name").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle(),
  ]);
  if (!workflow) throw new Error("İş akışı bulunamadı.");
  /* Müşteriye yanıt işi yürütenin (customer_file_messages'ın RLS'i kurum düzeyinde); takipçi yalnızca okur (08.12.2026). */
  if ((await isErisimKipi(supabase, workflowId)) !== "tam") throw new Error("Bu işi yalnızca takip ediyorsunuz; müşteriye yanıtı işin sorumluları verir.");
  // Sözleşme–iş bağlantısı iki yönde de kurulabiliyor: sözleşmenin
  // workflow_id'si ya da işin contract_id'si. Burada yalnızca işin
  // contract_id'sine bakılıyordu, oysa sayfa formu sözleşmenin workflow_id'si
  // üzerinden gösteriyor (page.tsx:91). İki yön ayrıştığında ya form
  // görünmüyor ya da her gönderim hata veriyordu. portal-files-actions.ts
  // ikisini zaten birlikte arıyor; aynı kural buraya da uygulanıyor.
  const { data: contract, error: contractError } = await supabase.from("ops_contracts").select("id")
    .eq("organization_id", membership.organization_id)
    .or(workflow.contract_id ? `workflow_id.eq.${workflowId},id.eq.${workflow.contract_id}` : `workflow_id.eq.${workflowId}`)
    .limit(1).maybeSingle();
  if (contractError) throw new Error("Sözleşme okunamadı: " + contractError.message);
  if (!contract) throw new Error("Bu işe bağlı müşteri sözleşmesi bulunamadı.");

  const { error } = await supabase.from("customer_file_messages").insert({
    organization_id: membership.organization_id,
    contract_id: contract.id,
    workflow_id: workflowId,
    sender_type: "staff",
    sender_user_id: userId,
    sender_name: employee?.full_name || "Operasyon Ekibi",
    body,
  });
  if (error) throw new Error("Müşteriye yanıt gönderilemedi: " + error.message);
  const { error: readError } = await supabase.from("customer_file_messages").update({ read_at: new Date().toISOString() }).eq("workflow_id", workflowId).eq("organization_id", membership.organization_id).eq("sender_type", "customer").is("read_at", null);
  // Yanıt gitti; okundu işareti konamadıysa akışı kesmeye değmez ama sessiz
  // kalmamalı, yoksa belirteç neden sönmüyor anlaşılmaz.
  if (readError) console.error("[operations] müşteri mesajları okundu işaretlenemedi", readError);
  // Genel bakıştaki "Müşteriden gelen mesajlar" kartı da tazelensin
  revalidateOperations();
}

/*
  MÜŞTERİ MESAJINI DÜZENLEME / SİLME (07.12.2026).

  Kural veritabanında: edit_/delete_customer_file_message yalnızca mesajı
  GÖNDEREN personele ve ilk gönderimden sonraki 5 dakika içinde izin
  veriyor; süre veritabanının saatiyle ölçülüyor ve düzenleme süreyi
  sıfırlamıyor (20261207095555). Buradaki kontrol yalnızca biçim ve modül
  erişimi; ekrandaki ⋯ menüsünün süresi bir kolaylık, karar değil —
  menü açık kalmış bir sekmeden gelen geç istek de burada reddedilir.
  Eskiden panelde mesaj silme yoktu (AGENTS.md "Müşteri yazışması olan
  sözleşme silinmez" notu buna dayanıyor): silinen mesajın satırı kalıyor,
  yalnızca gövdesi boşalıyor, yani yazışma kaydı yine sözleşmeyi koruyor.
*/
function musteriMesajiKimligi(formData: FormData) {
  const id = String(formData.get("message_id") ?? "");
  if (!UUID.test(id)) throw new Error("Mesaj seçilmedi.");
  return id;
}

async function editCustomerFileMessage__impl(formData: FormData) {
  const { supabase } = await operationContext();
  const id = musteriMesajiKimligi(formData);
  const body = String(formData.get("body") ?? "").trim();
  if (body.length < 2 || body.length > 2000) throw new Error("Mesaj 2–2000 karakter olmalı.");
  const { error } = await supabase.rpc("edit_customer_file_message", { p_message_id: id, p_body: body });
  if (error) throw new Error(error.message || "Mesaj düzenlenemedi.");
  revalidateOperations();
}

async function deleteCustomerFileMessage__impl(formData: FormData) {
  const { supabase } = await operationContext();
  const id = musteriMesajiKimligi(formData);
  const { error } = await supabase.rpc("delete_customer_file_message", { p_message_id: id });
  if (error) throw new Error(error.message || "Mesaj silinemedi.");
  revalidateOperations();
}

// Yanlışlıkla oluşturulmuş bir iş akışını kalıcı olarak siler. Sadece
// yönetici yetkisiyle kullanılabilir; adımlar ve yorumlar birlikte
// silinir, bağlı bir sözleşme varsa o sözleşmenin iş akışı bağlantısı
// (workflow_id) kopartılır ki sözleşme kaydı bozulmasın.
async function deleteWorkflow__impl(formData: FormData) {
  const { supabase, membership, userId, yetkiler } = await operationContext();
  assertYetki(yetkiler, "operations.is.sil");
  const workflowId = String(formData.get("workflow_id") ?? "");
  if (!workflowId) throw new Error("İş akışı seçilmedi.");

  const { data: workflow } = await supabase.from("operation_workflows").select("id").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle();
  if (!workflow) throw new Error("İş akışı bulunamadı.");

  // Silme yetkisi, HİÇBİR ŞEYE DOKUNMADAN ÖNCE doğrulanır.
  //
  // Paneldeki rol get_my_workspaces RPC'sinden geliyor; tablodaki RLS silme
  // politikası ise AKTİF bir organization_memberships satırında owner/admin
  // arıyor. İkisi ayrıştığında (üyelik pasifleşmiş, rol oturum ortasında
  // değişmiş) asıl silme 0 satır dönüyordu — ama adımlar, yorumlar ve
  // sözleşme bağlantısı o noktada çoktan yok edilmiş oluyordu. Kullanıcı
  // hatayı görüyor, işin görev listesi ve yazışma geçmişi geri gelmiyordu.
  const { data: canDelete, error: permissionError } = await supabase
    .from("organization_memberships").select("role")
    .eq("organization_id", membership.organization_id)
    .eq("user_id", userId)
    .eq("is_active", true)
    .in("role", ["owner", "admin"])
    .maybeSingle();
  if (permissionError) throw new Error("Silme yetkisi doğrulanamadı: " + permissionError.message);
  if (!canDelete) throw new Error("İş akışı silinemedi: silme yetkiniz yok.");

  // Prim tahakkuk etmişse silme veritabanında zaten reddediliyor
  // (hr_operation_commissions.workflow_id "on delete restrict"). Burada
  // önceden bakılmazsa ret, adımlar ve yorumlar silindikten SONRA geliyor.
  const { data: commission, error: commissionError } = await supabase
    .from("hr_operation_commissions").select("id")
    .eq("organization_id", membership.organization_id)
    .eq("workflow_id", workflowId)
    .maybeSingle();
  if (commissionError) throw new Error("Prim kaydı denetlenemedi: " + commissionError.message);
  if (commission) throw new Error("Bu işe prim tahakkuk ettiği için silinemez. Önce prim kaydını kaldırın.");

  // Dosya yolları ana kayıt silinmeden önce okunur: operation_customer_files
  // satırları "on delete cascade" ile gidiyor ve kaskat çalıştıktan sonra
  // depodaki nesnelerin yolunu gösteren hiçbir kayıt kalmıyordu. Nesneler
  // özel kovada sonsuza kadar duruyordu — ne denetlenebiliyor ne
  // temizlenebiliyordu. Silme başarısız olursa depoya dokunulmaz.
  // Evrak teslimi arayüzü 07.12.2026'da kalktı ama eski kayıtlar ve
  // dosyalar duruyor: iş silinirken onlar da bu yolla temizlenmeli.
  const { data: portalFiles, error: portalFilesError } = await supabase
    .from("operation_customer_files").select("storage_path")
    .eq("organization_id", membership.organization_id)
    .eq("workflow_id", workflowId);
  if (portalFilesError) throw new Error("Müşteri dosyaları okunamadı: " + portalFilesError.message);
  /* Ekip içi dosyalar (20261013065421) da kaskatla gidiyor; yolları aynı
     sebeple önceden okunur. Tablo henüz yoksa (migration öncesi) silinecek
     ekip dosyası da yoktur — yalnızca o durumda hata yok sayılır. */
  const { data: ekipDosyalari, error: ekipDosyaHatasi } = await supabase
    .from("operation_team_files").select("storage_path")
    .eq("organization_id", membership.organization_id)
    .eq("workflow_id", workflowId);
  const ekipTablosuYok = Boolean(ekipDosyaHatasi && ["42P01", "PGRST205"].includes(ekipDosyaHatasi.code ?? ""));
  if (ekipDosyaHatasi && !ekipTablosuYok) throw new Error("Ekip dosyaları okunamadı: " + ekipDosyaHatasi.message);

  const { error: unlinkError } = await supabase.from("crm_contracts").update({ workflow_id: null }).eq("workflow_id", workflowId).eq("organization_id", membership.organization_id);
  if (unlinkError) throw new Error("Sözleşme bağlantısı kopartılamadı: " + unlinkError.message);
  const { error: commentError } = await supabase.from("operation_workflow_comments").delete().eq("workflow_id", workflowId).eq("organization_id", membership.organization_id);
  if (commentError) throw new Error("İş akışı yorumları silinemedi: " + commentError.message);
  const { error: stepError } = await supabase.from("operation_steps").delete().eq("workflow_id", workflowId).eq("organization_id", membership.organization_id);
  if (stepError) throw new Error("İş akışı adımları silinemedi: " + stepError.message);

  const { data: deleted, error } = await supabase.from("operation_workflows").delete().eq("id", workflowId).eq("organization_id", membership.organization_id).select("id");
  // hr_operation_commissions.workflow_id "on delete restrict": prim tahakkuk
  // etmiş bir iş silinemez ve bu doğru davranıştır.
  if (error) throw new Error("İş akışı silinemedi: " + error.message);
  if (!deleted?.length) throw new Error("İş akışı silinemedi: kayıt bulunamadı veya silme yetkiniz yok.");

  // Kayıtlar gitti; depodaki nesneler de gitsin. Bu noktada iş silinmiş
  // durumda, temizlik başarısız olursa akışı kesmeye değmez ama sessiz
  // kalmamalı: yolu gösteren kayıt artık yok, elle bulunması gerekir.
  const orphanPaths = (portalFiles ?? []).map((file) => file.storage_path).filter(Boolean);
  if (orphanPaths.length) {
    const { error: storageError } = await supabase.storage.from(PORTAL_BUCKET).remove(orphanPaths);
    if (storageError) console.error("[operations] iş silindi ama müşteri dosyaları depodan kaldırılamadı", { workflowId, paths: orphanPaths, message: storageError.message });
  }
  const ekipYollari = (ekipDosyalari ?? []).map((file) => file.storage_path).filter(Boolean);
  if (ekipYollari.length) {
    const { error: ekipDepoHatasi } = await supabase.storage.from(TEAM_BUCKET).remove(ekipYollari);
    if (ekipDepoHatasi) console.error("[operations] iş silindi ama ekip dosyaları depodan kaldırılamadı", { workflowId, paths: ekipYollari, message: ekipDepoHatasi.message });
  }

  revalidateOperations();
  revalidatePath("/panel/crm/contracts");
  // Detay sayfasında kalırsak silinen kayıt yeniden okunur ve 404 döner.
  redirect("/panel/operations/isler");
}

/*
  MÜŞTERİ KÜNYESİNİ GÜNCELLE.

  Yazma crm_opportunities'e DOĞRUDAN yapılmıyor: o tabloya UPDATE
  politikası açmak operasyona estimated_value'yu da yazılabilir yapardı
  (RLS satır bazlı, sütun gizleyemiyor). Tek amaçlı veritabanı fonksiyonu
  yalnızca künye anahtarlarını birleştiriyor ve yetkiyi kendisi
  doğruluyor — bu işlem onun önündeki kapı, tek güvenlik katmanı değil.
*/
async function updateCustomerProfile__impl(formData: FormData) {
  const { supabase } = await operationContext();
  const opportunityId = String(formData.get("opportunity_id") ?? "").slice(0, 80);
  const workflowId = String(formData.get("workflow_id") ?? "").slice(0, 80);
  if (!opportunityId) throw new Error("Fırsat bulunamadı: künye bu kayda bağlı.");

  const kunye = kunyeyiDerle((anahtar) => formData.get(anahtar) as string | null);
  /* Künye ve iletişim TEK çağrıda: iki ayrı çağrı yarısı yazılıp yarısı
     yazılmamış bir kayıt bırakabilirdi. */
  const iletisim = iletisimiDerle((anahtar) => formData.get(anahtar) as string | null);

  const { error } = await supabase.rpc("arvo_ops_musteri_kunyesi_yaz", {
    p_opportunity: opportunityId,
    p_kunye: kunye,
    p_iletisim: iletisim,
  });
  if (error) throw new Error("Künye kaydedilemedi: " + error.message);

  revalidateOperations();
  if (workflowId) revalidatePath(`/panel/operations/${workflowId}`);
}

/*
  YALNIZCA AKADEMİK KÜNYE (08.12.2026, iş detayının "İş bilgileri"
  çekmecesi): üniversite, fakülte, bölüm. Yazma işlevi künyenin tamamını
  ve iletişimi birlikte yazdığı için öteki alanlar kaydetme ANINDA güncel
  kayıttan okunuyor (lib/musteri-kunyesi akademikKunyeyiBirlestir).
  Erişim kuralı updateCustomerProfile ile aynı: modül kapısı
  (operationContext) ve yazma işlevinin fırsat erişimi denetimi
  (arvo_can_access_opportunity); okuma da RLS'li görünümden. Dönen
  { tamam } çekmecenin düzenleme kipini kapatıyor; hata hâlinde
  runPanelAction undefined döner, form açık kalır.
*/
async function updateKunyeAkademik__impl(formData: FormData) {
  const { supabase, membership } = await operationContext();
  const organizationId = membership.organization_id;
  const opportunityId = String(formData.get("opportunity_id") ?? "").slice(0, 80);
  const workflowId = String(formData.get("workflow_id") ?? "").slice(0, 80);
  if (!opportunityId) throw new Error("Fırsat bulunamadı: künye bu kayda bağlı.");

  const { data: mevcut, error: okumaHatasi } = await supabase
    .from("ops_opportunities")
    .select("customer_name,contact_email,contact_phone,kunye")
    .eq("id", opportunityId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (okumaHatasi) throw new Error("Künye okunamadı: " + okumaHatasi.message);
  if (!mevcut) throw new Error("Bu kaydı düzenleme yetkiniz yok.");

  const kunye = akademikKunyeyiBirlestir((mevcut.kunye ?? null) as Kunye | null, (anahtar) => formData.get(anahtar) as string | null);
  const iletisim = iletisimiDerle((anahtar) => (mevcut as Record<string, string | null>)[anahtar] ?? null);

  const { error } = await supabase.rpc("arvo_ops_musteri_kunyesi_yaz", {
    p_opportunity: opportunityId,
    p_kunye: kunye,
    p_iletisim: iletisim,
  });
  if (error) throw new Error("Künye kaydedilemedi: " + error.message);

  revalidateOperations();
  if (workflowId) revalidatePath(`/panel/operations/${workflowId}`);
  return { tamam: true as const };
}

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function updateKunyeAkademik(...args: Parameters<typeof updateKunyeAkademik__impl>) {
  return runPanelAction(() => updateKunyeAkademik__impl(...args), "Künye güncellendi");
}
export async function updateCustomerProfile(...args: Parameters<typeof updateCustomerProfile__impl>) {
  return runPanelAction(() => updateCustomerProfile__impl(...args), "Künye güncellendi");
}
export async function createWorkflow(...args: Parameters<typeof createWorkflow__impl>) {
  return runPanelAction(() => createWorkflow__impl(...args), "İş oluşturuldu");
}
export async function assignWorkflow(...args: Parameters<typeof assignWorkflow__impl>) {
  return runPanelAction(() => assignWorkflow__impl(...args), "Sorumlu atandı");
}

export async function setWorkflowAssistants(...args: Parameters<typeof setWorkflowAssistants__impl>) {
  return runPanelAction(() => setWorkflowAssistants__impl(...args), "Ek sorumlular güncellendi");
}
export async function setWorkflowAssignees(...args: Parameters<typeof setWorkflowAssignees__impl>) {
  return runPanelAction(() => setWorkflowAssignees__impl(...args), "Sorumlular kaydedildi");
}
export async function updateWorkflowDetails(...args: Parameters<typeof updateWorkflowDetails__impl>) {
  return runPanelAction(() => updateWorkflowDetails__impl(...args), "İş kaydedildi");
}
export async function addWorkflowStep(...args: Parameters<typeof addWorkflowStep__impl>) {
  return runPanelAction(() => addWorkflowStep__impl(...args), "Görev eklendi");
}
export async function toggleWorkflowStep(...args: Parameters<typeof toggleWorkflowStep__impl>) {
  return runPanelAction(() => toggleWorkflowStep__impl(...args));
}
export async function setRevisionDays(...args: Parameters<typeof setRevisionDays__impl>) {
  return runPanelAction(() => setRevisionDays__impl(...args), "Revizyon süresi güncellendi");
}
export async function setWaitingParty(...args: Parameters<typeof setWaitingParty__impl>) {
  return runPanelAction(() => setWaitingParty__impl(...args), "Bekleyen taraf güncellendi");
}
export async function setWorkflowStatus(...args: Parameters<typeof setWorkflowStatus__impl>) {
  return runPanelAction(() => setWorkflowStatus__impl(...args));
}
export async function archiveWorkflow(...args: Parameters<typeof archiveWorkflow__impl>) {
  return runPanelAction(() => archiveWorkflow__impl(...args), "İş arşivlendi");
}
export async function unarchiveWorkflow(...args: Parameters<typeof unarchiveWorkflow__impl>) {
  return runPanelAction(() => unarchiveWorkflow__impl(...args), "İş arşivden çıkarıldı");
}
export async function replyCustomerFileMessage(...args: Parameters<typeof replyCustomerFileMessage__impl>) {
  return runPanelAction(() => replyCustomerFileMessage__impl(...args), "Yanıt müşteriye gönderildi");
}
export async function editCustomerFileMessage(...args: Parameters<typeof editCustomerFileMessage__impl>) {
  return runPanelAction(() => editCustomerFileMessage__impl(...args), "Mesaj düzenlendi");
}
export async function deleteCustomerFileMessage(...args: Parameters<typeof deleteCustomerFileMessage__impl>) {
  return runPanelAction(() => deleteCustomerFileMessage__impl(...args), "Mesaj silindi");
}
export async function setWorkflowDueDate(...args: Parameters<typeof setWorkflowDueDate__impl>) {
  return runPanelAction(() => setWorkflowDueDate__impl(...args), "Termin kaydedildi");
}
export async function distributeStepDates(...args: Parameters<typeof distributeStepDates__impl>) {
  return runPanelAction(() => distributeStepDates__impl(...args), "Aşama tarihleri dağıtıldı");
}
export async function moveWorkflowToStage(...args: Parameters<typeof moveWorkflowToStage__impl>) {
  return runPanelAction(() => moveWorkflowToStage__impl(...args), "İş yeni aşamaya taşındı");
}
export async function setStepStatus(...args: Parameters<typeof setStepStatus__impl>) {
  return runPanelAction(() => setStepStatus__impl(...args));
}
export async function setStepDueDate(...args: Parameters<typeof setStepDueDate__impl>) {
  return runPanelAction(() => setStepDueDate__impl(...args), "Adım tarihi kaydedildi");
}
export async function assignStep(...args: Parameters<typeof assignStep__impl>) {
  return runPanelAction(() => assignStep__impl(...args), "Adım sorumlusu atandı");
}
export async function deleteWorkflow(...args: Parameters<typeof deleteWorkflow__impl>) {
  return runPanelAction(() => deleteWorkflow__impl(...args));
}

/*
  İŞİN ÇALIŞMA TÜRÜNÜ DEĞİŞTİRME (20261013110047). İş yanlış türle
  açıldıysa (makale işine tez listesi) işi görebilen herkes — sorumlu
  personel dahil — düzeltebilsin. Kurallar veritabanı işlevinde: yetki
  (arvo_can_access_workflow), tamamlanmış görevler korunur, boş liste
  ve arşivdeki iş reddedilir.
*/
async function changeWorkType__impl(formData: FormData) {
  const context = await operationContext();
  const { supabase, membership } = context;
  const workflowId = String(formData.get("workflow_id") ?? "");
  const setCode = String(formData.get("step_template_set") ?? "").trim();
  if (!workflowId || !setCode) throw new Error("Çalışma türü seçilmedi.");
  const [{ data: is }, { data: tur }] = await Promise.all([
    supabase.from("operation_workflows").select("id,step_template_set").eq("id", workflowId).eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("organization_step_template_sets").select("code,name").eq("organization_id", membership.organization_id).eq("code", setCode).maybeSingle(),
  ]);
  if (!is) throw new Error("İş bulunamadı ya da bu iş için yetkiniz yok.");
  if (!tur) throw new Error("Seçilen çalışma türü bulunamadı.");
  if (is.step_template_set === setCode) throw new Error(`İş zaten “${tur.name}” türünde.`);

  const { data, error } = await supabase.rpc("arvo_is_turunu_degistir", { p_workflow: workflowId, p_set: setCode });
  if (error) throw new Error(error.message);
  const sonuc = (data ?? {}) as { eklenen?: number; silinen?: number; korunan?: number };
  await kayitDus(context, {
    workflowId,
    action: "work_type",
    note: `“${tur.name}” türüne çevrildi: ${sonuc.eklenen ?? 0} görev eklendi, ${sonuc.silinen ?? 0} tamamlanmamış görev kaldırıldı${sonuc.korunan ? `, ${sonuc.korunan} tamamlanmış görev korundu` : ""}.`,
  });
  revalidateOperations();
}

export async function changeWorkType(...args: Parameters<typeof changeWorkType__impl>) {
  return runPanelAction(() => changeWorkType__impl(...args), "Çalışma türü değiştirildi");
}
