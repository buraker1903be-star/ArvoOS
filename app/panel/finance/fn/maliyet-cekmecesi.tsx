import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { DurumEtiketi, Girdi, Secim, MetinAlani, TarihAlani } from "../../components/ui";
import { FormEylemi } from "./form-eylemi";
import { durumEtiketTonu } from "./liste/finans-tablosu";
import { MALIYET_DURUM_ADI, type MaliyetDurumu, type MaliyetSatiri } from "@/lib/finans/maliyet-verisi";
import { ODEME_YONTEMLERI, ODEME_YONTEMI_ADI, odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { IstekAnahtari, gunYaz, tl, type Ton } from "./ortak";
import { CekmeceAdresi } from "./istemci";
import { maliyetiYansit, maliyetOdemesiKaydet } from "./actions";
import { tahsilatAdresi } from "./adresler";

/*
  MALİYET DETAYI (08.12.2026). İş Maliyetleri ve Ödemeler AYNI çekmeceyi
  ve aynı ödeme formunu kullanır: talimat "ödeme maliyet detayıyla aynı
  akışı kullanır" diyor; iki ayrı form iki ayrı kural demek olurdu.
  Bağlı iş, tedarikçi, toplam, ödenen, kalan ve müşteriye yansıtılan
  tutar burada. Yansıtma ayrı bir alacak hareketi yazar (kaynağına bağlı);
  genel gider işe yüklenmediği için yansıtılamaz.
*/
export const maliyetTonu = (d: MaliyetDurumu): Ton => (d === "vadesi_gecen" ? "tehlike" : d === "kismi" ? "uyari" : d === "odendi" ? "basari" : "bilgi");
export function MaliyetDurumRozeti({ durum }: { durum: MaliyetDurumu }) {
  return <DurumEtiketi ton={durumEtiketTonu(maliyetTonu(durum))}>{MALIYET_DURUM_ADI[durum]}</DurumEtiketi>;
}

export function MaliyetCekmecesi({ satir, olay, degiskenler, bugun, cariYonetir }: { satir: MaliyetSatiri | null; olay: string; degiskenler: string[]; bugun: string; cariYonetir: boolean }) {
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={olay} baslangicAcik kompakt basaridaAcikKal title={satir ? satir.aciklama : "Maliyet"}>
      <CekmeceAdresi olay={olay} degiskenler={degiskenler} />
      {!satir ? <p className="fn-bos">Maliyet kaydı bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece">
          <section className="fn-bolum" aria-label="Maliyet">
            <dl className="fn-bilgi">
              <dt>Kapsam</dt><dd>{satir.kapsam === "is" ? "İşe bağlı" : "Genel gider (işe yüklenmez)"}</dd>
              {satir.sozlesme ? <>
                <dt>Bağlı iş</dt>
                <dd>
                  {satir.sozlesme.workflow_id ? <Link className="fn-kaynak" href={`/panel/operations/${satir.sozlesme.workflow_id}`}>{satir.sozlesme.contract_no} · {satir.sozlesme.title}</Link>
                    : <Link className="fn-kaynak" href={`/panel/crm/contracts/${satir.sozlesme.id}`}>{satir.sozlesme.contract_no} · {satir.sozlesme.title}</Link>}
                  {satir.musteriAdi ? <><br /><span className="fn-not">{satir.musteriAdi}</span></> : null}
                </dd>
              </> : null}
              <dt>Kategori</dt><dd>{satir.kategori}</dd>
              <dt>Tedarikçi</dt><dd>{satir.tedarikci ?? "—"}</dd>
              <dt>{satir.kapsam === "is" ? "Maliyet tarihi" : "Vade"}</dt><dd>{gunYaz(satir.vade)}</dd>
              <dt>Durum</dt><dd><MaliyetDurumRozeti durum={satir.durum} /></dd>
            </dl>
            <div className="fn-ekstre-ozet">
              <div><span>Toplam</span><strong>{tl(satir.toplam, satir.paraBirimi)}</strong></div>
              <div><span>Ödenen</span><strong>{tl(satir.odenen, satir.paraBirimi)}</strong></div>
              <div><span>Kalan</span><strong>{tl(satir.kalan, satir.paraBirimi)}</strong></div>
              <div><span>Müşteriye yansıtılan</span><strong>{satir.kapsam === "is" ? tl(satir.yansitilan) : "—"}</strong></div>
            </div>
            {satir.yansitmaHareketiId && satir.sozlesme ? <p className="fn-not">Yansıtılan tutar müşterinin alacağına ayrı kalem olarak eklendi: <Link className="fn-kaynak" href={tahsilatAdresi({ sekme: "acik", alacak: satir.sozlesme.id })}>alacak detayı</Link>.</p> : null}
          </section>
          <section className="fn-bolum" aria-labelledby="fn-mc-od">
            <h3 id="fn-mc-od">Ödemeler</h3>
            {satir.odemeler.length === 0 ? <p className="fn-bos">{satir.odenen > 0 ? "Eski kayıt: ödendi olarak işaretli, ödeme satırı yok." : "Henüz ödeme yok."}</p> : (
              <table className="fn-mini"><tbody>
                {satir.odemeler.map((o) => (
                  <tr key={o.id}><td>{gunYaz(o.odeme_tarihi)}</td><td>{odemeYontemiAdi(o.odeme_yontemi)}{o.aciklama ? <><br /><span className="fn-not">{o.aciklama}</span></> : null}</td><td className="fn-sag">{tl(o.tutar, satir.paraBirimi)}</td></tr>
                ))}
              </tbody></table>
            )}
          </section>
          <section className="fn-bolum" aria-labelledby="fn-mc-kaydet">
            <h3 id="fn-mc-kaydet">Ödeme kaydet</h3>
            {satir.kalan <= 0 ? <p className="fn-bos">Kalan ödeme yok.</p> : <OdemeFormu satir={satir} bugun={bugun} />}
          </section>
          {satir.kapsam === "is" && satir.sozlesme && cariYonetir ? (
            <section className="fn-bolum" aria-labelledby="fn-mc-yans">
              <h3 id="fn-mc-yans">Müşteriye yansıt</h3>
              {satir.yansitmaHareketiId ? <p className="fn-not">Bu maliyet müşteriye yansıtıldı ({tl(satir.yansitilan)}).</p>
                : !satir.sozlesme.party_id || !["signed", "completed"].includes(satir.sozlesme.status) ? <p className="fn-not">Yansıtma için imzalı ve cari kaydı olan sözleşme gerekir.</p> : (
                  <form action={maliyetiYansit} className="panel-form kayit-formu">
                    <IstekAnahtari />
                    <input type="hidden" name="kalem_id" value={satir.id} />
                    <Girdi etiket="Yansıtılacak tutar (TRY, ₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
                    <TarihAlani etiket="Müşteri için vade" name="vade" required defaultValue={bugun} />
                    <p className="fn-not">Müşterinin cari hesabına aynı sözleşmeye bağlı ayrı bir alacak kalemi yazılır; imzalı plan değişmez.</p>
                    <FormEylemi vazgec={false}>Müşteriye yansıt</FormEylemi>
                  </form>
                )}
            </section>
          ) : null}
        </div>
      )}
    </PanelDrawer>
  );
}

