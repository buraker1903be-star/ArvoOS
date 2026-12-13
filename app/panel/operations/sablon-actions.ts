"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { runPanelAction } from "@/lib/panel-action";
import { SABLON_EN_COK, SET_EN_COK, VARSAYILAN_ADIMLAR, kodTuret, sablonSorunu, setAdiSorunu } from "@/lib/is-adimlari";
import { assertYetki } from "@/lib/yetkiler";
import { HEDEF_SURE_EN_COK, sorumluRolMu, surelerdenGunler } from "@/lib/is-akisi";
import { akisSurumuAnligi, denetimliCalistir } from "@/lib/ayar-denetimi-sunucu";

/*
  Kurumun iş adımı şablonu.

  Bugüne kadar adım listesi bir SQL fonksiyonunun gövdesinde sabit
  yazılıydı; AkademikMerkez'in akademik adımları ("İç Kontrol Yapılıyor",
  "Evrak Teslimine Hazır") başka bir kiracıya da miras kalıyordu. Artık
  kurum kendi listesini tanımlıyor ve yeni açılan işler onu kullanıyor
  (add_standard_operation_steps).

  Şablon yalnızca YENİ işi etkiler; açık işlerin adımlarına dokunulmaz.
  Aksi hâlde yarısı bitmiş bir tezin adımları altından değişirdi.

  Liste ÇALIŞMA TÜRÜNE göre ayrı (organization_step_template_sets): tez,
  makale ve ödev aynı yirmi maddeyle yürümüyor. Her işlem bir set üstünde
  çalışıyor; set kodu formdan geliyor ve kurumun kendi setlerinden biri
  olmak zorunda — başka kurumun setine yazmayı RLS zaten durdurur, ama
  kurum içinde de uydurma bir kod yeni bir set açardı (tetikleyici eksik
  seti üretiyor).
*/


