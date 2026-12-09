import { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { ILETISIM_ALANLARI, KUNYE_ALANLARI, KUNYE_EN_UZUN, type Kunye } from "@/lib/musteri-kunyesi";
import { findCustomerHistory, LOOKUP_MAX_ITEMS, type CustomerHistoryItem } from "../crm/customer-history-query";
import { musteriBilgileriniKaydet } from "./actions";
import { Dugme } from "../components/ui";
import "../components/kayit-formu.css";

/*
  MÜŞTERİNİN İLETİŞİMİ VE "BİLGİLERİ DÜZENLE" FORMU — ORTAK (09.12.2026,
  Finans son düzenlemeleri). CRM'in müşteri sayfası (musteri-detayi.tsx)
  ile Finans → Müşteriler'in geniş çekmecesi AYNI formu ve AYNI kayıt
  işlemini (musteriBilgileriniKaydet) kullanıyor. Eskiden form yalnızca
  CRM müşteri sayfasındaydı; Finans çekmecesinde düzenleme yoktu ve
  "Müşteri sayfası" düğmesiyle ayrı bir sayfaya gidiliyordu.

  Yetki: talep alanları crm.talep.yonet, fatura alanları
  finance.cari.yonet (CRM sayfasıyla aynı karar); kayıt işlemi ikisini de
  sunucuda yeniden doğruluyor.
*/

type PanelContext = Awaited<ReturnType<typeof getPanelContext>>;
export type Cari = { id: string; name: string; phone: string | null; email: string | null; tax_number: string | null; tax_office: string | null; address: string | null };
export type Mesaj = { id: string; sender_type: "customer" | "staff"; sender_name: string; body: string; created_at: string; read_at: string | null; contract_id: string | null; workflow_id: string | null };
type Talep = { id: string; customer_name: string; contact_phone: string | null; contact_email: string | null; request_details: Record<string, unknown> | null };
const TALEP_ALANLARI = "id,customer_name,contact_phone,contact_email,request_details";

export type MusteriIletisimi = {
  crmVar: boolean;
  hamAd: string;
  musteri: string;
  telefon: string | null;
  eposta: string | null;
  kunye: Kunye;
  enSonTalep: string | null;
  sonSatis: string | null;
  talepDuzenler: boolean;
  cariDuzenler: boolean;
  /** CRM geçmişi (teklif, sözleşme, iş): sorgulama penceresiyle aynı sorgu ve RLS kuralı. */
  kayitlar: CustomerHistoryItem[];
  mesajlar: Mesaj[];
};

/** Cariden açılan müşterinin iletişim bilgisi, satış temsilcisi, kayıtları ve takip ekranı mesajları. */
export async function musteriIletisimiOku(context: PanelContext, cari: Cari): Promise<MusteriIletisimi> {
  const { supabase, membership, modules, izin } = context;
  const org = membership.organization_id;
  const crmVar = modules.some((m) => m.code === "crm");
  const cariModulu = modules.some((m) => m.code === "accounts");

  /* CRM tarafı carinin en son sözleşmesinin talebinden (CRM müşteri
     sayfasıyla aynı çapa). Sözleşmesi yoksa geçmiş carinin telefon ve
     adıyla aranır. */
  let talep: Talep | null = null;
  if (crmVar) {
    const { data: sozlesme, error } = await supabase.from("crm_contracts").select("opportunity_id").eq("organization_id", org).eq("party_id", cari.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error("Müşterinin sözleşmesi okunamadı: " + error.message);
    if (sozlesme?.opportunity_id) {
      const { data: t, error: tHata } = await supabase.from("crm_opportunities").select(TALEP_ALANLARI).eq("id", sozlesme.opportunity_id).eq("organization_id", org).maybeSingle();
      if (tHata) throw new Error("Müşteri talebi okunamadı: " + tHata.message);
      talep = (t as Talep | null) ?? null;
    }
  }
  const gecmis = crmVar
    ? await findCustomerHistory(context, talep ? { phone: talep.contact_phone, name: talep.customer_name } : { phone: cari.phone, name: cari.name }, { maxItems: LOOKUP_MAX_ITEMS })
    : null;
  const kayitlar = gecmis?.items ?? [];
  const kimlikler = (tur: string) => kayitlar.filter((k) => k.key.startsWith(`${tur}:`)).map((k) => k.key.slice(tur.length + 1));
  const sozlesmeIdleri = kimlikler("contract");
  const isIdleri = kimlikler("job");
  const MESAJ = "id,sender_type,sender_name,body,created_at,read_at,contract_id,workflow_id";
  const [sm, im] = await Promise.all([
    sozlesmeIdleri.length ? supabase.from("customer_file_messages").select(MESAJ).eq("organization_id", org).in("contract_id", sozlesmeIdleri) : Promise.resolve({ data: [], error: null }),
    isIdleri.length ? supabase.from("customer_file_messages").select(MESAJ).eq("organization_id", org).in("workflow_id", isIdleri) : Promise.resolve({ data: [], error: null }),
  ]);
  if (sm.error || im.error) throw new Error("Müşteri mesajları okunamadı: " + (sm.error ?? im.error)!.message);
  const mesajlar = [...new Map([...((sm.data ?? []) as Mesaj[]), ...((im.data ?? []) as Mesaj[])].map((m) => [m.id, m])).values()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const hamAd = gecmis?.kunye?.name ?? talep?.customer_name ?? cari.name;
  const kunye: Kunye = gecmis?.kunye?.alanlar && Object.keys(gecmis.kunye.alanlar).length ? gecmis.kunye.alanlar : ((talep?.request_details ?? {}) as Kunye);
  const enSonTalep = gecmis?.musteriSayfasiTalepId ?? talep?.id ?? null;
  return {
    crmVar,
    hamAd,
    musteri: formatPersonName(hamAd) || hamAd,
    telefon: gecmis?.kunye?.phone ?? talep?.contact_phone ?? cari.phone,
    eposta: gecmis?.kunye?.email ?? talep?.contact_email ?? cari.email,
    kunye,
    enSonTalep,
    sonSatis: kayitlar.find((k) => k.personRole === "Satış")?.person ?? null,
    talepDuzenler: crmVar && Boolean(enSonTalep) && izin("crm.talep.yonet"),
    cariDuzenler: cariModulu && izin("finance.cari.yonet"),
    kayitlar,
    mesajlar,
  };
}

/** "Bilgileri düzenle" formu: CRM müşteri sayfası ve Finans müşteri çekmecesi. */
export function MusteriBilgiFormu({ talepDuzenler, cariDuzenler, enSonTalep, cari, hamAd, telefon, eposta, kunye }: {
  talepDuzenler: boolean;
  cariDuzenler: boolean;
  enSonTalep: string | null;
  cari: Cari | null;
  hamAd: string;
  telefon: string | null;
  eposta: string | null;
  kunye: Kunye;
}) {
  return (
    /* DÜZEN (2026-10): talep, teklif ve sözleşme formlarıyla aynı
       ortak düzen (components/kayit-formu.css). Eskiden bölüm
       başlıkları h3, girilen metin kalın ve zorunlu alan belirsizdi. */
    <form className="panel-form kayit-formu" action={musteriBilgileriniKaydet}>
      {talepDuzenler && enSonTalep ? <input type="hidden" name="opportunity_id" value={enSonTalep} /> : null}
      {cariDuzenler && cari ? <input type="hidden" name="party_id" value={cari.id} /> : null}
      {talepDuzenler ? (
        <>
          <p className="wide kayit-formu-bolum">İletişim</p>
          {ILETISIM_ALANLARI.map((alan) => (
            <label key={alan.anahtar} className={alan.anahtar === "customer_name" ? "wide" : undefined}>
              <span>{alan.etiket}{alan.zorunlu ? <b className="req" aria-hidden="true">*</b> : null}</span>
              <input
                name={alan.anahtar}
                type={alan.tur ?? "text"}
                required={alan.zorunlu}
                maxLength={KUNYE_EN_UZUN}
                defaultValue={(alan.anahtar === "customer_name" ? hamAd : alan.anahtar === "contact_phone" ? telefon : eposta) ?? ""}
                placeholder={alan.ornek}
              />
            </label>
          ))}
          <p className="wide kayit-formu-bolum">Künye</p>
          <p className="wide kayit-formu-not">En son talebe yazılır; müşterinin eski talepleri olduğu gibi kalır.</p>
          {KUNYE_ALANLARI.map((alan) => (
            <label key={alan.anahtar}>
              {alan.etiket}
              <input name={alan.anahtar} maxLength={KUNYE_EN_UZUN} defaultValue={kunye[alan.anahtar] ?? ""} placeholder={alan.ornek} />
            </label>
          ))}
        </>
      ) : null}
      {cariDuzenler && cari ? (
        <>
          {/* Ad, telefon ve e-posta talep ile cari arasında SENKRON
              (20261009082529): talep yetkisi varsa yukarıdaki alanlar
              cariye de yansır, burada yalnızca cariye özgü bilgiler.
              Talep yetkisi yoksa bu üç alan cariden düzenlenir ve
              taleplere yansır. */}
          <p className="wide kayit-formu-bolum">Fatura bilgileri</p>
          {!talepDuzenler ? (
            <>
              <label className="wide"><span>Ad soyad / unvan<b className="req" aria-hidden="true">*</b></span><input name="cari_ad" required minLength={2} maxLength={180} defaultValue={cari.name} /></label>
              <label>Telefon<input name="cari_telefon" type="tel" maxLength={80} defaultValue={cari.phone ?? ""} /></label>
              <label>E-posta<input name="cari_eposta" type="email" maxLength={240} defaultValue={cari.email ?? ""} /></label>
            </>
          ) : null}
          <label>Vergi no<input name="tax_number" maxLength={40} placeholder="VKN / TCKN" defaultValue={cari.tax_number ?? ""} /></label>
          <label>Vergi dairesi<input name="tax_office" maxLength={120} defaultValue={cari.tax_office ?? ""} /></label>
          <label className="wide">Adres<textarea name="address" rows={2} maxLength={500} placeholder="Fatura adresi" defaultValue={cari.address ?? ""} /></label>
        </>
      ) : null}
      <p className="wide kayit-formu-not">
        {talepDuzenler ? "Ad, telefon ve e-posta müşterinin taleplerinde, işlerinde ve carisinde birlikte güncellenir." : "Ad, telefon ve e-posta müşterinin taleplerinde ve işlerinde de güncellenir."}
      </p>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>
        <Dugme type="submit" tur="birincil">Değişiklikleri kaydet</Dugme>
      </div>
    </form>
  );
}
