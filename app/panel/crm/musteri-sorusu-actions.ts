"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { kimlikMi } from "@/lib/kimlik";
import { isErisimKipi } from "@/lib/is-takibi";
import { soruFormunuOku, type SoruSablonu, soruTuruMu } from "@/lib/musteri-sorulari";

/*
  MÜŞTERİYE SORU GÖNDER (13.12.2026, 20261213191828).

  Yetki üç yerde: çekmece yalnızca yetkiliye çiziliyor (sözleşme ve iş
  detayı), burada aynı kural, veritabanında üçüncü kez
  (musteri_sorusu_gonder). Kural: iş açılmadan önce talebin satış
  temsilcisi ya da crm.sozlesme.yonet; iş açıldıktan sonra işi YÜRÜTEN
  (isErisimKipi "tam" — takip eden satışçı yalnızca okur). Satış dönemindeki
  soru sözleşme detayından, devirden sonraki takip sorusu iş detayından
  (formda workflow_id) gelir.

  Çift tıklama: düğme işlem sürerken kilitli (GonderDugmesi) ve veritabanı
  aynı metinle bekleyen soruyu ikinci kez eklemiyor.
*/
async function musteriSorusuGonder__impl(formData: FormData): Promise<void> {
  const context = await getPanelContext();
  const { supabase, membership, userId, izin } = context;
  const sozlesmeId = String(formData.get("contract_id") ?? "");
  if (!kimlikMi(sozlesmeId)) throw new Error("Sözleşme bulunamadı.");
  const isHam = String(formData.get("workflow_id") ?? "");
  const isId = kimlikMi(isHam) ? isHam : null;

  if (isId) {
    /* İş detayından: operasyon personeli sözleşme satırını RLS'te göremeyebilir;
       iş üzerinden doğrulanır (iş varsa sözleşme imzalıdır). */
    if (!context.modules.some((m) => m.code === "operations")) throw new Error("Operasyon modülüne erişiminiz yok.");
    assertModuleKeyAccess(membership.role, "operations", context.hiddenModuleKeys);
    const { data: is, error: isHatasi } = await supabase.from("operation_workflows").select("id,contract_id").eq("id", isId).eq("organization_id", membership.organization_id).maybeSingle();
    if (isHatasi) throw new Error("İş okunamadı: " + isHatasi.message);
    if (!is || (is as { contract_id: string | null }).contract_id !== sozlesmeId) throw new Error("İş bulunamadı.");
    if ((await isErisimKipi(supabase, isId)) !== "tam") throw new Error("Bu işi takip ediyorsunuz; müşteriye soruyu işin operasyon sorumluları gönderir.");
  } else {
    if (!context.modules.some((m) => m.code === "crm")) throw new Error("CRM modülüne erişiminiz yok.");
    assertModuleKeyAccess(membership.role, "crm", context.hiddenModuleKeys);
    const [{ data: sozlesme, error: sozlesmeHatasi }, { data: ben, error: benHatasi }] = await Promise.all([
      supabase.from("crm_contracts").select("id,status,workflow_id,crm_opportunities!inner(assigned_employee_id)").eq("id", sozlesmeId).eq("organization_id", membership.organization_id).maybeSingle(),
      supabase.from("hr_employees").select("id").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle(),
    ]);
    if (sozlesmeHatasi) throw new Error("Sözleşme okunamadı: " + sozlesmeHatasi.message);
    if (benHatasi) throw new Error("Personel kaydınız okunamadı: " + benHatasi.message);
    if (!sozlesme) throw new Error("Sözleşme bulunamadı.");
    const s = sozlesme as { status: string; workflow_id: string | null; crm_opportunities: { assigned_employee_id: string | null } | { assigned_employee_id: string | null }[] };
    const firsat = Array.isArray(s.crm_opportunities) ? s.crm_opportunities[0] : s.crm_opportunities;
    const benimId = (ben as { id: string } | null)?.id ?? null;
    if (!["signed", "completed"].includes(s.status)) throw new Error("Müşteriye soru yalnızca imzalı sözleşmeden gönderilir.");
    if (s.workflow_id) throw new Error("Sözleşmenin işi açıldı; takip sorusunu işin operasyon sorumlusu iş detayından gönderir.");
    if (!izin("crm.sozlesme.yonet") && !(benimId && firsat?.assigned_employee_id === benimId)) throw new Error("Bu sözleşmeden müşteriye soru gönderme yetkiniz yok.");
  }

  const secilenler = formData.getAll("sablon").map(String).filter(kimlikMi);
  let sablonlar: SoruSablonu[] = [];
  if (secilenler.length) {
    const { data, error } = await supabase.from("musteri_soru_sablonlari").select("id,hizmet_adi,soru,tur,secenekler,sira,aktif").eq("organization_id", membership.organization_id).in("id", secilenler);
    if (error) throw new Error("Soru şablonları okunamadı: " + error.message);
    sablonlar = ((data ?? []) as SoruSablonu[]).filter((x) => soruTuruMu(x.tur));
  }
  const { sorular, sorunlar } = soruFormunuOku(sablonlar, secilenler, (ad) => {
    const deger = formData.get(ad);
    return typeof deger === "string" ? deger : null;
  });
  if (sorunlar.length) throw new Error(sorunlar.join(" "));

  const { data: eklenen, error } = await supabase.rpc("musteri_sorusu_gonder", { p_contract: sozlesmeId, p_sorular: sorular });
  if (error) throw new Error(error.message);

  revalidatePath(`/panel/crm/contracts/${sozlesmeId}`);
  if (isId) revalidatePath(`/panel/operations/${isId}`);
  const n = Number(eklenen) || 0;
  /* Başarı metni sayıya göre; runPanelAction'a sabit metin verilmiyor. */
  await flashSuccess(n ? `${n} soru müşterinin takip ekranına gönderildi` : "Bu sorular zaten müşterinin yanıtını bekliyor");
}

export async function musteriSorusuGonder(formData: FormData) {
  return runPanelAction(() => musteriSorusuGonder__impl(formData));
}