async function sablonContext() {
  const context = await getPanelContext();
  if (!context.modules.some((module) => module.code === "operations")) throw new Error("Operasyon modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "operations", context.hiddenModuleKeys);
  assertYetki(context.yetkiler, "operations.sablon.yonet");
  return context;
}

const tazele = () => {
  revalidatePath("/panel/operations", "layout");
  revalidatePath("/panel/settings");
};

/** Formdaki set kodunun kuruma ait gerçek bir tür olduğunu doğrular. */
async function setCoz(
  supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"],
  organizationId: string,
  formData: FormData,
) {
  const kod = String(formData.get("set_code") ?? "").trim();
  if (!kod) throw new Error("Çalışma türü seçilmedi.");
  const { data, error } = await supabase
    .from("organization_step_template_sets")
    .select("code,name,is_default")
    .eq("organization_id", organizationId)
    .eq("code", kod)
    .maybeSingle();
  if (error) throw new Error("Çalışma türü okunamadı: " + error.message);
  if (!data) throw new Error("Çalışma türü bulunamadı. Sayfayı yenileyip tekrar deneyin.");
  return data as { code: string; name: string; is_default: boolean };
}

/** Formdaki satırları (ad + gün) tek seferde kaydeder: eksikler silinir. */
async function saveStepTemplate__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);

  const basliklar = formData.getAll("title").map((value) => String(value).trim());
  const sureler = formData.getAll("hedef_sure_gun").map((value) => String(value).trim());
  const kodlar = formData.getAll("code").map((value) => String(value).trim());
  const asamalar = formData.getAll("phase_title").map((value) => String(value).trim());
  const roller = formData.getAll("sorumlu_rol").map((value) => String(value).trim());
  const zorunlular = formData.getAll("zorunlu").map((value) => String(value) === "1");

  const kullanilan = new Set<string>();
  const ham = basliklar
    .map((title, index) => ({ title, sure: sureler[index] ?? "", kod: kodlar[index] ?? "", asama: asamalar[index] ?? "", rol: roller[index] ?? "", zorunlu: zorunlular[index] ?? false }))
    // Boş satır silme demektir: kullanıcı adı temizleyip kaydedince adım gider.
    .filter((satir) => satir.title.length > 0);
  /*
    Hedef süre (20261212235711): görevin kendi süresi; termin günü
    (day_offset) sürelerin toplamından türetilir, işin görev tarihleri hâlâ
    ondan geliyor. Eskiden satıra doğrudan "başlangıçtan kaç gün sonra"
    yazılıyordu.
  */
  const sureSayilari = ham.map((satir, index) => {
    if (satir.sure === "") return null;
    const sure = Number(satir.sure);
    if (!Number.isInteger(sure) || sure < 0 || sure > HEDEF_SURE_EN_COK) throw new Error(`${index + 1}. görevin hedef süresi 0–${HEDEF_SURE_EN_COK} gün olmalı.`);
    return sure;
  });
  const gunler = surelerdenGunler(sureSayilari);
  const satirlar = ham.map((satir, index) => {
      /*
        Kod satırın KİMLİĞİ (birincil anahtarın parçası). Var olan satırda
        korunuyor; yeni satırda başlıktan türetiliyor. Başlık değişince kod
        değişseydi her düzenleme sil-ekle olurdu ve satırın geçmişi kopardı.
      */
      const kod = satir.kod || kodTuret(satir.title, kullanilan);
      kullanilan.add(kod);
      if (satir.rol && !sorumluRolMu(satir.rol)) throw new Error(`${index + 1}. görevin sorumlu rolü geçersiz.`);
      return {
        code: kod,
        set_code: set.code,
        title: satir.title,
        sort_order: (index + 1) * 10,
        day_offset: gunler[index],
        hedef_sure_gun: sureSayilari[index],
        sorumlu_rol: satir.rol || null,
        zorunlu: satir.zorunlu,
        is_active: true,
        phase_title: satir.asama || null,
      };
    });

  if (satirlar.length > SABLON_EN_COK) throw new Error(`Şablona en fazla ${SABLON_EN_COK} adım eklenebilir.`);
  const sorun = sablonSorunu(satirlar);
  if (sorun) throw new Error(sorun.replace("gün sayısı", "hedef sürelerinin toplamı"));

  const { data: mevcut, error: okumaHatasi } = await supabase
    .from("organization_step_templates").select("code")
    .eq("organization_id", membership.organization_id).eq("set_code", set.code);
  if (okumaHatasi) throw new Error("Şablon okunamadı: " + okumaHatasi.message);

  if (satirlar.length) {
    const { error } = await supabase
      .from("organization_step_templates")
      .upsert(satirlar.map((satir) => ({ ...satir, organization_id: membership.organization_id, updated_at: new Date().toISOString() })),
              { onConflict: "organization_id,set_code,code" });
    if (error) throw new Error("Şablon kaydedilemedi: " + error.message);
  }

  // Formda kalmayan satırlar silinir; "boş bırakınca gitsin" beklentisi bu.
  const kalanlar = new Set(satirlar.map((satir) => satir.code));
  const silinecek = (mevcut ?? []).map((satir) => satir.code as string).filter((code) => !kalanlar.has(code));
  if (silinecek.length) {
    const { error } = await supabase
      .from("organization_step_templates").delete()
      .eq("organization_id", membership.organization_id).eq("set_code", set.code).in("code", silinecek);
    if (error) throw new Error("Kaldırılan adımlar silinemedi: " + error.message);
  }

  tazele();
}

/** Bugünkü sekiz varsayılan adımı şablona kopyalar; kurum oradan düzenler. */
async function copyDefaultStepTemplate__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  const { count, error: sayimHatasi } = await supabase
    .from("organization_step_templates")
    .select("code", { count: "exact", head: true })
    .eq("organization_id", membership.organization_id)
    .eq("set_code", set.code);
  if (sayimHatasi) throw new Error("Şablon okunamadı: " + sayimHatasi.message);
  // Dolu şablonun üzerine yazmak, kurumun kendi listesini sessizce silerdi.
  if ((count ?? 0) > 0) throw new Error("Bu çalışma türünün listesi zaten dolu. Varsayılanı almak için önce mevcut görevleri kaldırın.");

  const { error } = await supabase.from("organization_step_templates").insert(
    VARSAYILAN_ADIMLAR.map((adim, index) => ({
      organization_id: membership.organization_id,
      set_code: set.code,
      code: adim.code,
      title: adim.title,
      sort_order: (index + 1) * 10,
      day_offset: null,
      is_active: true,
      phase_title: null,
    })),
  );
  if (error) throw new Error("Varsayılan şablon kopyalanamadı: " + error.message);
  tazele();
}

/** Şablonu tamamen kaldırır: işler yeniden varsayılan sekiz adımla açılır. */
async function clearStepTemplate__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  const { error } = await supabase
    .from("organization_step_templates").delete()
    .eq("organization_id", membership.organization_id).eq("set_code", set.code);
  if (error) throw new Error("Şablon kaldırılamadı: " + error.message);
  tazele();
}

