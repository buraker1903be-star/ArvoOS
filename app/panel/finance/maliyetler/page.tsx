import Link from "next/link";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { PanelDrawer } from "../../components/panel-drawer";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { Girdi, Secim, DugmeBaglanti } from "../../components/ui";
import { finansBaglami } from "@/lib/finans/veri";
import { maliyetAnahtari, maliyetVerisi, tryToplam, type MaliyetVerisi } from "@/lib/finans/maliyet-verisi";
import { FnBaslik, FnKartHatasi, FnSekmeler, IstekAnahtari, adresKur, gunYaz, oku, tl } from "../fn/ortak";
import { CekmeceAdresi } from "../fn/istemci";
import { MaliyetCekmecesi, MaliyetDurumRozeti } from "../fn/maliyet-cekmecesi";
import { maliyetEkle } from "../fn/actions";
import { MALIYETLER } from "../fn/adresler";

/*
  İŞ MALİYETLERİ (08.12.2026, Finans yenilemesi). Eskiden Müşteriler
  sayfasının ?gorunum=maliyet hâliydi ve yalnızca işe bağlı kalemleri
  gösteriyordu; genel giderin girileceği yer yoktu. Şimdi iki kapsam ayrı:
  İşe bağlı (sözleşme kalemi) ve Genel gider (işe yüklenmez). Detayda
  ödeme ve müşteriye yansıtma. Yetki: finance.maliyet.yonet (menüdeki
  maliyetGorur ile aynı anahtar); yetkisiz kullanıcı tutar görmez.
*/
type Sorgu = { kapsam?: string; ara?: string; maliyet?: string; yeni?: string };

