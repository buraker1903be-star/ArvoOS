import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { TALEP_ACIK_ASAMALARI } from "@/lib/talep-asamalari";
import { gunlukSeriDilimler } from "@/lib/gunluk-seri";
import { takipSuzgeci } from "@/lib/crm-takip";
import { GenelBakis, SeriKarti, simdi } from "../../os/genel-bakis";
import "../crm.css";
import "./genel-bakis.css";
import { modulGerek } from "@/lib/modul-kapisi";
import { BugunTakipTablosu } from "../takip/bugun-takip-tablosu";
import { bugunVeGecikenTakipler, type GenelBakisTakibi } from "../takip/takip-sunucu";

/*
  CRM GENEL BAKIŞ (02.12.2026, onaylı Genel Bakış tasarımı). Satışçının
  günü yukarıdan aşağı: Bugün ve geciken takipler (asıl iş) · üç sayı
  kartı (Yeni talepler, Yanıt bekleyen teklifler, İmza bekleyen
  sözleşmeler; her biri SÜZÜLMÜŞ listeye gider) · en altta kompakt
  "Son 14 gün · Yeni talepler" grafiği.

  Eskiden (2026-10 şablonu) üstte grafik, altında dört liste kartı vardı
  (yeni talepler, yanıt bekleyen teklifler, imza bekleyen sözleşmeler,
  son imzalananlar; her biri altı satır) ve telefonda bir görünüm
  seçicisi (GorunumSecici). Onaylı tasarımda listeler yok: satırlar
  zaten süzülmüş listede, kart oraya tek dokunuşla götürüyor. "Son
  imzalananlar" kartı kalktı; imzalılar Sözleşmeler → İmzalı'da.

  KARTIN SAYISI GİDİLEN LİSTENİN SAYISIDIR (AGENTS.md "Liste
  sayfaları"). Sayılar listelerin okuduğu kaynaktan, aynı süzgeçle
  sayılıyor: Talepler'in Aktif görünümü (crm_talep_suz + açık
  aşamalar), Teklifler'in "Gönderildi" grubu (crm_teklif_liste ·
  teklif_grubu = sent) ve Sözleşmeler'in "Gönderildi" grubu
  (crm_sozlesme_liste · sozlesme_grubu = sent). Eskiden kartlar
  crm_genel_bakis_ozeti'nin bekleyen_teklif sayısını yazıyordu: o sayı
  `status = 'sent'` sayar, liste ise grup sütununa bakar (süresi dolmuş
  gönderilmiş teklif listede "Süresi doldu" grubunda) — kartta 3, tıklanan
  listede 2 görünebilirdi. Grafik serisi yine özet işlevinden (Türkiye
  gününe göre dilimli).
*/

const NEW_STAGES = TALEP_ACIK_ASAMALARI;
const IMZALI = ["signed", "completed"] as const;

type SearchParams = Promise<{ takip?: string }>;

