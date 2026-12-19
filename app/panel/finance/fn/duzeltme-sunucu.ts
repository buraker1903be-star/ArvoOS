import "server-only";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { assertYetki } from "@/lib/yetkiler";
import { createAdminClient } from "@/lib/supabase/admin";
import { degisiklikDenetle } from "@/lib/cari-hareket";
import { cariOzetiOku } from "@/lib/finans/cari-ozet";
import type { DuzeltmeEtkisi, DuzeltmeTuru } from "@/lib/finans/duzeltme";

/*
  FİNANS KAYDI DÜZELTME VE SİLME — SUNUCU (18.12.2026).

  Yetki üç yerde (AGENTS.md):
    1. Menü ve çekmece yalnızca finance.kayit.duzelt ile görünür.
    2. Burada: finans modülü + finance.kayit.duzelt (müşteri silmede ayrıca
       finance.cari.sil). Platform sahibine ayrıcalık yok: kurumun mali
       kaydını kurum dışından değiştirmek bu ekranın işi değil.
    3. Veritabanı: public.finans_kayit_duzelt / _sil rolü (owner/admin),
       kurumu ve kaydın durumunu satırı kilitleyerek yeniden denetler,
       gerekçeyi ve önce/sonra değerlerini activity_logs'a yazar. İşlevler
       SECURITY INVOKER: RLS ve account_entries korumaları aynen geçerli.

  Kayıt eklemek (finance.kayit.yonet, finance.maliyet.yonet,
  finance.cari.yonet) tek başına bu işlemleri açmaz.

  Bu dosya "use server" DEĞİL: buradaki işlevler bağlam nesnesi alıyor ve
  sunucu işlemi olarak yayımlanmamalı. İki giriş kapısı var:
  fn/duzeltme-actions.ts (Finans çekmecesi) ve accounts/actions.ts (cari
  penceresi); ikisi de aynı baglam() + aynı RPC'den geçer.
*/

export type Baglam = Awaited<ReturnType<typeof getPanelContext>>;

export async function baglam(tur: DuzeltmeTuru, islem: "duzelt" | "sil"): Promise<Baglam> {
  const c = await getPanelContext();
  if (!c.modules.some((m) => m.code === "finance")) throw new Error("Finans modülüne erişiminiz yok.");
  assertYetki(c.yetkiler, "finance.kayit.duzelt");
  if (tur === "musteri" && islem === "sil") assertYetki(c.yetkiler, "finance.cari.sil");
  assertModuleKeyAccess(c.membership.role, "finance", c.hiddenModuleKeys);
  return c;
}

/* Veritabanının Türkçe hata metni kullanıcıya olduğu gibi gider; tetikleyici kodları okunur metne çevrilir. */
const BILINEN_HATALAR: Record<string, string> = {
  kilitli_cari_hareket: "Bu hareket bir sözleşmeye ya da PayTR ödemesine bağlı; değiştirilemez.",
  cari_hareket_turu_degismez: "Hareketin türü değiştirilemez.",
  ek_hizmet_taksitlerde: "Bu ek hizmet sözleşme taksitlerine dağıtılmış; tutarını değiştirmek ya da silmek için önce cari ekstresinden taksitlerden çıkarın.",
};
function hata(e: { message?: string; code?: string }, onEk: string): Error {
  const m = e.message ?? "";
  const bilinen = Object.entries(BILINEN_HATALAR).find(([k]) => m.includes(k));
  if (bilinen) return new Error(bilinen[1]);
  if (e.code === "42501" || e.code === "P0001") return new Error(m);
  return new Error(onEk + m);
}

async function etkiOku(c: Baglam, tur: DuzeltmeTuru, id: string): Promise<DuzeltmeEtkisi> {
  const { data, error } = await c.supabase.rpc("finans_kayit_etkisi", { p_tur: tur, p_id: id });
  if (error) throw hata(error, "Kayıt okunamadı: ");
  const etki = data as DuzeltmeEtkisi | null;
  if (!etki || etki.organization_id !== c.membership.organization_id) throw new Error("Kayıt bulunamadı.");
  return etki;
}

