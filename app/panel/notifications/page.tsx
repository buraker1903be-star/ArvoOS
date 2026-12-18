import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { PanelDrawer } from "../components/panel-drawer";
import { PanelModal } from "../components/panel-modal";
import { ListeSuzgeci } from "../crm/liste-suzgeci";
import { dismissReadNotifications, sendManagementAnnouncement } from "./actions";
import { describeNotifications, type NotificationRow } from "./describe";
import { toFeedItem } from "./feed";
import { basliklaraDagit, bildirimSayfasiAdresi, kategoriParametresi, notificationFilters as filters, type BildirimOzetSatiri } from "./filters";
import { aramaSuzgeci, BILDIRIM_SUTUNLARI } from "./load-notifications";
import { aralikDisiMi, sayfaAraligi, sayfaNumarasi, sayfasizAdres, sonSayfaNo } from "@/lib/liste-sayfalama";
import { aramaDeseni } from "@/lib/liste-arama";
import { SayfaBulunamadi } from "../components/sayfa-bulunamadi";
import { NotificationIcon as Icon } from "./notification-icon";
import { AnlikBildirimAyari } from "./anlik-bildirim-ayari";
import { BildirimListesi } from "./bildirim-listesi";
import { TumunuOkuDugmesi } from "../notifications-drawer";
import { pushGenelAnahtar, pushYapilandi } from "@/lib/anlik-bildirim-gonder";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
// Sayfa düzeni (talep-bas, talep-bilgi, talep-tablo) panelin öteki liste sayfalarıyla ortak.
import "../crm/kayit-detay/kayit-detay.css";
import "./notifications.css";
// Ortak kayıt formu düzeni (zorunlu alan işareti, kaydet çubuğu).
import "../components/kayit-formu.css";

/*
  BİLDİRİMLER SAYFASI (13.12.2026, panel bileşenleriyle yenilendi).

  Tam genişlikte TEK liste. Üstte panelin ortak süzgeç satırı
  (crm/liste-suzgeci): Tümü / Okunmamış sekmeleri, modül seçicisi
  (filters.ts'teki mevcut türler) ve kayıt adıyla arama. Satırlar
  çekmeceyle aynı (bildirim-satiri.tsx), gruplar Bugün / Dün / Daha önce.
  Eskiden: büyük kartlar, dokuz başlık sekmesi, özet şeridi ve sağda geniş
  bir "Anlık bildirimler" kartı; tarayıcı bildirim durumu artık listenin
  altında "Bildirim tercihleri"nde ve izin istemi yalnızca düğmeyle açılır.

  SUNUCUDA (13.10.2026, 20261013145720): liste arvo_bildirimler'den sayfa
  sayfa, sekme sayıları aynı işlevin üstündeki özetten (arvo_bildirim_ozeti;
  okunmamış toplamı zil rozetinin işleviyle birebir aynı tanım). O tarihten
  önceki "işlev yok → son 100 bildirim bellekte" yolu kaldırıldı: işlev
  canlıda iki aydır var (canli-sema.sql) ve yol yalnızca eskiyen bir
  kopyaydı.

  "Tümünü okundu işaretle" süzgeçten bağımsız HEPSİ (actions.ts notu).
  "Duyuru gönder" yalnızca bildirim.duyuru.gonder yetkisiyle (sunucu
  işlemi aynı yetkiyi assertYetki ile ister; RPC de kurum rolüne bakar).
*/
/* Şimdiki an bileşen dışında okunur (react-hooks/purity). Satırların göreli
   zamanı ("12 dk") sunucuda bir kez hesaplanıp istemciye geçer; istemci
   aynı anı kullandığı için hidrasyonda fark çıkmaz. */
