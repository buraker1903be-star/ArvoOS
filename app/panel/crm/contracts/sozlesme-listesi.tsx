import { TabloBasligi } from "../tablo/tablo-basligi";
import { TabloSutunlari } from "../tablo/tablo-sutunlari";
import { tabloTercihiOku } from "../tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz, sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { Fragment, type ReactNode } from "react";
import { AnHucresi, EkHucre, GunHucresi } from "../tablo/ek-hucreler";
import { personelAdlari, yorumOzetleri } from "../tablo/liste-ek-veri";
// Liste bağlantıları tembel önyüklemeli: sayfa açılınca 60+ istek gitmesin (tembel-baglanti.tsx).
import { TakipHucresi, takipIsareti } from "../takip/takip-bilesenleri";
import { sonrakiTakipler } from "../takip/takip-sunucu";
import { simdi as simdiAn } from "../../os/genel-bakis";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { belgeGonderimYolu } from "@/lib/belge-gonderim-yolu";
import { arvoKurumuMu } from "@/lib/arvo-kurumu";
import { getWhatsappStatus } from "@/lib/whatsapp-status";
import { waMeAdresi } from "@/lib/wa-me";
import { belgeAlicisi } from "../belge-alicisi";
import { WhatsappGonderDugmesi } from "../whatsapp-gonder-dugmesi";
import { ShareSendLink } from "../share-send-link";
import { daysSince, fetchLastContacts, waitingLabel } from "../last-contact";
import { resolvePublicHost } from "@/lib/public-host";
import { formatPersonName } from "@/lib/format-name";
import { getPanelContext } from "@/lib/panel-context";
import {
  contractMessages,
  organizationBrandName,
} from "@/lib/customer-message-templates";
import { AKTIF_SOZLESME_GRUPLARI, SOZLESME_GRUP_ADLARI, type SozlesmeGrubu } from "@/lib/sozlesme-grubu";
import { CustomerCell, DateCell, MobilSatir, RepresentativeCell, ServiceCell, kisaTarih } from "../table-cells";
import { DugmeBaglanti, Girdi, Secim } from "../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { IstatistikKarti, type IstatistikKutusu, degisimYazisi, kisaPara } from "../istatistik-karti";
import { aylikDilimler, oran } from "@/lib/liste-istatistik";
import { aramaDeseni, telefonAnahtari } from "@/lib/liste-arama";
import { aralikDisiMi } from "@/lib/liste-sayfalama";
import { devamVarMi, grupAraligi } from "@/lib/sonsuz-liste";
import { SonsuzSatirlar, type SonsuzSonuc } from "../tablo/sonsuz-satirlar";
import { sozlesmeleriYukle } from "./liste-actions";
import { simdi } from "../../os/genel-bakis";
import "../crm.css";
import "../kayit-detay/kayit-detay.css";
/* Ortak CRM liste stilleri: sekmeler, aşama şeridi, süzgeç, sıkı satırlar (Talepler, Teklifler, Sözleşmeler; üçü de kendisi yüklüyor). */
import "../crm-liste.css";
import { headers } from "next/headers";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { IstatistikSeridi } from "../istatistik-seridi";
import { ListeSuzgeci, temsilciSecenekleri as suzgecSecenekleri } from "../liste-suzgeci";
import { SatirTiklama } from "../satir-tiklama";
import { modulGerek } from "@/lib/modul-kapisi";
import { KayitMenusu } from "../kayit-menusu/kayit-menusu";
import { KayitIslemleri, TUM_KAYIT_EYLEMLERI } from "../kayit-menusu/kayit-islemleri";
import type { SatirMenusu } from "../kayit-menusu/tipler";
import { sozlesmeEylemleri } from "@/lib/crm-kayit-eylemleri";
import { gunEkle } from "@/lib/crm-takip";
import { todayInIstanbul } from "@/lib/istanbul-date";

/*
  SÖZLEŞMELER LİSTESİ (2026-10): teklifler listesiyle aynı kalıp. Üstte
  başlık, altında durum şeridi (her sayı o duruma süzer, aktif
  sözleşmelerin değeri dahil); solda sözleşme tablosu (önceki sürümün
  sütunları), sağda istatistikler (imzalanma oranı, imza süresi, aylık
  imzalanan değer).

  Eskiden dört sayaç kutusu, ayrı süzgeç kartı, dokuz sütunlu tablo ve
  sayfanın en altında katlanmış bir arşiv vardı; arşivdeki operasyona
  devredilmiş sözleşmeler sözleşmeye değil Operasyon ana sayfasına
  gidiyordu. Artık her satır sözleşme detayına gider (orada "İşe git"
  var). Hangi sözleşmenin aktif sayılacağı kuralı lib/sozlesme-grubu.ts'te,
  testli; kural öncekiyle aynı.
*/

