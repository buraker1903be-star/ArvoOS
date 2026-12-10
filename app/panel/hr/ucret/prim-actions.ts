"use server";

import { revalidatePath } from "next/cache";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { assertYetki } from "@/lib/yetkiler";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { kuralFormunuOku, hesapAlaniDegisti } from "@/lib/prim-kurali-formu";
import { onayYuku, primHesapla } from "@/lib/prim-motoru";
import { KURAL_SUTUNLARI, primKaynaklari } from "./prim-kaynaklari";
import { dokumSuz, yukParmakIzi, type DokumSuzgeci } from "./prim-suzgec";

/*
  PRİM KURALI VE ONAY İŞLEMLERİ (10.12.2026). Yetki üç yerde: burada
  (assertYetki), RLS'te (hr_prim_kurallari) ve onay işlevinde
  (prim_hesabini_onayla) aynı anahtarlarla; menüde de sekme gizleniyor.

  Onay, kullanıcının GÖRDÜĞÜ dökümü yazar: sayfa yükün parmak izini forma
  koyar, işlem dökümü sunucuda yeniden hesaplayıp karşılaştırır. Arada
  bir atama, iptal ya da tahsilat değiştiyse onay reddedilir ve döküm
  yenilenir — kimse görmediği bir rakamı onaylamaz.
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AY = /^\d{4}-\d{2}$/;
const yenile = () => { revalidatePath("/panel/hr/ucret"); revalidatePath("/panel/hr/genel-bakis"); revalidatePath("/panel/hr/hedefler"); };

async function baglam(yetki: "hr.prim.kural.yonet" | "hr.prim.onayla") {
  const c = await getPanelContext();
  if (!c.modules.some((m) => m.code === "hr")) throw new Error("İnsan Kaynakları modülüne erişiminiz yok.");
  assertYetki(c.yetkiler, yetki);
  assertModuleKeyAccess(c.membership.role, "hr", c.hiddenModuleKeys);
  return c;
}

async function primKuraliKaydet__impl(f: FormData) {
  const { supabase, membership, userId } = await baglam("hr.prim.kural.yonet");
  const org = membership.organization_id;
  const id = String(f.get("id") ?? "");
  const sonuc = kuralFormunuOku((k) => String(f.get(k) ?? ""), (k) => f.getAll(k).map(String));
  if ("hata" in sonuc) throw new Error(sonuc.hata);
  const kayit = sonuc.kayit;
  // Kapsamdaki kişi, departman, hedef ve birlikte uygulanan kurallar bu kurumdan olmalı (RLS okumaz, biz okuyoruz).
  const denetle = async (tablo: string, idler: string[], ad: string) => {
    if (!idler.length) return;
    const { data, error } = await supabase.from(tablo).select("id").eq("organization_id", org).in("id", idler);
    if (error) throw new Error(`${ad} okunamadı: ${error.message}`);
    if ((data ?? []).length !== new Set(idler).size) throw new Error(`${ad} bu kuruma ait değil.`);
  };
  await denetle("hr_employees", kayit.kapsam_personel, "Kapsamdaki personel");
  await denetle("hr_departments", kayit.kapsam_departman, "Kapsamdaki departman");
  await denetle("hr_personel_hedefleri", kayit.hedef_idleri, "Bağlı hedef");
  await denetle("hr_prim_kurallari", kayit.birlikte_kurallar.filter((x) => x !== id), "Birlikte uygulanan kural");

  if (id) {
    if (!UUID.test(id)) throw new Error("Kural bulunamadı.");
    const [{ data: eski, error }, { count, error: sayHata }] = await Promise.all([
      supabase.from("hr_prim_kurallari").select(KURAL_SUTUNLARI).eq("id", id).eq("organization_id", org).maybeSingle(),
      supabase.from("hr_prim_satirlari").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("kural_id", id),
    ]);
    if (error || sayHata) throw new Error("Kural okunamadı: " + (error ?? sayHata)!.message);
    if (!eski) throw new Error("Kural bulunamadı.");
    if (count) {
      const alan = hesapAlaniDegisti(eski as Record<string, unknown>, kayit);
      if (alan) throw new Error(`Bu kuralla onaylanmış prim var; "${alan}" değişirse geçmiş dönemler yeniden hesaplanır. Kuralı sonlandırıp yenisini açın.`);
    }
    const { error: yazHata } = await supabase.from("hr_prim_kurallari").update({ ...kayit, birlikte_kurallar: kayit.birlikte_kurallar.filter((x) => x !== id), guncellendi: new Date().toISOString() })
      .eq("id", id).eq("organization_id", org);
    if (yazHata) throw new Error("Kural kaydedilemedi: " + yazHata.message);
  } else {
    const { error } = await supabase.from("hr_prim_kurallari").insert({ ...kayit, organization_id: org, olusturan: userId });
    if (error) throw new Error("Kural kaydedilemedi: " + error.message);
  }
  yenile();
}

/** Onaylı satırı yoksa siler; varsa bugünden sonraya prim doğurmasın diye geçerliliğini bitirir. */
async function primKuraliKaldir__impl(f: FormData) {
  const { supabase, membership } = await baglam("hr.prim.kural.yonet");
  const org = membership.organization_id;
  const id = String(f.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Kural bulunamadı.");
  const { count, error } = await supabase.from("hr_prim_satirlari").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("kural_id", id);
  if (error) throw new Error("Kural okunamadı: " + error.message);
  if (count) {
    const bugun = todayInIstanbul();
    const { data: k } = await supabase.from("hr_prim_kurallari").select("gecerli_bas").eq("id", id).eq("organization_id", org).maybeSingle();
    const bit = k && k.gecerli_bas > bugun ? k.gecerli_bas : bugun;
    const { error: hata } = await supabase.from("hr_prim_kurallari").update({ gecerli_bit: bit, guncellendi: new Date().toISOString() }).eq("id", id).eq("organization_id", org);
    if (hata) throw new Error("Kural sonlandırılamadı: " + hata.message);
  } else {
    const { error: hata } = await supabase.from("hr_prim_kurallari").delete().eq("id", id).eq("organization_id", org);
    if (hata) throw new Error("Kural silinemedi: " + hata.message);
  }
  yenile();
}

async function primOnayla__impl(f: FormData) {
  const { supabase, membership } = await baglam("hr.prim.onayla");
  const org = membership.organization_id;
  const donem = String(f.get("donem") ?? "");
  if (!AY.test(donem)) throw new Error("Dönem geçersiz.");
  const suzgec: DokumSuzgeci = { personel: String(f.get("personel") ?? ""), departman: String(f.get("departman") ?? ""), ekip: String(f.get("ekip") ?? "") };
  const kaynak = await primKaynaklari(supabase, org);
  const sonuc = primHesapla(kaynak, donem);
  const yuk = onayYuku(dokumSuz(sonuc.satirlar, suzgec, kaynak.personel));
  if (!yuk.length) throw new Error("Onaylanacak yeni prim ya da düzeltme yok.");
  if (yukParmakIzi(yuk) !== String(f.get("iz") ?? "")) throw new Error("Döküm siz bakarken değişti (atama, iptal ya da tahsilat). Güncel dökümü inceleyip yeniden onaylayın.");
  const [y, a] = donem.split("-").map(Number);
  const ad = `${new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, a - 1, 15)))} ${y}`;
  const { error } = await supabase.rpc("prim_hesabini_onayla", { p_org: org, p_donem: `${donem}-01`, p_satirlar: yuk, p_filtre: suzgec, p_donem_adi: ad.charAt(0).toLocaleUpperCase("tr-TR") + ad.slice(1) });
  if (error) throw new Error("Prim onaylanamadı: " + error.message);
  yenile();
  revalidatePath("/panel/hr");
}

/** İmza anında temsilcisi olmayan sözleşmenin satış temsilcisini doğrular (veritabanı yalnız boş değeri kabul eder). */
async function imzaTemsilcisiDogrula__impl(f: FormData) {
  const { supabase, membership } = await baglam("hr.prim.onayla");
  const org = membership.organization_id;
  const sozlesme = String(f.get("sozlesme") ?? "");
  const personel = String(f.get("personel") ?? "");
  if (!UUID.test(sozlesme) || !UUID.test(personel)) throw new Error("Sözleşme ya da personel seçilmedi.");
  const { data: kisi, error: kHata } = await supabase.from("hr_employees").select("id").eq("id", personel).eq("organization_id", org).maybeSingle();
  if (kHata || !kisi) throw new Error("Personel bu kuruma ait değil.");
  const { data, error } = await supabase.from("crm_contracts").update({ imza_temsilcisi_id: personel })
    .eq("id", sozlesme).eq("organization_id", org).is("imza_temsilcisi_id", null).select("id");
  if (error) throw new Error("Temsilci doğrulanamadı: " + error.message);
  if (!data?.length) throw new Error("Sözleşmenin temsilcisi zaten kayıtlı ya da sözleşme bulunamadı.");
  yenile();
}

export async function primKuraliKaydet(...a: Parameters<typeof primKuraliKaydet__impl>) {
  return runPanelAction(() => primKuraliKaydet__impl(...a), "Prim kuralı kaydedildi.");
}
export async function primKuraliKaldir(...a: Parameters<typeof primKuraliKaldir__impl>) {
  return runPanelAction(() => primKuraliKaldir__impl(...a), "Prim kuralı güncellendi.");
}
export async function primOnayla(...a: Parameters<typeof primOnayla__impl>) {
  return runPanelAction(() => primOnayla__impl(...a), "Prim dökümü onaylandı ve Hakedişler'e aktarıldı.");
}
export async function imzaTemsilcisiDogrula(...a: Parameters<typeof imzaTemsilcisiDogrula__impl>) {
  return runPanelAction(() => imzaTemsilcisiDogrula__impl(...a), "Satış temsilcisi doğrulandı.");
}
