"use server";

import { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { formatPhone } from "@/lib/format-phone";
import { assertCrmAccess } from "./customer-history-query";
import { eslesenGruplar, genisletmeKosullari, musteriGrupla, sorguTuru, type KayitTuru, type SorguMusterisi, type SorguSatiri } from "./musteri-sorgu";

/*
  TALEPLER ÇEKMECESİNDEKİ "MÜŞTERİ SORGULA" (02.12.2026).

  YETKİ SINIRI KULLANICININ KENDİSİ. Üç liste görünümü (crm_talep_liste,
  crm_teklif_liste, crm_sozlesme_liste) security_invoker; okuma kuralları
  aynı işlevde (arvo_firsat_tutar_gorebilir). Burada servis anahtarı ya da
  SECURITY DEFINER işlev YOK: yönetici kurumun tamamını, kısıtlı satışçı
  yalnızca kendine atanmış kayıtları görüyor — kayıt sayıları da aynı
  satırlardan sayılıyor, ayrı bir sayım yolu yok. Bu yüzden kapı CRM modül
  erişimi (Talepler listesini gören herkes); listede göremediği bir
  kaydı burada da göremez.

  Eski sorgulama penceresi (customer-lookup.tsx, Ctrl+K) ayrı: kurumun
  tamamında arayan crm_customer_search'e bağlı ve crm.musteri.sorgula
  yeteneği istiyor; değişmedi.

  Arama metni POST gövdesinde (URL'ye kişisel veri yazılmaz).
*/

export type MusteriSorguYaniti =
  | { ok: true; musteriler: (SorguMusterisi & { telefonGorunen: string | null })[]; kesik: boolean }
  | { ok: false; message: string };

/** Her görünümden en fazla bu kadar satır; aşılırsa yanıtta `kesik` (sayılar "en az" okunur). */
const SATIR_SINIRI = 200;

const isControlFlowSignal = (error: unknown) =>
  Boolean(error && typeof error === "object" && "digest" in error && typeof (error as { digest?: unknown }).digest === "string");

type GorunumSatiri = { id: string; customer_name: string | null; contact_phone: string | null; contact_email: string | null; created_at: string | null; request_details: Record<string, unknown> | null };

export async function musteriSorgula(girdi: string): Promise<MusteriSorguYaniti> {
  const sorgu = sorguTuru(typeof girdi === "string" ? girdi : "");
  if (!sorgu || sorgu.tur === "kisa") return { ok: true, musteriler: [], kesik: false };
  try {
    const context = await getPanelContext();
    assertCrmAccess(context);
    const { supabase, membership } = context;
    /* Süzgeç: e-posta → e-posta; telefon → telefon rakamları; ad → ad YA
       DA e-posta ("ornek.test" gibi @'sız bir parça da bulunsun). Desen
       aramaDeseni'nden geçti: virgül, parantez ve joker yok (or dilbilgisi). */
    const suz = <Q extends { ilike: (s: string, d: string) => Q; or: (f: string) => Q }>(q: Q) =>
      sorgu.tur === "eposta" ? q.ilike("contact_email", `%${sorgu.desen}%`)
      : sorgu.tur === "telefon" ? q.ilike("telefon_rakamlari", `%${sorgu.rakam}%`)
      : q.or(`customer_name.ilike.*${sorgu.desen}*,contact_email.ilike.*${sorgu.desen}*`);
    const sutunlar = "id,customer_name,contact_phone,contact_email,created_at,request_details";
    const temel = (gorunum: string) =>
      supabase.from(gorunum).select(sutunlar, { count: "exact" }).eq("organization_id", membership.organization_id);
    const GORUNUMLER = [["talep", "crm_talep_liste"], ["teklif", "crm_teklif_liste"], ["sozlesme", "crm_sozlesme_liste"]] as const;
    let kesik = false;
    /* Üç görünümü aynı süzgeçle okur; okunamayan görünüm "kayıt yok" sayılmaz (AGENTS.md: okunamayan sorgu). */
    const okuHepsi = async (suzgec: (q: ReturnType<typeof temel>) => ReturnType<typeof temel>) => {
      const sonuclar = await Promise.all(GORUNUMLER.map(([, g]) => suzgec(temel(g)).order("created_at", { ascending: false }).limit(SATIR_SINIRI)));
      const satirlar: SorguSatiri[] = [];
      sonuclar.forEach((sonuc, i) => {
        const [tur, gorunum] = GORUNUMLER[i];
        if (sonuc.error) throw new Error(`${gorunum} okunamadı: ${sonuc.error.message}`);
        const veri = (sonuc.data ?? []) as GorunumSatiri[];
        if ((sonuc.count ?? veri.length) > veri.length) kesik = true;
        for (const r of veri) satirlar.push({ tur: tur as KayitTuru, id: r.id, ad: r.customer_name, telefon: r.contact_phone, eposta: r.contact_email, tarih: r.created_at, kunye: r.request_details });
      });
      return satirlar;
    };

    // 1) Arama: aranan alana uyan satırlar → müşteriler.
    const ilkSatirlar = await okuHepsi(suz);
    const ilk = musteriGrupla(ilkSatirlar);
    // 2) Eşleşen müşterilerin erişilebilen BÜTÜN kayıtları (musteri-sorgu.ts: ikinci adım).
    const kosullar = genisletmeKosullari(ilk);
    const ekSatirlar = kosullar.length ? await okuHepsi((q) => q.or(kosullar.join(","))) : [];
    const musteriler = eslesenGruplar(ilk, ilkSatirlar, ekSatirlar).map((m) => ({ ...m, ad: formatPersonName(m.ad) || m.ad, telefonGorunen: m.telefon ? formatPhone(m.telefon) || m.telefon : null }));
    return { ok: true, musteriler, kesik };
  } catch (error) {
    if (isControlFlowSignal(error)) throw error; // oturum düştüyse girişe yönlendirme
    console.error("[musteri-sorgu]", error);
    const yetki = error instanceof Error && /erişim|yetki/i.test(error.message);
    return { ok: false, message: yetki ? (error as Error).message : "Sorgu şu an yapılamadı. Bağlantınızı kontrol edip tekrar deneyin." };
  }
}
