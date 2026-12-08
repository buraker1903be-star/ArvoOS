import Link from "next/link";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { paraYaz } from "@/lib/para";
import { ekHizmetMi } from "@/lib/finans/alacak";
import type { getPanelContext } from "@/lib/panel-context";

/*
  İŞİN FİNANS ÖZETİ (08.12.2026, Finans talimatı). Yetkili kullanıcı iş
  detayında sözleşme tutarını, ek hizmetleri (müşteriye yansıtılan maliyet
  dahil) ve iş maliyetini görür. Eskiden iş detayında para yoktu; maliyet
  yalnızca Finans → İş Maliyetleri'nde, ek hizmet cari pencerede
  görünüyordu.

  Yetki: kapı sayfada (finance modülü + finance.gor); maliyet satırı ayrıca
  finance.maliyet.yonet ister (İş Maliyetleri ekranıyla aynı anahtar).
  Okuma oturumun RLS'li istemcisiyle.
*/
type Baglam = Awaited<ReturnType<typeof getPanelContext>>;
const tl = (k: number) => paraYaz({ altBirim: Math.round(k), paraBirimi: "TRY" });

export async function IsFinansOzeti({ ctx, sozlesmeId, maliyetGorur }: { ctx: Baglam; sozlesmeId: string; maliyetGorur: boolean }) {
  const org = ctx.membership.organization_id;
  const veri = await okuOzet(ctx, org, sozlesmeId, maliyetGorur).catch((hata) => { console.error("[iş finans özeti] okunamadı:", hata); return "hata" as const; });
  if (veri === "hata") return <p className="opd-empty">Finans özeti yüklenemedi.</p>;
  if (!veri) return null;
  const { s, ekHizmet, maliyet } = veri;
  const birim = s.currency || "TRY";
  return (
    <dl className="opd-bilgi5-liste" aria-label="Finans özeti">
      <div><dt>Sözleşme</dt><dd>{birim === "TRY" ? tl(Number(s.amount)) : `${(Number(s.amount) / 100).toLocaleString("tr-TR")} ${birim}`}</dd></div>
      <div><dt>Ek hizmet</dt><dd>{tl(ekHizmet)}</dd></div>
      {maliyet !== null ? <div><dt>İş maliyeti</dt><dd><Link href={`/panel/finance/maliyetler?kapsam=is&ara=${encodeURIComponent(s.contract_no)}`}>{tl(maliyet)}</Link></dd></div> : null}
      <div><dt>Alacak</dt><dd><Link href={`/panel/finance/tahsilatlar?alacak=${s.id}`}>Alacak detayı</Link></dd></div>
    </dl>
  );
}

async function okuOzet(ctx: Baglam, org: string, sozlesmeId: string, maliyetGorur: boolean) {
  const [{ data: s, error: se }, kayitlar, maliyetler] = await Promise.all([
    ctx.supabase.from("crm_contracts").select("id,contract_no,amount,currency,status").eq("id", sozlesmeId).eq("organization_id", org).maybeSingle(),
    tumSatirlar<{ amount: number; entry_type: string; source_type: string | null; description: string | null }>("ek hizmetler", (a, b) => ctx.supabase.from("account_entries")
      .select("amount,entry_type,source_type,description").eq("organization_id", org).eq("contract_id", sozlesmeId).eq("entry_type", "debit").order("id").range(a, b)),
    maliyetGorur
      ? tumSatirlar<{ amount: number }>("iş maliyetleri", (a, b) => ctx.supabase.from("contract_cost_items").select("amount").eq("organization_id", org).eq("contract_id", sozlesmeId).order("id").range(a, b))
      : Promise.resolve(null),
  ]);
  if (se) throw se;
  if (!s) return null;
  return {
    s: s as { id: string; contract_no: string; amount: number; currency: string | null },
    ekHizmet: kayitlar.filter(ekHizmetMi).reduce((t, k) => t + Number(k.amount), 0),
    maliyet: maliyetler?.reduce((t, k) => t + Number(k.amount), 0) ?? null,
  };
}
