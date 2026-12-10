import { ADIM_SABLONLARI } from "@/lib/adim-sablonlari-adresi";
import { SekmeBaglantilari } from "@/app/panel/components/ui/sekme-baglantilari";
import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import {
  asamaPanosuKur,
  SABLON_DISI_KOLONU,
  VARSAYILAN_PANO_SABLONU,
  type OperasyonIsi,
  type SablonAsamasi,
} from "@/lib/operasyon-panosu";
import { todayIstanbul, priorityNames } from "../ops-shared";
import { PanelDrawer } from "../../components/panel-drawer";
import { WorkflowCreateForm } from "../workflow-create-form";
import { PanoTahtasi } from "./pano-tahtasi";
import { Secici, Girdi } from "../../components/ui";
import "../../components/ui/os5-bilesenler.css";
import { SimgeArama, SimgeBilgi, SimgeCanta, SimgeKapat, SimgePasta, SimgePosta, SimgeSaat, SimgeTakvim } from "../../components/konsol-simgeler";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "../../crm/kayit-detay/kayit-detay.css";
import "./pano.css";
import { modulGerek } from "@/lib/modul-kapisi";

/*
  PANO — kolonlar ADIM ŞABLONUNDAKİ aşamalar, kart İŞ.

  İlk sürümde kolonlar adımın dört durumuydu ve kart aşamaydı; operasyoncunun
  sorusu o değildi. "Her iki çalışmada da hangi aşamada olduğumuzu görmek"
  ancak kart iş olunca yanıtlanıyor: Emine Hanım'ın tezi "İç Kontrol"
  kolonunda, makalesi "Hazırlanıyor" kolonunda.

  KOLONLAR KURUMUN ŞABLONUNDAN geliyor (organization_step_templates); şablon
  tanımlanmamışsa varsayılan sekiz aşama. Kolonları koda gömmek, şablonunu
  düzenleyen kurumda panoyu yanlış gösterirdi.

  BOŞ KOLON GÖSTERİLMİYOR (gerekçe lib/operasyon-panosu.ts'te): sekiz aşama +
  Tamamlandı dokuz kolon ediyor ve pano yatay kaydırmadan görünmez oluyordu.
  Kolon başlığındaki numara ŞABLONDAKİ sıra, panodaki sıra değil — atlanan
  aşamalar böyle görünüyor; gizlenenler de altta tek satırda sayılıyor.

  TARİH KARTTAN GİRİLİYOR. Canlıda (27.09.2026) sekiz işin sekizinde de
  aşama tarihi boştu: pano gecikme uyarısı üretemiyor, kart sıralaması
  anlamsız kalıyor ve operasyoncunun asıl derdi olan PLANLAMA yapılamıyor.
  Yetkisi olmayana alan gösterilmiyor (actions.ts isManagerOrAssignee ile
  aynı kural) — kaydetmeyen bir alan göstermek yanıltıcı olurdu.

  SÜZGEÇ GERİ GELDİ — ama rozet olarak değil. İlk denemede süzgeçler
  tıklanabilir rozetlerdi; müşteri adları şirket unvanı olunca
  ("… LİMİTED ŞİRKETİ") iki satıra taşıyor ve panonun kendisini ekranın
  dışına itiyorlardı. Bu sefer İşler sayfasıyla AYNI kalıpta: sabit
  yükseklikte tek satırlık form kartı. Panonun bir bakışta görünmesi
  bozulmuyor, üstelik süzme modülde yeniden mümkün (Çalışma Çizelgesi
  27.09.2026'da kaldırılmıştı, o günden beri hiçbir yerde yoktu).

  Bu dosya yalnızca VERİYİ hazırlıyor; sürükle-bırak, hızlı bakış ve
  düğmeler pano-tahtasi.tsx'te (istemci bileşeni).
*/

type AdimSatiri = {
  id: string;
  title: string;
  sort_order: number;
  due_date: string | null;
  is_completed: boolean;
  assigned_employee_id: string | null;
  status: string;
  completed_at: string | null;
  /** Görevin aşaması; kolon buradan çıkıyor (lib/operasyon-panosu.ts: kolonAdi). */
  phase_title: string | null;
};
type Kayit = OperasyonIsi & { operation_steps: AdimSatiri[]; step_template_set: string | null };

