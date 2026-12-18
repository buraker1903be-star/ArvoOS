import { PanelDrawer } from "../../components/panel-drawer";
import { isErisimKipi } from "@/lib/is-takibi";
import { getPanelContext } from "@/lib/panel-context";
import { kimlikMi } from "@/lib/kimlik";
import { formatPersonName } from "@/lib/format-name";
import { formatSubject } from "@/lib/table-format";
import { kisiAdlari } from "@/lib/kisi-adlari";
import { todayIstanbul } from "../ops-shared";
import { InternalComments } from "../../crm/internal-comments";
import { KanalGoruldu } from "../../crm/kayit-detay/kanal-dugmesi";
import { MarkCustomerMessagesRead } from "../[id]/mark-messages-read";
import { MusteriSohbeti } from "../[id]/musteri-sohbet";
import { GorevCekmecesiIcerik, gorevSatirlariKur, type GorevAdimi } from "../[id]/gorev-cekmecesi";
import { SimgeGoz, SimgeKilit } from "../../components/konsol-simgeler";
import { IS_PENCERE_OLAYI, type IsPenceresi } from "./is-pencereleri";
import "../[id]/detail.css";
import "../../crm/kayit-detay/kayit-detay.css";

/*
  İŞ DETAYI ÇEKMECELERİ İŞLER LİSTESİNDE (08.12.2026).

  Satır menüsündeki "Aşamayı güncelle", "Müşteri görüşmeleri" ve "Kurum içi
  yorumlar" iş detayına gitmeden, detaydaki AYNI çekmeceyi listenin
  üstünde açıyor: masaüstünde sağdan, telefonda tam ekran (PanelDrawer
  yerlesim="sag"). İçerik detaydaki bileşenlerin kendisi — görev listesi
  ve görev işlemleri (gorev-cekmecesi.tsx), müşteri sohbeti (gönderme,
  düzenleme, silme kuralları musteri-sohbet.tsx'te), kurum içi yorumlar
  (InternalComments) — yani yetki, okundu ve yazma kuralları tek yerde.

  Hangi işin hangi çekmecesi adreste: ?is=<kimlik>&pencere=gorevler|
  mesajlar|yorumlar (detaydaki ?pencere=mesajlar kalıbı). Böylece çekmece
  sunucuda o işin verisiyle çiziliyor; yanlış satırın verisini taşıyan bir
  istemci durumu yok. Çekmece kapanınca değişkenler adresten düşüyor
  (cekmece-yonlendirici.tsx); süzgeç, arama ve yüklenmiş satırlar
  yerinde kalıyor, çünkü listenin anahtarı yalnızca süzgeç değişkenlerine
  bakıyor.

  Okundu: mesaj çekmecesi açılınca müşterinin okunmamış mesajları
  veritabanında okundu sayılıyor (MarkCustomerMessagesRead, detaydakiyle
  aynı) ve tarayıcıdaki görüldü kaydı yazılıyor (KanalGoruldu); satırın
  kırmızısı sayfa yenilenmeden söner. Yorumlarda okunma kaydı yok, detayda
  olduğu gibi görüldü anı tarayıcıda.

  Yetki: iş RLS ile okunuyor (göremediği işin çekmecesi açılmaz); görev
  işlemlerinin bayrakları detaydakiyle aynı hesap.
*/

type CustomerMessage = { id: string; sender_type: "customer" | "staff"; sender_user_id: string | null; sender_name: string; body: string; created_at: string; read_at: string | null; edited_at: string | null; deleted_at: string | null };

/* Sohbetin ⋯ menüsü ilk çizimde sunucunun saatiyle hesaplanıyor (detaydaki sunucuAni ile aynı gerekçe). */
function sunucuAni() {
  return Date.now();
}

