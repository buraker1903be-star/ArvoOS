import { primAktarimDurumu } from "@/lib/prim-aktarim-durumu";
import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { ayEtiketi, aySecenekleri } from "@/lib/personel-hedefi";
import { onayYuku, OPERASYON_OLAY_KISA, OPERASYON_OLAY_KURALI, operasyonOlayi, paraToplamlari, primHesapla, TUR_ADI, type PrimSatiri, type PrimTur } from "@/lib/prim-motoru";
import { primMatrahiGorur, primTumunuGorur } from "@/lib/ik-sekmeleri";
import { tl } from "@/app/panel/finance/fn/ortak";
import { BirimliTutar } from "@/app/panel/finance/fn/liste/finans-tablosu";
import { Dugme, DugmeBaglanti, DurumEtiketi, MetinAlani, Secici, Secim, TarihAlani } from "@/app/panel/components/ui";
import { PanelDrawer } from "@/app/panel/components/panel-drawer";
import { kisiAdlari } from "@/lib/kisi-adlari";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { ListeSuzgeci } from "@/app/panel/crm/liste-suzgeci";
import { primKaynaklari } from "./prim-kaynaklari";
import { dokumSuz, yukParmakIzi, type DokumSuzgeci } from "./prim-suzgec";
import { imzaTemsilcisiDogrula, operasyonAtamasiDogrula, primOnayla } from "./prim-actions";
import { PanelModal } from "../../components/panel-modal";
import { BosSatir, KisiHucresi, OzetKarti } from "./ucret-ortak";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { MusavirDosyasi } from "../maaslar/musavir-dosyasi";
import { csvTutar } from "@/lib/csv";
import { ToplamSatiri } from "../../crm/tablo/toplam-satiri";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../maaslar/maaslar.css";
import "./ucret.css";

/*
  PRİM HESAPLAMA (10.12.2026). Seçilen dönemin prim TASLAĞI kaynak
  kayıtlardan her açılışta yeniden hesaplanır (lib/prim-motoru):
  imzalı sözleşme ve imza anındaki temsilci (CRM), atama geçmişi ve
  tamamlanma (Operasyon), tahsilat ve iade (Finans), hedef (Hedefler).
  Onaylanan satırlar hr_prim_satirlari'na yazılır ve Hakedişler'e
  aktarılır; tekrar hesap aynı primi ikinci kez yazmaz (anahtar + sürüm,
  danışma kilidi). Onaydan sonra kaynak değişirse fark "düzeltme" olarak
  bu taslakta görünür ve onaylanınca ilgili hakedişe bağlanır.

  Doğrulanamayan kayıtlar (sözleşmesi, tarihi ya da sorumlusu belli
  olmayan) gerekçesiyle ayrı listede; doğrulanana kadar hesaba girmez.

  YETKİ: tam döküm hr.prim.gor / hr.prim.onayla. Yetkisi olmayan
  (teknik/operasyon personeli) yalnızca KENDİ onaylı prim sonuçlarını
  görür — matrahsız, kendi_prim_satirlarim() işlevinden; tabloyu RLS
  ona açmıyor.

  10.12.2026 (İK mockup'ı): başlıkta "Hesapla" ve "Hakedişi onayla";
  süzgeç (Dönem, Ekip, Personel) kartın içinde ortak süzgeç satırında;
  özet şeridinin yerinde tablonun altında "Taslak prim" paneli (para
  birimine göre ayrı toplamlar). "Hesapla" taslağı kaynak kayıtlardan
  yeniden hesaplatan adres: taslak saklanmıyor, her açılışta yeniden
  hesaplanıyor — düğme yalnızca sayfayı aynı süzgeçle tazeliyor, bir
  şey yazmıyor. "Hakedişi onayla" yalnızca hr.prim.onayla'da; onaylanacak
  satır yoksa gerekçesiyle pasif. Hesaplama esası (matrah) sütunu,
  satır açıklamasındaki "₺… × %…" çarpımı ve CSV'deki esas yalnızca
  finansal role (primMatrahiGorur); şef dökümü matrahsız görür.
*/

type Arama = { donem?: string; personel?: string; departman?: string; ekip?: string };
const AY = /^\d{4}-\d{2}$/;
const gun = (g: string | null) => (g ? `${g.slice(8, 10)}.${g.slice(5, 7)}.${g.slice(0, 4)}` : "—");
const DURUM: Record<PrimSatiri["durum"], { ton: string; ad: string }> = { yeni: { ton: "info", ad: "Taslak" }, onayli: { ton: "success", ad: "Onaylı" }, duzeltme: { ton: "warning", ad: "Düzeltme" } };
const birimli = (l: [string, number][]) => l.map(([birim, tutar]) => ({ birim, tutar }));

function kaynakAdresi(s: { kaynakTuru: string; kaynakId: string | null }) {
  if (!s.kaynakId) return null;
  if (s.kaynakTuru === "sozlesme" || s.kaynakTuru === "musteri") return `/panel/crm/contracts/${s.kaynakId}`;
  if (s.kaynakTuru === "is") return `/panel/operations/${s.kaynakId}`;
  if (s.kaynakTuru === "hedef") return "/panel/hr/hedefler";
  return null;
}

export function primAdresi(a: Arama, ek: Partial<Arama> = {}) {
  const p = new URLSearchParams({ sekme: "prim-hesaplama" });
  for (const [k, v] of Object.entries({ ...a, ...ek })) if (v) p.set(k, v);
  return `/panel/hr/ucret?${p}`;
}

