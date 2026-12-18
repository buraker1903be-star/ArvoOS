import "server-only";
import { isListesiBaglami, listeParametreleri, type IsListeParametreleri } from "../is-listesi";
import { formatPersonName } from "@/lib/format-name";
import { kimlikMi } from "@/lib/kimlik";
import { EN_COK_IS, guncelAdim, notuTemizle, type AdimSatiri, type RaporSatiri } from "@/lib/is-raporu";
import { workflowStatusNames } from "../../ops-shared";

/*
  İŞ RAPORU VERİSİ (17.12.2026, ikinci sürüm: yalnızca Excel).

  İki okuma var ve ikisi de bağlamı KENDİ kurar (isListesiBaglami:
  oturum + getPanelContext + Operasyon modül kapısı):
    · raporKapsami: çekmecenin aday listesi — listeyle AYNI süzgeç
      işlevinden (operasyon_is_suz, RLS'li), en çok EN_COK_IS iş.
    · excelSatirlari: dışa aktarılacak işler. İstemcinin gönderdiği HER
      kimlik ayrıca doğrulanır: operasyon_is_liste (security_invoker →
      kişinin RLS'i) + organization_id = oturumun kurumu. Görünmeyen,
      başka kuruma ait ya da silinmiş tek bir iş bile varsa Excel
      üretilmez — başka kurumun ya da göremediği işin kimliğini yazan,
      onun müşteri adını ve adımını dosyaya sokamaz.

  Yalnızca müşteri adı, iş adı, durum ve adımlar okunur. Tutar, fiyat,
  bakiye ya da sözleşme alanı hiçbir sorguda seçilmez: veri yanıtına ve
  dosyaya girmelerinin yolu yok.

  Notlar istemciden gelir ve yalnızca dosyaya yazılır; hiçbir tabloya
  kaydedilmez (iş kaydının notları değişmez).
*/

export class RaporHatasi extends Error {}

export type RaporAdayi = { id: string; musteri: string; is: string; adim: string };

/** Süzgecin okunur özeti (çekmecede çip): "Tüm işler · Sorumlu: Ayşe · Arama: "logo"". */
function kapsamYazisi(p: IsListeParametreleri, sorumluAdi: string | null): string[] {
  const k: string[] = [];
  const durum = p.durum ?? "";
  k.push(durum === "tamamlanan" ? "Tamamlanan işler" : durum === "tumu" ? "Tüm işler" : workflowStatusNames[durum] ? `Durum: ${workflowStatusNames[durum]}` : durum === "devam" ? "Devam + bekleyen" : "Aktif işler");
  if (p.termin) k.push({ geciken: "Geciken", "bu-hafta": "Bu hafta teslim", yaklasan: "7 gün içinde", "7-gun": "Önümüzdeki 7 gün" }[p.termin] ?? "Termin süzgeci");
  if (p.onay === "bekleyen") k.push("Onay bekleyen");
  if (p.mesaj === "yeni") k.push("Yeni müşteri mesajı");
  if (p.kaynak === "devir") k.push("Operasyona devredilen");
  if (p.sorumlu) k.push(`Sorumlu: ${p.sorumlu === "atanmamis" ? "Atanmamış" : sorumluAdi ?? "seçili kişi"}`);
  if (p.arama) k.push(`Arama: "${p.arama}"`);
  return k;
}

/** İstemcinin süzgecini daraltır: tanınmayan alan düşer; sıralama rapora girmez. */
export function suzgeciTemizle(ham: unknown): IsListeParametreleri {
  const s = (ham ?? {}) as Record<string, unknown>;
  const p = listeParametreleri(Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === "string")) as Record<string, string>);
  delete p.sira; delete p.sirala; delete p.yon;
  return p;
}

type Baglam = Awaited<ReturnType<typeof isListesiBaglami>>;

/** Adımlar: liste ekranının tek RPC'si; işlev yoksa (eski şema) tablodan. */
async function adimlariOku(b: Baglam, idler: string[]): Promise<Map<string, AdimSatiri[]>> {
  const harita = new Map<string, AdimSatiri[]>();
  if (!idler.length) return harita;
  const { supabase } = b.context;
  let sonuc = await supabase.rpc("operasyon_is_asamalari", { p_isler: idler });
  if (sonuc.error && (sonuc.error.code === "PGRST202" || sonuc.error.code === "42883")) {
    sonuc = await supabase.from("operation_steps").select("workflow_id,title,sort_order,is_completed").in("workflow_id", idler);
  }
  if (sonuc.error) throw new Error("İş adımları okunamadı: " + sonuc.error.message);
  for (const a of (sonuc.data ?? []) as (AdimSatiri & { workflow_id: string })[]) {
    harita.set(a.workflow_id, [...(harita.get(a.workflow_id) ?? []), { title: a.title, sort_order: a.sort_order, is_completed: a.is_completed }]);
  }
  return harita;
}