export default async function MaliyetlerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const ctx = await finansBaglami();
  if (!ctx.isPlatformOwner && !ctx.izin("finance.maliyet.yonet")) {
    return <main className="fn"><FnBaslik baslik="İş Maliyetleri" /><div className="fn-hata" role="alert"><p><b>Bu ekran için maliyet yetkisi gerekli.</b> Kurum yöneticinizden “Maliyetleri yönet” yetkisini isteyin.</p></div></main>;
  }
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  const kapsam = q.kapsam === "is" || q.kapsam === "genel" ? q.kapsam : "";
  const ara = (q.ara ?? "").trim().slice(0, 80);
  const mevcut = { kapsam: kapsam || undefined, ara: ara || undefined };
  const veri = await oku("maliyet verisi", () => maliyetVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const araN = ara.toLocaleLowerCase("tr-TR");
  const aramaUyar = (s: MaliyetVerisi["satirlar"][number]) => !araN || [s.aciklama, s.tedarikci ?? "", s.sozlesme?.contract_no ?? "", s.musteriAdi ?? "", s.kategori].some((x) => x.toLocaleLowerCase("tr-TR").includes(araN));
  const tumu = v ? v.satirlar.filter(aramaUyar) : [];
  const liste = tumu.filter((s) => !kapsam || s.kapsam === kapsam);
  const secili = v && q.maliyet ? v.satirlar.find((s) => s.kaynak === maliyetAnahtari(q.maliyet!)) ?? null : null;

  return (
    <main className="fn" aria-labelledby="fn-ma-baslik">
      <FnBaslik baslik="İş Maliyetleri" aciklama="İşe bağlı maliyetler ve genel giderler; ödenen, kalan ve müşteriye yansıtılan">
        <DugmeBaglanti href={adresKur(MALIYETLER, mevcut, { yeni: "maliyet" })} tur="birincil">Maliyet ekle</DugmeBaglanti>
      </FnBaslik>
      <h2 id="fn-ma-baslik" className="fn-gizli">Maliyet listesi</h2>
      <FnSekmeler etiket="Maliyet kapsamı" sekmeler={[
        { ad: "Tümü", href: adresKur(MALIYETLER, mevcut, { kapsam: null }), secili: !kapsam, sayi: v ? tumu.length : null },
        { ad: "İşe bağlı", href: adresKur(MALIYETLER, mevcut, { kapsam: "is" }), secili: kapsam === "is", sayi: v ? tumu.filter((s) => s.kapsam === "is").length : null },
        { ad: "Genel gider", href: adresKur(MALIYETLER, mevcut, { kapsam: "genel" }), secili: kapsam === "genel", sayi: v ? tumu.filter((s) => s.kapsam === "genel").length : null },
      ]} />
      <form className="fn-suzgec" action={MALIYETLER} method="get" role="search" aria-label="Maliyet ara">
        {kapsam ? <input type="hidden" name="kapsam" value={kapsam} /> : null}
        <Girdi etiket="Ara" name="ara" type="search" defaultValue={ara} placeholder="Açıklama, tedarikçi, sözleşme, müşteri" />
        <button type="submit" className="os5-dugme os5-dugme--ikincil">Ara</button>
      </form>
      <section className="fn-kart fn-kart--genis" aria-label="Liste">
        {!v ? <FnKartHatasi ad="Maliyetler" /> : liste.length === 0 ? <p className="fn-bos">{ara ? "Aramaya uyan maliyet yok." : "Bu kapsamda maliyet yok."}</p> : (
          <div className="fn-tablo-kap">
              <SatirTiklama />
            <table className="fn-tablo">
              <thead><tr><th>Tarih</th><th>Açıklama</th><th>Bağlı iş</th><th>Tedarikçi</th><th className="fn-sag">Toplam</th><th className="fn-sag">Ödenen</th><th className="fn-sag">Kalan</th><th className="fn-sag">Yansıtılan</th><th>Durum</th></tr></thead>
              <tbody>
                {liste.map((s) => (
                  <tr key={s.kaynak} data-secili={secili?.kaynak === s.kaynak ? "" : undefined}>
                    <td data-etiket="Tarih">{gunYaz(s.vade)}</td>
                    <td data-etiket="Açıklama"><Link className="fn-satir-baglanti crm-row-link" href={adresKur(MALIYETLER, mevcut, { maliyet: s.kaynak })} scroll={false}>{s.aciklama}</Link><br /><span className="fn-not">{s.kategori}</span></td>
                    <td data-etiket="Bağlı iş">{s.sozlesme ? <>{s.sozlesme.contract_no}<br /><span className="fn-not">{s.musteriAdi ?? ""}</span></> : <span className="fn-not">Genel gider</span>}</td>
                    <td data-etiket="Tedarikçi">{s.tedarikci ?? "—"}</td>
                    <td data-etiket="Toplam" className="fn-sag">{tl(s.toplam, s.paraBirimi)}</td>
                    <td data-etiket="Ödenen" className="fn-sag">{tl(s.odenen, s.paraBirimi)}</td>
                    <td data-etiket="Kalan" className="fn-sag"><b>{tl(s.kalan, s.paraBirimi)}</b></td>
                    <td data-etiket="Yansıtılan" className="fn-sag">{s.kapsam === "is" ? tl(s.yansitilan) : "—"}</td>
                    <td data-etiket="Durum"><MaliyetDurumRozeti durum={s.durum} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4}>Toplam (TRY)</td><td className="fn-sag" data-etiket="Toplam">{tl(tryToplam(liste, (x) => x.toplam))}</td><td className="fn-sag" data-etiket="Ödenen">{tl(tryToplam(liste, (x) => x.odenen))}</td><td className="fn-sag" data-etiket="Kalan">{tl(tryToplam(liste, (x) => x.kalan))}</td><td className="fn-sag" data-etiket="Yansıtılan">{tl(tryToplam(liste, (x) => x.yansitilan))}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </section>
      {v && q.maliyet ? <MaliyetCekmecesi satir={secili} olay="fn-maliyet-ac" degiskenler={["maliyet"]} bugun={v.bugun} cariYonetir={cariYonetir} /> : null}
      {v && q.yeni === "maliyet" ? <YeniMaliyet v={v} kapsam={kapsam === "genel" ? "genel" : "is"} /> : null}
    </main>
  );
}

function YeniMaliyet({ v, kapsam }: { v: MaliyetVerisi; kapsam: "is" | "genel" }) {
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi="fn-maliyet-yeni" baslangicAcik kompakt title="Maliyet ekle">
      <CekmeceAdresi olay="fn-maliyet-yeni" degiskenler={["yeni"]} />
      <div className="fn-cekmece">
        <form action={maliyetEkle} className="panel-form kayit-formu">
          <IstekAnahtari />
          <Secim etiket="Kapsam" name="kapsam" required defaultValue={kapsam} aciklama="Genel gider (kira, iletişim, kırtasiye) hiçbir işe yüklenmez.">
            <option value="is">İşe bağlı maliyet</option><option value="genel">Genel gider</option>
          </Secim>
          <Secim etiket="Bağlı iş (işe bağlı maliyet için)" name="contract_id" defaultValue="">
            <option value="">Seçin</option>
            {v.isler.map((s) => <option key={s.id} value={s.id}>{s.contract_no} · {s.musteriAdi ?? s.title}</option>)}
          </Secim>
          <Girdi etiket="Açıklama" name="aciklama" required minLength={2} maxLength={300} />
          <Girdi etiket="Kategori" name="kategori" maxLength={80} placeholder="Dış hizmet, Baskı, Kira…" />
          <Secim etiket="Tedarikçi" name="tedarikci_id" defaultValue="">
            <option value="">Kayıtlı tedarikçi yok / aşağıya yazın</option>
            {v.tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Secim>
          <Girdi etiket="Tedarikçi adı (kayıtlı değilse)" name="tedarikci_adi" maxLength={180} />
          <Girdi etiket="Tutar (₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
          <Girdi etiket="Tarih / vade" name="tarih" type="date" required defaultValue={v.bugun} />
          <div className="panel-form-actions kayit-formu-eylem"><GonderDugmesi>Maliyeti kaydet</GonderDugmesi></div>
        </form>
      </div>
    </PanelDrawer>
  );
}
