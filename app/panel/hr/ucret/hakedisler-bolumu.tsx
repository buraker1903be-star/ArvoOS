import Link from "next/link";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { tl } from "@/app/panel/finance/fn/ortak";
import { BirimliTutar } from "@/app/panel/finance/fn/liste/finans-tablosu";
import { DurumEtiketi, Secim, TarihAlani } from "@/app/panel/components/ui";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { csvTutar } from "@/lib/csv";
import { BELGE_ADI, hakedisNeti, kadroluMu } from "@/lib/maas";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { PanelModal } from "../../components/panel-modal";
import { PanelDrawer } from "../../components/panel-drawer";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { hakedisGeriAl, hakedisOde, hakedisSil } from "../maas-actions";
import { MusavirDosyasi } from "../maaslar/musavir-dosyasi";
import { HrIcon } from "../hr-icons";
import { BosSatir, KisiHucresi, OzetKarti, YONTEM_ADI, gunYazisi } from "./ucret-ortak";
import { YeniHakedisFormu } from "./ucret-formlari";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../maaslar/maaslar.css";
import "./ucret.css";

/*
  HAKEDİŞLER (30.10.2026). Sözleşmeli (freelance) çalışan bordroya
  girmiyor: iş başına anlaşılan tutar, kestiği belge (fatura / serbest
  meslek makbuzu), müşavirin söylediği stopaj ve ödeme. Stopajı
  ArvoOS HESAPLAMIYOR — oranı belge türüne ve kişinin durumuna göre
  değişiyor, müşavirin söylediği yazılıyor.

  Liste tek kurumun hakedişleri; yine de sayfalı okunuyor
  (tumSatirlar): özet toplamları listeden hesaplanıyor ve PostgREST'in
  satır tavanı sessizce keserdi.

  Onaylanan primler buraya kaynak "prim" olarak düşüyor: para birimi
  satırda, toplamlar birim başına AYRI (Finans'ın BirimliTutar'ı; ₺ ile
  USD'yi toplamak anlamsız bir sayı verirdi). Onaydan sonra gelen
  düzeltme hakedişin tutarını DEĞİŞTİRMEZ — ödenmiş olabilir; hakedişe
  bağlı düzeltme hareketi olarak satırın altında görünür.

  12.12.2026 (onaylı mockup): ortak süzgeç satırında durum (Ödeme
  bekleyen / Ödenen / Tümü) ve kaynak (Serbest çalışma / Prim); "Yeni
  hakediş" ortada açılan pencere yerine sağ çekmecede, Ödenecek canlı
  hesaplanıyor (ucret-formlari.tsx). Satırın Öde'si dar pencerede kaldı,
  Geri al ve Sil satır menüsünde.
*/

type Hakedis = {
  id: string; employee_id: string; aciklama: string; tarih: string; tutar: number; stopaj: number;
  belge_turu: string; belge_no: string | null; notlar: string | null; durum: string; odendi_on: string | null;
  odeme_yontemi: string | null; para_birimi: string; kaynak: string; prim_ekip: string | null; prim_donem: string | null;
};
type Duzeltme = { hakedis_id: string; tutar: number; surum: number; kaynak_ref: string | null; kural_ozeti: string | null };
type Kisi = { id: string; full_name: string; employment_type: string; employment_status: string };

const DURUMLAR = [["bekliyor", "Ödeme bekleyen"], ["odendi", "Ödenen"], ["tumu", "Tümü"]] as const;
const KAYNAKLAR = [["", "Tüm kaynaklar"], ["serbest", "Serbest çalışma"], ["prim", "Prim"]] as const;

