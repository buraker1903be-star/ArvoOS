import { TabloBasligi } from "../tablo/tablo-basligi";
import { TabloSutunlari } from "../tablo/tablo-sutunlari";
import { tabloTercihiOku } from "../tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz, sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { Fragment, type ReactNode } from "react";
import { AnHucresi, EkHucre } from "../tablo/ek-hucreler";
import { personelAdlari, yorumOzetleri } from "../tablo/liste-ek-veri";
// Liste bağlantıları tembel önyüklemeli: sayfa açılınca 60+ istek gitmesin (tembel-baglanti.tsx).
import { TakipHucresi, takipIsareti } from "../takip/takip-bilesenleri";
import { sonrakiTakipler } from "../takip/takip-sunucu";
import { simdi as simdiAn } from "../../os/genel-bakis";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { statusTone } from "@/lib/status-tone";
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
  organizationBrandName,
  proposalMessages,
} from "@/lib/customer-message-templates";
import { TEKLIF_GRUP_ADLARI, type TeklifGrubu } from "@/lib/teklif-grubu";
import { aramaDeseni, telefonAnahtari } from "@/lib/liste-arama";
import { aralikDisiMi } from "@/lib/liste-sayfalama";
import { devamVarMi, grupAraligi } from "@/lib/sonsuz-liste";
import { SonsuzSatirlar, type SonsuzSonuc } from "../tablo/sonsuz-satirlar";
import { teklifleriYukle } from "./liste-actions";
import { CustomerCell, DateCell, MobilSatir, RepresentativeCell, ServiceCell, kisaTarih } from "../table-cells";
import { DugmeBaglanti, Girdi, Secim } from "../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { IstatistikKarti, type IstatistikKutusu, degisimYazisi, kisaPara, tamPara } from "../istatistik-karti";
import { aylikDilimler, oran } from "@/lib/liste-istatistik";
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
import { teklifEylemleri } from "@/lib/crm-kayit-eylemleri";
import { gunEkle } from "@/lib/crm-takip";
import { todayInIstanbul } from "@/lib/istanbul-date";

/*
  TEKLİFLER LİSTESİ (2026-10): talepler listesiyle aynı kalıp. Üstte
  başlık, altında durum şeridi (her sayı o duruma süzer, aktif tekliflerin
  toplam değeri dahil); solda teklif tablosu (önceki sürümün sütunları),
  sağda istatistikler (son 30 gün, kabul oranı, aylık teklif değeri).

  Eskiden dört sayaç kutusu, ayrı süzgeç kartı, dokuz sütunlu tablo ve
  sayfanın en altında katlanmış bir arşiv vardı. Üç de hata vardı:
  - Arama veritabanında yalnızca teklif no ve başlıkta yapılıyordu; müşteri
    adıyla arayınca liste boş geliyordu (sonradan yapılan müşteri araması
    zaten daralmış satırlara uygulanıyordu).
  - Durumu "expired" olan teklifler ne aktif listede ne arşivde vardı.
  - Yeni revizyonla değişen eski teklifler aktif listede kalıyordu.
  Artık tüm teklifler tek sorguyla okunuyor ve gruplama saf bir fonksiyonda
  (lib/teklif-grubu.ts, testli).
*/

/*
  SAYFA GÖVDESİ AYRI MODÜLDE (08.12.2026, kaydırdıkça yükleme). Eskiden
  bu dosya page.tsx'ti ve liste sayfa numarasıyla geziliyordu. Sonraki
  gruplar sunucu işlemiyle (liste-actions.tsx) geliyor ve ilk grupla AYNI
  süzgeçten, sıralamadan ve satır çiziminden geçmeli; bu yüzden gövde tek
  işlevde, iki kipte: sayfa (bütün ekran) ve grup (yalnızca satırlar —
  şerit sayıları, istatistikler ve paylaşım şeridi okunmuyor).
*/
export type TeklifParametreleri = {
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
export const TEKLIF_LISTE_DEGISKENLERI = ["search", "status", "temsilci", "sirala", "yon"] as const;
export function teklifListeParametreleri(p: Record<string, unknown>): TeklifParametreleri {
  const sonuc: Record<string, string> = {};
  for (const ad of TEKLIF_LISTE_DEGISKENLERI) if (typeof p[ad] === "string" && p[ad]) sonuc[ad] = (p[ad] as string).slice(0, 200);
  return sonuc;
}
/* Görünümün satırı: teklif + fırsat alanları düz. Eski Proposal tipi
   gömülü crm_opportunities nesnesini taşıyordu; görünümde o alanlar
   satırın kendisinde. */
type TeklifSatiri = {
  id: string;
  teklif_grubu: TeklifGrubu;
  customer_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  assigned_employee_id: string | null;
  request_details: Record<string, unknown> | null;
  proposal_no: string;
  title: string;
  amount: number;
  currency: string;
  valid_until: string | null;
  status: string;
  sent_at: string | null;
  view_count: number;
  created_at: string;
  revision_no: number;
  superseded_by: string | null;
  archived_at: string | null;
  archive_reason: string | null;
  opportunity_id: string;
};
/** Adresteki durum değeri; eski bağlantılar (?status=sent) çalışmaya devam ediyor. */
const DURUMLAR = ["", "draft", "sent", "accepted", "rejected", "expired", "arsiv", "tumu"] as const;
const SERIT: TeklifGrubu[] = ["draft", "sent", "accepted", "rejected", "expired"];

const money = (v: number, c: string) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: c }).format(v / 100);
const GRUP_TONU: Record<TeklifGrubu, string> = { draft: "neutral", sent: "info", accepted: "success", rejected: "danger", expired: "warning", eski: "neutral", arsiv: "neutral" };