/*
  YAYIMLAMA (20261212235711): taslağın o anki görevleri değişmez bir sürüm
  olur ve yeni işler o sürümden açılır; başlamış işler açıldıkları sürümle
  kalır. Numara ve kopya public.akis_surumu_yayinla'da (aynı taslağı ikinci
  kez yayımlamayı da o reddeder). Yayın Denetim'e "İş akışı yayımlandı"
  olarak düşer; fark, sürüm numarası ve görev listesidir.
*/
async function publishStepTemplate__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  const not = String(formData.get("yayin_notu") ?? "").trim().slice(0, 300) || null;
  await denetimliCalistir({ modul: "akis", islem: "akis_yayini", hedef: set.name, anlik: akisSurumuAnligi(set.code) }, async () => {
    const { error } = await supabase.rpc("akis_surumu_yayinla", { p_set: set.code, p_not: not });
    if (error) throw new Error(error.message);
  });
  tazele();
}

export async function publishStepTemplate(...args: Parameters<typeof publishStepTemplate__impl>) {
  return runPanelAction(() => publishStepTemplate__impl(...args), "İş akışı yayımlandı; yeni işler bu sürümle açılacak");
}

export async function saveStepTemplate(...args: Parameters<typeof saveStepTemplate__impl>) {
  return runPanelAction(() => saveStepTemplate__impl(...args), "Taslak kaydedildi");
}
export async function copyDefaultStepTemplate(...args: Parameters<typeof copyDefaultStepTemplate__impl>) {
  return runPanelAction(() => copyDefaultStepTemplate__impl(...args), "Varsayılan görevler listeye kopyalandı");
}
export async function clearStepTemplate(...args: Parameters<typeof clearStepTemplate__impl>) {
  return runPanelAction(() => clearStepTemplate__impl(...args), "Listedeki görevler kaldırıldı");
}

/*
  ÇALIŞMA TÜRLERİ.

  Tür bir listeye isim verir ("Tez", "Makale"); iş açılırken seçilir ve
  adımlar o türün listesinden gelir. Kodu addan türetiliyor çünkü kod
  satırın kimliği: adı değiştirince kod değişseydi türün bütün görevleri
  (ve ona bağlı işlerin step_template_set alanı) kopardı.
*/
async function createTemplateSet__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const ad = String(formData.get("name") ?? "").trim();
  const sorun = setAdiSorunu(ad);
  if (sorun) throw new Error(sorun.replace("gün sayısı", "hedef sürelerinin toplamı"));

  const { data: mevcut, error: okumaHatasi } = await supabase
    .from("organization_step_template_sets").select("code").eq("organization_id", membership.organization_id);
  if (okumaHatasi) throw new Error("Çalışma türleri okunamadı: " + okumaHatasi.message);
  const kodlar = new Set((mevcut ?? []).map((satir) => satir.code as string));
  if (kodlar.size >= SET_EN_COK) throw new Error(`En fazla ${SET_EN_COK} çalışma türü tanımlanabilir.`);

  const { error } = await supabase.from("organization_step_template_sets").insert({
    organization_id: membership.organization_id,
    code: kodTuret(ad, kodlar),
    name: ad,
    sort_order: (kodlar.size + 1) * 10,
    // Kurumun ilk türü aynı zamanda öntanımlı: türü seçilmeden açılan iş boş kalmasın.
    is_default: kodlar.size === 0,
  });
  if (error) throw new Error("Çalışma türü eklenemedi: " + error.message);
  tazele();
}

async function renameTemplateSet__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  const ad = String(formData.get("name") ?? "").trim();
  const sorun = setAdiSorunu(ad);
  if (sorun) throw new Error(sorun);
  const { error } = await supabase
    .from("organization_step_template_sets")
    .update({ name: ad, updated_at: new Date().toISOString() })
    .eq("organization_id", membership.organization_id).eq("code", set.code);
  if (error) throw new Error("Çalışma türü yeniden adlandırılamadı: " + error.message);
  tazele();
}

/** Türü seçilmeden açılan işin (CRM fırsatı, köprü) kullanacağı tür. */
async function makeDefaultTemplateSet__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  /*
    Kısmi tekil dizin kurum başına tek öntanımlı tutuyor; eskisi ÖNCE
    düşürülmeli, yoksa ikinci satır dizine takılır.
  */
  const { error: bosaltma } = await supabase
    .from("organization_step_template_sets").update({ is_default: false })
    .eq("organization_id", membership.organization_id).eq("is_default", true);
  if (bosaltma) throw new Error("Öntanımlı tür değiştirilemedi: " + bosaltma.message);
  const { error } = await supabase
    .from("organization_step_template_sets").update({ is_default: true })
    .eq("organization_id", membership.organization_id).eq("code", set.code);
  if (error) throw new Error("Öntanımlı tür değiştirilemedi: " + error.message);
  tazele();
}