export async function HakedislerBolumu({ durum: istenen, kaynak: istenenKaynak, sekmeler }: { durum?: string; kaynak?: string; sekmeler: React.ReactNode }) {
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  if (!izin("hr.hakedis.yonet")) notFound();
  const org = membership.organization_id;
  const durum = DURUMLAR.find(([k]) => k === istenen)?.[0] ?? "bekliyor";
  const kaynak = KAYNAKLAR.find(([k]) => k && k === istenenKaynak)?.[0] ?? "";
  const bugun = todayInIstanbul();

  const primGorur = izin("hr.prim.gor") || izin("hr.prim.onayla");
  const [{ data: kVeri, error: kHata }, hakedisler, duzeltmeler] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name,employment_type,employment_status").eq("organization_id", org).order("full_name"),
    tumSatirlar<Hakedis>("hakedişler", (bas, son) =>
      supabase.from("hr_hakedisler")
        .select("id,employee_id,aciklama,tarih,tutar,stopaj,belge_turu,belge_no,notlar,durum,odendi_on,odeme_yontemi,para_birimi,kaynak,prim_ekip,prim_donem")
        .eq("organization_id", org).neq("durum", "iptal")
        .order("tarih", { ascending: false }).order("id")
        .range(bas, son)),
    /* Onay sonrası düzeltmeler (sürüm > 0). Prim dökümünü görme yetkisi
       yoksa okunmuyor; RLS de yalnızca kişinin kendi satırını verirdi. */
    primGorur
      ? tumSatirlar<Duzeltme>("prim düzeltmeleri", (bas, son) =>
          supabase.from("hr_prim_satirlari").select("hakedis_id,tutar,surum,kaynak_ref,kural_ozeti")
            .eq("organization_id", org).gt("surum", 0).not("hakedis_id", "is", null).order("olusturuldu").order("id").range(bas, son))
      : Promise.resolve([] as Duzeltme[]),
  ]);
  const duzeltmeMap = new Map<string, Duzeltme[]>();
  for (const d of duzeltmeler) duzeltmeMap.set(d.hakedis_id, [...(duzeltmeMap.get(d.hakedis_id) ?? []), d]);
  if (kHata) throw new Error("Personel okunamadı: " + kHata.message);
  const kisiler = (kVeri ?? []) as Kisi[];
  const ad = new Map(kisiler.map((k) => [k.id, k.full_name]));
  /* Seçimde önce sözleşmeliler. Kurum serbest çalışanı personel
     kaydında "Sözleşmeli" işaretlememiş olabilir: hiç yoksa kadrolu
     olmayan herkes değil, BÜTÜN çalışanlar listelenir — kişi seçilemeyen
     bir form, hakedişi hiç girilemez kılardı. */
  const calisan = kisiler.filter((k) => k.employment_status !== "terminated" && k.employment_status !== "inactive");
  const sozlesmeli = calisan.filter((k) => !kadroluMu(k.employment_type));
  const secilebilir = sozlesmeli.length ? sozlesmeli : calisan;

  /* Kaynak süzgeci özet kartlarını ve durum sayılarını da süzer: listede bir küme, kartta başka küme gösterilmesin (AGENTS.md, Liste sayfaları). */
  const kaynakli = hakedisler.filter((h) => !kaynak || (kaynak === "prim" ? h.kaynak === "prim" : h.kaynak !== "prim"));
  const bekleyen = kaynakli.filter((h) => h.durum === "bekliyor");
  const odenen = kaynakli.filter((h) => h.durum === "odendi");
  const buAy = bugun.slice(0, 7);
  const birimli = (liste: Hakedis[], f: (h: Hakedis) => number) => {
    const t = new Map<string, number>();
    for (const h of liste) t.set(h.para_birimi || "TRY", (t.get(h.para_birimi || "TRY") ?? 0) + f(h));
    return ["TRY", "USD"].filter((b) => t.has(b)).map((b) => ({ birim: b, tutar: t.get(b)! }));
  };
  const toplam = (liste: Hakedis[]) => (liste.length ? <BirimliTutar toplamlar={birimli(liste, hakedisNeti)} /> : "—");
  const buAyOdenen = odenen.filter((h) => h.odendi_on?.slice(0, 7) === buAy);
  const stopajBuAy = buAyOdenen.reduce((t, h) => t + (h.para_birimi === "USD" ? 0 : Number(h.stopaj)), 0);
  const gosterilen = durum === "tumu" ? kaynakli : durum === "odendi" ? odenen : bekleyen;
  const adres = (d: string) => `/panel/hr/ucret?${new URLSearchParams({ sekme: "hakedisler", durum: d, ...(kaynak ? { kaynak } : {}) })}`;

  const csvSatirlari = gosterilen.map((h) => [
    ad.get(h.employee_id) ?? "", h.aciklama, h.tarih, BELGE_ADI[h.belge_turu] ?? h.belge_turu, h.belge_no ?? "",
    csvTutar(h.tutar), csvTutar(h.stopaj), csvTutar(hakedisNeti(h)), h.para_birimi || "TRY", h.kaynak === "prim" ? "Prim" : "Serbest çalışma", h.durum === "odendi" ? "Ödendi" : "Bekliyor", h.odendi_on ?? "",
  ]);

  return <main className="talep cari ekip talepler teklifler hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Ücret ve Hakediş</h1>
        {/* Eskiden "Serbest çalışanların iş başına ödemeleri ve onaylanmış primler; bordroya girmez" yazıyordu: "bordroya girmez"
            onaylı personel primlerini de kapsıyor gibi okunuyordu (12.12.2026). */}
        <p className="ek-alt">Serbest çalışan hakedişleri ve onaylı primlerin ödeme takibi</p>
      </div>
      <div className="talep-bas-eylem">
        <MusavirDosyasi
          basliklar={["Çalışan", "İş", "Tarih", "Belge", "Belge no", "Tutar", "Stopaj", "Ödenecek", "Para birimi", "Kaynak", "Durum", "Ödeme tarihi"]}
          satirlar={csvSatirlari}
          dosyaAdi={`hakedisler-${bugun}.csv`}
          etiket="CSV"
          ipucu="Listedeki hakedişler: tutar, stopaj, ödenecek ve belge"
        />
        <PanelDrawer triggerLabel="Yeni hakediş" yerlesim="sag" kicker="HAKEDİŞ" title="Yeni hakediş"
          description="Serbest çalışanın tamamladığı iş. Stopajı müşaviriniz söyler; ödenecek tutar ondan hesaplanır.">
          {secilebilir.length === 0 ? (
            <p className="ucret-form-notu">Önce <Link href="/panel/hr">personel kaydı</Link> açın; serbest çalışanı &quot;Sözleşmeli&quot; tipiyle ekleyin.</p>
          ) : <YeniHakedisFormu kisiler={secilebilir.map((k) => ({ id: k.id, ad: k.full_name }))} bugun={bugun} />}
        </PanelDrawer>
      </div>
    </header>

    {sekmeler}

    <section className="fn-ozet hedef-ozet" aria-label="Hakediş özeti">
      <OzetKarti simge="hourglass" ad="Ödeme bekleyen" deger={toplam(bekleyen)} alt={`${bekleyen.length} hakediş`} ton={bekleyen.length ? "bilgi" : undefined} />
      <OzetKarti simge="check" ad="Bu ay ödenen" deger={toplam(buAyOdenen)} alt={`${buAyOdenen.length} hakediş`} />
      {/* Müşavirin muhtasar beyannamesine giren rakam: bu ay ödenenlerin stopajı. */}
      <OzetKarti simge="doc" ad="Bu ayın stopajı" deger={stopajBuAy ? tl(stopajBuAy) : "—"} alt="Müşavire bildirilecek" />
      <OzetKarti simge="spark" ad="Prim hakedişi" deger={kaynakli.filter((h) => h.kaynak === "prim" && h.durum === "bekliyor").length} alt={`Ödeme bekleyen · ${sozlesmeli.length} sözleşmeli çalışan`} />
    </section>

    <section className="panel-card talep-bilgi hedef-kart" aria-label="Hakedişler">
      <ListeSuzgeci
        eylem="/panel/hr/ucret"
        sekmeler={DURUMLAR.map(([k, v]) => ({ etiket: v, sayi: k === "tumu" ? kaynakli.length : k === "odendi" ? odenen.length : bekleyen.length, href: adres(k), aktif: k === durum }))}
        gizli={[["sekme", "hakedisler"], ["durum", durum]]}
        ekSecimler={[{ ad: "kaynak", etiket: "Kaynak", deger: kaynak, secenekler: KAYNAKLAR.map(([k, v]) => ({ deger: k, etiket: v })) }]}
        temizle={kaynak || durum !== "bekliyor" ? "/panel/hr/ucret?sekme=hakedisler" : null}
      />
      <div className="talep-tablo">
        <table className="crm-data-table ucret-tablo hakedis-liste">
          <thead>
            <tr><th>Çalışan</th><th>Yapılan iş</th><th>Belge</th><th className="crm-col-amount">Tutar</th><th className="crm-col-amount">Stopaj</th><th className="crm-col-amount">Ödenecek</th><th>Durum</th><th className="crm-table-actions"><span className="sr-only">İşlemler</span></th></tr>
          </thead>
          <tbody>
            {gosterilen.length === 0 ? (
              <BosSatir sutun={8}>{durum === "bekliyor" ? "Ödeme bekleyen hakediş yok." : "Hakediş yok."} Serbest çalışanın tamamladığı işi &quot;Yeni hakediş&quot; ile girin; ödeyince finansa gider olarak yazılır.</BosSatir>
            ) : gosterilen.map((h) => {
              const dz = duzeltmeMap.get(h.id) ?? [];
              const kisi = ad.get(h.employee_id) ?? "—";
              return (
                <tr key={h.id} data-kaynak={h.kaynak === "prim" ? "prim" : "serbest"}>
                  <td data-label="Çalışan"><KisiHucresi id={h.employee_id} ad={kisi} alt={gunYazisi(h.tarih)} /></td>
                  <td data-label="Yapılan iş">
                    <span className="maaslar-deger">
                      <span className="ucret-is">{h.aciklama} {h.kaynak === "prim" ? <DurumEtiketi ton="info">Prim</DurumEtiketi> : null}</span>
                      {h.notlar ? <small>{h.notlar}</small> : null}
                      {dz.length ? (
                        <span className="ucret-duzeltme">
                          {dz.map((d, i) => (
                            <small key={i} className={d.tutar < 0 ? "talep-uyari" : undefined}>
                              Düzeltme {d.tutar > 0 ? "+" : ""}{tl(d.tutar, h.para_birimi)} · {d.kaynak_ref ?? d.kural_ozeti ?? "prim"}
                            </small>
                          ))}
                          <small><b>Düzeltilmiş: {tl(Number(h.tutar) + dz.reduce((t, d) => t + Number(d.tutar), 0), h.para_birimi)}</b></small>
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td data-label="Belge"><span className="maaslar-deger">{BELGE_ADI[h.belge_turu] ?? h.belge_turu}{h.belge_no ? <small>{h.belge_no}</small> : null}</span></td>
                  <td className="crm-col-amount hedef-tutar" data-label="Tutar">{tl(h.tutar, h.para_birimi)}</td>
                  <td className="crm-col-amount hedef-tutar" data-label="Stopaj">{h.stopaj ? tl(h.stopaj, h.para_birimi) : <span className="talep-bos">—</span>}</td>
                  <td className="crm-col-amount" data-label="Ödenecek"><b className="ucret-tutar">{tl(hakedisNeti(h), h.para_birimi)}</b></td>
                  <td data-label="Durum">
                    {h.durum === "odendi"
                      ? <span className="maaslar-deger"><DurumEtiketi ton="success">Ödendi</DurumEtiketi><small>{gunYazisi(h.odendi_on)} · {YONTEM_ADI[h.odeme_yontemi ?? ""] ?? ""}</small></span>
                      : <DurumEtiketi ton="warning">Ödeme bekliyor</DurumEtiketi>}
                  </td>
                  <td className="crm-table-actions">
                    <span className="ucret-satir-eylem">
                      {h.durum === "bekliyor" ? (
                        <PanelModal triggerLabel="Öde" triggerClassName="panel-primary maaslar-kucuk" kicker="Hakediş ödemesi" title={`${kisi} · ${h.aciklama}`} boy="dar" basaridaKapan>
                          {/* Tutar formda YOK: sunucu kayıttan hesaplıyor. */}
                          <form action={hakedisOde} className="panel-form kayit-formu">
                            <input type="hidden" name="id" value={h.id} />
                            <p className="wide maaslar-odeme-tutar">Ödenecek: <b>{tl(hakedisNeti(h), h.para_birimi)}</b></p>
                            <div className="wide"><TarihAlani etiket="Ödeme tarihi" name="tarih" defaultValue={bugun} required /></div>
                            <div className="wide"><Secim etiket="Yöntem" name="yontem" defaultValue="havale">
                              {Object.entries(YONTEM_ADI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </Secim></div>
                            <p className="wide maaslar-not-yazi">Finansa &quot;Serbest Çalışan Hakedişi&quot; gideri olarak yazılır.</p>
                            <CekmeceFormEylemi bekleyen="Kaydediliyor…">Ödendi olarak kaydet</CekmeceFormEylemi>
                          </form>
                        </PanelModal>
                      ) : null}
                      <details className="os-menu talep-menu">
                        <summary className="panel-secondary" aria-label={`${kisi} hakedişi için işlemler`}><HrIcon name="more" size={16} /></summary>
                        <div className="os-menu-list" role="menu">
                          {h.durum === "odendi" ? (
                            <form action={hakedisGeriAl}>
                              <input type="hidden" name="id" value={h.id} />
                              <button type="submit" className="os-menu-item os-menu-item-tehlike" role="menuitem" title="Ödeme kaydını ve finanstaki gideri kaldırır">Ödemeyi geri al</button>
                            </form>
                          ) : (
                            <form action={hakedisSil}>
                              <input type="hidden" name="id" value={h.id} />
                              <button type="submit" className="os-menu-item os-menu-item-tehlike" role="menuitem">Hakedişi sil</button>
                            </form>
                          )}
                          <Link className="os-menu-item" href={`/panel/hr/${h.employee_id}`} role="menuitem">Personeli aç</Link>
                        </div>
                      </details>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  </main>;
}