/*
  SAYFA GÖVDESİ AYRI MODÜLDE (08.12.2026, kaydırdıkça yükleme). Eskiden
  bu dosya page.tsx'ti ve liste sayfa numarasıyla geziliyordu. Sonraki
  gruplar sunucu işlemiyle (liste-actions.tsx) geliyor ve ilk grupla AYNI
  süzgeçten, sıralamadan ve satır çiziminden geçmeli; bu yüzden gövde tek
  işlevde, iki kipte: sayfa (bütün ekran) ve grup (yalnızca satırlar —
  şerit sayıları, istatistikler ve paylaşım şeridi okunmuyor).
*/
export type SozlesmeParametreleri = {
    search?: string;
    status?: string;
    temsilci?: string;
    sayfa?: string;
    /* Başlıktan sıralama (02.12.2026). */
    sirala?: string;
    yon?: string;
    share?: string;
    doc_no?: string;
    customer_name?: string;
    title?: string;
    amount?: string;
    currency?: string;
};
/** Süzgeç, arama ve sıralama: listenin baştan yüklenmesini bunlar belirler. */
export const SOZLESME_LISTE_DEGISKENLERI = ["search", "status", "temsilci", "sirala", "yon"] as const;
export function sozlesmeListeParametreleri(p: Record<string, unknown>): SozlesmeParametreleri {
  const sonuc: Record<string, string> = {};
  for (const ad of SOZLESME_LISTE_DEGISKENLERI) if (typeof p[ad] === "string" && p[ad]) sonuc[ad] = (p[ad] as string).slice(0, 200);
  return sonuc;
}
/* Görünümün satırı: sözleşme + fırsat + iş akışı alanları düz. */
type SozlesmeSatiri = {
  id: string;
  contract_no: string;
  title: string;
  amount: number;
  currency: string;
  due_date: string | null;
  status: string;
  sozlesme_grubu: SozlesmeGrubu;
  sent_at: string | null;
  signed_at: string | null;
  view_count: number;
  workflow_id: string | null;
  created_at: string;
  opportunity_id: string;
  customer_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  assigned_employee_id: string | null;
  request_details: Record<string, unknown> | null;
};
const GRUPLAR = Object.keys(SOZLESME_GRUP_ADLARI) as SozlesmeGrubu[];
const SERIT: SozlesmeGrubu[] = ["draft", "sent", "imzali", "operasyonda", "tamam"];

const GRUP_TONU: Record<SozlesmeGrubu, string> = { draft: "neutral", sent: "info", imzali: "warning", operasyonda: "success", tamam: "neutral", rejected: "danger", cancelled: "danger" };
const money = (v: number, c: string) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: c }).format(v / 100);

export async function sozlesmeSayfasi(p: SozlesmeParametreleri): Promise<ReactNode> {
  return (await sozlesmeListesi(p, null)) as ReactNode;
}
export async function sozlesmeGrubu(p: SozlesmeParametreleri, baslangic: number): Promise<SonsuzSonuc> {
  return (await sozlesmeListesi(sozlesmeListeParametreleri(p), baslangic)) as SonsuzSonuc;
}