export default async function CrmOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await getPanelContext();
  const { supabase, membership, modules } = context;
  modulGerek(modules, "crm");
  const organizationId = membership.organization_id;
  const suzgec = takipSuzgeci((await searchParams).takip);

  const [
    { count: yeniTalep, error: talepError },
    { count: bekleyenTeklif, error: teklifError },
    { count: bekleyenSozlesme, error: sozlesmeError },
    { data: ozetVerisi, error: ozetError },
  ] = await Promise.all([
    /* Talepler listesinin varsayılan (Aktif) görünümüyle aynı: süzgeçsiz crm_talep_suz + açık aşamalar. */
    supabase.rpc("crm_talep_suz", { p_org: organizationId, p_desen: null, p_telefon: null, p_temsilci: null }, { count: "exact" })
      .select("id").in("stage", [...NEW_STAGES]).range(0, 0),
    supabase.from("crm_teklif_liste").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("teklif_grubu", "sent"),
    supabase.from("crm_sozlesme_liste").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("sozlesme_grubu", "sent"),
    supabase.rpc("crm_genel_bakis_ozeti", {
      p_organization_id: organizationId,
      p_yeni_asamalar: [...NEW_STAGES],
      p_imzali: [...IMZALI],
    }),
  ]);
  /* Okunamayan kart "0" yazmaz: o sayı bir sonuç, "—" ve uyarı satırı (AGENTS.md "Okunamayan sorgu denetimi"). */
  const uyari: string[] = [];
  if (talepError) { console.error("[crm-genel-bakis] talepler", talepError.message); uyari.push("Yeni talepler"); }
  if (teklifError) { console.error("[crm-genel-bakis] teklifler", teklifError.message); uyari.push("Yanıt bekleyen teklifler"); }
  if (sozlesmeError) { console.error("[crm-genel-bakis] sözleşmeler", sozlesmeError.message); uyari.push("İmza bekleyen sözleşmeler"); }
  if (ozetError) { console.error("[crm-genel-bakis] özet", ozetError.message); uyari.push("Son 14 gün grafiği"); }

  const ozet = (ozetVerisi ?? {}) as { seri?: { gun: string; adet: number }[] };
  const seri = gunlukSeriDilimler(ozet.seri ?? [], simdi());

  /*
    BUGÜN VE GECİKEN TAKİPLER (02.12.2026, CRM 2. etap): Takvim
    navigasyondan çıktı, satışçının günü buradan başlıyor. Okunamazsa
    sayfa düşmüyor; bölüm "okunamadı" yazıyor (boş "takip yok" DEMİYOR).
  */
  const takipAni = new Date(simdi());
  let takip: { takipler: GenelBakisTakibi[]; toplam: number; gecikmis: number } = { takipler: [], toplam: 0, gecikmis: 0 };
  let takipHatasi = false;
  try {
    takip = await bugunVeGecikenTakipler(context, takipAni, { suzgec });
  } catch (hata) {
    console.error("[crm-genel-bakis] takipler", hata);
    takipHatasi = true;
  }

  const kartlar: { anahtar: string; baslik: string; sayi: number | null; href: string; simge: "talep" | "teklif" | "sozlesme" }[] = [
    { anahtar: "talep", baslik: "Yeni talepler", sayi: talepError ? null : yeniTalep ?? 0, href: "/panel/crm", simge: "talep" },
    { anahtar: "teklif", baslik: "Yanıt bekleyen teklifler", sayi: teklifError ? null : bekleyenTeklif ?? 0, href: "/panel/crm/proposals?status=sent", simge: "teklif" },
    { anahtar: "sozlesme", baslik: "İmza bekleyen sözleşmeler", sayi: sozlesmeError ? null : bekleyenSozlesme ?? 0, href: "/panel/crm/contracts?status=sent", simge: "sozlesme" },
  ];

  return (
    <GenelBakis baslik="Genel Bakış" ust="CRM" sinif="crm-genel" uyari={uyari}>
      <BugunTakipTablosu takipler={takip.takipler} toplam={takip.toplam} gecikmis={takip.gecikmis} suzgec={suzgec} simdi={takipAni} hata={takipHatasi} />
      <nav className="crm-genel-kartlar" aria-label="Bekleyen işler">
        {kartlar.map((k) => (
          <Link key={k.anahtar} className="panel-card crm-genel-kart" href={k.href}>
            <span className="crm-genel-kart-simge" aria-hidden="true"><KartSimgesi ad={k.simge} /></span>
            <span className="crm-genel-kart-metin">
              <span>{k.baslik}</span>
              <strong>{k.sayi === null ? "—" : k.sayi}</strong>
            </span>
            <span className="crm-genel-kart-ok" aria-hidden="true">→</span>
          </Link>
        ))}
      </nav>
      <div className="crm-genel-seri">
        <SeriKarti baslik="Son 14 gün · Yeni talepler" alt="Günlük yeni talep" seri={seri} adet="talep" hata={Boolean(ozetError)} bos="Son 14 günde yeni talep yok. Talep girildiğinde günlük dağılım burada çizilir." />
      </div>
    </GenelBakis>
  );
}

function KartSimgesi({ ad }: { ad: "talep" | "teklif" | "sozlesme" }) {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {ad === "talep" ? <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></>
        : ad === "teklif" ? <><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.5" /></>
        : <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5" /><path d="M14 3v5h5v4" /><path d="m14 19 2 2 4-4" /><path d="M9 13h4" /></>}
    </svg>
  );
}
