import { TabloBasligi } from "../../crm/tablo/tablo-basligi";
import { TabloSutunlari } from "../../crm/tablo/tablo-sutunlari";
import { SonsuzSatirlar } from "../../crm/tablo/sonsuz-satirlar";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { AnaSayiKartlari, type AnaSayiKarti } from "../../os/ana-sayi-kartlari";
import { DugmeBaglanti } from "../../components/ui";
import { formatPersonName } from "@/lib/format-name";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { PanelDrawer } from "../../components/panel-drawer";
import { WorkflowCreateForm } from "../workflow-create-form";
import { activeStatuses, workflowStatusNames } from "../ops-shared";
import { buHaftaAraligi } from "@/lib/operasyon-termin";
import { IsIslemleri } from "./is-islemleri";
import { isListesiBaglami, isSatirlariGetir, listeParametreleri, LISTE_DEGISKENLERI } from "./is-listesi";
import { isleriYukle } from "./liste-actions";
import { IsCekmecesi } from "./is-cekmecesi";
import { isPenceresiMi } from "./is-pencereleri";
import { IsCekmeceYonlendirici } from "./cekmece-yonlendirici";
import { RaporCekmecesi } from "./rapor/rapor-cekmecesi";
import "../../crm/crm.css";
import "../../crm/crm-liste.css";
import "../operations.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "./isler.css";
import { SatirTiklama } from "@/app/panel/crm/satir-tiklama";

/*
  İŞLER LİSTESİ (03.12.2026, onaylı AkademikMerkez İşler mockup'ı).

  Başlık ve Yeni iş · dört eşit özet kartı (Aktif işler, Bu hafta teslim,
  Geciken işler, Onay bekleyen) · tek liste kartı: Aktif / Tamamlanan /
  Tümü sekmeleri, iş-müşteri araması ve sorumlu süzgeci (CRM listeleriyle
  ortak süzgeç satırı, liste-suzgeci.tsx), ORTAK TABLO (sütun başlığı
  menüsü, sıralama, genişlik, taşıma — crm/tablo/*; tercih çalışan +
  kurum + tablo başına, panel_tablo_tercihleri "operasyon_isler"), satır
  sonunda dişli ve satıra sağ tık (aynı menü, crm/kayit-menusu).
  08.12.2026: sayfa numaraları kalktı, liste kaydırdıkça yükleniyor
  (crm/tablo/sonsuz-satirlar.tsx; süzgeç, sorgu ve satır is-listesi.tsx'te,
  sonraki gruplar liste-actions.tsx'ten). Satır menüsünün görev, mesaj
  ve yorum işlemleri iş detayının çekmecelerini burada açıyor
  (is-cekmecesi.tsx, ?is=&pencere=).

  KART = SÜZGEÇ = LİSTE TOPLAMI. Kartların sayısı listeyle AYNI süzgeç
  işlevinden (operasyon_is_suz; arama ve sorumlu süzgeci dahil, RLS:
  kullanıcının görebildiği işler) ve kartın açtığı süzgeç listede o
  kümeyi verir:
    Aktif işler     → durum planlandı / devam / beklemede (Aktif sekmesi)
    Bu hafta teslim → bugünden pazara, tamamlanmamış (?termin=bu-hafta)
    Geciken işler   → termini geçmiş, tamamlanmamış (?termin=geciken)
    Onay bekleyen   → aktif ve en az bir görevi "kontrolde" (review) (?onay=bekleyen)
  Termin süzgeçleri tamamlananı zaten dışarıda bırakıyor; kart süzgeci
  seçiliyken sekme Aktif'te kalınca liste toplamı kartın sayısıdır.

  Eskiden (2026-10) durum şeridi, ayrı süzgeç bağlantıları ve sağda
  istatistik kartı vardı; tablo sabit sütunluydu. Eski adresler çalışıyor:
  ?durum=planned|in_progress|blocked|completed|devam, ?termin=yaklasan,
  ?mesaj=yeni, ?sira=termin (= Teslim'e göre artan).
*/

const KART_ADLARI: Record<string, string> = { "bu-hafta": "Bu hafta teslim", geciken: "Geciken işler", yaklasan: "7 gün içinde", "7-gun": "Önümüzdeki 7 gün (gecikmeyen)", onay: "Onay bekleyen" };