async function sozlesmeListesi(p: SozlesmeParametreleri, parca: number | null): Promise<ReactNode | SonsuzSonuc> {
  /* Grup kipi: yalnızca satırlar (şerit, istatistik ve paylaşım okunmuyor). */
  const satirModu = parca !== null;
  const search = (p.search ?? "").trim().slice(0, 100);
  // Eski bağlantılar: ?status=signed imzalı tüm sözleşmeleri (iş açılmış ya da açılmamış) gösteriyordu.
  const status = p.status === "signed" || p.status === "arsiv" || p.status === "tumu" || GRUPLAR.includes(p.status as SozlesmeGrubu) ? p.status ?? "" : "";
  const temsilci = (p.temsilci ?? "").trim().slice(0, 80);
  const share = p.share ?? "";
  /* Sütunlar ve sıralama (02.12.2026): sıra sayfalamadan önce, süzgece uyan bütün sözleşmelere. Katalog yetkiye göre aşağıda (izin bağlamdan). */
  const docNo = p.doc_no ?? "";
  const customerName = p.customer_name ?? "";
  const { supabase, membership, organization, modules, izin, userId } = await getPanelContext();
  const sutunKatalogu = kullaniciKatalogu("crm_sozlesmeler", null, izin);
  const siralama = siralamaCoz(sutunKatalogu, p.sirala, p.yon);
  modulGerek(modules, "crm");

  /*
    LİSTE SUNUCUDA SÜZÜLÜYOR (11.10.2026) — teklif listesiyle aynı
    kalıp. Eskiden kurumun BÜTÜN sözleşmeleri fırsat kaydıyla çekilip
    bellekte süzülüyordu; üstüne bağlı iş akışlarının durumu ikinci bir
    sorguyla okunup grup hesaplanıyordu. Kayıt sayısı büyüdükçe
    yavaşlıyor, PostgREST'in satır tavanına çarptığında sessizce yanlış
    sayı gösteriyordu.

    crm_sozlesme_liste üçünü birleştiriyor ve grubu kendisi veriyor;
    istatistikler de veritabanında sayılıyor.
  */
  const desen = aramaDeseni(search);
  const telefon = telefonAnahtari(search);

  /* Süzgeçler tek yerden: liste ve sayımlar aynı kümeyi görmeli. */
  const suzulmus = (sayarak = false) => {
    let q = sayarak
      ? supabase.from("crm_sozlesme_liste").select("id", { count: "exact", head: true })
          .eq("organization_id", membership.organization_id)
      : supabase.from("crm_sozlesme_liste").select("*", { count: "exact" })
          .eq("organization_id", membership.organization_id);
    if (desen) {
      q = q.or([
        `contract_no.ilike.*${desen}*`,
        `title.ilike.*${desen}*`,
        `customer_name.ilike.*${desen}*`,
        `contact_email.ilike.*${desen}*`,
        ...(telefon ? [`telefon_rakamlari.ilike.*${telefon}*`] : []),
      ].join(","));
    }
    if (temsilci === "atanmamis") q = q.is("assigned_employee_id", null);
    else if (temsilci) q = q.eq("assigned_employee_id", temsilci);
    return q;
  };

  /* Durum süzgeci: "tumu" hepsi, "arsiv" aktif OLMAYANLAR, "signed"
     eski bağlantılar için (imzalı + operasyonda), boş ise aktifler. */
  const grupSuzgeci = (q: ReturnType<typeof suzulmus>) =>
    status === "tumu" ? q
    : status === "arsiv" ? q.not("sozlesme_grubu", "in", `(${AKTIF_SOZLESME_GRUPLARI.join(",")})`)
    : status === "signed" ? q.in("sozlesme_grubu", ["imzali", "operasyonda"])
    : status ? q.eq("sozlesme_grubu", status)
    : q.in("sozlesme_grubu", AKTIF_SOZLESME_GRUPLARI);

  const sayim = async (grup: SozlesmeGrubu) =>
    (await suzulmus(true).eq("sozlesme_grubu", grup)).count ?? 0;

  const [
    { data, error, count: suzgecSayisi },
    { data: employeeData, error: employeeError },
    { data: ozetVerisi, error: ozetHatasi },
    ...seritSayilari
  ] = await Promise.all([
    grupSuzgeci(suzulmus())
      .order(siralama?.kolon ?? "created_at", { ascending: siralama?.artan ?? false, nullsFirst: false })
      .order("created_at", { ascending: false })
      /* Son anahtar kimlik: eşit değerli satırların sırası sorgudan sorguya değişmesin, gruplar arasında satır kaybolmasın ya da yinelenmesin. */
      .order("id", { ascending: true })
      .range(...grupAraligi(parca ?? 0)),
    supabase
      .from("hr_employees")
      .select("id,full_name,can_receive_sales_requests,employment_status")
      .eq("organization_id", membership.organization_id),
    /* Sağdaki kartın sayıları veritabanından; süzgeçten bağımsız
       (kurumun tamamı), o yüzden işleve süzgeç geçmiyor. */
    satirModu ? Promise.resolve({ data: null, error: null }) : supabase.rpc("crm_sozlesme_istatistikleri", { p_organization_id: membership.organization_id }),
    ...SERIT.map((grup) => (satirModu ? Promise.resolve(0) : sayim(grup))),
  ]);
  /* Aralık dışı (liste arada kısaldı): hata değil, liste bitti. */
  const aralikDisi = aralikDisiMi(error);
  if (aralikDisi && satirModu) return { satirlar: [], devam: false };
  if (error && !aralikDisi) throw new Error("Sözleşmeler okunamadı: " + error.message);
  if (employeeError) throw new Error("Temsilciler okunamadı: " + employeeError.message);
  if (ozetHatasi) throw new Error("Sözleşme istatistikleri okunamadı: " + ozetHatasi.message);

  const representativeMap = new Map(((employeeData ?? []) as { id: string; full_name: string }[]).map((e) => [e.id, e.full_name]));
  const rows = ((aralikDisi ? [] : data ?? []) as unknown as SozlesmeSatiri[]).map((row) => ({ row, grup: row.sozlesme_grubu }));
  const devam = devamVarMi(satirModu ? null : suzgecSayisi, parca ?? 0, rows.length);

  /* Şerit sayıları: süzgeçlerle aynı kümeden, durum süzgecinden
     bağımsız. Üstteki Aktif/Kapanan/Tümü da bunlardan türüyor —
     aynı kümeyi iki kez saymak iki farklı sayı göstermenin yoluydu. */
  const seritSayi = (grup: SozlesmeGrubu) => seritSayilari[SERIT.indexOf(grup)] ?? 0;
  const aktifSayisi = AKTIF_SOZLESME_GRUPLARI.reduce((toplam, grup) => toplam + seritSayi(grup), 0);
  const tumSayi = seritSayilari.reduce((toplam, adet) => toplam + adet, 0);

  const lastContacts = await fetchLastContacts(
    supabase,
    membership.organization_id,
    [...new Set(rows.map(({ row }) => row.opportunity_id).filter(Boolean))],
  );
  /* Sonraki takip (02.12.2026): bu sayfadaki kayıtların en yakın açık
     hatırlatıcısı, kullanıcının oturumuyla (takip/takip-sunucu.ts). */
  const takipler = await sonrakiTakipler(supabase, membership.organization_id, "sozlesme", rows.map(({ row }) => row.id));
  const takipAni = new Date(simdiAn());
  /* Sütun tercihi (02.12.2026): çalışan + kurum + tablo; yalnızca bu kullanıcının görebildiği sütunlar (lib/tablo-tercihleri.ts). */
  const sutunTercihi = await tabloTercihiOku({ supabase, membership, userId }, "crm_sozlesmeler", sutunKatalogu);
  const gorunen = gorunurSutunlar(sutunKatalogu, sutunTercihi);
  const gorunur = (anahtar: string) => gorunen.some((x) => x.anahtar === anahtar);
  const [yorumlar, takipSorumlulari] = await Promise.all([
    gorunur("yorum") || gorunur("sonYazan") ? yorumOzetleri(supabase, membership.organization_id, rows.map(({ row }) => row.opportunity_id)) : Promise.resolve(new Map()),
    gorunur("takipSorumlu") ? personelAdlari(supabase, membership.organization_id, [...takipler.values()].map((x) => x.employee_id)) : Promise.resolve(new Map<string, string>()),
  ]);
  /*
    DİŞLİ MENÜSÜ (02.12.2026): taslakta bağlantı yoksa "Sözleşme linki
    oluştur", varsa "Müşteriye gönder" (detaydaki kontroller); bağlantının
    varlığı bu sayfadaki sözleşmeler için okunuyor (değeri istemciye
    gitmiyor).
  */
  const sayfaIdleri = rows.map(({ row }) => row.id);
  const { data: baglantiVerisi, error: baglantiHatasi } = sayfaIdleri.length
    ? await supabase.from("crm_contracts").select("id,share_token,imza_son_tarihi").eq("organization_id", membership.organization_id).in("id", sayfaIdleri)
    : { data: [], error: null };
  if (baglantiHatasi) throw new Error("Sözleşme bağlantıları okunamadı: " + baglantiHatasi.message);
  const baglantilar = (baglantiVerisi ?? []) as { id: string; share_token: string | null; imza_son_tarihi: string | null }[];
  const gonderilmis = new Set(baglantilar.filter((x) => x.share_token).map((x) => x.id));
  /* İmza son tarihi liste görünümünde yok; bu sayfanın sözleşmeleri için aynı küçük okumadan. */
  const imzaSonTarihleri = new Map(baglantilar.map((x) => [x.id, x.imza_son_tarihi]));
  const menuler = new Map<string, SatirMenusu>(rows.map(({ row }) => [row.id, {
    kayit: {
      tur: "sozlesme", id: row.id, no: row.contract_no,
      musteri: formatPersonName(row.customer_name) || row.customer_name || "Müşteri", konu: row.title,
      detay: `/panel/crm/contracts/${row.id}`, talepId: row.opportunity_id, isId: row.workflow_id,
    },
    eylemler: sozlesmeEylemleri({ status: row.status, isVar: Boolean(row.workflow_id), baglantiVar: gonderilmis.has(row.id) }, izin),
  }]));

  /* İmza bağlantısı hazır şeridi: bağlantı oluşturulunca buraya ?share= ile
     dönülüyor (contract-actions.ts). Kendi numarasını bağlamamış kurumda
     WhatsApp eski usul (lib/belge-gonderim-yolu.ts). */
  let paylasim: React.ReactNode = null;
  if (share && !satirModu) {
    const waDurum = await getWhatsappStatus(membership.organization_id);
    const gonderimYolu = belgeGonderimYolu({
      kendiNumarasiBagli: waDurum.connected && waDurum.status !== "disabled",
      arvoKurumu: await arvoKurumuMu(supabase, membership.organization_id),
    });
    // Eski usul bağlantısının alıcısı; telefon URL'ye taşınmıyor (gerekçe: alici-telefonu.ts).
    const alici = await belgeAlicisi(supabase, membership.organization_id, "contract", share);
    const publicHost = await resolvePublicHost(supabase, membership.organization_id);
    const shareUrl = `https://${publicHost}/sozlesme/${share}`;
    /*
      TASLAKTA BURADAN GÖNDERİM YOK (02.12.2026). Şerit eskiden bağlantı
      üretilince açılıyordu ve "E-posta / WhatsApp ile gönder" kontrol
      sormadan sözleşmeyi "Gönderildi"ye alıyordu. Artık hiçbir işlem
      buraya dönmüyor; eski bir adresle gelinirse taslakta tek düğme
      "Müşteriye gönder" (detaydaki kontroller).
    */
    const { data: serittekiSozlesme, error: seritHatasi } = await supabase.from("crm_contracts").select("id,status").eq("organization_id", membership.organization_id).eq("share_token", share.slice(0, 200)).maybeSingle();
    if (seritHatasi) throw new Error("Sözleşme okunamadı: " + seritHatasi.message);
    const seritTaslak = serittekiSozlesme?.status === "draft" ? String(serittekiSozlesme.id) : null;
    const messages = contractMessages({
      organizationName: organizationBrandName({ slug: organization.slug, displayName: organization.display_name, legalName: organization.name }),
      customerName,
      documentNo: docNo,
      title: p.title,
      formattedAmount: p.amount ? money(Number(p.amount), p.currency || "TRY") : undefined,
      url: shareUrl,
    });
    paylasim = (
      <section className="teklif-paylasim" aria-label="İmza bağlantısı hazır">
        <span className="teklif-paylasim-ikon" aria-hidden="true">✓</span>
        <div className="teklif-paylasim-metin">
          <b>İmza bağlantısı hazır{docNo ? ` · ${docNo}` : ""}{seritTaslak ? " · müşteriye gönderilmedi" : ""}</b>
          <small title={shareUrl}>{shareUrl.replace(/^https:\/\//, "")}</small>
        </div>
        <div className="talep-iletisim">
          {seritTaslak ? (
            <DugmeBaglanti boyut="sik" href={`/panel/crm/contracts/${seritTaslak}?islem=gonder`}>Müşteriye gönder</DugmeBaglanti>
          ) : (<>
          <ShareSendLink kind="contract" token={share} className={dugmeSinifi({ boyut: "sik" })} href={`mailto:${encodeURIComponent(alici.eposta ?? "")}?subject=${encodeURIComponent(messages.subject)}&body=${encodeURIComponent(messages.email)}`}>
            E-posta ile gönder
          </ShareSendLink>
          {gonderimYolu === "panel" ? (
            <WhatsappGonderDugmesi kind="contract" token={share} musteriAdi={customerName} className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} />
          ) : (
            <ShareSendLink kind="contract" token={share} className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} newTab href={waMeAdresi(alici.telefon, messages.whatsapp)}>
              WhatsApp ile gönder
            </ShareSendLink>
          )}
          </>)}
          <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} target="_blank" rel="noreferrer" href={shareUrl}>Önizle</a>
          <DugmeBaglanti tur="sessiz" boyut="sik" href="/panel/crm/contracts" aria-label="Kapat">✕</DugmeBaglanti>
        </div>
      </section>
    );
  }

  /* Süzgeç değişince liste baştan yükleniyor (eskiden sayfa başa dönüyordu: üçüncü sayfadayken "İmzalı"ya
     basan kullanıcı boş sayfaya düşüyordu). */
  const adres = (ek: { status?: string; temsilci?: string; sirala?: string; yon?: string }) => {
    const q = new URLSearchParams();
    const d = ek.status ?? status;
    const t = ek.temsilci ?? temsilci;
    if (search) q.set("search", search);
    if (d) q.set("status", d);
    if (t) q.set("temsilci", t);
    /* Sıralama süzgeçlerle taşınır; değişince sayfa başa döner. */
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { q.set("sirala", sr); q.set("yon", ek.sirala ? (ek.yon ?? "artan") : siralama?.artan ? "artan" : "azalan"); }
    const s = q.toString();
    return s ? `/panel/crm/contracts?${s}` : "/panel/crm/contracts";
  };
  /*
    İSTATİSTİKLER (sağ kart). Eskiden burada temsilcilere göre dağılım
    vardı; temsilci süzgeci listenin üstüne geldi. Sayılar tüm
    sözleşmelerden, süzgeçten bağımsız.
  */
  const an = simdi();
  /* Özet jsonb: ham sayılar veritabanından, etiketleme burada. */
  const ozet = (ozetVerisi ?? {}) as {
    toplam?: number; son30?: number; onceki30?: number; imzalanan?: number; kapanan?: number;
    imza_suresi_gun?: number | null; imza_suresi_adet?: number;
    imza_bekleyen?: number; imza_bekleyen_gec?: number; aktif_deger?: number;
    aylik?: { ay: string; adet: number; toplam: number }[];
    hizmetler?: { ad: string; adet: number }[];
    temsilciler?: string[];
  };
  const sayiAl = (deger: number | null | undefined) => Number(deger ?? 0);
  const son30 = sayiAl(ozet.son30);
  const onceki30 = sayiAl(ozet.onceki30);
  const degisim = onceki30 ? Math.round(((son30 - onceki30) / onceki30) * 100) : null;
  const imzalananSayisi = sayiAl(ozet.imzalanan);
  const kapananSayi = sayiAl(ozet.kapanan);
  const imzaOrani = oran(imzalananSayisi, imzalananSayisi + kapananSayi);
  /* Gün kesirli: çoğu sözleşme gönderildiği gün imzalanıyor, tam güne
     yuvarlanınca kart "0 gün" yazıyordu. Hiç ölçüm yoksa null. */
  const imzaSuresiAdet = sayiAl(ozet.imza_suresi_adet);
  const ortalamaImza = ozet.imza_suresi_gun === null || ozet.imza_suresi_gun === undefined
    ? null
    : Number(ozet.imza_suresi_gun);
  const imzaBekleyenSayisi = sayiAl(ozet.imza_bekleyen);
  const imzaBekleyenGec = sayiAl(ozet.imza_bekleyen_gec);
  const aylikImza = aylikDilimler(ozet.aylik ?? [], 6, an);
  /* Temsilci seçimi: satış talebi alabilen aktif personel ve
     sözleşmelerde adı geçen herkes — ikincisi de özetten. */
  const atananlar = new Set(ozet.temsilciler ?? []);
  const temsilciSecenekleri = ((employeeData ?? []) as { id: string; full_name: string; can_receive_sales_requests: boolean; employment_status: string }[])
    .filter((e) => (e.employment_status === "active" && e.can_receive_sales_requests) || atananlar.has(e.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  const filtered = Boolean(search || temsilci || status);
  /*
    Şerit sayıları arama ve temsilci süzgecini de uyguluyor: aramada sonuç
    yoksa tumSayi 0 olur. Eskiden boş durum bu yüzden "Henüz sözleşme yok" ve
    "ilk kaydı oluşturun" diyordu (17.12.2026, önizlemede ölçüldü); kayıt
    var, yalnızca eşleşmiyor. "Henüz" yalnızca süzgeçsiz boşlukta.
  */
  const hicKayitYok = tumSayi === 0 && !search && !temsilci;
  const seciliEtiket = status === "signed" ? "İmzalı" : GRUPLAR.includes(status as SozlesmeGrubu) ? SOZLESME_GRUP_ADLARI[status as SozlesmeGrubu] : null;

  /* Kurucu konsolu kapsam dışında: istatistik kartı ve önceki süzgeç satırı orada kalıyor (Talepler'deki konuSutunu ile aynı kural). */
  const musteriPaneli = !isManagementHost(hostFromHeaders(await headers()));
  /* Dört ana metrik: müşteri panelinde başlığın altındaki şeritte, konsolda sağdaki kartta (aynı değerler, aynı kapsam). */
  const istatKutulari: IstatistikKutusu[] = [
      { ad: "Son 30 gün", deger: String(son30), alt: degisimYazisi(degisim) ?? "yeni sözleşme", ton: degisim !== null && degisim < 0 ? "uyari" : degisim !== null ? "arti" : undefined },
      { ad: "İmzalanma oranı", deger: imzaOrani === null ? "—" : `%${imzaOrani}`, alt: `${imzalananSayisi} imzalı · ${kapananSayi} red/iptal` },
      { ad: "Ortalama imza süresi", deger: ortalamaImza === null ? "—" : ortalamaImza < 1 ? "Aynı gün" : `${Math.round(ortalamaImza)} gün`, alt: `gönderimden imzaya · ${imzaSuresiAdet} sözleşme` },
      { ad: "İmza bekleyen", deger: String(imzaBekleyenSayisi), alt: imzaBekleyenGec ? `${imzaBekleyenGec} tanesi 7+ gündür` : "hepsi 7 günden yeni", ton: imzaBekleyenGec ? "uyari" : undefined },
    ];

  /* Satır çizimi tek yerde: ilk grup ve kaydırdıkça gelenler aynı işlevden. */
  const satirCiz = ({ row, grup }: (typeof rows)[number]) => {
  const repId = row.assigned_employee_id;
  const representativeName = repId ? (representativeMap.get(repId) ?? "Pasif personel") : null;
  const gecikti = grup === "sent" && (daysSince(row.sent_at) ?? 0) >= 7;
  const alt =
    grup === "sent" ? (row.view_count ? `${waitingLabel(row.sent_at) ?? ""} · ${row.view_count} kez görüldü` : `${waitingLabel(row.sent_at) ?? ""} · açılmadı`)
    /* İmza artık iş açmıyor (08.12.2026): imzalı ve işi olmayan sözleşme operasyona devri bekliyor. */
    : grup === "imzali" ? "Operasyona devir bekliyor"
    : null;
  /* İmza durumu sözleşmenin durumundan ve görüntülenmesinden (detaydaki aşama çizgisiyle aynı adımlar). */
  const imzaDurumu = ["signed", "completed"].includes(row.status) ? "İmzalandı" : row.status === "rejected" ? "Reddedildi" : row.status === "cancelled" ? "İptal edildi" : row.status === "sent" ? (row.view_count ? "Görüldü" : "İmzaya gönderildi") : "Gönderilmedi";
  const hucreler: Record<string, React.ReactNode> = {
    no: (<td className="crm-table-mono" data-label="Sözleşme No">
        <Link className="crm-row-link" data-tam-sayfa="" href={`/panel/crm/contracts/${row.id}`} aria-label={`${row.contract_no} sözleşmesini aç`}>{row.contract_no}</Link>
      </td>),
    musteri: <CustomerCell name={row.customer_name ?? undefined} phone={row.contact_phone} email={row.contact_email} href={`/panel/crm/contracts/${row.id}`} baglanti="kayit" />,
    hizmet: <ServiceCell service={String(row.request_details?.service_type ?? "")} />,
    temsilci: <RepresentativeCell name={representativeName} />,
    tutar: <td data-label="Tutar" className="crm-col-amount">{money(Number(row.amount), row.currency || "TRY")}</td>,
    durum: (<td data-label="Durum">
        <span className="status-pill" data-tone={GRUP_TONU[grup]}>{SOZLESME_GRUP_ADLARI[grup]}</span>
        {alt ? <small className={gecikti || grup === "imzali" ? "crm-waiting is-late" : "crm-waiting"}>{alt}</small> : null}
      </td>),
    teslim: <DateCell label="Teslim" value={row.due_date} />,
    takip: <TakipHucresi takip={takipler.get(row.id)} temas={lastContacts.get(row.opportunity_id)} simdi={takipAni} />,
    yorum: <EkHucre etiket="Yorum sayısı">{yorumlar.get(row.opportunity_id)?.sayi ?? 0}</EkHucre>,
    sonYazan: <EkHucre etiket="Son yorumu yazan" bos={!yorumlar.get(row.opportunity_id)}>{yorumlar.get(row.opportunity_id)?.sonYazan ?? "—"}</EkHucre>,
    kayit: <AnHucresi etiket="Kayıt tarihi" an={row.created_at} />,
    takipSorumlu: <EkHucre etiket="Takip sorumlusu" bos={!takipler.get(row.id)}>{takipSorumlulari.get(takipler.get(row.id)?.employee_id ?? "") ?? "—"}</EkHucre>,
    imzaDurumu: <EkHucre etiket="İmza durumu">{imzaDurumu}</EkHucre>,
    imzaSon: <GunHucresi etiket="İmza son tarihi" gun={imzaSonTarihleri.get(row.id)} />,
    imzaTarihi: <AnHucresi etiket="İmza tarihi" an={row.signed_at} />,
  };
  return (
    <tr key={row.id}>
      {gorunen.map((sutun) => <Fragment key={sutun.anahtar}>{hucreler[sutun.anahtar]}</Fragment>)}
      <td className="crm-table-actions"><KayitMenusu {...menuler.get(row.id)!} /></td>
      <MobilSatir
        tamSayfa
        href={`/panel/crm/contracts/${row.id}`}
        baslik={formatPersonName(row.customer_name) || "—"}
        durum={{ etiket: SOZLESME_GRUP_ADLARI[grup], ton: GRUP_TONU[grup] }}
        alt={[String(row.request_details?.service_type ?? "").trim() || "Hizmet belirtilmedi", representativeName ? formatPersonName(representativeName) : "Atanmamış"]}
        isaretler={[
          { metin: money(Number(row.amount), row.currency || "TRY"), ton: "guclu" },
          takipIsareti(takipler.get(row.id), takipAni),
          { metin: row.contract_no, ton: "sessiz" },
          alt ? { metin: alt, ton: gecikti || grup === "imzali" ? "uyari" : "bilgi" } : null,
          row.due_date ? { metin: `Teslim ${kisaTarih(row.due_date)}`, ton: "sessiz" } : null,
        ]}
      />
    </tr>
  );
  };
  /* Kaydırdıkça yükleme anahtarı: süzgeç, arama, sıralama değişince liste baştan. */
  const listeAnahtari = SOZLESME_LISTE_DEGISKENLERI.map((ad) => `${ad}=${p[ad] ?? ""}`).join("&");
  if (satirModu) return { satirlar: rows.map((r) => [r.row.id, satirCiz(r)] as [string, ReactNode]), devam };

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">CRM</small>
          <h1>Sözleşmeler</h1>
        </div>
        <div className="talep-bas-eylem">
          {/* Sözleşme tekliften ya da talepten hazırlanıyor; buradan oluşturulmuyor. */}
          <DugmeBaglanti tur="ikincil" href="/panel/crm/proposals">Tekliflere git</DugmeBaglanti>
        </div>
      </header>

      {musteriPaneli ? <IstatistikSeridi kapsam="tüm sözleşmeler" kutular={istatKutulari} /> : null}

      {paylasim}

      <nav className="kayit-serit talep-serit" aria-label="Duruma göre süz">
        <dl>
          {SERIT.map((grup) => (
            <div key={grup} className={status === grup ? "is-active" : undefined}>
              <dt>{SOZLESME_GRUP_ADLARI[grup]}</dt>
              <dd><Link href={adres({ status: grup })} aria-current={status === grup ? "page" : undefined}>{seritSayi(grup)}</Link></dd>
            </div>
          ))}
          {/* Geciken ve aktif değer artık özetten: ikisi de kurumun
              tamamına göre, şeritteki sayımlar ise süzgece göre. İkisini
              aynı kümeden hesaplamak için listeyi baştan sona okumak
              gerekiyordu. */}
          <div><dt>7+ gündür imza bekleyen</dt><dd className={imzaBekleyenGec ? "talep-uyari" : undefined}>{imzaBekleyenGec}</dd></div>
          <div className="cari-bakiye"><dt>Aktif sözleşme değeri</dt><dd>{money(sayiAl(ozet.aktif_deger), "TRY")}</dd></div>
        </dl>
      </nav>

      <div className={musteriPaneli ? "talep-izgara ekip-izgara liste-tek" : "talep-izgara personel-iki ekip-izgara"}>
        <section className="panel-card talep-bilgi" aria-label="Sözleşme listesi">
          {/* Müşteri paneli: üç listenin ortak süzgeç satırı (liste-suzgeci.tsx); konsol önceki satırı koruyor. */}
          {musteriPaneli ? (
            <ListeSuzgeci
              eylem="/panel/crm/contracts"
              sekmeler={[
                { etiket: "Aktif", sayi: aktifSayisi, href: adres({ status: "" }), aktif: !status },
                { etiket: "Kapanan", sayi: tumSayi - aktifSayisi, href: adres({ status: "arsiv" }), aktif: status === "arsiv" },
                { etiket: "Tümü", sayi: tumSayi, href: adres({ status: "tumu" }), aktif: status === "tumu" },
              ]}
              durumEtiketi={seciliEtiket || null}
              gizli={[
                ...(status ? [["status", status] as [string, string]] : []),
                ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
              ]}
              temsilci={{ deger: temsilci, secenekler: suzgecSecenekleri(temsilciSecenekleri.map((e) => ({ id: e.id, ad: formatPersonName(e.full_name) }))) }}
              arama={{ ad: "search", deger: search, ipucu: "Sözleşme no, müşteri, konu ara", etiket: "Sözleşme / müşteri ara" }}
            />
          ) : (
          <div className="ekip-suzgec talep-suzgec">
            <Link href={adres({ status: "" })} className={!status ? "is-active" : undefined}>Aktif <small>{aktifSayisi}</small></Link>
            <Link href={adres({ status: "arsiv" })} className={status === "arsiv" ? "is-active" : undefined}>Kapanan <small>{tumSayi - aktifSayisi}</small></Link>
            <Link href={adres({ status: "tumu" })} className={status === "tumu" ? "is-active" : undefined}>Tümü <small>{tumSayi}</small></Link>
            {seciliEtiket ? <span className="talep-suzgec-etiket">{seciliEtiket}</span> : null}
            {/* Temsilci süzgeci eskiden sağdaki temsilci kartındaydı; o kartın
                yerini istatistikler aldı, süzgeç buraya geldi. */}
            <form action="/panel/crm/contracts" className="talep-ara talep-ara--secimli" role="search">
              {status ? <input type="hidden" name="status" value={status} /> : null}
              {siralama ? <><input type="hidden" name="sirala" value={siralama.anahtar} /><input type="hidden" name="yon" value={siralama.artan ? "artan" : "azalan"} /></> : null}
              <Secim etiket="Satış temsilcisi" etiketGizli otomatikGonder name="temsilci" defaultValue={temsilci} className="talep-temsilci-sec">
                <option value="">Tüm temsilciler</option>
                <option value="atanmamis">Atanmamış</option>
                {temsilciSecenekleri.map((e) => (
                  <option key={e.id} value={e.id}>{formatPersonName(e.full_name)}</option>
                ))}
              </Secim>
              <Girdi etiket="Sözleşme / müşteri ara" etiketGizli name="search" defaultValue={search} placeholder="Sözleşme no, müşteri, konu ara" />
            </form>
          </div>
          )}

          {rows.length ? (
            /* Önceki sürümün sütunları; satırın tamamı ilk hücredeki
               bağlantıyla tıklanır (panel-premium.css). */
            <div className="talep-tablo">
              <table className="crm-data-table" data-tablo="crm_sozlesmeler" data-cols="contracts">
                <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={(anahtar) => adres(sonrakiSiralama(siralama, anahtar))} />
                <tbody>
                  {rows.map(satirCiz)}
                  <SonsuzSatirlar
                    key={listeAnahtari}
                    yukle={sozlesmeleriYukle.bind(null, sozlesmeListeParametreleri(p))}
                    baslangicIdleri={rows.map(({ row }) => row.id)}
                    devam={devam}
                    sutunSayisi={gorunen.length + 2}
                    birim="sözleşme"
                  />
                </tbody>
              </table>
              <SatirTiklama tamSayfa />
              <TabloSutunlari tablo="crm_sozlesmeler" katalog={sutunKatalogu} baslangic={sutunTercihi} />
              {/* Çekmeceler bütün işlemler için: kaydırdıkça gelen satırlar ilk grupta olmayan bir işlem taşıyabilir. Görünürlüğü menü, son sözü sunucu söylüyor. */}
              <KayitIslemleri tur="sozlesme" varsayilanTarih={gunEkle(todayInIstanbul(takipAni), 1)} eylemler={TUM_KAYIT_EYLEMLERI} />
            </div>
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{hicKayitYok ? "Henüz sözleşme yok" : filtered ? "Eşleşen sözleşme yok" : "Aktif sözleşme yok"}</h2>
              <p>
                {hicKayitYok
                  ? "Sözleşmeler kabul edilen bir tekliften “Sözleşmeye dönüştür” ile ya da talep sayfasındaki “Direkt sözleşme” ile hazırlanır."
                  : filtered
                    ? "Aramayı veya süzgeci değiştirip yeniden deneyin."
                    : "İmza bekleyen ya da işi açılmamış sözleşme yok. Operasyona devredilen, tamamlanan, reddedilen ve iptal edilenler “Kapanan”da."}
              </p>
              <div className="crm-empty-actions">
                {filtered ? <DugmeBaglanti tur="ikincil" href="/panel/crm/contracts">Süzgeci temizle</DugmeBaglanti> : null}
                {hicKayitYok ? <DugmeBaglanti href="/panel/crm/proposals">Tekliflere git</DugmeBaglanti> : null}
              </div>
            </div>
          )}
        </section>

        {musteriPaneli ? null : <IstatistikKarti
          kapsam="tüm sözleşmeler"
          kutular={istatKutulari}
          gruplar={[
            { baslik: "Son 6 ay · imzalanan değer", satirlar: aylikImza.map((ay) => ({ ad: `${ay.ad} · ${ay.adet} sözleşme`, adet: ay.toplam, etiket: kisaPara(ay.toplam) })) },
            /* "Hizmet türüne göre" 03.11.2026'da kalktı (kurum sahibinin isteği): hizmet dağılımı Talepler'de; burada tek kart, aylık değer. */
          ]}
        />}
      </div>
    </main>
  );
}
