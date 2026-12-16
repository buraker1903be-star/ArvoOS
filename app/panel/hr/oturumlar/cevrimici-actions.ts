"use server";

import { getPanelContext } from "@/lib/panel-context";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { acikOturumBilgisi, aralikCoz, personelOzeti, sureYazisi } from "@/lib/personel-oturumlari";
import { formatPersonName } from "@/lib/format-name";
import { ekipOku, kisiSatiriYap, kisiyeGore, oturumlariOku, saatYaz, type EkipKisisi } from "./oturum-verisi";
import type { KisiSatiri } from "./oturum-tablosu";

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

export type GecmisAraligi = "bugun" | "7" | "30";
export type KisiOturumGecmisi =
  | { durum: "tamam"; kisi: KisiSatiri; aralikAdi: string }
  | { durum: "hesap-yok"; ad: string }
  | { durum: "bulunamadi" }
  | { durum: "yetkisiz" };

const KIMLIK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
  TEK KİŞİNİN OTURUM GEÇMİŞİ (16.12.2026). İki erişim yolu var: personel
  detayındaki İşlemler kartı (personel kaydının kimliğiyle) ve üst
  çubuktaki çevrimiçi liste (panel kullanıcısının kimliğiyle). Her ikisi
  de BURADAN geçer ve her çağrıda:

  - yetki: hr.oturum.gor (+ İK modülü) — düğmeyi gizlemek yetmez, işlem
    doğrudan da çağrılabilir;
  - kurum kapsamı: personel kaydı bu kurumda mı, kullanıcı bu kurumun
    ekibinde mi (aktif üyelik / panel hesabı olan personel / bu kurumda
    oturumu olan); oturumlar organization_id ile süzülür. Başka kurumun
    kimliği "bulunamadı" döner — var olup olmadığı da sızmaz.

  Personel kaydının panel hesabı yoksa (user_id boş) oturum da olamaz:
  "hesap-yok" döner, çekmece bunu açıkça yazar.
*/
export async function kisiOturumGecmisiOku(girdi: { personel?: string; kullanici?: string; aralik?: string }): Promise<KisiOturumGecmisi> {
  const { supabase, membership, modules, izin } = await getPanelContext();
  if (!membership || !izin("hr.oturum.gor") || !modules.some((m) => m.code === "hr")) return { durum: "yetkisiz" };
  const org = membership.organization_id;
  const personel = girdi.personel && KIMLIK.test(girdi.personel) ? girdi.personel : null;
  const kullanici = girdi.kullanici && KIMLIK.test(girdi.kullanici) ? girdi.kullanici : null;
  if (!personel && !kullanici) return { durum: "bulunamadi" };

  const simdi = new Date();
  const bugun = todayInIstanbul(simdi);
  const bugunBas = istanbulMidnight(bugun);
  const aralik = aralikCoz({ aralik: girdi.aralik === "bugun" || girdi.aralik === "7" ? girdi.aralik : "30" }, bugun);
  const okumaAlt = aralik.alt < bugunBas ? aralik.alt : bugunBas;

  let kisi: EkipKisisi;
  if (personel) {
    const { data, error } = await supabase.from("hr_employees").select("id,user_id,full_name,job_title").eq("organization_id", org).eq("id", personel).maybeSingle();
    if (error) throw new Error("Personel kaydı okunamadı: " + error.message);
    if (!data) return { durum: "bulunamadi" };
    const ad = formatPersonName(data.full_name ?? "") || "Adı personel kaydında yok";
    if (!data.user_id) return { durum: "hesap-yok", ad };
    kisi = { id: data.user_id, ad, unvan: data.job_title ?? null };
  } else {
    const oturumlari = await oturumlariOku(supabase, org, okumaAlt, simdi, kullanici!);
    const bulunan = (await ekipOku(supabase, org, oturumlari)).find((k) => k.id === kullanici);
    if (!bulunan) return { durum: "bulunamadi" };
    return { durum: "tamam", kisi: kisiSatiriYap(bulunan, oturumlari, aralik, bugunBas, simdi, bugun), aralikAdi: aralik.ad };
  }
  const satirlar = await oturumlariOku(supabase, org, okumaAlt, simdi, kisi.id);
  return { durum: "tamam", kisi: kisiSatiriYap(kisi, satirlar, aralik, bugunBas, simdi, bugun), aralikAdi: aralik.ad };
}