export async function teklifSayfasi(p: TeklifParametreleri): Promise<ReactNode> {
  return (await teklifListesi(p, null)) as ReactNode;
}
export async function teklifGrubu(p: TeklifParametreleri, baslangic: number): Promise<SonsuzSonuc> {
  return (await teklifListesi(teklifListeParametreleri(p), baslangic)) as SonsuzSonuc;
}

async function teklifListesi(p: TeklifParametreleri, parca: number | null): Promise<ReactNode | SonsuzSonuc> {
  /* Grup kipi: yalnızca satırlar (şerit, istatistik ve paylaşım okunmuyor). */
  const satirModu = parca !== null;
  const search = (p.search ?? "").trim().slice(0, 100);
  const status = (DURUMLAR as readonly string[]).includes(p.status ?? "") ? p.status ?? "" : "";
  const temsilci = (p.temsilci ?? "").trim().slice(0, 80);
  const share = p.share ?? "";
  const docNo = p.doc_no ?? "";
  const customerName = p.customer_name ?? "";
  const { supabase, membership, organization, modules, izin, userId } = await getPanelContext();
  /* Sütunlar ve sıralama (02.12.2026): sıra sayfalamadan önce, süzgece uyan bütün tekliflere. */
  const sutunKatalogu = kullaniciKatalogu("crm_teklifler", null, izin);
  const siralama = siralamaCoz(sutunKatalogu, p.sirala, p.yon);
  modulGerek(modules, "crm");

  /*
    LİSTE SUNUCUDA SÜZÜLÜYOR (11.10.2026).

    Eskiden kurumun BÜTÜN teklifleri fırsat kaydıyla birlikte çekilip
    bellekte süzülüyordu: durum grubu, arama, temsilci ve şerit
    sayıları hep o diziden. Kayıt sayısı büyüdükçe yavaşlıyor ve
    PostgREST'in satır sınırına çarptığında sessizce YANLIŞ sayı
    gösteriyordu.

    İki yeni dayanak: grup kuralı artık sütunda (teklif_grubu) ve
    crm_teklif_liste görünümü teklifi fırsatla tek düz yüzeyde
    birleştiriyor — arama tek bir `or` ile müşteri adına, e-postasına
    ve telefonuna da bakabiliyor (PostgREST gömülü tabloyla ana
    tabloyu aynı `or` içinde birleştiremiyor).
  */
  const desen = aramaDeseni(search);
  const telefon = telefonAnahtari(search);
  const AKTIF: TeklifGrubu[] = ["draft", "sent"];

  /* Süzgeçler tek yerden: liste, sayım ve toplam aynı kümeyi görmeli.
     Üç ayrı yerde kurulan süzgeç, listede bir şey gösterip rozette
     başka sayı yazmanın en kolay yolu. */
  const suzulmus = (sayarak = false) => {
    /* Sayım sorgusu satır GETİRMİYOR (head): yedi grup için yedi kez
       elli satır taşımak, yalnızca rozetteki sayı için boşuna trafik. */
    let q = sayarak
      ? supabase.from("crm_teklif_liste").select("id", { count: "exact", head: true })
          .eq("organization_id", membership.organization_id)
      : supabase.from("crm_teklif_liste").select("*", { count: "exact" })
          .eq("organization_id", membership.organization_id);
    if (desen) {
      const parcalar = [
        `proposal_no.ilike.*${desen}*`,
        `title.ilike.*${desen}*`,
        `customer_name.ilike.*${desen}*`,
        `contact_email.ilike.*${desen}*`,
        ...(telefon ? [`telefon_rakamlari.ilike.*${telefon}*`] : []),
      ];
      q = q.or(parcalar.join(","));
    }
    if (temsilci === "atanmamis") q = q.is("assigned_employee_id", null);
    else if (temsilci) q = q.eq("assigned_employee_id", temsilci);
    return q;
  };

  /* Durum süzgeci: "tumu" hepsi, "arsiv" aktif OLMAYANLAR, boş ise
     aktifler (taslak + gönderildi) — eski davranışın aynısı. */
  const grupSuzgeci = (q: ReturnType<typeof suzulmus>) =>
    status === "tumu" ? q
    : status === "arsiv" ? q.not("teklif_grubu", "in", `(${AKTIF.join(",")})`)
    : status ? q.eq("teklif_grubu", status)
    : q.in("teklif_grubu", AKTIF);

  const sayim = async (grup: TeklifGrubu) =>
    (await suzulmus(true).eq("teklif_grubu", grup)).count ?? 0;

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
    /*
      Sağdaki kartın SAYILARI VERİTABANINDAN. Eskiden tüm teklifler
      okunup bellekte sayılıyordu; liste sayfalandıktan sonra geriye
      kalan tek sınırsız okuma buydu ve PostgREST'in satır tavanına
      takıldığı gün sayılar sessizce eksilecekti. Kart süzgeçten
      bağımsız (kurumun tamamı), o yüzden işleve süzgeç geçmiyor.
    */
    satirModu ? Promise.resolve({ data: null, error: null }) : supabase.rpc("crm_teklif_istatistikleri", { p_organization_id: membership.organization_id }),
    ...SERIT.map((grup) => (satirModu ? Promise.resolve(0) : sayim(grup))),
  ]);
  /* Aralık dışı (liste arada kısaldı): hata değil, liste bitti. */
  const aralikDisi = aralikDisiMi(error);
  if (aralikDisi && satirModu) return { satirlar: [], devam: false };
  if (error && !aralikDisi) throw new Error("Teklifler okunamadı: " + error.message);
  if (employeeError) throw new Error("Satış temsilcileri okunamadı: " + employeeError.message);
  if (ozetHatasi) throw new Error("Teklif istatistikleri okunamadı: " + ozetHatasi.message);

  const employees = (employeeData ?? []) as { id: string; full_name: string; can_receive_sales_requests: boolean; employment_status: string }[];
  const representativeMap = new Map(employees.map((e) => [e.id, e.full_name]));
  const rows = ((aralikDisi ? [] : data ?? []) as unknown as TeklifSatiri[]).map((row) => ({ row, grup: row.teklif_grubu }));
  const devam = devamVarMi(satirModu ? null : suzgecSayisi, parca ?? 0, rows.length);

  const lastContacts = await fetchLastContacts(
    supabase,
    membership.organization_id,
    [...new Set(rows.map(({ row }) => row.opportunity_id).filter(Boolean))],
  );
  /* Sonraki takip (02.12.2026): bu sayfadaki kayıtların en yakın açık
     hatırlatıcısı, kullanıcının oturumuyla (takip/takip-sunucu.ts). */
  const takipler = await sonrakiTakipler(supabase, membership.organization_id, "teklif", rows.map(({ row }) => row.id));
  const takipAni = new Date(simdiAn());
  /* Sütun tercihi (02.12.2026): çalışan + kurum + tablo; yalnızca bu kullanıcının görebildiği sütunlar (lib/tablo-tercihleri.ts). */
  const sutunTercihi = await tabloTercihiOku({ supabase, membership, userId }, "crm_teklifler", sutunKatalogu);
  const gorunen = gorunurSutunlar(sutunKatalogu, sutunTercihi);
  const gorunur = (anahtar: string) => gorunen.some((x) => x.anahtar === anahtar);
  const [yorumlar, takipSorumlulari] = await Promise.all([
    gorunur("yorum") || gorunur("sonYazan") ? yorumOzetleri(supabase, membership.organization_id, rows.map(({ row }) => row.opportunity_id)) : Promise.resolve(new Map()),
    gorunur("takipSorumlu") ? personelAdlari(supabase, membership.organization_id, [...takipler.values()].map((x) => x.employee_id)) : Promise.resolve(new Map<string, string>()),
  ]);
  /*
    DİŞLİ MENÜSÜ (02.12.2026): detaydaki kurallar için iki bilgi daha
    gerekiyor — teklif müşteriye gönderilmiş mi (bağlantısı var mı) ve
    tekliften sözleşme açılmış mı. Yalnızca bu sayfadaki teklifler için,
    iki küçük okuma; bağlantının kendisi istemciye gitmiyor, yalnızca
    var/yok. Okunamazsa menü işlemi yanlış göstermesin diye sayfa düşer.
  */
  const sayfaIdleri = rows.map(({ row }) => row.id);
  const [{ data: baglantiVerisi, error: baglantiHatasi }, { data: sozlesmeVerisi, error: sozlesmeHatasi }] = sayfaIdleri.length
    ? await Promise.all([
        supabase.from("crm_proposals").select("id,share_token").eq("organization_id", membership.organization_id).in("id", sayfaIdleri),
        supabase.from("crm_contracts").select("proposal_id").eq("organization_id", membership.organization_id).in("proposal_id", sayfaIdleri),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (baglantiHatasi) throw new Error("Teklif bağlantıları okunamadı: " + baglantiHatasi.message);
  if (sozlesmeHatasi) throw new Error("Tekliflerin sözleşmeleri okunamadı: " + sozlesmeHatasi.message);
  const gonderilmis = new Set(((baglantiVerisi ?? []) as { id: string; share_token: string | null }[]).filter((x) => x.share_token).map((x) => x.id));
  const sozlesmeli = new Set(((sozlesmeVerisi ?? []) as { proposal_id: string | null }[]).map((x) => x.proposal_id));
  const menuler = new Map<string, SatirMenusu>(rows.map(({ row }) => [row.id, {
    kayit: {
      tur: "teklif", id: row.id, no: row.revision_no > 0 ? `${row.proposal_no} · R${row.revision_no}` : row.proposal_no,
      musteri: formatPersonName(row.customer_name) || row.customer_name || "Müşteri", konu: row.title,
      detay: `/panel/crm/proposals/${row.id}`, talepId: row.opportunity_id,
    },
    eylemler: teklifEylemleri({ status: row.status, degisti: Boolean(row.superseded_by), sozlesmeVar: sozlesmeli.has(row.id), gonderildi: gonderilmis.has(row.id), revizyonVar: row.revision_no > 0 }, izin),
  }]));

  /* Paylaşım kartı: teklif bağlantısı oluşturulunca buraya ?share= ile
     dönülüyor (proposal-actions.ts). Kendi numarasını bağlamamış kurumda
     WhatsApp eski usul (lib/belge-gonderim-yolu.ts). */
  let paylasim: React.ReactNode = null;
  if (share && !satirModu) {
    const waDurum = await getWhatsappStatus(membership.organization_id);
    const gonderimYolu = belgeGonderimYolu({
      kendiNumarasiBagli: waDurum.connected && waDurum.status !== "disabled",
      arvoKurumu: await arvoKurumuMu(supabase, membership.organization_id),
    });
    // Eski usul bağlantısının alıcısı; telefon URL'ye taşınmıyor (gerekçe: alici-telefonu.ts).
    const alici = await belgeAlicisi(supabase, membership.organization_id, "proposal", share);
    const publicHost = await resolvePublicHost(supabase, membership.organization_id);
    const shareUrl = `https://${publicHost}/teklif/${share}`;
    const messages = proposalMessages({
      organizationName: organizationBrandName({ slug: organization.slug, displayName: organization.display_name, legalName: organization.name }),
      customerName,
      documentNo: docNo,
      title: p.title,
      formattedAmount: p.amount ? money(Number(p.amount), p.currency || "TRY") : undefined,
      url: shareUrl,
    });
    paylasim = (
      <section className="teklif-paylasim" aria-label="Teklif bağlantısı hazır">
        <span className="teklif-paylasim-ikon" aria-hidden="true">✓</span>
        <div className="teklif-paylasim-metin">
          <b>Teklif bağlantısı hazır{docNo ? ` · ${docNo}` : ""}</b>
          <small title={shareUrl}>{shareUrl.replace(/^https:\/\//, "")}</small>
        </div>
        <div className="talep-iletisim">
          <ShareSendLink kind="proposal" token={share} className={dugmeSinifi({ boyut: "sik" })} href={`mailto:${encodeURIComponent(alici.eposta ?? "")}?subject=${encodeURIComponent(messages.subject)}&body=${encodeURIComponent(messages.email)}`}>
            E-posta ile gönder
          </ShareSendLink>
          {gonderimYolu === "panel" ? (
            <WhatsappGonderDugmesi kind="proposal" token={share} musteriAdi={customerName} className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} />
          ) : (
            <ShareSendLink kind="proposal" token={share} className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} newTab href={waMeAdresi(alici.telefon, messages.whatsapp)}>
              WhatsApp ile gönder
            </ShareSendLink>
          )}
          <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} target="_blank" rel="noreferrer" href={shareUrl}>Önizle</a>
          <DugmeBaglanti tur="sessiz" boyut="sik" href="/panel/crm/proposals" aria-label="Kapat">✕</DugmeBaglanti>
        </div>
      </section>
    );
  }

  /* Süzgeç değişince SAYFA BAŞA dönüyor: üçüncü sayfadayken "Kabul
     edildi"ye basan kullanıcı, iki kabul teklifi olan bir kurumda boş
     bir sayfaya düşüyordu. Sayfa numarası yalnızca sayfalayıcıdan
     taşınıyor. */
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
    return s ? `/panel/crm/proposals?${s}` : "/panel/crm/proposals";
  };
  /*
    İSTATİSTİKLER (sağ kart). Sayılar tüm tekliflerden (eski
    revizyonlar hariç), süzgeçten bağımsız — kendi dar okumasından
    geliyor, sayfalanmış listeden değil.
  */
  const an = simdi();
  /* Özet jsonb: ham sayılar veritabanından, etiketleme burada. Sayı
     gelmezse (yeni kurum, hiç teklif yok) sıfırlarla çiziliyor —
     kartın kendisi kaybolunca "istatistik yok mu" sorusu geliyor. */
  const ozet = (ozetVerisi ?? {}) as {
    toplam?: number; son30?: number; onceki30?: number; kabul?: number; karara?: number;
    ortanca?: number; bekleyen?: number; bekleyen_gec?: number; aktif_deger?: number;
    aylik?: { ay: string; adet: number; toplam: number }[];
    hizmetler?: { ad: string; adet: number }[];
    temsilciler?: string[];
  };
  const sayiAl = (deger: number | undefined) => Number(deger ?? 0);
  const son30 = sayiAl(ozet.son30);
  const onceki30 = sayiAl(ozet.onceki30);
  /* Değişim yüzdesi: önceki dönem boşsa null (yüzde hesaplanamaz),
     son30Degisim'in kuralıyla aynı. */
  const degisim = onceki30 ? Math.round(((son30 - onceki30) / onceki30) * 100) : null;
  const kabul = sayiAl(ozet.kabul);
  const karara = sayiAl(ozet.karara);
  const kabulOrani = oran(kabul, karara);
  const tipikTutar = sayiAl(ozet.ortanca);
  const bekleyenSayisi = sayiAl(ozet.bekleyen);
  const bekleyenGec = sayiAl(ozet.bekleyen_gec);
  const aktifDeger = sayiAl(ozet.aktif_deger);
  const istatistikKapsami = `${sayiAl(ozet.toplam)} teklif`;
  const aylikDeger = aylikDilimler(ozet.aylik ?? [], 6, an);
  /* Temsilci seçimi: satış talebi alabilen aktif personel ve tekliflerde
     adı geçen herkes. "Adı geçenler" de özetten geliyor; eskiden
     listenin tamamını okumak gerekiyordu. */
  const atananlar = new Set(ozet.temsilciler ?? []);
  const temsilciSecenekleri = employees
    .filter((e) => (e.employment_status === "active" && e.can_receive_sales_requests) || atananlar.has(e.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "tr"));
  /* Üstteki üç süzgeç (Aktif / Kapanan / Tümü) şerit sayımlarından
     türüyor: aynı kümeyi iki kez saymak, iki farklı sayı göstermenin
     yoluydu. Şerit yalnızca beş grubu sayıyor; "eski" (yeni revizyonla
     değişen teklifler) hiçbirine girmiyor, eskiden de girmiyordu. */
  const aktifSayisi = AKTIF.reduce((toplam, grup) => toplam + (seritSayilari[SERIT.indexOf(grup)] ?? 0), 0);
  const tumSayi = seritSayilari.reduce((toplam, adet) => toplam + adet, 0);
  const filtered = Boolean(search || temsilci || status);
  /*
    Şerit sayıları arama ve temsilci süzgecini de uyguluyor: aramada sonuç
    yoksa tumSayi 0 olur. Eskiden boş durum bu yüzden "Henüz teklif yok" ve
    "ilk kaydı oluşturun" diyordu (17.12.2026, önizlemede ölçüldü); kayıt
    var, yalnızca eşleşmiyor. "Henüz" yalnızca süzgeçsiz boşlukta.
  */
  const hicKayitYok = tumSayi === 0 && !search && !temsilci;

  /* Kurucu konsolu kapsam dışında: istatistik kartı ve önceki süzgeç satırı orada kalıyor (Talepler'deki konuSutunu ile aynı kural). */
  const musteriPaneli = !isManagementHost(hostFromHeaders(await headers()));
  /* Dört ana metrik: müşteri panelinde başlığın altındaki şeritte, konsolda sağdaki kartta (aynı değerler, aynı kapsam). */
  const istatKutulari: IstatistikKutusu[] = [
      { ad: "Son 30 gün", deger: String(son30), alt: degisimYazisi(degisim) ?? "yeni teklif", ton: degisim !== null && degisim < 0 ? "uyari" : degisim !== null ? "arti" : undefined },
      { ad: "Kabul oranı", deger: kabulOrani === null ? "—" : `%${kabulOrani}`, alt: `${kabul} kabul · ${karara - kabul} red/süre` },
      { ad: "Tipik teklif", deger: tamPara(tipikTutar), alt: `ortanca · ${istatistikKapsami}` },
      { ad: "Yanıt bekleyen", deger: String(bekleyenSayisi), alt: bekleyenGec ? `${bekleyenGec} tanesi 7+ gündür` : "hepsi 7 günden yeni", ton: bekleyenGec ? "uyari" : undefined },
    ];

  /* Satır çizimi tek yerde: ilk grup ve kaydırdıkça gelenler aynı işlevden. */
  const satirCiz = ({ row, grup }: (typeof rows)[number]) => {
  const repId = row.assigned_employee_id;
  const representativeName = repId ? (representativeMap.get(repId) ?? "Pasif personel") : null;
  /* Müşteri yanıtı teklifin grubundan: kabul, ret, süre dolumu ya da bekleme. */
  const yanit = grup === "accepted" ? "Kabul etti" : grup === "rejected" ? "Reddetti" : grup === "expired" ? "Süresi doldu" : grup === "sent" ? "Yanıt bekleniyor" : null;
  const hucreler: Record<string, React.ReactNode> = {
    no: (<td className="crm-table-mono" data-label="Teklif No">
        <Link className="crm-row-link" data-tam-sayfa="" href={`/panel/crm/proposals/${row.id}`}>{row.proposal_no}</Link>
        {row.revision_no > 0 ? <span className="status-pill talep-revizyon" data-tone="gold">R{row.revision_no}</span> : null}
      </td>),
    musteri: <CustomerCell name={row.customer_name ?? undefined} phone={row.contact_phone} email={row.contact_email} href={`/panel/crm/proposals/${row.id}`} baglanti="kayit" />,
    hizmet: <ServiceCell service={String(row.request_details?.service_type ?? "")} />,
    temsilci: <RepresentativeCell name={representativeName} />,
    tutar: <td data-label="Tutar" className="crm-col-amount">{money(Number(row.amount), row.currency || "TRY")}</td>,
    durum: (<td data-label="Durum">
        <span className="status-pill" data-tone={GRUP_TONU[grup] ?? statusTone(row.status)}>{TEKLIF_GRUP_ADLARI[grup]}</span>
        {grup === "sent" && row.sent_at ? (
          <small className={(daysSince(row.sent_at) ?? 0) >= 7 ? "crm-waiting is-late" : "crm-waiting"}>{waitingLabel(row.sent_at)}</small>
        ) : null}
      </td>),
    gecerlilik: <DateCell label="Geçerlilik" value={row.valid_until} />,
    takip: <TakipHucresi takip={takipler.get(row.id)} temas={lastContacts.get(row.opportunity_id)} simdi={takipAni} />,
    yorum: <EkHucre etiket="Yorum sayısı">{yorumlar.get(row.opportunity_id)?.sayi ?? 0}</EkHucre>,
    sonYazan: <EkHucre etiket="Son yorumu yazan" bos={!yorumlar.get(row.opportunity_id)}>{yorumlar.get(row.opportunity_id)?.sonYazan ?? "—"}</EkHucre>,
    kayit: <AnHucresi etiket="Kayıt tarihi" an={row.created_at} />,
    takipSorumlu: <EkHucre etiket="Takip sorumlusu" bos={!takipler.get(row.id)}>{takipSorumlulari.get(takipler.get(row.id)?.employee_id ?? "") ?? "—"}</EkHucre>,
    gonderim: <AnHucresi etiket="Gönderim tarihi" an={row.sent_at} />,
    yanit: <EkHucre etiket="Müşteri yanıtı" bos={!yanit}>{yanit ?? "—"}</EkHucre>,
  };
  return (
    <tr key={row.id}>
      {gorunen.map((sutun) => <Fragment key={sutun.anahtar}>{hucreler[sutun.anahtar]}</Fragment>)}
      <td className="crm-table-actions"><KayitMenusu {...menuler.get(row.id)!} /></td>
      <MobilSatir
        tamSayfa
        href={`/panel/crm/proposals/${row.id}`}
        baslik={formatPersonName(row.customer_name) || "—"}
        durum={{ etiket: TEKLIF_GRUP_ADLARI[grup], ton: GRUP_TONU[grup] ?? statusTone(row.status) }}
        alt={[String(row.request_details?.service_type ?? "").trim() || "Hizmet belirtilmedi", representativeName ? formatPersonName(representativeName) : "Atanmamış"]}
        isaretler={[
          { metin: money(Number(row.amount), row.currency || "TRY"), ton: "guclu" },
          takipIsareti(takipler.get(row.id), takipAni),
          { metin: row.revision_no > 0 ? `${row.proposal_no} · R${row.revision_no}` : row.proposal_no, ton: "sessiz" },
          grup === "sent" && row.sent_at ? { metin: waitingLabel(row.sent_at) ?? "", ton: (daysSince(row.sent_at) ?? 0) >= 7 ? "uyari" : "bilgi" } : null,
          row.valid_until && grup === "sent" ? { metin: `Geçerli ${kisaTarih(row.valid_until)}`, ton: "sessiz" } : null,
        ]}
      />
    </tr>
  );
  };
  /* Kaydırdıkça yükleme anahtarı: süzgeç, arama, sıralama değişince liste baştan. */
  const listeAnahtari = TEKLIF_LISTE_DEGISKENLERI.map((ad) => `${ad}=${p[ad] ?? ""}`).join("&");
  if (satirModu) return { satirlar: rows.map((r) => [r.row.id, satirCiz(r)] as [string, ReactNode]), devam };

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">CRM</small>
          <h1>Teklifler</h1>
        </div>
        <div className="talep-bas-eylem">
          {/* Teklif bir talepten hazırlanıyor; buradan oluşturulmuyor. */}
          <DugmeBaglanti tur="ikincil" href="/panel/crm">Taleplere git</DugmeBaglanti>
        </div>
      </header>

      {musteriPaneli ? <IstatistikSeridi kapsam="tüm teklifler" kutular={istatKutulari} /> : null}

      {paylasim}

      <nav className="kayit-serit talep-serit" aria-label="Duruma göre süz">
        <dl>
          {SERIT.map((grup) => (
            <div key={grup} className={status === grup ? "is-active" : undefined}>
              <dt>{TEKLIF_GRUP_ADLARI[grup]}</dt>
              <dd><Link href={adres({ status: grup })} aria-current={status === grup ? "page" : undefined}>{seritSayilari[SERIT.indexOf(grup)]}</Link></dd>
            </div>
          ))}
          <div className="cari-bakiye"><dt>Aktif teklif değeri</dt><dd>{money(aktifDeger, "TRY")}</dd></div>
        </dl>
      </nav>

      <div className={musteriPaneli ? "talep-izgara ekip-izgara liste-tek" : "talep-izgara personel-iki ekip-izgara"}>
        <section className="panel-card talep-bilgi" aria-label="Teklif listesi">
          {/* Müşteri paneli: üç listenin ortak süzgeç satırı (liste-suzgeci.tsx); konsol önceki satırı koruyor. */}
          {musteriPaneli ? (
            <ListeSuzgeci
              eylem="/panel/crm/proposals"
              sekmeler={[
                { etiket: "Aktif", sayi: aktifSayisi, href: adres({ status: "" }), aktif: !status },
                { etiket: "Kapanan", sayi: tumSayi - aktifSayisi, href: adres({ status: "arsiv" }), aktif: status === "arsiv" },
                { etiket: "Tümü", sayi: tumSayi, href: adres({ status: "tumu" }), aktif: status === "tumu" },
              ]}
              durumEtiketi={SERIT.includes(status as TeklifGrubu) ? TEKLIF_GRUP_ADLARI[status as TeklifGrubu] : null}
              gizli={[
                ...(status ? [["status", status] as [string, string]] : []),
                ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
              ]}
              temsilci={{ deger: temsilci, secenekler: suzgecSecenekleri(temsilciSecenekleri.map((e) => ({ id: e.id, ad: formatPersonName(e.full_name) }))) }}
              arama={{ ad: "search", deger: search, ipucu: "Teklif no, müşteri, konu ara", etiket: "Teklif / müşteri ara" }}
            />
          ) : (
          <div className="ekip-suzgec talep-suzgec">
            <Link href={adres({ status: "" })} className={!status ? "is-active" : undefined}>Aktif <small>{aktifSayisi}</small></Link>
            <Link href={adres({ status: "arsiv" })} className={status === "arsiv" ? "is-active" : undefined}>Kapanan <small>{tumSayi - aktifSayisi}</small></Link>
            <Link href={adres({ status: "tumu" })} className={status === "tumu" ? "is-active" : undefined}>Tümü <small>{tumSayi}</small></Link>
            {SERIT.includes(status as TeklifGrubu) ? <span className="talep-suzgec-etiket">{TEKLIF_GRUP_ADLARI[status as TeklifGrubu]}</span> : null}
            {/* Temsilci süzgeci eskiden sağdaki temsilci kartındaydı; o kartın
                yerini istatistikler aldı, süzgeç buraya geldi. */}
            <form action="/panel/crm/proposals" className="talep-ara talep-ara--secimli" role="search">
              {status ? <input type="hidden" name="status" value={status} /> : null}
              {siralama ? <><input type="hidden" name="sirala" value={siralama.anahtar} /><input type="hidden" name="yon" value={siralama.artan ? "artan" : "azalan"} /></> : null}
              <Secim etiket="Satış temsilcisi" etiketGizli otomatikGonder name="temsilci" defaultValue={temsilci} className="talep-temsilci-sec">
                <option value="">Tüm temsilciler</option>
                <option value="atanmamis">Atanmamış</option>
                {temsilciSecenekleri.map((e) => (
                  <option key={e.id} value={e.id}>{formatPersonName(e.full_name)}</option>
                ))}
              </Secim>
              <Girdi etiket="Teklif / müşteri ara" etiketGizli name="search" defaultValue={search} placeholder="Teklif no, müşteri, konu ara" />
            </form>
          </div>
          )}

          {rows.length ? (
            /* Önceki sürümün sütunları; satırın tamamı ilk hücredeki
               bağlantıyla tıklanır (panel-premium.css). */
            <div className="talep-tablo">
              <table className="crm-data-table" data-tablo="crm_teklifler" data-cols="proposals">
                <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={(anahtar) => adres(sonrakiSiralama(siralama, anahtar))} />
                <tbody>
                  {rows.map(satirCiz)}
                  <SonsuzSatirlar
                    key={listeAnahtari}
                    yukle={teklifleriYukle.bind(null, teklifListeParametreleri(p))}
                    baslangicIdleri={rows.map(({ row }) => row.id)}
                    devam={devam}
                    sutunSayisi={gorunen.length + 2}
                    birim="teklif"
                  />
                </tbody>
              </table>
              <SatirTiklama tamSayfa />
              <TabloSutunlari tablo="crm_teklifler" katalog={sutunKatalogu} baslangic={sutunTercihi} />
              {/* Çekmeceler bütün işlemler için: kaydırdıkça gelen satırlar ilk grupta olmayan bir işlem taşıyabilir. Görünürlüğü menü, son sözü sunucu söylüyor. */}
              <KayitIslemleri tur="teklif" varsayilanTarih={gunEkle(todayInIstanbul(takipAni), 1)} eylemler={TUM_KAYIT_EYLEMLERI} />
            </div>
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{hicKayitYok ? "Henüz teklif yok" : filtered ? "Eşleşen teklif yok" : "Aktif teklif yok"}</h2>
              <p>
                {hicKayitYok
                  ? "Teklifler bir talepten hazırlanır: talebi açın ve “Teklif oluştur”u kullanın. Hazırladığınız teklifler burada listelenir."
                  : filtered
                    ? "Aramayı veya süzgeci değiştirip yeniden deneyin."
                    : "Gönderilmeyi ya da karar bekleyen teklif yok. Kabul edilen, reddedilen ve süresi dolanlar “Kapanan”da."}
              </p>
              <div className="crm-empty-actions">
                {filtered ? <DugmeBaglanti tur="ikincil" href="/panel/crm/proposals">Süzgeci temizle</DugmeBaglanti> : null}
                {hicKayitYok ? <DugmeBaglanti href="/panel/crm">Taleplere git</DugmeBaglanti> : null}
              </div>
            </div>
          )}
        </section>

        {musteriPaneli ? null : <IstatistikKarti
          kapsam="tüm teklifler"
          kutular={istatKutulari}
          gruplar={[
            { baslik: "Son 6 ay · teklif değeri", satirlar: aylikDeger.map((ay) => ({ ad: `${ay.ad} · ${ay.adet} teklif`, adet: ay.toplam, etiket: kisaPara(ay.toplam) })) },
            /* "Hizmet türüne göre" 03.11.2026'da kalktı (kurum sahibinin isteği): hizmet dağılımı Talepler'de; burada tek kart, aylık değer. */
          ]}
        />}
      </div>
    </main>
  );
}