export async function PrimHesaplamaBolumu({ arama, sekmeler }: { arama: Arama; sekmeler: React.ReactNode }) {
  const { supabase, membership, modules, izin, yetkiler } = await getPanelContext();
  modulGerek(modules, "hr");
  const org = membership.organization_id;
  const bugun = todayInIstanbul();
  const secenekler = aySecenekleri(bugun, 11, 0).map((a) => a.slice(0, 7)).reverse();
  const donem = arama.donem && AY.test(arama.donem) && secenekler.includes(arama.donem) ? arama.donem : bugun.slice(0, 7);
  const tamGorur = primTumunuGorur(yetkiler);

  if (!tamGorur) return <KendiPrimlerim donem={donem} secenekler={secenekler} sekmeler={sekmeler} />;

  const suzgec: DokumSuzgeci = { personel: arama.personel ?? "", departman: arama.departman ?? "", ekip: arama.ekip === "satis" || arama.ekip === "operasyon" ? arama.ekip : "" };
  const a: Arama = { donem, personel: suzgec.personel || undefined, departman: suzgec.departman || undefined, ekip: suzgec.ekip || undefined };
  const [kaynak, hesapS] = await Promise.all([
    primKaynaklari(supabase, org),
    supabase.from("hr_prim_hesaplari").select("id,donem,onaylandi,yeni_satir,duzeltme,hakedis_sayisi").eq("organization_id", org).order("onaylandi", { ascending: false }).limit(5),
  ]);
  // hata-tamam: son onaylar yalnızca bilgi; okunamazsa liste "okunamadı" der, döküm etkilenmez.
  const sonOnaylar = hesapS.error ? null : (hesapS.data ?? []) as { id: string; donem: string; onaylandi: string; yeni_satir: number; duzeltme: number; hakedis_sayisi: number }[];
  const sonuc = primHesapla(kaynak, donem);
  const satirlar = dokumSuz(sonuc.satirlar, suzgec, kaynak.personel);
  const eksikler = sonuc.eksikler.filter((e) => (!suzgec.ekip || e.ekip === suzgec.ekip) && (!suzgec.personel || !e.personelId || e.personelId === suzgec.personel));
  const dislananlar = sonuc.dislananlar.filter((d) => (!suzgec.personel || d.personelId === suzgec.personel));
  const yuk = onayYuku(satirlar);
  const iz = yukParmakIzi(yuk);
  const ad = (id: string | null) => (id ? kaynak.kisiAdi.get(id) ?? "—" : "—");
  const onaylar = izin("hr.prim.onayla");

  /*
    İMZA ANINDAKİ TEMSİLCİ DOĞRULAMASI (11.12.2026). Doğrulanamayan
    sözleşmenin talebinin BUGÜNKÜ sorumlusu yalnızca bilgi olarak
    gösteriliyor: imzadan sonra devredilmiş olabilir, seçim kutusu onunla
    dolmaz. Son doğrulamalar dayanaklarıyla listelenir (kayıt veritabanında,
    crm_imza_temsilcisi_dogrulamalari; panel yazamaz).
  */
  const dogrulanacak = eksikler.filter((e) => e.gerekce === "İmza anındaki satış temsilcisi doğrulanamadı" && e.kaynakTuru === "sozlesme" && e.kaynakId).map((e) => e.kaynakId as string);
  const bugunkuSorumlu = new Map<string, string | null>();
  if (dogrulanacak.length) {
    const { data: sz, error: szH } = await supabase.from("crm_contracts").select("id,opportunity_id").eq("organization_id", org).in("id", dogrulanacak);
    if (szH) throw new Error("Doğrulanacak sözleşmeler okunamadı: " + szH.message);
    const firsatIdleri = [...new Set((sz ?? []).map((x) => x.opportunity_id as string | null).filter((x): x is string => Boolean(x)))];
    const { data: fr, error: frH } = firsatIdleri.length
      ? await supabase.from("crm_opportunities").select("id,assigned_employee_id").eq("organization_id", org).in("id", firsatIdleri)
      : { data: [], error: null };
    if (frH) throw new Error("Taleplerin sorumlusu okunamadı: " + frH.message);
    const sorumlu = new Map((fr ?? []).map((f) => [f.id as string, (f.assigned_employee_id as string | null) ?? null]));
    for (const x of sz ?? []) bugunkuSorumlu.set(x.id as string, x.opportunity_id ? sorumlu.get(x.opportunity_id as string) ?? null : null);
  }
  const { data: dgVeri, error: dgH } = await supabase.from("crm_imza_temsilcisi_dogrulamalari")
    .select("id,contract_id,employee_adi,talebin_temsilcisi_id,dayanak,dogrulayan,dogrulandi")
    .eq("organization_id", org).order("dogrulandi", { ascending: false }).limit(10);
  if (dgH) throw new Error("Temsilci doğrulama kayıtları okunamadı: " + dgH.message);
  const dogrulamalar = (dgVeri ?? []) as { id: string; contract_id: string; employee_adi: string; talebin_temsilcisi_id: string | null; dayanak: string; dogrulayan: string | null; dogrulandi: string }[];
  const dogrulayanAdi = await kisiAdlari(supabase, org, dogrulamalar.map((d) => d.dogrulayan));

  /*
    OPERASYON ATAMASI DOĞRULAMASI (11.12.2026). Kayıt başlangıcından önce
    açılmış işin ilk ataması bilinmiyor: "Atama bilgisi doğrulanamadı"
    satırı Doğrula çekmecesi taşır. Çekmece tarih sınırlarını (işin açıldığı
    gün … kayıt başlangıcı) ve bugünkü sorumluyu yalnızca bilgi olarak
    gösterir; seçim onunla dolmaz (devredilmiş olabilir). Zaten doğrulanmış
    ama tarihi teslimden sonra kalan iş düğme yerine bunu söyler: doğrulama
    değiştirilemez, ikinci kayıt açılamaz.
  */
  const atamaDogrulanacak = [...new Set(eksikler.filter((e) => e.gerekce === "Atama bilgisi doğrulanamadı" && e.kaynakTuru === "is" && e.kaynakId).map((e) => e.kaynakId as string))];
  const isBilgisi = new Map<string, { acildi: string; sorumlu: string | null; baslangic: string | null; dogrulandi: boolean }>();
  if (atamaDogrulanacak.length) {
    const [isler, baslangiclar, onceki] = await Promise.all([
      supabase.from("operation_workflows").select("id,created_at,assigned_employee_id").eq("organization_id", org).in("id", atamaDogrulanacak),
      supabase.from("operasyon_atama_gecmisi").select("workflow_id,basladi").eq("organization_id", org).eq("kaynak", "baslangic").in("workflow_id", atamaDogrulanacak),
      supabase.from("operasyon_atama_dogrulamalari").select("workflow_id").eq("organization_id", org).in("workflow_id", atamaDogrulanacak),
    ]);
    if (isler.error) throw new Error("Doğrulanacak işler okunamadı: " + isler.error.message);
    if (baslangiclar.error) throw new Error("Atama kaydı başlangıcı okunamadı: " + baslangiclar.error.message);
    if (onceki.error) throw new Error("Atama doğrulamaları okunamadı: " + onceki.error.message);
    const bas = new Map((baslangiclar.data ?? []).map((b) => [b.workflow_id as string, String(b.basladi)]));
    const dogrulanmis = new Set((onceki.data ?? []).map((d) => d.workflow_id as string));
    for (const w of isler.data ?? []) {
      const id = w.id as string;
      isBilgisi.set(id, { acildi: String(w.created_at), sorumlu: (w.assigned_employee_id as string | null) ?? null, baslangic: bas.get(id) ?? null, dogrulandi: dogrulanmis.has(id) });
    }
  }
  const { data: adVeri, error: adH } = await supabase.from("operasyon_atama_dogrulamalari")
    .select("id,workflow_id,employee_adi,atama_tarihi,isin_sorumlusu_id,dayanak,dogrulayan,dogrulandi")
    .eq("organization_id", org).order("dogrulandi", { ascending: false }).limit(10);
  if (adH) throw new Error("Atama doğrulama kayıtları okunamadı: " + adH.message);
  const atamaDogrulamalari = (adVeri ?? []) as { id: string; workflow_id: string; employee_adi: string; atama_tarihi: string; isin_sorumlusu_id: string | null; dayanak: string; dogrulayan: string | null; dogrulandi: string }[];
  const atamaDogrulayanAdi = await kisiAdlari(supabase, org, atamaDogrulamalari.map((d) => d.dogrulayan));
  const isBasligi = new Map(kaynak.isler.map((x) => [x.id, x.baslik]));
  const sozlesmeNo = new Map(kaynak.sozlesmeler.map((x) => [x.id, x.no]));
  const bekleyen = satirlar.filter((s) => s.durum !== "onayli");
  const kisiSecenek = [{ deger: "", etiket: "Tüm personel" }, ...kaynak.personel.map((p) => ({ deger: p.id, etiket: p.ad }))];
  const matrahGorur = primMatrahiGorur(yetkiler);
  const yeniSayi = bekleyen.filter((s) => s.durum === "yeni").length;
  const duzeltmeSayi = bekleyen.filter((s) => s.durum === "duzeltme").length;
  const donemSatirlari = satirlar.filter((s) => s.donem.slice(0, 7) === donem);
  const suzgecli = Boolean(suzgec.personel || suzgec.departman || suzgec.ekip || donem !== bugun.slice(0, 7));
  /* Matrahsız açıklama: şefe esasın ADI ("İmza anındaki temsilci"), tutarı değil. */
  const aciklama = (s: PrimSatiri) => matrahGorur ? s.bilesenler.aciklama : String(s.bilesenler.esas ?? s.bilesenler.yontem ?? "");

  const aktarilacak = birimli(paraToplamlari(bekleyen, "fark"));
  const onayliToplam = birimli(paraToplamlari(satirlar.filter((s) => s.onayli !== null).map((s) => ({ ...s, tutar: s.onayli! }))));
  const aktarim = primAktarimDurumu(satirlar, kaynak.onaylilar);
  const esasToplam = birimli(paraToplamlari(bekleyen.map((s) => ({ ...s, tutar: s.matrah ?? 0 }))));
  const kisiAdi = suzgec.personel ? ad(suzgec.personel) : "Tüm personel";
  const ekipAdi = suzgec.ekip === "satis" ? "Satış" : suzgec.ekip === "operasyon" ? "Operasyon" : "Tüm ekipler";
  const kapsamYazisi = [ayEtiketi(`${donem}-01`), ekipAdi, kisiAdi, ...(suzgec.departman ? [`Departman: ${kaynak.departmanlar.find((d) => d.id === suzgec.departman)?.ad ?? "—"}`] : [])].join(" · ");
  const sutun = matrahGorur ? 9 : 8;

  /* liste-sayfa YOK: bu ekran dökümün altında doğrulanamayanlar ve son onaylar kartlarını da taşıyor. Sabit yükseklikli
     liste düzeninde (kaydırmayı kart yapar) döküm kartı 45 px'e eziliyor, alttaki kartlar binişiyordu (İK kabulü, 10.12.2026).

     12.12.2026 (onaylı mockup): özet Finans'ın kartlarıyla (taslak ve onaylı tutar AYRI kartta, para birimine göre ayrı);
     tabloda da Taslak ve Onaylı ayrı sütun. "Primleri onayla" opak bir pencere açar: seçili kapsam, yeni/düzeltme satır
     sayısı, aktarılacak tutar (birim başına), kapsam dışında kalan doğrulanamayan kayıtlar; düğme "Onayla ve hakedişe aktar".
     Eskiden ortak onay penceresi tek paragraf metin gösteriyordu ve tutar yoktu: kullanıcı ne kadar aktaracağını
     onaylamadan önce göremiyordu. Ödeme burada değil, Hakedişler'de. */
  return <main className="talep cari ekip talepler teklifler hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Ücret ve Hakediş</h1>
        <p className="ek-alt">{ayEtiketi(`${donem}-01`)} prim taslağı · kaynak kayıtlardan prim kurallarıyla hesaplanır, onaylanan primler ödeme için Hakedişler&apos;e aktarılır.</p>
      </div>
      <div className="talep-bas-eylem">
        <MusavirDosyasi etiket="CSV" ipucu={matrahGorur ? "Süzgece uyan prim satırları: kaynak işlem, kural, esas, oran ve tutar" : "Süzgece uyan prim satırları: kaynak işlem, kural, oran ve tutar"}
          basliklar={["Personel", "Ekip", "Dönem", "Kaynak işlem", "Olay tarihi", "Kural", ...(matrahGorur ? ["Hesaplama esası"] : []), "Oran (%)", "Sabit tutar", "Prim", "Onaylı", "Fark", "Para birimi", "Durum"]}
          satirlar={satirlar.map((s) => [ad(s.personelId), s.ekip === "satis" ? "Satış" : "Operasyon", s.donem.slice(0, 7), s.kaynakRef, s.olayTarihi ?? "", String(s.kuralOzeti.ad ?? ""),
            ...(matrahGorur ? [csvTutar(s.matrah || null)] : []), s.oran != null ? String(s.oran).replace(".", ",") : "", csvTutar(s.sabitTutar), csvTutar(s.tutar), csvTutar(s.onayli), csvTutar(s.fark || null), s.paraBirimi, DURUM[s.durum].ad])}
          dosyaAdi={`prim-${donem}.csv`} />
        {/* Taslak saklanmıyor, her açılışta kaynak kayıtlardan yeniden hesaplanıyor: düğme yalnızca aynı süzgeçle tazeler, bir şey yazmaz. */}
        <DugmeBaglanti tur="ikincil" href={primAdresi(a)}>Yeniden hesapla</DugmeBaglanti>
        {onaylar ? (yuk.length ? (
          <PanelModal triggerLabel="Primleri onayla" triggerClassName="panel-primary" kicker={`PRİM ONAYI · ${ayEtiketi(`${donem}-01`).toLocaleUpperCase("tr-TR")}`} title="Primleri onayla"
            description="Onaylanan satırlar kişi, ekip ve para birimi başına ödeme bekleyen hakediş olarak Hakedişler'e aktarılır. Ödeme Hakedişler'de yapılır." boy="orta" basaridaKapan>
            <form action={primOnayla} className="panel-form kayit-formu prim-onay">
              <input type="hidden" name="donem" value={donem} />
              <input type="hidden" name="personel" value={suzgec.personel} />
              <input type="hidden" name="departman" value={suzgec.departman} />
              <input type="hidden" name="ekip" value={suzgec.ekip} />
              <input type="hidden" name="iz" value={iz} />
              <div className="wide prim-onay-kapsam" data-onay-kapsam>
                <span><small>Seçili kapsam</small><b>{kapsamYazisi}</b></span>
                <span><small>Yeni satır</small><b data-onay-yeni>{yeniSayi}</b></span>
                <span><small>Düzeltme</small><b data-onay-duzeltme>{duzeltmeSayi}</b></span>
              </div>
              {eksikler.length ? (
                <div className="wide ucret-kural-notu prim-onay-dislanan" data-onay-dislanan={eksikler.length}>
                  <b>{eksikler.length} doğrulanamayan kayıt kapsam dışında bırakılacak.</b> Doğrulanana kadar prim doğurmaz; doğrulandığında sonraki onayda gelir.
                  <ul>
                    {eksikler.slice(0, 4).map((e) => <li key={e.anahtar}>{e.kaynakRef} · {e.gerekce}</li>)}
                    {eksikler.length > 4 ? <li>… ve {eksikler.length - 4} kayıt daha (sayfadaki Doğrulanamayan kayıtlar listesi)</li> : null}
                  </ul>
                </div>
              ) : null}
              <div className="wide prim-onay-tutarlar" aria-label="Tutar özeti">
                <h3>Tutar özeti</h3>
                <div className="prim-onay-birimler">
                  {aktarilacak.map(({ birim, tutar }) => {
                    const esas = esasToplam.find((x) => x.birim === birim)?.tutar ?? 0;
                    return (
                      <div key={birim} className="prim-onay-birim" data-birim={birim}>
                        <span className="prim-onay-birim-ad">{birim}</span>
                        {matrahGorur ? <span><small>Toplam hesaplama esası</small><b>{esas ? tl(esas, birim) : "—"}</b></span> : null}
                        <span><small>Hakedişe aktarılacak prim</small><b data-onay-tutar={birim}>{tl(tutar, birim)}</b></span>
                      </div>
                    );
                  })}
                </div>
                <p>Para birimleri ayrı toplanır ve ayrı hakediş açılır. Onaylanan satır geri alınmaz; sonradan değişen kaynak bir sonraki hesapta düzeltme olarak gelir. Aynı dönemi yeniden onaylamak aynı primi ikinci kez yazmaz.</p>
              </div>
              <CekmeceFormEylemi bekleyen="Aktarılıyor…">Onayla ve hakedişe aktar</CekmeceFormEylemi>
            </form>
          </PanelModal>
        ) : <Dugme disabled title="Onaylanacak yeni prim ya da düzeltme yok; tekrar onay hiçbir şey yazmaz.">Primleri onayla</Dugme>) : null}
      </div>
    </header>

    {sekmeler}

    <section className="fn-ozet hedef-ozet" aria-label={`${ayEtiketi(`${donem}-01`)} prim özeti`}>
      <OzetKarti simge="hourglass" ad="Taslak prim" deger={bekleyen.length ? <BirimliTutar toplamlar={aktarilacak} /> : "—"} alt={`${yeniSayi} yeni · ${duzeltmeSayi} düzeltme · onay bekliyor`} ton={bekleyen.length ? "bilgi" : undefined} />
      {/* Alt yazı onaylı satırların hakediş bağından (lib/prim-aktarim-durumu). Eskiden onay olmasa da "Hakedişlere aktarıldı" yazıyordu. */}
      <OzetKarti simge="check" ad="Onaylı prim" deger={onayliToplam.length ? <BirimliTutar toplamlar={onayliToplam} /> : "—"}
        alt={<span data-onayli-durum={aktarim.durum}>{aktarim.yazi}</span>} ton={aktarim.durum === "aktarildi" && !bekleyen.length ? "basari" : undefined} />
      <OzetKarti simge="layers" ad="Kaynak kayıt" deger={satirlar.length} alt={dislananlar.length ? `${dislananlar.length} kural uygulanmadı · öncelik` : `${donemSatirlari.length} satır bu dönemin`} />
      <OzetKarti simge="shield" ad="Doğrulanamayan" deger={eksikler.length} alt={eksikler.length ? "Hesaba girmedi · aşağıda" : "Hepsi doğrulandı"} ton={eksikler.length ? "uyari" : undefined} />
    </section>

    <section className="panel-card talep-bilgi hedef-kart" aria-label="Prim dökümü">
      <ListeSuzgeci
        eylem="/panel/hr/ucret"
        sekmeler={[]}
        gizli={[["sekme", "prim-hesaplama"], ...(suzgec.departman ? [["departman", suzgec.departman] as [string, string]] : [])]}
        ekSecimler={[
          { ad: "donem", etiket: "Dönem", deger: donem, secenekler: secenekler.map((x) => ({ deger: x, etiket: ayEtiketi(`${x}-01`) })) },
          { ad: "ekip", etiket: "Ekip", deger: suzgec.ekip, secenekler: [{ deger: "", etiket: "Tüm ekipler" }, { deger: "satis", etiket: "Satış" }, { deger: "operasyon", etiket: "Operasyon" }] },
          { ad: "personel", etiket: "Personel", deger: suzgec.personel, secenekler: kisiSecenek },
        ]}
        durumEtiketi={suzgec.departman ? `Departman: ${kaynak.departmanlar.find((d) => d.id === suzgec.departman)?.ad ?? "—"}` : null}
        temizle={suzgecli ? "/panel/hr/ucret?sekme=prim-hesaplama" : null}
      />
      <div className="talep-tablo">
        <table className="crm-data-table ucret-tablo prim-dokum">
          <thead>
            <tr><th>Personel</th><th>Kaynak işlem</th><th>Olay tarihi</th>{matrahGorur ? <th className="crm-col-amount">Hesaplama esası</th> : null}<th>Oran</th><th className="crm-col-amount">Taslak</th><th className="crm-col-amount">Onaylı</th><th>Durum</th></tr>
          </thead>
          <tbody>
            {satirlar.length === 0 ? (
              <BosSatir sutun={sutun}>{kaynak.kurallar.length ? "Bu dönemde prim yok: süzgece uyan kaynak kayıt prim doğurmadı. Doğrulanamayan kayıtlar aşağıda." : <>Önce <Link href="/panel/hr/ucret?sekme=prim-kurallari">Prim Kuralları</Link>&apos;nda kural tanımlayın.</>}</BosSatir>
            ) : satirlar.map((s) => {
              const adres = kaynakAdresi(s);
              const kural = String(s.kuralOzeti.ad ?? "—");
              const o = s.ekip === "operasyon" && s.kaynakTuru === "is" ? operasyonOlayi(String(s.kuralOzeti.tur ?? ""), String(s.kuralOzeti.olay ?? "")) : null;
              const baglanti = adres ? <Link href={adres}>{s.kaynakRef}</Link> : s.kaynakRef;
              return (
                <tr key={s.anahtar} data-durum={s.durum}>
                  <td data-label="Personel"><KisiHucresi id={s.personelId} ad={ad(s.personelId)} alt={`${s.ekip === "satis" ? "Satış" : "Operasyon"}${s.donem.slice(0, 7) !== donem ? ` · ${ayEtiketi(s.donem)} dönemi` : ""}`} /></td>
                  {/* Operasyon satırında primin neden bu kişide ve bu ayda olduğu (kural metni motorla aynı yerden). */}
                  {/* Satır neden prim doğurdu: operasyonda kişi/ay kuralı, diğerlerinde kuralın dayanağı ("Satış hedef primi · Gerçekleşen ₺200.000 ≥ …").
                      Dayanak eskiden Kural sütunundaydı; sütun Oran'a katılınca yalnızca ipucunda kalmıştı (Hedefler tutarlılık kabulü yakaladı). */}
                  <td data-label="Kaynak işlem">{o ? <span className="maaslar-deger">{baglanti}<small data-kural={o} title={OPERASYON_OLAY_KURALI[o]}>{OPERASYON_OLAY_KISA[o]}</small></span>
                    : <span className="maaslar-deger">{baglanti}<small data-dayanak>{TUR_ADI[s.kuralOzeti.tur as PrimTur] ?? ""}{aciklama(s) ? ` · ${aciklama(s)}` : ""}</small></span>}</td>
                  <td data-label="Olay tarihi">{gun(s.olayTarihi)}</td>
                  {matrahGorur ? <td className="crm-col-amount hedef-tutar" data-label="Hesaplama esası">{s.matrah ? tl(s.matrah, s.paraBirimi) : <span className="talep-bos">—</span>}</td> : null}
                  <td data-label="Oran"><span className="maaslar-deger">{s.oran != null ? `%${s.oran.toLocaleString("tr-TR")}` : s.sabitTutar != null ? tl(s.sabitTutar, s.paraBirimi) : "—"}<small>{kural}</small></span></td>
                  <td className="crm-col-amount" data-label="Taslak">
                    {s.durum === "onayli" ? <span className="talep-bos">—</span>
                      : s.durum === "duzeltme" ? <span className="maaslar-deger ucret-tutar"><b className={s.fark < 0 ? "talep-uyari" : undefined}>{s.fark > 0 ? "+" : ""}{tl(s.fark, s.paraBirimi)}</b><small>yeni tutar {tl(s.tutar, s.paraBirimi)}</small></span>
                      : <b className="ucret-tutar">{tl(s.tutar, s.paraBirimi)}</b>}
                  </td>
                  <td className="crm-col-amount hedef-tutar" data-label="Onaylı">{s.onayli === null ? <span className="talep-bos">—</span> : tl(s.onayli, s.paraBirimi)}</td>
                  <td data-label="Durum"><DurumEtiketi ton={DURUM[s.durum].ton}>{DURUM[s.durum].ad}</DurumEtiketi></td>
                </tr>
              );
            })}
          </tbody>
          {satirlar.length ? (
            /* Ortak toplam satırı (crm/tablo/toplam-satiri.tsx): süzgece uyan bütün satırların toplamı. */
            <ToplamSatiri
              etiket="Toplam (para birimine göre ayrı)"
              aciklama="Süzgece uyan primlerin toplamı"
              hucreler={[
                { anahtar: "personel", etiket: "Personel", icerik: null },
                { anahtar: "kaynak", etiket: "Kaynak işlem", icerik: null },
                { anahtar: "olay", etiket: "Olay tarihi", icerik: null },
                ...(matrahGorur ? [{ anahtar: "esas", etiket: "Hesaplama esası", icerik: null }] : []),
                { anahtar: "oran", etiket: "Oran", icerik: null },
                { anahtar: "taslak", etiket: "Taslak", icerik: bekleyen.length ? <BirimliTutar toplamlar={aktarilacak} /> : "—" },
                { anahtar: "onayli", etiket: "Onaylı", icerik: onayliToplam.length ? <BirimliTutar toplamlar={onayliToplam} /> : "—" },
                { anahtar: "durum", etiket: "Durum", icerik: null },
              ]}
            />
          ) : null}
        </table>
      </div>
      {!onaylar && yuk.length ? <p className="ucret-form-notu prim-onay-yetki">Onay, prim onaylama yetkisi olan yöneticide.</p> : null}
    </section>

    {eksikler.length ? (
      <section className="panel-card ucret-ek-kart" aria-label="Doğrulanamayan kayıtlar">
        <h2>Doğrulanamayan kayıtlar <small>hesaba girmedi</small></h2>
        <div className="talep-tablo crm-table-wrap">
          <table className="crm-data-table ucret-dogrulanamayan">
            <thead><tr><th>Kaynak işlem</th><th>Personel</th><th>Gerekçe</th><th>Etkilenen kural</th><th>Olay tarihi</th></tr></thead>
            <tbody>
              {eksikler.map((e) => {
                const adres = kaynakAdresi(e);
                return (
                  <tr key={e.anahtar}>
                    <td>{adres ? <Link href={adres}>{e.kaynakRef}</Link> : e.kaynakRef}</td>
                    <td data-label="Personel">{ad(e.personelId)}</td>
                    <td data-label="Gerekçe">
                      <span className="maaslar-deger">{e.gerekce}
                        {onaylar && e.gerekce === "İmza anındaki satış temsilcisi doğrulanamadı" && e.kaynakTuru === "sozlesme" && e.kaynakId ? (
                          <span className="ucret-dogrula">
                            <PanelDrawer triggerLabel="Doğrula" triggerClassName="panel-secondary" yerlesim="sag" kicker={`İMZA ANINDAKİ TEMSİLCİ · ${e.kaynakRef}`} title="Temsilciyi dayanakla doğrula"
                              description="Atama geçmişi imza anını kapsamıyor. Seçtiğiniz kişi bu sözleşmenin satışını ve primini alır; kayıt dayanağıyla saklanır ve sonradan değiştirilemez.">
                              <form action={imzaTemsilcisiDogrula} className="panel-form kayit-formu">
                                <input type="hidden" name="sozlesme" value={e.kaynakId} />
                                <p className="wide kayit-formu-not">İmza tarihi <b>{gun(e.olayTarihi)}</b> · talebin bugünkü sorumlusu <b>{ad(bugunkuSorumlu.get(e.kaynakId) ?? null)}</b> (imzadan sonra devredilmiş olabilir; seçim onunla dolmaz).</p>
                                {/* İki sütunlu form ızgarasında seçici metin alanının yüksekliğine uzuyordu (≈120 px): ikisi de tam satır. */}
                                <div className="wide"><Secim etiket="İmza anındaki temsilci" name="personel" required defaultValue="">
                                  <option value="" disabled>Kişi seçin</option>
                                  {kaynak.personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
                                </Secim></div>
                                <div className="wide"><MetinAlani etiket="Dayanak" name="dayanak" required minLength={10} maxLength={1000} rows={4}
                                  aciklama="Neye dayanarak seçtiğinizi yazın: imzalı teklifteki temsilci, müşteri yazışması (tarih), satış yöneticisi onayı…" /></div>
                                <CekmeceFormEylemi bekleyen="Doğrulanıyor…" not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>Doğrula ve kaydet</CekmeceFormEylemi>
                              </form>
                            </PanelDrawer>
                          </span>
                        ) : null}
                        {onaylar && e.gerekce === "Atama bilgisi doğrulanamadı" && e.kaynakTuru === "is" && e.kaynakId && isBilgisi.has(e.kaynakId) ? (() => {
                          const b = isBilgisi.get(e.kaynakId)!;
                          const enErken = todayInIstanbul(new Date(b.acildi));
                          const enGec = b.baslangic ? todayInIstanbul(new Date(b.baslangic)) : bugun;
                          if (b.dogrulandi) return <span className="ucret-dogrula"><small>Doğrulama kaydı var; doğrulanan atama tarihi teslimden sonra. Doğrulama değiştirilemez.</small></span>;
                          return (
                            <span className="ucret-dogrula">
                              <PanelDrawer triggerLabel="Doğrula" triggerClassName="panel-secondary" yerlesim="sag" kicker={`OPERASYON ATAMASI · ${e.kaynakRef}`} title="Atamayı dayanakla doğrula"
                                description="İş, atama geçmişinin tutulmaya başladığı tarihten önce açılmış; ilk ataması bilinmiyor. Seçtiğiniz kişi ve tarih atama priminin kişisini ve ayını belirler; kayıt dayanağıyla saklanır ve sonradan değiştirilemez.">
                                <form action={operasyonAtamasiDogrula} className="panel-form kayit-formu">
                                  <input type="hidden" name="is" value={e.kaynakId} />
                                  <p className="wide kayit-formu-not">İş açıldı <b>{gun(enErken)}</b> · atama kaydı başlangıcı <b>{gun(enGec)}</b> · işin bugünkü sorumlusu <b>{ad(b.sorumlu)}</b> (sonradan devredilmiş olabilir; seçim onunla dolmaz).</p>
                                  <div className="wide"><Secim etiket="İşe ilk atanan kişi" name="personel" required defaultValue="">
                                    <option value="" disabled>Kişi seçin</option>
                                    {kaynak.personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
                                  </Secim></div>
                                  <div className="wide"><TarihAlani etiket="Atama tarihi" name="atama_tarihi" required defaultValue="" min={enErken} max={enGec}
                                    aciklama="İşin açıldığı gün ile kayıt başlangıcı arasında. Atama primi bu tarihin ayına yazılır." /></div>
                                  <div className="wide"><MetinAlani etiket="Dayanak" name="dayanak" required minLength={10} maxLength={1000} rows={4}
                                    aciklama="Neye dayanarak seçtiğinizi yazın: atama e-postası ya da yazışması (tarih), iş emri, operasyon yöneticisi onayı…" /></div>
                                  <CekmeceFormEylemi bekleyen="Doğrulanıyor…" not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>Doğrula ve kaydet</CekmeceFormEylemi>
                                </form>
                              </PanelDrawer>
                            </span>
                          );
                        })() : null}
                      </span>
                    </td>
                    <td data-label="Etkilenen kural">{e.kurallar.join(", ")}</td>
                    <td data-label="Olay tarihi">{gun(e.olayTarihi)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    ) : null}

    {dogrulamalar.length ? (
      <section className="panel-card ucret-ek-kart" aria-label="Temsilci doğrulama kaydı">
        <h2>Temsilci doğrulama kaydı <small>son 10 · dayanakla, sonradan değiştirilemez</small></h2>
        <div className="talep-tablo crm-table-wrap">
          <table className="crm-data-table" data-tablo="temsilci-dogrulama">
            <thead><tr><th>Sözleşme</th><th>İmza anındaki temsilci</th><th>Talebin o günkü sorumlusu</th><th>Dayanak</th><th>Doğrulayan</th><th>Zaman</th></tr></thead>
            <tbody>
              {dogrulamalar.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/panel/crm/contracts/${d.contract_id}`}>{sozlesmeNo.get(d.contract_id) || "Sözleşme"}</Link></td>
                  <td data-label="İmza anındaki temsilci">{d.employee_adi}</td>
                  <td data-label="Talebin o günkü sorumlusu">{ad(d.talebin_temsilcisi_id)}</td>
                  <td data-label="Dayanak">{d.dayanak}</td>
                  <td data-label="Doğrulayan">{(d.dogrulayan && dogrulayanAdi.get(d.dogrulayan)) || "—"}</td>
                  <td data-label="Zaman">{istanbulDateTime(d.dogrulandi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    ) : null}

    {atamaDogrulamalari.length ? (
      <section className="panel-card ucret-ek-kart" aria-label="Atama doğrulama kaydı">
        <h2>Atama doğrulama kaydı <small>son 10 · dayanakla, sonradan değiştirilemez</small></h2>
        <div className="talep-tablo crm-table-wrap">
          <table className="crm-data-table" data-tablo="atama-dogrulama">
            <thead><tr><th>İş</th><th>İlk atanan</th><th>Atama tarihi</th><th>O günkü sorumlu</th><th>Dayanak</th><th>Doğrulayan</th><th>Zaman</th></tr></thead>
            <tbody>
              {atamaDogrulamalari.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/panel/operations/${d.workflow_id}`}>{isBasligi.get(d.workflow_id) || "İş"}</Link></td>
                  <td data-label="İlk atanan">{d.employee_adi}</td>
                  <td data-label="Atama tarihi">{gun(d.atama_tarihi)}</td>
                  <td data-label="O günkü sorumlu">{ad(d.isin_sorumlusu_id)}</td>
                  <td data-label="Dayanak">{d.dayanak}</td>
                  <td data-label="Doğrulayan">{(d.dogrulayan && atamaDogrulayanAdi.get(d.dogrulayan)) || "—"}</td>
                  <td data-label="Zaman">{istanbulDateTime(d.dogrulandi)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    ) : null}

    {dislananlar.length ? (
      <section className="panel-card ucret-ek-kart" aria-label="Uygulanmayan kurallar">
        <h2>Uygulanmayan kurallar <small>birlikte uygulanamaz; önceliği yüksek olan uygulandı</small></h2>
        <ul className="ucret-liste">
          {dislananlar.map((d, i) => <li key={i}>{ad(d.personelId)} · <b>{d.kuralAdi}</b> yerine <b>{d.yerine}</b></li>)}
        </ul>
      </section>
    ) : null}

    <section className="panel-card ucret-ek-kart" aria-label="Son onaylar">
      <h2>Son onaylar</h2>
      {sonOnaylar === null ? <p className="talep-bos">Onay geçmişi okunamadı.</p> : sonOnaylar.length === 0 ? <p className="talep-bos">Henüz onaylanmış prim yok.</p> : (
        <ul className="ucret-liste">
          {sonOnaylar.map((o) => <li key={o.id}>{ayEtiketi(o.donem)} · {new Date(o.onaylandi).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" })} · {o.yeni_satir} yeni, {o.duzeltme} düzeltme, {o.hakedis_sayisi} hakediş</li>)}
        </ul>
      )}
    </section>
  </main>;
}

type KendiSatir = { donem: string; islenen_donem: string; ekip: string; kural_adi: string | null; kaynak_ref: string | null; olay_tarihi: string | null; oran: number | null; sabit_tutar: number | null; tutar: number; para_birimi: string; surum: number; hakedis_durumu: string | null };

async function KendiPrimlerim({ donem, secenekler, sekmeler }: { donem: string; secenekler: string[]; sekmeler: React.ReactNode }) {
  const { supabase, membership } = await getPanelContext();
  const { data, error } = await supabase.rpc("kendi_prim_satirlarim", { p_org: membership.organization_id, p_donem: `${donem}-01` });
  if (error) throw new Error("Prim sonuçlarınız okunamadı: " + error.message);
  const satirlar = (data ?? []) as KendiSatir[];
  const toplam = birimli(paraToplamlari(satirlar.map((s) => ({ paraBirimi: s.para_birimi, tutar: Number(s.tutar), fark: 0 }))));
  return <main className="talep cari ekip talepler teklifler hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Ücret ve Hakediş</h1>
        <p className="ek-alt">Onaylanmış prim sonuçlarınız. Taslak ve hesaplama esası yöneticinizde; onaylanan prim ödeme için Hakedişler&apos;e aktarılır.</p>
      </div>
      <div className="talep-bas-eylem">
        {/* Dışa aktarma da matrahsız: aynı işlevin sonucundan. */}
        <MusavirDosyasi etiket="Primlerimi indir (CSV)" ipucu="Onaylı prim sonuçlarınız" basliklar={["Kaynak işlem", "Ekip", "Olay tarihi", "Kural", "Oran (%)", "Prim", "Para birimi", "Hakediş"]}
          satirlar={satirlar.map((s) => [s.kaynak_ref ?? "", s.ekip === "satis" ? "Satış" : "Operasyon", s.olay_tarihi ?? "", s.kural_adi ?? "", s.oran != null ? String(s.oran).replace(".", ",") : "", csvTutar(Number(s.tutar)), s.para_birimi, s.hakedis_durumu ?? ""])}
          dosyaAdi={`primlerim-${donem}.csv`} />
      </div>
    </header>
    {sekmeler}
    <section className="fn-ozet hedef-ozet" aria-label="Prim özetim">
      <OzetKarti simge="clock" ad="Seçili dönem" deger={ayEtiketi(`${donem}-01`)} alt={`${satirlar.length} prim satırı`} ton="bilgi" />
      <OzetKarti simge="check" ad="Onaylı primim" deger={satirlar.length ? <BirimliTutar toplamlar={toplam} /> : "—"} alt="Düzeltmeler dahil" />
    </section>
    <form className="ek-arac hedefler-arac ucret-suzgec" action="/panel/hr/ucret" method="get">
      <input type="hidden" name="sekme" value="prim-hesaplama" />
      <Secici name="donem" etiket="Dönem" deger={donem} otomatikGonder secenekler={secenekler.map((s) => ({ deger: s, etiket: ayEtiketi(`${s}-01`) }))} />
    </form>
    <section className="panel-card talep-bilgi hedefler-kart" aria-label="Prim sonuçlarım">
      {satirlar.length === 0 ? (
        <div className="panel-empty hedefler-bos"><b>Bu dönemde onaylanmış priminiz yok</b><p>Primler yöneticiniz dönemi onayladığında burada görünür.</p></div>
      ) : (
        <div className="talep-tablo crm-table-wrap hedefler-tablo-sarmal fn-ortak-tablo">
          <table className="crm-data-table">
            <thead><tr><th>Kaynak işlem</th><th>Olay tarihi</th><th>Kural</th><th>Oran / sabit</th><th className="crm-col-amount">Prim</th><th>Hakediş</th></tr></thead>
            <tbody>
              {satirlar.map((s, i) => (
                <tr key={i}>
                  <td data-label="Kayıt"><span className="maaslar-deger">{s.kaynak_ref ?? "—"}<small>{s.ekip === "satis" ? "Satış" : "Operasyon"}{s.surum > 0 ? " · düzeltme" : ""}</small></span></td>
                  <td data-label="Olay tarihi">{gun(s.olay_tarihi)}</td>
                  <td data-label="Kural">{s.kural_adi ?? "—"}</td>
                  <td data-label="Oran / sabit">{s.oran != null ? `%${Number(s.oran).toLocaleString("tr-TR")}` : s.sabit_tutar != null ? tl(s.sabit_tutar, s.para_birimi) : "—"}</td>
                  <td className="crm-col-amount" data-label="Prim"><b className="fn-birimli">{tl(s.tutar, s.para_birimi)}</b></td>
                  <td data-label="Hakediş">{s.hakedis_durumu === "odendi" ? <DurumEtiketi ton="success">Ödendi</DurumEtiketi> : s.hakedis_durumu ? <DurumEtiketi ton="info">Ödeme bekliyor</DurumEtiketi> : <DurumEtiketi>Mahsup bekliyor</DurumEtiketi>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  </main>;
}
