import { PanelDrawer } from "../../../components/panel-drawer";
import { GonderDugmesi } from "../../../components/gonder-dugmesi";
import { Girdi, MetinAlani, OnayKutusu, Secim, TarihSaatAlani } from "../../../components/ui";
import { VazgecDugmesi } from "../../../components/vazgec-dugmesi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { DEVIR_METIN_EN_UZUN, DEVIR_NOTU_EN_UZUN, devirAlanAdi, type DevirAlani } from "@/lib/operasyon-devri";
import { operasyonaAktar } from "../../devir-actions";
import { alanDegeriYazisi, type AlanYaniti } from "@/lib/is-akisi";
import { AkisUyarisi } from "../../../components/hizmet-alanlari";
import { SoruListesi, SoruOzeti } from "../../../components/musteri-sorulari";
import type { MusteriSorusu } from "@/lib/musteri-sorulari";
import { DocentlikOzeti, type DocentlikOzetVerisi } from "../../../components/docentlik-ozeti";
import "../../../components/kayit-formu.css";
import "./operasyona-aktar.css";

/*
  OPERASYONA AKTAR ÇEKMECESİ (08.12.2026). İmzalı sözleşmenin işi artık
  burada, satış temsilcisinin (ya da yöneticinin) işi operasyona NASIL
  teslim ettiğini söylediği formla açılıyor: operasyon sorumlusu, öncelik,
  kurumun devir formu alanları (Ayarlar → Operasyon → Devir formu) ve devir
  notu. "Onayla ve operasyona aktar" işi, devir kaydını ve sözleşme bağını
  tek işlemde yazar (devir-actions.ts → operasyona_devret); düğme işlem
  sürerken kilitli, veritabanı da yeniden denemede aynı işi döndürüyor.
*/
const ONCELIKLER = [["low", "Düşük"], ["normal", "Normal"], ["high", "Yüksek"], ["urgent", "Acil"]] as const;

/*
  HİZMET VE AKIŞ (13.12.2026, 20261213102346): talepte seçilen hizmet ve
  özel alan yanıtları devirle işe geçer; burada önceden gösterilir.
  Akış seçimi Yeni iş formuyla aynı kural (akisSec): hizmete bağlı akış
  yayımlanmamışsa iş açılmaz, uyarı ve kapalı düğme — veritabanı da reddeder.
*/
export type DevirHizmeti = { ad: string; akisYazisi: string; yanitlar: AlanYaniti[]; engel: string | null };

/*
  MÜŞTERİ SORULARI (13.12.2026, 20261213191828): satışçının imzalı
  sözleşmeden gönderdiği sorular ve müşterinin cevapları SALT OKUNUR
  (soru, cevap, cevap tarihi, bekleyen sayısı). Eksik yanıt aktarımı
  engellemez: cevaplar işe bağlı kalır, geç gelen cevap iş detayına
  yansır ve operasyon sorumlusuna bildirim gider. Devir notu ayrı alan.
*/
export function OperasyonaAktar({ sozlesmeId, no, musteri, alanlar, calisanlar, baslangicAcik, hizmet = null, sorular = [], docentlik = null, docentlikBaglanti = false }: {
  hizmet?: DevirHizmeti | null;
  docentlik?: DocentlikOzetVerisi | null;
  docentlikBaglanti?: boolean;
  sorular?: MusteriSorusu[];
  sozlesmeId: string;
  no: string;
  musteri: string;
  alanlar: DevirAlani[];
  calisanlar: { id: string; ad: string; unvan: string | null }[];
  baslangicAcik?: boolean;
}) {
  return (
    <PanelDrawer
      triggerLabel="Operasyona aktar"
      triggerClassName={dugmeSinifi({})}
      yerlesim="sag"
      kompakt
      baslangicAcik={baslangicAcik}
      kicker={`SÖZLEŞME · ${no}`}
      title="Operasyona aktar"
      description={`${musteri} · İş, onayladığınızda Operasyon'un İşler listesine düşer.`}
    >
      <form action={operasyonaAktar} className="panel-form kayit-formu devir-cekmecesi">
        <input type="hidden" name="contract_id" value={sozlesmeId} />
        <div className="devir-cekmecesi-govde">
          {hizmet ? (
            <>
              <p className="kayit-formu-bolum">Hizmet</p>
              <dl className="devir-hizmet">
                <div><dt>Hizmet</dt><dd>{hizmet.ad}</dd></div>
                <div><dt>İş akışı</dt><dd>{hizmet.akisYazisi}</dd></div>
                {hizmet.yanitlar.map((y) => <div key={y.alan_id}><dt>{y.etiket}</dt><dd>{alanDegeriYazisi(y)}</dd></div>)}
              </dl>
              {hizmet.engel ? <AkisUyarisi metin={hizmet.engel} /> : null}
            </>
          ) : null}
          {docentlik ? (
            <>
              <p className="kayit-formu-bolum">Doçentlik ön değerlendirmesi</p>
              <DocentlikOzeti veri={docentlik} baglanti={docentlikBaglanti} />
            </>
          ) : null}
          {sorular.length ? (
            <>
              <p className="kayit-formu-bolum">Müşteri soruları</p>
              <SoruOzeti sorular={sorular} />
              <SoruListesi sorular={sorular} />
              <p className="kayit-formu-not">Bekleyen yanıtlar aktarımı engellemez; geç gelen cevap işe yansır ve operasyon sorumlusuna bildirilir.</p>
            </>
          ) : null}
          <p className="kayit-formu-bolum">Teslim</p>
          <Secim etiket="Operasyon sorumlusu" name="assigned_employee_id" defaultValue="" aciklama="Boş bırakılırsa iş atanmamış açılır; yönetici sonra atar.">
            <option value="">Atanmamış</option>
            {calisanlar.map((c) => <option key={c.id} value={c.id}>{c.unvan ? `${c.ad} · ${c.unvan}` : c.ad}</option>)}
          </Secim>
          <Secim etiket="Öncelik" name="priority" defaultValue="normal" required>
            {ONCELIKLER.map(([deger, ad]) => <option key={deger} value={deger}>{ad}</option>)}
          </Secim>
          {alanlar.length ? <p className="kayit-formu-bolum">Devir soruları</p> : null}
          {alanlar.map((alan) => alan.tur === "onay" ? (
            <label key={alan.id} className="devir-onay">
              <OnayKutusu name={devirAlanAdi(alan.id)} required={alan.zorunlu} />
              <span>{alan.etiket}{alan.zorunlu ? <b className="req" aria-hidden="true">*</b> : null}</span>
            </label>
          ) : alan.tur === "tarih_saat" ? (
            <TarihSaatAlani key={alan.id} etiket={alan.etiket} name={devirAlanAdi(alan.id)} required={alan.zorunlu} />
          ) : (
            <Girdi key={alan.id} etiket={alan.etiket} name={devirAlanAdi(alan.id)} maxLength={DEVIR_METIN_EN_UZUN} required={alan.zorunlu} />
          ))}
          <MetinAlani etiket="Devir notu" name="devir_notu" rows={4} maxLength={DEVIR_NOTU_EN_UZUN} placeholder="Operasyon ekibinin bilmesi gerekenler: müşteri beklentisi, dikkat edilecekler…" />
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Aktarılıyor…" kapali={Boolean(hizmet?.engel)}>Onayla ve operasyona aktar</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}