/** Tedarikçi ödemesi: kısmi olabilir; kalanı aşan tutarı veritabanı da reddeder (tetikleyici, satır kilidiyle). */
export function OdemeFormu({ satir, bugun }: { satir: MaliyetSatiri; bugun: string }) {
  return (
    <form action={maliyetOdemesiKaydet} className="panel-form kayit-formu">
      <IstekAnahtari />
      <input type="hidden" name="kaynak" value={satir.kaynak} />
      {/* Tutar maliyetin kendi biriminde (09.12.2026): eskiden USD genel giderde de "Tutar (₺)" ve "Kalan ₺…" yazıyordu. */}
      <Girdi etiket={`Tutar (${satir.paraBirimi === "TRY" ? "TRY, ₺" : satir.paraBirimi})`} name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" aciklama={`Kalan ${tl(satir.kalan, satir.paraBirimi)}; kısmi ödeme girilebilir.`} />
      <TarihAlani etiket="Ödeme tarihi" name="tarih" required defaultValue={bugun} />
      <Secim etiket="Ödeme yöntemi" name="odeme_yontemi" required defaultValue="havale_eft">
        {ODEME_YONTEMLERI.map((y) => <option key={y} value={y}>{ODEME_YONTEMI_ADI[y]}</option>)}
      </Secim>
      <MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} />
      <FormEylemi vazgec={false}>Ödemeyi kaydet</FormEylemi>
    </form>
  );
}
