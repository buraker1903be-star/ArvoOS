import type { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { formatPhone } from "@/lib/format-phone";
import { eslesenGruplar, genisletmeKosullari, musteriGrupla, sorguTuru, type KayitTuru, type SorguMusterisi, type SorguSatiri } from "./musteri-sorgu";

/*
  MÜŞTERİ ARAMASI, KULLANICININ KAYIT SINIRINDA (02.12.2026). Talepler
  çekmecesi (musteri-sorgu-actions.ts) ve Ctrl+K'daki müşteri sorgulama
  (customer-lookup-actions.ts) aynı aramayı kullanıyor: üç liste görünümü
  (crm_talep_liste, crm_teklif_liste, crm_sozlesme_liste; security_invoker)
  kullanıcının KENDİ oturumuyla okunuyor, servis anahtarı ya da SECURITY
  DEFINER işlev yok. Sonuçlar ve sayılar aynı satırlardan: yönetici kurumun
  tamamını, kayıt erişimi kısıtlı kullanıcı (yeteneği olsa da) yalnızca
  kendine atanmışları görür ve sayar.

  Burası "use server" DEĞİL: bağlam alan bir yardımcı, dışa aktarılınca
  tarayıcıdan çağrılabilen bir uç olurdu. Yetki kontrolünü çağıran işlem
  yapıyor (assertCrmAccess + assertYetki).
*/
type PanelContext = Awaited<ReturnType<typeof getPanelContext>>;

export type MusteriAramaSonucu = { musteriler: (SorguMusterisi & { telefonGorunen: string | null })[]; kesik: boolean };

/** Her görünümden en fazla bu kadar satır; aşılırsa `kesik` (sayılar "en az" okunur). */
const SATIR_SINIRI = 200;

type GorunumSatiri = { id: string; customer_name: string | null; contact_phone: string | null; contact_email: string | null; created_at: string | null; request_details: Record<string, unknown> | null };

export async function musteriAra(context: PanelContext, girdi: string): Promise<MusteriAramaSonucu> {
  const sorgu = sorguTuru(girdi);
  if (!sorgu || sorgu.tur === "kisa") return { musteriler: [], kesik: false };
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
    return { musteriler, kesik };
}