/*
  Elle girilen cari hareketinde cari tutarlı kalmalı: net tahsilat borcu,
  iade net tahsilatı aşmamalı (cari penceresiyle aynı kural,
  lib/cari-hareket.ts). Veritabanı tahsilat kesinliğini taksitlerde
  tetikleyiciyle sağlıyor; bu ölçü ise carinin özetinde.
*/
async function cariTutarliligi(c: Baglam, etki: DuzeltmeEtkisi, yeniTutar: number | null) {
  if (etki.tur !== "tahsilat" && etki.tur !== "iade" && etki.tur !== "ek-hizmet") return;
  const musteri = etki.baglantilar.find((b) => b.tur === "musteri")?.kimlik;
  if (!musteri) return;
  const o = await cariOzetiOku(c.supabase, c.membership.organization_id, musteri);
  const neden = degisiklikDenetle(etki.tur, Number(etki.degerler.tutar), yeniTutar, { borc: o.debit, tahsilat: o.recordedCredit, iade: o.refunds });
  if (neden) throw new Error(neden);
}

function yenile() {
  for (const yol of ["/panel/finance", "/panel/finance/genel-bakis", "/panel/finance/tahsilatlar", "/panel/finance/maliyetler", "/panel/finance/odemeler", "/panel/finance/faturalar", "/panel/finance/raporlar", "/panel/finance/giderler", "/panel/finance/tedarikciler"]) revalidatePath(yol);
  revalidatePath("/panel/finance/musteri/[id]", "page");
  revalidatePath("/panel/crm/musteri/[id]", "page");
  revalidatePath("/panel/crm/contracts/[id]", "page");
  revalidatePath("/panel/operations/[id]", "page");
  revalidatePath("/panel/hr/[id]", "page"); // prim penceresi: tahsilat değişince prim tahakkuku
  revalidatePath("/panel");
}

/** Ortak düzeltme: hem Finans çekmecesi hem cari penceresi buradan geçer. */
export async function finansKaydiniDuzelt(c: Baglam, tur: DuzeltmeTuru, id: string, degerler: Record<string, string | number>, gerekce: string) {
  const etki = await etkiOku(c, tur, id);
  if (etki.duzenleme_engeli) throw new Error(etki.duzenleme_engeli);
  if (typeof degerler.tutar === "number") await cariTutarliligi(c, etki, degerler.tutar);
  const { error } = await c.supabase.rpc("finans_kayit_duzelt", { p_tur: tur, p_id: id, p_degerler: degerler, p_gerekce: gerekce });
  if (error) throw hata(error, "Kayıt düzeltilemedi: ");
  yenile();
}

/** Ortak silme / iptal. Faturanın PDF'i veritabanı satırı gittikten sonra depodan silinir. */
export async function finansKaydiniSil(c: Baglam, tur: DuzeltmeTuru, id: string, gerekce: string) {
  const etki = await etkiOku(c, tur, id);
  if (etki.silme_engeli) throw new Error(etki.silme_engeli);
  await cariTutarliligi(c, etki, null);
  const { data, error } = await c.supabase.rpc("finans_kayit_sil", { p_tur: tur, p_id: id, p_gerekce: gerekce });
  if (error) throw hata(error, "Kayıt silinemedi: ");
  const pdf = (data as { pdf_yolu?: string | null } | null)?.pdf_yolu;
  if (tur === "fatura" && pdf) {
    /* service_role RLS'i atlar: yol, yetkisi az önce veritabanında denetlenen
       ve silinen satırdan geliyor; kurum önekiyle de sınırlı. */
    if (!pdf.startsWith(`${c.membership.organization_id}/`)) throw new Error("Fatura silindi ama PDF yolu bu kuruma ait değil; PDF silinmedi.");
    const admin = createAdminClient();
    if (!admin) throw new Error("Fatura silindi ama depolama yapılandırılmadığı için PDF dosyası silinemedi.");
    const { error: de } = await admin.storage.from("finans-faturalari").remove([pdf]);
    if (de) throw new Error("Fatura silindi ama PDF dosyası silinemedi: " + de.message);
  }
  yenile();
}