type IsSatiri = { id: string; title: string; customer_name: string | null; status: string };

/** Çekmecenin aday listesi: liste süzgecinden geçen işler, güncel adımlarıyla. */
export async function raporKapsami(hamSuzgec: unknown): Promise<{ kapsam: string[]; adaylar: RaporAdayi[] }> {
  const suzgec = suzgeciTemizle(hamSuzgec);
  const b = await isListesiBaglami(suzgec);
  const { data, error } = await b.adresSatirlari(suzgec, "id,title,customer_name,status")
    .order("due_date", { ascending: true, nullsFirst: false }).order("id", { ascending: true }).limit(EN_COK_IS + 1);
  if (error) throw new Error("İşler okunamadı: " + error.message);
  const isler = (data ?? []) as unknown as IsSatiri[];
  if (isler.length > EN_COK_IS) throw new RaporHatasi(`Liste süzgecinde ${EN_COK_IS}'den çok iş var. Rapor için listeyi daraltın (durum, sorumlu ya da arama).`);
  const adimlar = await adimlariOku(b, isler.map((w) => w.id));
  const sorumluAdi = suzgec.sorumlu && suzgec.sorumlu !== "atanmamis" ? formatPersonName(b.employeeMap.get(suzgec.sorumlu) ?? "") || null : null;
  return {
    kapsam: kapsamYazisi(suzgec, sorumluAdi),
    adaylar: isler.map((w) => ({ id: w.id, musteri: w.customer_name?.trim() || "—", is: w.title, adim: guncelAdim(adimlar.get(w.id) ?? [], w.status) })),
  };
}

/** İstemcinin dışa aktarma isteği: [{ id, not }] (sıra korunur, tekrar eden kimlik tek). */
export function satirIstegiTemizle(ham: unknown): { id: string; not: string }[] {
  const liste = Array.isArray((ham as { satirlar?: unknown })?.satirlar) ? (ham as { satirlar: unknown[] }).satirlar : [];
  const gorulen = new Set<string>();
  const sonuc: { id: string; not: string }[] = [];
  for (const s of liste) {
    const id = (s as { id?: unknown })?.id;
    if (typeof id !== "string" || !kimlikMi(id) || gorulen.has(id)) continue;
    gorulen.add(id);
    sonuc.push({ id, not: notuTemizle((s as { not?: unknown }).not) });
  }
  if (liste.length > EN_COK_IS || sonuc.length > EN_COK_IS) throw new RaporHatasi(`Bir raporda en çok ${EN_COK_IS} iş olabilir.`);
  return sonuc;
}

/** Excel satırları: her iş kurum + RLS ile tek tek doğrulanır; adım sunucuda hesaplanır. */
export async function excelSatirlari(ham: unknown): Promise<{ satirlar: RaporSatiri[]; hazirlayan: string }> {
  const istek = satirIstegiTemizle(ham);
  if (!istek.length) throw new RaporHatasi("Rapora girecek en az bir iş seçin.");
  const b = await isListesiBaglami({});
  const { supabase, membership, userId } = b.context;
  const idler = istek.map((s) => s.id);
  const [{ data, error }, { data: ben, error: benHatasi }] = await Promise.all([
    supabase.from("operasyon_is_liste").select("id,title,customer_name,status")
      .eq("organization_id", membership.organization_id).in("id", idler),
    supabase.from("hr_employees").select("full_name").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle(),
  ]);
  if (error) throw new Error("İşler okunamadı: " + error.message);
  // hata-tamam: ad yalnızca dosya adına giriyor; okunamazsa "Personel" yazılır, rapor yine doğru.
  if (benHatasi) console.error("[is-raporu] personel adı okunamadı", benHatasi.message);
  const gorunen = new Map(((data ?? []) as IsSatiri[]).map((w) => [w.id, w]));
  const eksik = idler.filter((id) => !gorunen.has(id));
  if (eksik.length) {
    throw new RaporHatasi(eksik.length === 1
      ? "Seçilen işlerden biri bu kurumda değil ya da size görünmüyor. Listeyi yenileyip yeniden deneyin."
      : `Seçilen ${eksik.length} iş bu kurumda değil ya da size görünmüyor. Listeyi yenileyip yeniden deneyin.`);
  }
  const adimlar = await adimlariOku(b, idler);
  const satirlar = istek.map(({ id, not }) => {
    const w = gorunen.get(id)!;
    return { id, musteri: w.customer_name?.trim() || "—", adim: guncelAdim(adimlar.get(id) ?? [], w.status), not };
  });
  return { satirlar, hazirlayan: formatPersonName((ben as { full_name?: string | null } | null)?.full_name ?? "") || "Personel" };
}
