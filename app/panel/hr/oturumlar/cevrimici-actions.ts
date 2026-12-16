"use server";

import { getPanelContext } from "@/lib/panel-context";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { acikOturumBilgisi, personelOzeti, sureYazisi } from "@/lib/personel-oturumlari";
import { ekipOku, kisiyeGore, oturumlariOku, saatYaz } from "./oturum-verisi";

export type CevrimiciKisi = {
  id: string;
  ad: string;
  unvan: string | null;
  /** "09:12" — açık oturumların en erkeninin girişi, Türkiye saatiyle. */
  beri: string;
  cihazSayisi: number;
  /** Bugünkü açık oturum süresi (örtüşme bir kez). */
  sureBugun: string;
  ben: boolean;
};

export type CevrimiciEkip = { kisiler: CevrimiciKisi[]; ekipSayisi: number; guncellendi: string };

/*
  ÜST ÇUBUKTAKİ ÇEVRİMİÇİ EKİP (16.12.2026). Personel Oturumları
  ekranının "Bugün" görünümüyle AYNI okuma ve AYNI hesap
  (oturum-verisi.ts + personelOzeti): üst çubuktaki sayı ekrandaki
  "Oturum açık" kartıyla birebir aynı çıkar.

  Yetki sunucuda: Personel Oturumları'nı göremeyen kişiye null döner
  (istemci bu durumda eski, adsız ayrıntısız avatar şeridini gösterir).
  RLS (session_logs_select_own_or_manager) üçüncü kat; kurum kapsamı
  sorguda açıkça. Sayfa açılışını yavaşlatmasın diye kabuk bunu
  çağırmaz, istemci açıldıktan sonra ister.
*/
export async function cevrimiciEkipOku(): Promise<CevrimiciEkip | null> {
  const { supabase, membership, modules, izin, userId } = await getPanelContext();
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