async function deleteTemplateSet__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  /*
    Öntanımlı tür silinemez: silinseydi türü seçilmeyen iş hangi listeyi
    alacağını bilemez ve sessizce varsayılan sekiz adıma düşerdi. Önce
    başka bir tür öntanımlı yapılmalı.
  */
  if (set.is_default) throw new Error("Öntanımlı tür silinemez. Önce başka bir türü öntanımlı yapın.");
  const { error } = await supabase
    .from("organization_step_template_sets").delete()
    .eq("organization_id", membership.organization_id).eq("code", set.code);
  if (error) throw new Error("Çalışma türü silinemedi: " + error.message);
  tazele();
}

/*
  HİZMET TÜRÜ EŞLEMESİ (20261013104639): talepte bu hizmet türü seçilince
  bu çalışma türü kendiliğinden seçilir. Bir hizmet türü TEK türe bağlı:
  burada seçilen hizmet başka türün listesindeyse oradan çıkarılır —
  iki türde birden olsaydı talep formu hangisini seçeceğini bilemezdi.
*/
async function setTemplateSetServices__impl(formData: FormData) {
  const { supabase, membership } = await sablonContext();
  const set = await setCoz(supabase, membership.organization_id, formData);
  const secilen = [...new Set(formData.getAll("hizmet").map((d) => String(d).trim()).filter((d) => d.length >= 2 && d.length <= 120))];
  if (secilen.length > 30) throw new Error("Bir çalışma türüne en fazla 30 hizmet türü bağlanabilir.");
  const kucuk = new Set(secilen.map((d) => d.toLocaleLowerCase("tr")));

  const { data: turler, error: okuma } = await supabase
    .from("organization_step_template_sets").select("code,hizmet_turleri").eq("organization_id", membership.organization_id);
  if (okuma) throw new Error("Çalışma türleri okunamadı: " + okuma.message);
  for (const tur of (turler ?? []) as { code: string; hizmet_turleri: string[] | null }[]) {
    if (tur.code === set.code) continue;
    const kalan = (tur.hizmet_turleri ?? []).filter((d) => !kucuk.has(d.toLocaleLowerCase("tr")));
    if (kalan.length === (tur.hizmet_turleri ?? []).length) continue;
    const { error } = await supabase.from("organization_step_template_sets")
      .update({ hizmet_turleri: kalan, updated_at: new Date().toISOString() })
      .eq("organization_id", membership.organization_id).eq("code", tur.code);
    if (error) throw new Error("Eşleme kaydedilemedi: " + error.message);
  }
  const { error } = await supabase.from("organization_step_template_sets")
    .update({ hizmet_turleri: secilen, updated_at: new Date().toISOString() })
    .eq("organization_id", membership.organization_id).eq("code", set.code);
  if (error) throw new Error("Eşleme kaydedilemedi: " + error.message);
  tazele();
  // Talep formu eşlemeyi buradan okuyor.
  revalidatePath("/panel/crm");
}

export async function setTemplateSetServices(...args: Parameters<typeof setTemplateSetServices__impl>) {
  return runPanelAction(() => setTemplateSetServices__impl(...args), "Hizmet türü eşlemesi kaydedildi");
}

export async function createTemplateSet(...args: Parameters<typeof createTemplateSet__impl>) {
  return runPanelAction(() => createTemplateSet__impl(...args), "Çalışma türü eklendi");
}
export async function renameTemplateSet(...args: Parameters<typeof renameTemplateSet__impl>) {
  return runPanelAction(() => renameTemplateSet__impl(...args), "Çalışma türü yeniden adlandırıldı");
}
export async function makeDefaultTemplateSet(...args: Parameters<typeof makeDefaultTemplateSet__impl>) {
  return runPanelAction(() => makeDefaultTemplateSet__impl(...args), "Öntanımlı çalışma türü değişti");
}
export async function deleteTemplateSet(...args: Parameters<typeof deleteTemplateSet__impl>) {
  return runPanelAction(() => deleteTemplateSet__impl(...args), "Çalışma türü silindi");
}