export async function IsCekmecesi({ isId, pencere }: { isId: string; pencere: IsPenceresi }) {
  if (!kimlikMi(isId)) return null;
  const { supabase, membership, userId, izin } = await getPanelContext();
  const organizationId = membership.organization_id;
  const [{ data: workflowData, error: workflowError }, { data: contract, error: contractError }] = await Promise.all([
    supabase.from("operation_workflows")
      .select("id,title,customer_name,status,start_date,due_date,assigned_employee_id,operation_steps(id,title,is_completed,sort_order,completed_at,completed_by,due_date,status,assigned_employee_id,phase_title,sorumlu_rol,zorunlu)")
      .eq("id", isId).eq("organization_id", organizationId).maybeSingle(),
    supabase.from("ops_contracts").select("id,opportunity_id").eq("workflow_id", isId).eq("organization_id", organizationId).maybeSingle(),
  ]);
  if (workflowError) throw new Error("İş akışı okunamadı: " + workflowError.message);
  if (contractError) throw new Error("Sözleşme okunamadı: " + contractError.message);
  /* Görünmeyen ya da silinmiş iş: çekmece hiç açılmaz (sızan bir şey yok). */
  if (!workflowData) return null;
  /* Satış temsilcisinin takip görünümü (08.12.2026): çekmeceler salt okunur; iş detayıyla aynı kural (lib/is-takibi). */
  const takip = (await isErisimKipi(supabase, isId)) !== "tam";
  const workflow = workflowData as { id: string; title: string; customer_name: string | null; status: string; start_date: string | null; due_date: string | null; assigned_employee_id: string | null; operation_steps: GorevAdimi[] | null };
  const isArchived = workflow.status === "archived";
  const baslikEki = <span className="opd-cip5">{formatSubject(workflow.title)}</span>;
  const ortak = { triggerLabel: "", tetikleyicisiz: true, yerlesim: "sag" as const, acmaOlayi: IS_PENCERE_OLAYI, baslangicAcik: true, basaridaAcikKal: true, kompakt: true };

  if (pencere === "gorevler") {
    const steps = [...(workflow.operation_steps ?? [])].sort((a, b) => a.sort_order - b.sort_order);
    const [{ data: employeeData, error: employeeError }, { data: ekler, error: ekError }, { data: me, error: meError }, adlar] = await Promise.all([
      supabase.from("hr_employees").select("id,full_name").eq("organization_id", organizationId).eq("employment_status", "active").order("full_name"),
      supabase.from("operation_workflow_assignees").select("employee_id").eq("workflow_id", isId),
      supabase.from("hr_employees").select("id").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
      kisiAdlari(supabase, organizationId, steps.map((step) => (step.is_completed ? step.completed_by : null))),
    ]);
    if (employeeError) throw new Error("Personeller okunamadı: " + employeeError.message);
    if (ekError) throw new Error("Ek sorumlular okunamadı: " + ekError.message);
    if (meError) throw new Error("Personel kaydınız okunamadı: " + meError.message);
    const employees = (employeeData ?? []) as { id: string; full_name: string }[];
    const benim = (me as { id?: string } | null)?.id ?? null;
    const ekIdler = ((ekler ?? []) as { employee_id: string }[]).map((s) => s.employee_id);
    /* İş detayıyla aynı hesap (canAssign / canEditDue). */
    const canAssign = izin("operations.gorev.ata") && !takip;
    const canEditDue = !takip && (canAssign || Boolean(benim && (benim === workflow.assigned_employee_id || ekIdler.includes(benim))));
    const satirlar = gorevSatirlariKur(steps, { calisanAdlari: new Map(employees.map((e) => [e.id, e.full_name])), kisiAdlari: adlar, bugun: todayIstanbul() });
    return (
      <PanelDrawer key={`${isId}:gorevler`} {...ortak} title="Görevler" baslikEki={baslikEki}>
        <GorevCekmecesiIcerik
          workflow={workflow}
          steps={steps}
          satirlar={satirlar}
          calisanlar={employees.map((e) => ({ id: e.id, ad: formatPersonName(e.full_name) }))}
          terminDuzenler={canEditDue && !isArchived}
          atayabilir={canAssign && !isArchived}
          saltOkunur={takip}
        />
      </PanelDrawer>
    );
  }

  const opportunityId = (contract as { opportunity_id?: string | null } | null)?.opportunity_id ?? null;

  if (pencere === "mesajlar") {
    const [{ data: mesajData, error: mesajError }, { data: opportunity, error: oppError }] = await Promise.all([
      supabase.from("customer_file_messages").select("id,sender_type,sender_user_id,sender_name,body,created_at,read_at,edited_at,deleted_at")
        .eq("workflow_id", isId).eq("organization_id", organizationId).order("created_at", { ascending: true }),
      opportunityId
        ? supabase.from("ops_opportunities").select("customer_name").eq("id", opportunityId).eq("organization_id", organizationId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (mesajError) throw new Error("Müşteri mesajları okunamadı: " + mesajError.message);
    if (oppError) throw new Error("Talep okunamadı: " + oppError.message);
    const messages = (mesajData ?? []) as CustomerMessage[];
    const customerName = formatPersonName((opportunity as { customer_name?: string } | null)?.customer_name || workflow.customer_name) || "Kurum içi iş";
    const okunmamis = messages.filter((m) => m.sender_type === "customer" && !m.read_at);
    return (
      <PanelDrawer
        key={`${isId}:mesajlar`}
        {...ortak}
        icerikAcikkenCiz
        title={customerName === "Kurum içi iş" ? "Müşteri görüşmeleri" : customerName}
        baslikEki={<span className="opd-cip5"><SimgeGoz boyut={13} />Müşteri görür</span>}
      >
        <div className="opd-cekmece-sohbet">
          {!takip ? <MarkCustomerMessagesRead workflowId={isId} unread={okunmamis.length} /> : null}
          <KanalGoruldu anahtar={`kanal:${isId}:mesaj`} olaylar={okunmamis.map((m) => m.created_at)} />
          <MusteriSohbeti workflowId={isId} messages={messages} customerName={customerName} canReply={Boolean(contract) && !takip} yanitKapaliNedeni={takip ? "Bu işi takip ediyorsunuz; müşteriye yanıtı işin operasyon sorumluları verir." : undefined} bugun={todayIstanbul()} currentUserId={userId} simdi={sunucuAni()} />
        </div>
      </PanelDrawer>
    );
  }

  /* Yorumlar talebin kaydında: talebe bağlı olmayan işte yorum yeri yok (detaydaki kartın kuralı). */
  if (!opportunityId) return null;
  const { data: yorumlar, error: yorumError } = await supabase.from("crm_internal_comments").select("created_at,created_by")
    .eq("organization_id", organizationId).eq("opportunity_id", opportunityId);
  if (yorumError) throw new Error("Kurum içi yorumlar okunamadı: " + yorumError.message);
  const baskalari = ((yorumlar ?? []) as { created_at: string; created_by: string }[]).filter((y) => y.created_by !== userId).map((y) => y.created_at);
  return (
    <PanelDrawer
      key={`${isId}:yorumlar`}
      {...ortak}
      icerikAcikkenCiz
      title="Kurum içi yorumlar"
      baslikEki={<span className="opd-cip5" data-ton="kurum"><SimgeKilit boyut={13} />Yalnızca ekip görür</span>}
    >
      <div className="opd-cekmece-yorum">
        <KanalGoruldu anahtar={`kanal:${isId}:yorum`} olaylar={baskalari} />
        <InternalComments opportunityId={opportunityId} contextType="operation" contextId={isId} gorunum="cekmece" />
      </div>
    </PanelDrawer>
  );
}