const simdiOku = () => Date.now();

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ kategori?: string; durum?: string; sayfa?: string; ara?: string }> }) {
  const parametreler = await searchParams;
  const { kategori, durum, sayfa, ara } = parametreler;
  const sayfaNo = sayfaNumarasi(sayfa);
  const selectedFilter = filters.find((filter) => filter.key === kategori) ?? null;
  const yalnizOkunmamis = durum === "okunmamis";
  const desen = aramaDeseni(ara ?? "");
  const { supabase, organization, isPlatformOwner, izin } = await getPanelContext();
  const canAnnounce = izin("bildirim.duyuru.gonder") && !isPlatformOwner;

  const bugun = todayInIstanbul();
  const kapsam = { p_org: organization.id, p_kurucu: isPlatformOwner };
  // Arama kaydın adıyla: önce adı eşleşen kayıtlar (load-notifications.ts notu).
  const aramaKosulu = desen ? await aramaSuzgeci(supabase, organization.id, desen) : null;
  let liste = supabase.rpc("arvo_bildirimler", { ...kapsam, ...kategoriParametresi(selectedFilter), p_okunmamis: yalnizOkunmamis }, { count: "exact" })
    .select(BILDIRIM_SUTUNLARI);
  if (aramaKosulu) liste = liste.or(aramaKosulu);
  const [listeSonucu, ozetSonucu, { data: employeeRows, error: employeeError }] = await Promise.all([
    liste
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(sayfaAraligi(sayfaNo)[0], sayfaAraligi(sayfaNo)[1]),
    supabase.rpc("arvo_bildirim_ozeti", { ...kapsam, p_bugun: istanbulMidnight(bugun).toISOString() }),
    canAnnounce ? supabase.from("hr_employees").select("user_id,full_name,job_title").eq("organization_id", organization.id).eq("employment_status", "active").not("user_id", "is", null).order("full_name") : Promise.resolve({ data: [], error: null }),
  ]);

  /* Aralık dışı sayfa (PGRST103) çökme değil ve YÖNLENDİRME DE DEĞİL (13.12.2026):
     sayfa yerinde kalır, "Bu sayfa bulunamadı" ve süzgeçleri koruyan "İlk
     sayfaya dön" çizilir (components/sayfa-bulunamadi). Öteki hatalar fırlatılır;
     okunamayan liste "bildiriminiz yok" diye çizilmez. */
  const aralikDisi = aralikDisiMi(listeSonucu.error);
  if (listeSonucu.error && !aralikDisi) throw new Error("Bildirimler okunamadı: " + listeSonucu.error.message);
  if (ozetSonucu.error) throw new Error("Bildirim sayıları okunamadı: " + ozetSonucu.error.message);
  if (employeeError) throw new Error("Duyuru alıcıları okunamadı: " + employeeError.message);
  const ogeler = (await describeNotifications(supabase, organization.id, (listeSonucu.data ?? []) as unknown as NotificationRow[])).map(toFeedItem);
  const ozet = basliklaraDagit((ozetSonucu.data ?? []) as BildirimOzetSatiri[]);
  const suzgecSayisi = listeSonucu.count ?? null;
  const sonSayfa = sonSayfaNo(suzgecSayisi, ogeler.length, sayfaNo);
  // Sekme sayıları seçili modüle göre (aramadan bağımsız; arama sonucu ayrıca yazılır).
  const kapsamSayisi = selectedFilter ? ozet.basliklar[selectedFilter.key] ?? { adet: 0, okunmamis: 0 } : { adet: ozet.toplam, okunmamis: ozet.okunmamis };
  const okunmusSayisi = Math.max(0, kapsamSayisi.adet - kapsamSayisi.okunmamis);
  const secim = { okunmamis: yalnizOkunmamis, kategori: selectedFilter?.key ?? null, ara: desen };
  const simdi = simdiOku();

  const announcementForm = <form className="panel-form notification-compose-form kayit-formu" action={sendManagementAnnouncement}>
    <label className="wide">Alıcı<select name="recipient_user_id" defaultValue="all"><option value="all">Tüm personel</option>{(employeeRows ?? []).map((employee) => <option value={employee.user_id!} key={employee.user_id!}>{employee.full_name}{employee.job_title ? ` · ${employee.job_title}` : ""}</option>)}</select></label>
    <label className="wide"><span>Duyuru başlığı<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={3} maxLength={120} placeholder="Örn. Haftalık ekip toplantısı" /></label>
    <label className="wide"><span>Duyuru metni<b className="req" aria-hidden="true">*</b></span><textarea name="message" required minLength={3} maxLength={2000} rows={6} placeholder="Personele iletilecek duyuruyu yazın..." /></label>
    <div className="wide panel-form-actions kayit-formu-eylem"><p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p><button className="panel-primary" type="submit">Duyuruyu gönder</button></div>
  </form>;

  return <main className="talep cari ekip talepler ntf-page liste-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">BİLDİRİM MERKEZİ</small>
        <h1>Bildirimler</h1>
      </div>
      <div className="talep-bas-eylem">
        <TumunuOkuDugmesi yedek={ozet.okunmamis} />
        {okunmusSayisi > 0 ? (
          <PanelModal
            triggerLabel="Okunanları kaldır"
            kicker="TOPLU KALDIRMA"
            title={`${okunmusSayisi} okunmuş bildirim kaldırılsın mı?`}
            description={selectedFilter ? `Yalnızca "${selectedFilter.label}" modülündeki okunmuş bildirimler.` : "Bütün modüllerdeki okunmuş bildirimler."}
            basaridaKapan
          >
            <form action={dismissReadNotifications} className="ntf-toplu-kaldir">
              {selectedFilter ? <input type="hidden" name="kategori" value={selectedFilter.key} /> : null}
              <p>Bildirimler yalnızca sizin listenizden kalkar; okunmamışlar ve başka kişilerin listesi olduğu gibi kalır. Geri alınamaz.</p>
              <div className="panel-form-actions"><button className="panel-danger" type="submit">{okunmusSayisi} bildirimi kaldır</button></div>
            </form>
          </PanelModal>
        ) : null}
        {canAnnounce ? <PanelDrawer triggerLabel="+ Duyuru gönder" triggerClassName="panel-primary" kicker="YÖNETİCİ DUYURUSU" title="Yeni duyuru" description="Tüm personele ya da seçtiğiniz kişiye bildirim olarak gider.">{announcementForm}</PanelDrawer> : null}
      </div>
    </header>

    <section className="panel-card talep-bilgi ntf-kart" aria-label="Bildirim listesi">
      <ListeSuzgeci
        eylem={bildirimSayfasiAdresi()}
        sekmeler={[
          { etiket: "Tümü", sayi: kapsamSayisi.adet, href: bildirimSayfasiAdresi({ ...secim, okunmamis: false }), aktif: !yalnizOkunmamis },
          { etiket: "Okunmamış", sayi: kapsamSayisi.okunmamis, href: bildirimSayfasiAdresi({ ...secim, okunmamis: true }), aktif: yalnizOkunmamis },
        ]}
        gizli={yalnizOkunmamis ? [["durum", "okunmamis"]] : []}
        ekSecimler={[{
          ad: "kategori",
          etiket: "Modül",
          deger: selectedFilter?.key ?? "",
          // Boş modül listede yok (seçiliyse kalır, geri dönülebilsin).
          secenekler: [{ deger: "", etiket: "Tüm modüller" }, ...filters
            .filter((filter) => (ozet.basliklar[filter.key]?.adet ?? 0) > 0 || filter.key === selectedFilter?.key)
            .map((filter) => ({ deger: filter.key, etiket: `${filter.label} · ${ozet.basliklar[filter.key]?.adet ?? 0}` }))],
        }]}
        arama={{ ad: "ara", deger: ara ?? "", ipucu: "Müşteri, iş ya da sözleşme adı", etiket: "Bildirimlerde ara" }}
        temizle={selectedFilter || desen ? bildirimSayfasiAdresi({ okunmamis: yalnizOkunmamis }) : null}
      />
      {desen ? <p className="ntf-sonuc" role="status">“{desen}” için {suzgecSayisi ?? ogeler.length} bildirim</p> : null}

      {/* Kayan alan: gün grupları, sayfalayıcı ve boş durum. */}
      <div className="talep-tablo ntf-akis">
        {ogeler.length ? <BildirimListesi ogeler={ogeler} simdi={simdi} /> : null}
        {/* Sayfalayıcı: talep, teklif, sözleşme ve iş listeleriyle aynı. Aralık dışında yok: toplam bilinmiyor. */}
        {sonSayfa > 1 && !aralikDisi ? (
          <nav className="liste-sayfalar" aria-label="Sayfalar">
            {sayfaNo > 1
              ? <Link className="panel-secondary" href={bildirimSayfasiAdresi({ ...secim, sayfa: sayfaNo - 1 })}>← Önceki</Link>
              : <span className="panel-secondary is-disabled" aria-disabled="true">← Önceki</span>}
            <small>{sayfaNo} / {sonSayfa}{typeof suzgecSayisi === "number" ? ` · ${suzgecSayisi} bildirim` : ""}</small>
            {sayfaNo < sonSayfa
              ? <Link className="panel-secondary" href={bildirimSayfasiAdresi({ ...secim, sayfa: sayfaNo + 1 })}>Sonraki →</Link>
              : <span className="panel-secondary is-disabled" aria-disabled="true">Sonraki →</span>}
          </nav>
        ) : null}
        {ogeler.length ? null : aralikDisi ? (
          <SayfaBulunamadi ilkSayfa={sayfasizAdres("/panel/notifications", parametreler)} />
        ) : (
          <div className="bld-bos">
            <span className="bld-bos-simge" aria-hidden="true"><Icon name="bell" /></span>
            <h3>{desen ? "Aramayla eşleşen bildirim yok" : yalnizOkunmamis ? "Okunmamış bildirim yok" : selectedFilter ? "Bu modülde bildirim yok" : "Henüz bildiriminiz yok"}</h3>
            <p>{desen ? "Başka bir müşteri, iş ya da sözleşme adıyla deneyin." : yalnizOkunmamis ? "Hepsini okudunuz. Yeni bir iş, müşteri mesajı ya da duyuru gelince burada görünecek." : "Size bir iş atandığında, müşteri mesaj bıraktığında ya da duyuru geldiğinde burada görünecek."}</p>
          </div>
        )}
      </div>
    </section>

    {/* Bildirim tercihleri: bu tarayıcının bildirim durumu; izin yalnızca düğmeyle istenir. */}
    <AnlikBildirimAyari genelAnahtar={pushYapilandi() ? pushGenelAnahtar() : null} />
  </main>;
}