export default async function OperationsPanoPage({
  searchParams,
}: {
  searchParams: Promise<{ tur?: string; arama?: string; sorumlu?: string; oncelik?: string; mesaj?: string }>;
}) {
  const { tur: istenenTur, arama, sorumlu: seciliSorumlu, oncelik: seciliOncelik, mesaj } = await searchParams;
  const aranan = (arama ?? "").trim().toLocaleLowerCase("tr-TR");
  const yalnizOkunmamis = mesaj === "yeni";
  const { supabase, membership, modules, userId, izin } = await getPanelContext();
  modulGerek(modules, "operations");

  // hata-tamam: dördü de GÖSTERİM eşlemesi (sorumlu adı, şablon ve tür
  // adları, kendi personel kaydım); düşerlerse ad yerine "—" çıkar,
  // panodaki kart sayıları ve kolonlar etkilenmez.
  const [{ data, error }, { data: employees }, { data: sablonSatirlari }, { data: turSatirlari }, { data: benimKaydim }] = await Promise.all([
    supabase
      .from("operation_workflows")
      .select(
        "id,title,customer_name,status,priority,start_date,due_date,assigned_employee_id,step_template_set,operation_steps(id,title,sort_order,due_date,is_completed,assigned_employee_id,status,completed_at,phase_title)",
      )
      .eq("organization_id", membership.organization_id)
      // İptal edilen ve arşivdeki işler panoyu doldurmasın
      .not("status", "in", "(cancelled,archived)"),
    supabase.from("hr_employees").select("id,full_name").eq("organization_id", membership.organization_id),
    // Kolonlar kurumun şablonundan; yoksa varsayılan sekiz aşama.
    supabase
      .from("organization_step_templates")
      .select("title,sort_order,phase_title,set_code")
      .eq("organization_id", membership.organization_id)
      .eq("is_active", true)
      .order("sort_order"),
    supabase
      .from("organization_step_template_sets")
      .select("code,name,is_default")
      .eq("organization_id", membership.organization_id)
      .eq("is_active", true)
      .order("sort_order")
      .order("code"),
    // Taşıma ve tarih yetkisi için: işin sorumlusu ben miyim?
    supabase
      .from("hr_employees")
      .select("id")
      .eq("organization_id", membership.organization_id)
      .eq("user_id", userId)
      .eq("employment_status", "active")
      .maybeSingle(),
  ]);
  if (error) throw new Error("İş akışları okunamadı: " + error.message);

  /*
    OKUNMAMIŞ MÜŞTERİ MESAJI. İşler sayfasında en görünür sinyal buydu ama
    panoda hiç yoktu: pano operasyoncunun gün içinde baktığı ekran, müşteri
    yazdığında burada da görünmeli. Sayım İşler'dekiyle aynı sorgu.
  */
  const panoIsIdleri = ((data ?? []) as { id: string }[]).map((satir) => satir.id);
  const [{ data: okunmamisSatirlar, error: okunmamisHatasi }, { count: arsivSayisi }] = await Promise.all([
    panoIsIdleri.length
      ? supabase.from("customer_file_messages").select("workflow_id")
          .eq("organization_id", membership.organization_id).eq("sender_type", "customer")
          .is("read_at", null).in("workflow_id", panoIsIdleri)
      : Promise.resolve({ data: [] as { workflow_id: string | null }[], error: null }),
    supabase.from("operation_workflows").select("id", { count: "exact", head: true })
      .eq("organization_id", membership.organization_id).eq("status", "archived"),
  ]);
  /* Okunamazsa "yeni mesaj yok" denir: panonun kırmızı belirteci
     operasyoncunun gün içinde baktığı tek uyarı, sessizce sönmesin. */
  if (okunmamisHatasi) throw new Error("Okunmamış müşteri mesajları okunamadı: " + okunmamisHatasi.message);
  const okunmamis = new Map<string, number>();
  for (const satir of (okunmamisSatirlar ?? []) as { workflow_id: string | null }[]) {
    if (satir.workflow_id) okunmamis.set(satir.workflow_id, (okunmamis.get(satir.workflow_id) ?? 0) + 1);
  }
  const toplamOkunmamis = [...okunmamis.values()].reduce((a, c) => a + c, 0);

  /*
    ÇALIŞMA TÜRÜ SEKMESİ. Kurumun birden çok görev listesi olabiliyor (tez,
    makale, ödev) ve kolonlar listeye göre değişiyor; tek bir panoda
    hepsini göstermek, tez işlerini makalenin kolonlarına ya da "şablon
    dışı"na düşürürdü. Her tür kendi panosunda.

    Türü seçilmemiş iş öntanımlı türün panosunda görünür —
    add_standard_operation_steps da adımlarını oradan üretiyor.
  */
  const turler = (turSatirlari ?? []) as { code: string; name: string; is_default: boolean }[];
  const ontanimliTur = turler.find((tur) => tur.is_default)?.code ?? turler[0]?.code ?? null;
  /*
    TÜR SEKMELERİ İŞ SAYISIYLA, YALNIZCA İŞİ OLANLAR (13.10.2026, kurum
    sahibinin isteği: "Tez (12) · Makale (1)"). Eskiden açılır listede
    kurumun on türünün hepsi vardı; çoğu boş panoya götürüyordu. Seçili
    tür adresten; yoksa öntanımlı tür (işi varsa), o da boşsa en çok işi
    olan tür.
  */
  const turIsSayisi = new Map<string, number>();
  for (const kayit of (data ?? []) as Kayit[]) {
    const kod = kayit.step_template_set ?? ontanimliTur;
    if (kod) turIsSayisi.set(kod, (turIsSayisi.get(kod) ?? 0) + 1);
  }
  const doluTurler = turler.filter((tur) => (turIsSayisi.get(tur.code) ?? 0) > 0);
  const enKalabalik = [...doluTurler].sort((a, b) => (turIsSayisi.get(b.code) ?? 0) - (turIsSayisi.get(a.code) ?? 0))[0]?.code ?? null;
  const seciliTur = turler.find((tur) => tur.code === istenenTur)?.code
    ?? (ontanimliTur && turIsSayisi.get(ontanimliTur) ? ontanimliTur : enKalabalik ?? ontanimliTur);

  const tumSablon = (sablonSatirlari ?? []) as (SablonAsamasi & { set_code?: string | null })[];
  const kurumSablonu = seciliTur ? tumSablon.filter((satir) => (satir.set_code ?? "varsayilan") === seciliTur) : tumSablon;
  const sablon = kurumSablonu.length ? kurumSablonu : VARSAYILAN_PANO_SABLONU;

  const sorumlular = new Map(
    ((employees ?? []) as { id: string; full_name: string }[]).map((e) => [e.id, e.full_name]),
  );
  const tumKayitlar = (data ?? []) as Kayit[];
  const turKayitlari = seciliTur
    ? tumKayitlar.filter((kayit) => (kayit.step_template_set ?? ontanimliTur) === seciliTur)
    : tumKayitlar;

  /*
    SÜZGEÇ PANO KURULMADAN ÖNCE. Kartları sonradan elemek kolon
    başlıklarındaki sayıyı ve "içinde iş olmayan aşama gizlendi"
    satırını yanlış yapardı: süzgeçten sonra boşalan kolon "aşama yok"
    diye görünürdü. Eleme kaynakta.
  */
  const kayitlar = turKayitlari.filter((kayit) => {
    if (aranan) {
      const saman = [kayit.title, kayit.customer_name].filter(Boolean).join(" ").toLocaleLowerCase("tr-TR");
      if (!saman.includes(aranan)) return false;
    }
    if (seciliSorumlu) {
      if (seciliSorumlu === "yok" ? kayit.assigned_employee_id : kayit.assigned_employee_id !== seciliSorumlu) return false;
    }
    if (seciliOncelik && kayit.priority !== seciliOncelik) return false;
    if (yalnizOkunmamis && !okunmamis.get(kayit.id)) return false;
    return true;
  });
  const tumIsler: OperasyonIsi[] = kayitlar.map((kayit) => ({ ...kayit, steps: kayit.operation_steps ?? [] }));

  /*
    Aşamaları yöneticiler, İŞİN sorumlusu ve ek sorumlusu değiştirebiliyor (actions.ts
    isManagerOrAssignee ile aynı kural). Yetkisi olmayanın kartı
    sürüklenemiyor ve tarih alanı gösterilmiyor — kaydetmeyen bir alan
    göstermek yanıltıcı olurdu. Asıl karar yine sunucuda ve RLS'te.
  */
  const benimPersonelId = (benimKaydim as { id?: string } | null)?.id ?? null;
  const yonetici = izin("operations.is.yonet");
  /* Ek sorumlu olduğum işler (20261022081123): onlarda da yetkiliyim. */
  const { data: ekSorumluOldugumData, error: ekSorumluOldugumHata } = benimPersonelId && !yonetici
    ? await supabase.from("operation_workflow_assignees").select("workflow_id").eq("organization_id", membership.organization_id).eq("employee_id", benimPersonelId as string)
    : { data: [] as { workflow_id: string }[], error: null };
  if (ekSorumluOldugumHata) throw new Error("Ek sorumluluklar okunamadı: " + ekSorumluOldugumHata.message);
  const ekSorumluOldugum = new Set(((ekSorumluOldugumData ?? []) as { workflow_id: string }[]).map((satir) => satir.workflow_id));

  const yetkiliIsler = kayitlar
    .filter((kayit) => yonetici || Boolean(benimPersonelId && (benimPersonelId === kayit.assigned_employee_id || ekSorumluOldugum.has(kayit.id))))
    .map((kayit) => kayit.id);

  const bugun = todayIstanbul();
  const { kolonlar } = asamaPanosuKur(tumIsler, sablon, (id) => sorumlular.get(id) ?? null, bugun);
  const kartlar = kolonlar.flatMap((kolon) => kolon.kartlar);
  const toplamKart = kartlar.length;
  const sablonDisi = kolonlar.find((kolon) => kolon.anahtar === SABLON_DISI_KOLONU)?.kartlar.length ?? 0;
  // Sürmekte olan işler arasında tarihi girilmemiş olanlar (bitmiş işte aşama yok).
  const tarihsiz = kartlar.filter((kart) => kart.guncelAsamaId && !kart.tarih).length;
  const surmekte = kartlar.filter((kart) => kart.guncelAsamaId).length;
  const geciken = kartlar.filter((kart) => kart.guncelAsamaId && kart.tarih && kart.tarih < bugun).length;
  const tamamlanan = kartlar.filter((kart) => kart.tamamlandi).length;
  /*
    İlerleme İşler sayfasıyla AYNI hesap: bütün adımların kaçı bitti.
    Kart başına ortalama almak az adımlı işi çok adımlıyla eşitlerdi.
  */
  const tumAdimlar = kayitlar.flatMap((kayit) => kayit.operation_steps ?? []);
  const ilerleme = tumAdimlar.length
    ? Math.round((tumAdimlar.filter((adim) => adim.is_completed).length / tumAdimlar.length) * 100)
    : 0;
  const suzuluyor = Boolean(aranan || seciliSorumlu || seciliOncelik || yalnizOkunmamis);
  const sorumluSecenekleri = [...sorumlular.entries()].sort((a, b) => a[1].localeCompare(b[1], "tr"));
  const turSorgusu = seciliTur ? `tur=${encodeURIComponent(seciliTur)}` : "";

  /*
    PANEL KALİTESİ (2026-10): başlık, özet şeridi ve süzgeç diğer liste
    sayfalarıyla aynı kalıpta. Eskiden açıklama paragrafı, dört sayı ve
    "Filtrele/Temizle" düğmeli form panoyu 334px aşağı itiyordu; sayfa
    1318px'e uzuyor, pano dock'un altına taşıyordu. Süzgeçler artık
    seçince uygulanıyor; pano ekranın kalanını dolduruyor, kolonlar kendi
    içinde kayıyor.
  */
  const adres = (ek: Record<string, string>) => {
    const q = new URLSearchParams();
    const deger = { tur: seciliTur ?? "", arama: arama ?? "", sorumlu: seciliSorumlu ?? "", oncelik: seciliOncelik ?? "", mesaj: yalnizOkunmamis ? "yeni" : "", ...ek };
    for (const [ad, v] of Object.entries(deger)) if (v) q.set(ad, v);
    const s = q.toString();
    return s ? `/panel/operations/pano?${s}` : "/panel/operations/pano";
  };
  const turAdi = turler.find((tur) => tur.code === seciliTur)?.name ?? null;

  return (
    <main className="talep pano-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">OPERASYON{turler.length > 1 && turAdi ? ` · ${turAdi}` : ""}</small>
          <h1>Pano</h1>
        </div>
        <div className="talep-bas-eylem">
          {yonetici ? (
            /* İşler'deki AYNI çekmece ve form (07.12.2026): masaüstünde sağdan,
               telefonda tam ekran. Eskiden Pano ortada açılan eski kalıbı
               kullanıyordu; iki sayfada aynı işin iki ayrı formu vardı.
               Kapanınca PanelDrawer panonun yatay/dikey kaydırmasını geri
               yazıyor; süzgeçler adreste olduğu için yerinde kalıyor. */
            <PanelDrawer triggerLabel="Yeni iş" triggerClassName={dugmeSinifi({})} title="Yeni iş" yerlesim="sag">
              <WorkflowCreateForm />
            </PanelDrawer>
          ) : null}
          <details className="os-menu talep-menu">
            <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
            <div className="os-menu-list" role="menu">
              <Link className="os-menu-item" href={ADIM_SABLONLARI}>Adım şablonları (Ayarlar)</Link>
              <Link className="os-menu-item" href="/panel/operations/arsiv">Arşiv ({arsivSayisi ?? 0})</Link>
              <Link className="os-menu-item" href="/panel/operations/isler">İşler (tablo)</Link>
            </div>
          </details>
        </div>
      </header>

      {doluTurler.length > 1 || (seciliTur && !doluTurler.some((t) => t.code === seciliTur)) ? (
        /* Panelin ortak sekme bileşeni (10.12.2026); eskiden dolgulu koyu haplar (pano-tur). */
        <SekmeBaglantilari etiket="Çalışma türleri" className="pano-turler" sekmeler={doluTurler.map((tur) => ({ kimlik: tur.code, etiket: tur.name, href: adres({ tur: tur.code }), secili: tur.code === seciliTur, sayi: turIsSayisi.get(tur.code) ?? 0 }))} />
      ) : null}

      {/* Özet ve süzgeç tek satırda: solda sayılar, sağda süzgeçler.
          07.12.2026: ArvoLab ortak bileşenleri — sayılar "Etiket: değer"
          biçiminde simgeli tek satır (eskiden iki satırlı etiket/sayı
          kutuları), süzgeçler CRM listeleriyle aynı Secici + Girdi
          (eskiden işletim sisteminin gri seçimi ve yuvarlak arama kutusu). */}
      <section className="kayit-serit talep-serit pano-serit" aria-label="Pano özeti ve süzgeç">
        <dl>
          <div><dt><SimgeCanta boyut={14} />Süren iş</dt><dd>{surmekte}</dd></div>
          <div><dt><SimgeSaat boyut={14} />Geciken aşama</dt><dd className={geciken ? "talep-uyari" : undefined}>{geciken}</dd></div>
          <div><dt><SimgeTakvim boyut={14} />Tarihsiz aşama</dt><dd className={tarihsiz ? "talep-uyari" : undefined}>{tarihsiz}</dd></div>
          {/* Biten iş sayısı İlerleme'nin eki (07.12.2026): eskiden ayrı bir
              "Tamamlandı" kutusuydu ve altıncı madde 1440'ta özeti süzgeçle
              aynı satıra sığdırmıyordu (ölçüldü: özet 778 px). */}
          <div><dt><SimgePasta boyut={14} />İlerleme</dt><dd>%{ilerleme}{tamamlanan ? <small className="pano-serit-ek"> · {tamamlanan} bitti</small> : null}</dd></div>
          <div className={yalnizOkunmamis ? "is-active" : undefined}>
            <dt><SimgePosta boyut={14} />Yeni mesaj</dt>
            <dd className={toplamOkunmamis ? "talep-uyari" : undefined}>
              <Link href={adres({ mesaj: yalnizOkunmamis ? "" : "yeni" })} aria-pressed={yalnizOkunmamis}>{toplamOkunmamis}</Link>
            </dd>
          </div>
        </dl>
        <form method="get" action="/panel/operations/pano" className="pano-suzgec" role="search">
          {/* Tür artık üstteki sekmelerde; süzgeç seçili türü korusun. */}
          {seciliTur ? <input type="hidden" name="tur" value={seciliTur} /> : null}
          <Secici
            name="sorumlu"
            deger={seciliSorumlu ?? ""}
            etiket="Sorumlu"
            otomatikGonder
            className="pano-secici"
            secenekler={[{ deger: "", etiket: "Tüm sorumlular" }, { deger: "yok", etiket: "Atanmamış" }, ...sorumluSecenekleri.map(([id, ad]) => ({ deger: id, etiket: ad }))]}
          />
          <Secici
            name="oncelik"
            deger={seciliOncelik ?? ""}
            etiket="Öncelik"
            otomatikGonder
            className="pano-secici"
            secenekler={[{ deger: "", etiket: "Tüm öncelikler" }, ...["urgent", "high", "normal", "low"].map((deger) => ({ deger, etiket: priorityNames[deger] ?? deger }))]}
          />
          {yalnizOkunmamis ? <input type="hidden" name="mesaj" value="yeni" /> : null}
          <div className="pano-ara">
            <SimgeArama boyut={16} />
            <Girdi etiket="İş ya da müşteri ara" etiketGizli name="arama" defaultValue={arama ?? ""} placeholder="İş, müşteri ara" enterKeyHint="search" />
            {/* Temizle arama kutusunun İÇİNDE, sağ uçta (os5-kalem): yazılı
                bağlantı ve kutunun yanındaki düğme süzgeç açıkken satırı
                ikiye bölüyordu (1440'ta ölçüldü). */}
            {suzuluyor ? (
              <Link className="os5-kalem pano-temizle" href={`/panel/operations/pano${turSorgusu ? `?${turSorgusu}` : ""}`} aria-label="Süzgeçleri temizle" title="Süzgeçleri temizle">
                <SimgeKapat boyut={16} />
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      {/*
        Uyarılar tek satır: tarih yoksa gecikme uyarısı ve takvim sessizce
        çalışmıyor; şablon dışı aşamaların sebebi de bağlantısıyla.
      */}
      {tarihsiz || sablonDisi ? (
        <p className="pano-uyari">
          <SimgeBilgi boyut={16} />
          {tarihsiz ? <span>{tarihsiz} aşamanın tarihi yok: gecikme uyarısı üretmiyor. Kartta “Tarih gir” ya da iş detayında “Tarihleri dağıt”.</span> : null}
          {sablonDisi ? <span>{sablonDisi} iş şablonda olmayan bir aşamada (sözleşmenin ara teslim takviminden); “Şablon dışı” kolonunda. <Link href={ADIM_SABLONLARI}>Adım şablonları</Link></span> : null}
        </p>
      ) : null}

      {toplamKart ? (
        <PanoTahtasi kolonlar={kolonlar} bugun={bugun} yetkiliIsler={yetkiliIsler} okunmamis={Object.fromEntries(okunmamis)} />
      ) : (
        <div className="crm-empty-state talep-bos-kutu">
          <h2>{suzuluyor ? "Eşleşen iş yok" : "Panoda iş yok"}</h2>
          <p>{suzuluyor ? "Süzgeci değiştirip yeniden deneyin." : "Sözleşmesi imzalanan ya da elle açılan işler burada aşamalarına göre görünür."}</p>
        </div>
      )}
    </main>
  );
}
