import "server-only";
import type { getPanelContext } from "@/lib/panel-context";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { acikOturumBilgisi, personelOzeti, sureYazisi } from "@/lib/personel-oturumlari";
import { ekipOku, kisiyeGore, oturumlariOku, saatYaz } from "./oturum-verisi";
import type { CevrimiciEkip, CevrimiciKisi } from "./cevrimici-actions";

type PanelContext = Awaited<ReturnType<typeof getPanelContext>>;

/*
  Üst çubuğun çevrimiçi ekibi, BAĞLAM DIŞARIDAN (17.12.2026, performans
  turu 4). Sunucu işleminde React cache() hafızaya almıyor: iki okumayı tek
  istekte birleştiren eylem (os-cevrimici-actions.ts) her biri için
  arvo_panel_baglami'nı yeniden çağırıyordu. Bağlam bir kez okunup buraya
  veriliyor. Bu dosya BİLEREK "use server" değil: dışa açık bir eylem
  olsaydı istemci sahte bir bağlam gönderebilirdi. Yetki denetimi burada,
  bağlamın kendisinden (hr.oturum.gor + İK modülü).
*/
export async function cevrimiciEkipVerisi(context: PanelContext): Promise<CevrimiciEkip | null> {
  const { supabase, membership, modules, izin, userId } = context;
  if (!membership || !izin("hr.oturum.gor") || !modules.some((m) => m.code === "hr")) return null;
  const org = membership.organization_id;
  const simdi = new Date();
  const bugunBas = istanbulMidnight(todayInIstanbul(simdi));
  const oturumlar = await oturumlariOku(supabase, org, bugunBas, simdi);
  const ekip = await ekipOku(supabase, org, oturumlar);
  const kisininki = kisiyeGore(oturumlar);
  const kisiler: CevrimiciKisi[] = [];
  for (const k of ekip) {
    const o = personelOzeti(kisininki.get(k.id) ?? [], { alt: bugunBas, ust: simdi }, bugunBas, simdi);
    if (o.durum !== "acik") continue;
    const b = acikOturumBilgisi(o);
    kisiler.push({ id: k.id, ad: k.ad, unvan: k.unvan, beri: saatYaz(b.beri), cihazSayisi: b.cihazSayisi, sureBugun: sureYazisi(o.acikOturumSuresiMs), ben: k.id === userId });
  }
  /* Kişinin kendisi sonda: listeye bakan "başka kim var"ı arıyor. */
  kisiler.sort((a, b) => Number(a.ben) - Number(b.ben) || a.ad.localeCompare(b.ad, "tr"));
  return { kisiler, ekipSayisi: ekip.length, guncellendi: saatYaz(simdi) };
}
