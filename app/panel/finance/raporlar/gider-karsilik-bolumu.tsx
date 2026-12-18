import Form from "next/form";
import { Secici } from "../../components/ui";
import "../../components/ui/os5-bilesenler.css";
import { paraYaz } from "@/lib/para";
import { kurNotu, type KarsilikToplami } from "@/lib/finans/kur-karsilik";
import { giderKarsilikRaporu } from "@/lib/finans/gider-karsilik-raporu";
import { TumunuGor, ozetDisi } from "./dokum-ozeti";
import type { RaporGirdisi } from "./rapor-girdisi";
import "./kokpit.css";

/*
  GİDERLER · TCMB KARŞILIĞI (17.12.2026, Finansal Performans).

  Seçili dönemdeki giderler (gider günü = Giderler listesindeki Tarih)
  orijinal tutar ve para birimiyle; yanında giderin KENDİ gününün TCMB
  döviz alış kuruyla TL ve USD karşılığı. Önce her gider çevrilir, sonra
  toplanır. Kategori toplamları iki para biriminde. Excel'in "Gider
  karşılıkları" ve "Gider kategorileri TL-USD" sekmeleri aynı modelden.

  Kategori süzgeci adreste (gider_kategori); dönem ve görünüm gizli
  alanlarla korunur.
*/

const tl = (kurus: number) => paraYaz({ altBirim: kurus, paraBirimi: "TRY" });
const usd = (sent: number) => paraYaz({ altBirim: sent, paraBirimi: "USD" });
const orijinal = (tutar: number, birim: string) =>
  birim === "TRY" || birim === "USD" ? paraYaz({ altBirim: tutar, paraBirimi: birim }) : `${(tutar / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${birim}`;
const gun = (g: string) => g.split("-").reverse().join(".");
const KORUNAN = ["rapor", "aralik", "baslangic", "bitis", "gorunum"] as const;

function EksikNotu({ t }: { t: KarsilikToplami }) {
  const parcalar = [
    t.tlEksik ? `${t.tlEksik} kayıt TL'ye çevrilemedi` : null,
    t.usdEksik ? `${t.usdEksik} kayıt USD'ye çevrilemedi` : null,
    t.tahmini ? `${t.tahmini} tahmini karşılık dahil` : null,
  ].filter(Boolean);
  return parcalar.length ? <small className="rpg-not" data-kur-eksik={t.tlEksik || t.usdEksik ? "" : undefined}>{parcalar.join(" · ")}</small> : null;
}

export async function GiderKarsilikBolumu({ girdi }: { girdi: RaporGirdisi }) {
  const params = girdi.params ?? {};
  const m = await giderKarsilikRaporu(girdi, params.gider_kategori);
  const dokum = (ozet: boolean) => (
    <div className="rpk-tablo-kap">
      <table className="rpk-tablo rpg-dokum">
        <thead><tr>
          <th scope="col">Gider</th><th scope="col">Kategori</th><th scope="col">Tarih</th>
          <th scope="col" className="rpk-sag">Orijinal Tutar</th><th scope="col" className="rpk-sag">TL Karşılığı</th>
          <th scope="col" className="rpk-sag">USD Karşılığı</th><th scope="col">Kur tarihi</th>
        </tr></thead>
        <tbody>
          {m.satirlar.map((s, i) => <tr key={s.kaynak} className={ozet ? ozetDisi(i) : undefined} data-kaynak={s.kaynak} data-kur-durumu={s.karsilik.durum}>
            <th scope="row">{s.aciklama}</th>
            <td>{s.kategori}</td>
            <td>{gun(s.gun)}</td>
            <td className="rpk-sag">{orijinal(s.tutar, s.birim)}</td>
            <td className="rpk-sag">{s.karsilik.tl === null ? <span className="rpg-yok">Kur bulunamadı</span> : tl(s.karsilik.tl)}</td>
            <td className="rpk-sag">{s.karsilik.usd === null ? <span className="rpg-yok">Kur bulunamadı</span> : usd(s.karsilik.usd)}</td>
            <td>{s.karsilik.kurGunu ? gun(s.karsilik.kurGunu) : "—"}{s.karsilik.durum !== "gunluk" ? <small className="rpg-not">{s.karsilik.durum === "yok" ? "Kur bulunamadı" : s.karsilik.durum === "tahmini" ? "Tahmini karşılık" : kurNotu(s.karsilik).replace(/^Kur [\d.]+ · /, "")}</small> : null}</td>
          </tr>)}
        </tbody>
        <tfoot><tr>
          <th scope="row" colSpan={4}>Toplam · {m.toplam.adet} gider</th>
          <td className="rpk-sag"><b>{tl(m.toplam.tl)}</b></td>
          <td className="rpk-sag"><b>{usd(m.toplam.usd)}</b></td>
          <td><EksikNotu t={m.toplam} /></td>
        </tr></tfoot>
      </table>
    </div>
  );
  return (
    <section className="rpk-doviz rpg" aria-labelledby="rpg-baslik" data-bolum="gider-karsilik">
      <header className="rpk-bolum-bas">
        <h2 id="rpg-baslik">Giderler · TCMB karşılığı</h2>
        <span>Seçili dönem · her gider kendi gününün TCMB döviz alış kuruyla · sonra toplanır</span>
      </header>
      <Form action="/panel/finance/raporlar" className="rpg-suzgec" role="search">
        {KORUNAN.map((ad) => (params[ad] ? <input key={ad} type="hidden" name={ad} value={params[ad]} /> : null))}
        <Secici name="gider_kategori" etiket="Kategori" deger={m.kategori} otomatikGonder
          secenekler={[{ deger: "", etiket: "Tüm kategoriler" }, ...m.secenekler.map((k) => ({ deger: k, etiket: k }))]} />
      </Form>
      {m.kurHatasi ? <p className="rpg-not" role="status">TCMB kuruna ulaşılamayan günler var: o giderler “Kur bulunamadı” olarak gösterilir ve karşılık toplamına girmez.</p> : null}
      {m.satirlar.length ? <>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpg-kategori">
            <thead><tr><th scope="col">Kategori</th><th scope="col" className="rpk-sag">Kayıt</th><th scope="col" className="rpk-sag">Orijinal tutarlar</th><th scope="col" className="rpk-sag">TL Karşılığı</th><th scope="col" className="rpk-sag">USD Karşılığı</th></tr></thead>
            <tbody>
              {m.kategoriler.map((k) => <tr key={k.kategori} data-kategori={k.kategori}>
                <th scope="row">{k.kategori}<EksikNotu t={k} /></th>
                <td className="rpk-sag">{k.adet}</td>
                <td className="rpk-sag">{k.orijinal.map((o) => orijinal(o.tutar, o.birim)).join(" + ")}</td>
                <td className="rpk-sag">{tl(k.tl)}</td>
                <td className="rpk-sag">{usd(k.usd)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        {dokum(true)}
        <TumunuGor girdi={girdi} anahtar="finans_gider_karsilik" adet={m.satirlar.length} baslik="Giderler · TCMB karşılığı" birim="gider" tam={() => dokum(false)} />
        {m.kurGunleri.length ? <p className="rpg-not">Kullanılan kur tarihleri: {m.kurGunleri.map((k) => `${gun(k.gun)} (${k.adet})`).join(" · ")}</p> : null}
      </> : <p className="rpt-empty-note">{m.kategori ? "Bu kategoride dönemde gider yok." : "Dönemde gider kaydı yok."}</p>}
    </section>
  );
}