export default async function OperationsJobsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const hamParametreler = await searchParams;
  const parametreler = listeParametreleri(hamParametreler);
  const { arama } = parametreler;
  const tekDeger = (ad: string) => { const d = hamParametreler[ad]; return Array.isArray(d) ? d[0] : d; };
  const acikIs = tekDeger("is");
  const acikPencere = tekDeger("pencere");

  const b = await isListesiBaglami(parametreler);
  const { sekme, eskiDurum, selectedDue, onayBekleyen, onlyUnread, selectedOwner, kaynakDevir, siralama, sutunKatalogu, sutunTercihi, gorunen, employees, canManage, bugun, suzgecParametreleri, sayim, terminSuz, onayIdleri } = b;
  const { supabase, membership, izin } = b.context;

  /*
    ŞERİT VE KART SAYILARI TEK TARAMADA (16.12.2026, performans turu 2,
    20261216195258). Eskiden şerit (operasyon_is_serit, içeride iki
    tarama) + "Bu hafta teslim" + "Onay bekleyen" sayımları süzgeç
    işlevini dört kez tarıyordu. operasyon_is_serit_ozeti aynı süzgeci bir
    kez tarar. İşlev yoksa (migration canlıya uygulanmadan önce) eski üç
    çağrı: sayılar aynı kaynaktan, yalnızca daha yavaş.
  */
  type Serit = { tum?: number; geciken?: number; durumlar?: Record<string, number>; bu_hafta?: number; onay?: number };
  const seritOku = async (): Promise<Serit> => {
    const hafta = buHaftaAraligi(bugun);
    const { data, error } = await supabase.rpc("operasyon_is_serit_ozeti", { ...suzgecParametreleri, p_bugun: bugun, p_hafta_bas: hafta.bas, p_hafta_son: hafta.son, p_onay: onayIdleri });
    if (!error) return (data ?? {}) as Serit;
    if (error.code !== "PGRST202" && error.code !== "42883") throw new Error("İş sayıları okunamadı: " + error.message);
    const [{ data: seritVerisi, error: seritHatasi }, { count: haftaSayisi, error: haftaHatasi }, { count: onaySayisi, error: onaySayimHatasi }] = await Promise.all([
      supabase.rpc("operasyon_is_serit", { ...suzgecParametreleri, p_bugun: bugun }),
      terminSuz(sayim(), "bu-hafta"),
      sayim().in("status", [...activeStatuses]).in("id", onayIdleri),
    ]);
    if (seritHatasi) throw new Error("İş sayıları okunamadı: " + seritHatasi.message);
    if (haftaHatasi) throw new Error("Bu hafta teslim sayısı okunamadı: " + haftaHatasi.message);
    if (onaySayimHatasi) throw new Error("Onay bekleyen iş sayısı okunamadı: " + onaySayimHatasi.message);
    return { ...((seritVerisi ?? {}) as Serit), bu_hafta: Number(haftaSayisi ?? 0), onay: Number(onaySayisi ?? 0) };
  };
  const [ilkGrup, serit, { count: archivedCount, error: arsivHatasi }] = await Promise.all([
    isSatirlariGetir(b, 0, true),
    seritOku(),
    supabase.from("operation_workflows").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("status", "archived"),
  ]);
  if (arsivHatasi) throw new Error("Arşiv sayısı okunamadı: " + arsivHatasi.message);
  const haftaSayisi = serit.bu_hafta;
  const onaySayisi = serit.onay;
  const durumSayisi = (d: string) => Number(serit.durumlar?.[d] ?? 0);
  const tumSayi = Number(serit.tum ?? 0);
  const aktifSayi = activeStatuses.reduce((t, d) => t + durumSayisi(d), 0);
  const tamamlananSayi = durumSayisi("completed");

  const hasFilter = Boolean(arama || eskiDurum || selectedDue || onayBekleyen || onlyUnread || selectedOwner || kaynakDevir);
  /* Listenin anahtarı: süzgeç, arama ve sıralama değişince kaydırdıkça yükleme baştan kurulur; çekmece değişkenleri (is, pencere) listeyi sıfırlamaz. */
  const listeAnahtari = LISTE_DEGISKENLERI.map((ad) => `${ad}=${parametreler[ad] ?? ""}`).join("&");

  /* Süzgeç değişince liste baştan yüklenir; sıralama korunur, yalnızca açıkça "" verilince kalkar. */
  type Ek = { durum?: string; termin?: string; onay?: string; mesaj?: string; sirala?: string; yon?: string };
  const adres = (ek: Ek) => {
    const q = new URLSearchParams();
    const d = ek.durum ?? (eskiDurum || sekme);
    const t = ek.termin ?? selectedDue;
    const o = ek.onay ?? (onayBekleyen ? "bekleyen" : "");
    const m = ek.mesaj ?? (onlyUnread ? "yeni" : "");
    if (arama) q.set("arama", arama);
    if (d) q.set("durum", d);
    if (t) q.set("termin", t);
    if (o) q.set("onay", o);
    if (m) q.set("mesaj", m);
    if (selectedOwner) q.set("sorumlu", selectedOwner);
    /* Devir süzgeci (Genel Bakış → Yeni devredilen işler → Tümünü gör) sekme ve sıralama değişince korunur. */
    if (kaynakDevir) q.set("kaynak", "devir");
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { q.set("sirala", sr); q.set("yon", ek.sirala ? (ek.yon ?? "artan") : siralama?.artan ? "artan" : "azalan"); }
    const qs = q.toString();
    return qs ? `/panel/operations/isler?${qs}` : "/panel/operations/isler";
  };

  /* Kart süzgeci seçilince sekme Aktif'e döner (kart sayısı aktif işlerden) ve diğer kart süzgeçleri kalkar; arama ve sorumlu korunur. */
  const kartAdresi = (ek: Ek) => adres({ durum: "", termin: "", onay: "", mesaj: "", ...ek });
  const kartSecili = !eskiDurum && sekme === "" && !onlyUnread;
  const kartlar: AnaSayiKarti[] = [
    { anahtar: "aktif", baslik: "Aktif işler", href: kartAdresi({}), sonuc: { sayi: aktifSayi, hata: null }, secili: kartSecili && !selectedDue && !onayBekleyen },
    { anahtar: "hafta", baslik: "Bu hafta teslim", href: kartAdresi({ termin: "bu-hafta" }), sonuc: { sayi: Number(haftaSayisi ?? 0), hata: null }, secili: kartSecili && selectedDue === "bu-hafta" && !onayBekleyen },
    { anahtar: "geciken", baslik: "Geciken işler", href: kartAdresi({ termin: "geciken" }), sonuc: { sayi: Number(serit.geciken ?? 0), hata: null }, secili: kartSecili && selectedDue === "geciken" && !onayBekleyen },
    { anahtar: "onay", baslik: "Onay bekleyen", href: kartAdresi({ onay: "bekleyen" }), sonuc: { sayi: Number(onaySayisi ?? 0), hata: null }, secili: kartSecili && !selectedDue && onayBekleyen },
  ];
  const suzgecEtiketi = onayBekleyen ? KART_ADLARI.onay : selectedDue ? KART_ADLARI[selectedDue] : eskiDurum === "devam" ? "Devam + bekleyen" : eskiDurum ? workflowStatusNames[eskiDurum] : onlyUnread ? "Yeni müşteri mesajı" : kaynakDevir ? "Operasyona devredilen" : null;

  return <main className="talep cari ekip talepler teklifler liste-sayfa is-listesi">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">OPERASYON</small>
        <h1>İşler</h1>
      </div>
      <div className="talep-bas-eylem">
        <DugmeBaglanti tur="ikincil" href="/panel/operations/arsiv">Arşiv ({Number(archivedCount ?? 0)})</DugmeBaglanti>
        {/* Yeni iş (07.12.2026): Talep Girişi ile aynı ortak çekmece — masaüstünde
            sağdan, telefonda tam ekran; başlıkta yalnızca "Yeni iş" (kompakt başlık).
            Çekmece adresi değiştirmiyor: süzgeçler ve sayfa yerinde kalıyor; kapanınca
            liste kaydırması geri yazılıyor ve odak bu düğmeye dönüyor (panel-drawer.tsx).
            Eskiden ortada açılan pencereydi, arkadaki liste 10 px bulanıklaşıyordu. */}
        {/* Rapor Hazırla (17.12.2026): Operasyon'a erişen herkese. Personel görebildiği
            işlerden seçip satır notuyla Excel indirir (Müşteri · Görev Adımı · Not);
            her iş sunucuda kurum + RLS ile doğrulanır. Çekmece listenin süzgeçleriyle
            açılır; süzgeç değişince key değişir ve çekmece yeni süzgeçle kurulur.
            İçerik yalnızca açıkken çizilir: kapanınca notlar silinir (rapora özel). */}
        <PanelDrawer triggerLabel="Rapor Hazırla" triggerClassName={dugmeSinifi({ tur: "ikincil" })} title="Rapor Hazırla" yerlesim="sag" genis kompakt icerikAcikkenCiz basaridaAcikKal>
          <RaporCekmecesi key={JSON.stringify(parametreler)} suzgec={parametreler} />
        </PanelDrawer>
        {canManage ? <PanelDrawer triggerLabel="Yeni iş" triggerClassName={dugmeSinifi({})} title="Yeni iş" yerlesim="sag"><WorkflowCreateForm /></PanelDrawer> : null}
      </div>
    </header>

    <AnaSayiKartlari kartlar={kartlar} etiket="İş özeti" />

    <div className="talep-izgara ekip-izgara liste-tek">
      <section className="panel-card talep-bilgi" aria-label="İş listesi">
        <ListeSuzgeci
          eylem="/panel/operations/isler"
          sekmeler={[
            { etiket: "Aktif", sayi: aktifSayi, href: adres({ durum: "" }), aktif: !eskiDurum && sekme === "" },
            { etiket: "Tamamlanan", sayi: tamamlananSayi, href: adres({ durum: "tamamlanan", termin: "", onay: "" }), aktif: !eskiDurum && sekme === "tamamlanan" },
            { etiket: "Tümü", sayi: tumSayi, href: adres({ durum: "tumu" }), aktif: !eskiDurum && sekme === "tumu" },
          ]}
          durumEtiketi={suzgecEtiketi}
          gizli={[
            ...((eskiDurum || sekme) ? [["durum", eskiDurum || sekme] as [string, string]] : []),
            ...(selectedDue ? [["termin", selectedDue] as [string, string]] : []),
            ...(onayBekleyen ? [["onay", "bekleyen"] as [string, string]] : []),
            ...(onlyUnread ? [["mesaj", "yeni"] as [string, string]] : []),
            ...(kaynakDevir ? [["kaynak", "devir"] as [string, string]] : []),
            ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
          ]}
          temsilci={{
            ad: "sorumlu", etiket: "Sorumlu", deger: selectedOwner,
            secenekler: [{ deger: "", etiket: "Sorumlu: Tümü" }, { deger: "atanmamis", etiket: "Atanmamış" }, ...employees.map((e) => ({ deger: e.id, etiket: formatPersonName(e.full_name) }))],
          }}
          arama={{ ad: "arama", deger: arama ?? "", ipucu: "İş veya müşteri ara", etiket: "İş veya müşteri ara" }}
        />

        {ilkGrup.satirlar.length ? (
          <div className="talep-tablo">
            <table className="crm-data-table" data-tablo="operasyon_isler" data-cols="operations">
              <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={(anahtar) => adres(sonrakiSiralama(siralama, anahtar))} />
              <tbody>
                {ilkGrup.satirlar.map((s) => s.satir)}
                <SonsuzSatirlar
                  key={listeAnahtari}
                  yukle={isleriYukle.bind(null, parametreler)}
                  baslangicIdleri={ilkGrup.satirlar.map((s) => s.id)}
                  devam={ilkGrup.devam}
                  sutunSayisi={gorunen.length + 2}
                  birim="iş"
                />
              </tbody>
            </table>
            <SatirTiklama tamSayfa />
            <TabloSutunlari tablo="operasyon_isler" katalog={sutunKatalogu} baslangic={sutunTercihi} />
            {/* Çekmeceler yetkiye göre bir kez kuruluyor: sonradan yüklenen satırlar da aynı çekmeceleri açıyor. "İşi düzenle" sorumluya da açık, sunucu satır başına denetliyor. */}
            <IsIslemleri duzenleyebilir atayabilir={izin("operations.gorev.ata")} personeller={employees} />
            <IsCekmeceYonlendirici />
            {acikIs && isPenceresiMi(acikPencere) ? <IsCekmecesi key={`${acikIs}:${acikPencere}`} isId={acikIs} pencere={acikPencere} /> : null}
          </div>
        ) : (
          /* Üç ayrı hâl: süzgeçte eşleşme yok · kurumda hiç iş yok · aktif iş yok (tamamlananlar ve arşiv ayrı). */
          <div className="crm-empty-state talep-bos-kutu">
            <h2>{hasFilter ? "Eşleşen iş yok" : tumSayi + Number(archivedCount ?? 0) === 0 ? "Henüz iş yok" : sekme === "tamamlanan" ? "Tamamlanan iş yok" : "Aktif iş yok"}</h2>
            <p>
              {hasFilter
                ? "Aramayı veya süzgeci değiştirip yeniden deneyin."
                : tumSayi + Number(archivedCount ?? 0) === 0
                  ? "İş, imzalanan bir sözleşmeden kendiliğinden açılır; sözleşmesiz bir iş için yukarıdaki “Yeni iş”i kullanın. Açılan işin adımlarını, terminini ve sorumlusunu buradan izlersiniz."
                  : "Tamamlanıp arşivlenen işler Arşiv'de."}
            </p>
            <div className="crm-empty-actions">
              {hasFilter ? <DugmeBaglanti tur="ikincil" href="/panel/operations/isler">Süzgeci temizle</DugmeBaglanti> : null}
            </div>
          </div>
        )}
      </section>
    </div>
  </main>;
}
