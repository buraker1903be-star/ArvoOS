import Link from "next/link";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { finansBaglami } from "@/lib/finans/veri";
import { maliyetAnahtari, maliyetVerisi, tryToplam } from "@/lib/finans/maliyet-verisi";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { FnBaslik, FnKartHatasi, FnSekmeler, adresKur, gunYaz, oku, tl } from "../fn/ortak";
import { MaliyetCekmecesi, MaliyetDurumRozeti } from "../fn/maliyet-cekmecesi";
import { ODEMELER } from "../fn/adresler";

/*
  ÖDEMELER (08.12.2026, Finans yenilemesi). Tedarikçiye yapılacak ve
  yapılmış ödemeler: Planlanan / Vadesi geçen / Ödenen. Kaynak İş
  Maliyetleri ile aynı okuma (lib/finans/maliyet-verisi.ts); ödeme kaydı
  maliyet detayıyla AYNI çekmece ve form (fn/maliyet-cekmecesi.tsx),
  her ödeme bir maliyete bağlıdır, kısmi olabilir. Eskiden tedarikçi
  ödemesi yalnızca "ödendi" işaretiydi; kısmi ödeme ve ödeme tarihi
  tutulmuyordu.
*/
type Sorgu = { sekme?: string; maliyet?: string };
const SEKMELER = [{ kod: "planlanan", ad: "Planlanan" }, { kod: "vadesi-gecen", ad: "Vadesi geçen" }, { kod: "odendi", ad: "Ödenen" }] as const;

export default async function OdemelerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const ctx = await finansBaglami();
  if (!ctx.isPlatformOwner && !ctx.izin("finance.maliyet.yonet")) {
    return <main className="fn"><FnBaslik baslik="Ödemeler" /><div className="fn-hata" role="alert"><p><b>Bu ekran için maliyet yetkisi gerekli.</b> Kurum yöneticinizden “Maliyetleri yönet” yetkisini isteyin.</p></div></main>;
  }
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  const sekme = SEKMELER.find((s) => s.kod === q.sekme)?.kod ?? "planlanan";
  const mevcut = { sekme: sekme === "planlanan" ? undefined : sekme };
  const veri = await oku("ödeme verisi", () => maliyetVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const planlanan = v ? v.satirlar.filter((s) => s.kalan > 0 && s.durum !== "vadesi_gecen").sort((a, b) => (a.vade ?? "9").localeCompare(b.vade ?? "9")) : [];
  const geciken = v ? v.satirlar.filter((s) => s.durum === "vadesi_gecen").sort((a, b) => (a.vade ?? "9").localeCompare(b.vade ?? "9")) : [];
  const odenen = v ? v.odemeler : [];
  const acik = sekme === "planlanan" ? planlanan : geciken;
  const secili = v && q.maliyet ? v.satirlar.find((s) => s.kaynak === maliyetAnahtari(q.maliyet!)) ?? null : null;

  return (
    <main className="fn" aria-labelledby="fn-od-baslik">
      <FnBaslik baslik="Ödemeler" aciklama="Tedarikçi ödemeleri: planlanan, vadesi geçen ve ödenen" />
      <h2 id="fn-od-baslik" className="fn-gizli">Ödeme listesi</h2>
      <FnSekmeler etiket="Ödeme durumu" sekmeler={SEKMELER.map((s) => ({
        ad: s.ad, href: adresKur(ODEMELER, {}, { sekme: s.kod === "planlanan" ? null : s.kod }), secili: s.kod === sekme,
        sayi: v ? (s.kod === "planlanan" ? planlanan.length : s.kod === "vadesi-gecen" ? geciken.length : odenen.length) : null,
      }))} />
      <section className="fn-kart fn-kart--genis" aria-label="Liste">
        {!v ? <FnKartHatasi ad="Ödemeler" /> : sekme === "odendi" ? (
          odenen.length === 0 ? <p className="fn-bos">Henüz tedarikçi ödemesi yok.</p> : (
            <div className="fn-tablo-kap">
              <SatirTiklama />
              <table className="fn-tablo">
                <thead><tr><th>Ödeme tarihi</th><th>Maliyet</th><th>Tedarikçi</th><th>Yöntem</th><th className="fn-sag">Tutar</th></tr></thead>
                <tbody>
                  {odenen.map((o) => (
                    <tr key={o.id}>
                      <td data-etiket="Ödeme tarihi">{gunYaz(o.odeme_tarihi)}</td>
                      <td data-etiket="Maliyet">{o.maliyet ? <Link className="fn-satir-baglanti crm-row-link" href={adresKur(ODEMELER, mevcut, { maliyet: o.maliyet.kaynak })} scroll={false}>{o.maliyet.aciklama}</Link> : "—"}<br /><span className="fn-not">{o.maliyet?.sozlesme?.contract_no ?? (o.maliyet?.kapsam === "genel" ? "Genel gider" : "")}</span></td>
                      <td data-etiket="Tedarikçi">{o.maliyet?.tedarikci ?? "—"}</td>
                      <td data-etiket="Yöntem">{odemeYontemiAdi(o.odeme_yontemi)}</td>
                      <td data-etiket="Tutar" className="fn-sag">{tl(o.tutar)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={4}>Toplam (TRY)</td><td className="fn-sag">{tl(odenen.reduce((t, o) => t + Number(o.tutar), 0))}</td></tr></tfoot>
              </table>
            </div>
          )
        ) : acik.length === 0 ? <p className="fn-bos">{sekme === "planlanan" ? "Planlanan ödeme yok." : "Vadesi geçen ödeme yok."}</p> : (
          <div className="fn-tablo-kap">
              <SatirTiklama />
            <table className="fn-tablo">
              <thead><tr><th>Vade</th><th>Maliyet</th><th>Tedarikçi</th><th className="fn-sag">Toplam</th><th className="fn-sag">Ödenen</th><th className="fn-sag">Kalan</th><th>Durum</th></tr></thead>
              <tbody>
                {acik.map((s) => (
                  <tr key={s.kaynak} data-secili={secili?.kaynak === s.kaynak ? "" : undefined}>
                    <td data-etiket="Vade">{gunYaz(s.vade)}</td>
                    <td data-etiket="Maliyet"><Link className="fn-satir-baglanti crm-row-link" href={adresKur(ODEMELER, mevcut, { maliyet: s.kaynak })} scroll={false}>{s.aciklama}</Link><br /><span className="fn-not">{s.sozlesme?.contract_no ?? "Genel gider"}</span></td>
                    <td data-etiket="Tedarikçi">{s.tedarikci ?? "—"}</td>
                    <td data-etiket="Toplam" className="fn-sag">{tl(s.toplam, s.paraBirimi)}</td>
                    <td data-etiket="Ödenen" className="fn-sag">{tl(s.odenen, s.paraBirimi)}</td>
                    <td data-etiket="Kalan" className="fn-sag"><b>{tl(s.kalan, s.paraBirimi)}</b></td>
                    <td data-etiket="Durum"><MaliyetDurumRozeti durum={s.durum} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5}>Kalan toplam (TRY)</td><td className="fn-sag">{tl(tryToplam(acik, (x) => x.kalan))}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </section>
      {v && q.maliyet ? <MaliyetCekmecesi satir={secili} olay="fn-odeme-ac" degiskenler={["maliyet"]} bugun={v.bugun} cariYonetir={cariYonetir} /> : null}
    </main>
  );
}
