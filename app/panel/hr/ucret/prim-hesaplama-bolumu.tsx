import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { ayEtiketi, aySecenekleri } from "@/lib/personel-hedefi";
import { onayYuku, paraToplamlari, primHesapla, TUR_ADI, type PrimSatiri, type PrimTur } from "@/lib/prim-motoru";
import { primTumunuGorur } from "@/lib/ik-sekmeleri";
import { tl } from "@/app/panel/finance/fn/ortak";
import { BirimliTutar } from "@/app/panel/finance/fn/liste/finans-tablosu";
import { DurumEtiketi, Secici, Secim } from "@/app/panel/components/ui";
import { SekmeBaglantilari } from "@/app/panel/components/ui/sekme-baglantilari";
import { primKaynaklari } from "./prim-kaynaklari";
import { dokumSuz, yukParmakIzi, type DokumSuzgeci } from "./prim-suzgec";
import { imzaTemsilcisiDogrula, primOnayla } from "./prim-actions";
import { PrimOnayDugmesi } from "./prim-onay-dugmesi";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { MusavirDosyasi } from "../maaslar/musavir-dosyasi";
import { csvTutar } from "@/lib/csv";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../hedefler/hedefler.css";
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
  const bekleyen = satirlar.filter((s) => s.durum !== "onayli");
  const kisiSecenek = [{ deger: "", etiket: "Tüm personel" }, ...kaynak.personel.map((p) => ({ deger: p.id, etiket: p.ad }))];

  /* liste-sayfa YOK: bu ekran dökümün altında onay, doğrulanamayanlar ve son onaylar kartlarını da taşıyor. Sabit yükseklikli
     liste düzeninde (kaydırmayı kart yapar) döküm kartı 45 px'e eziliyor, onay düğmesinin üstüne alttaki kartlar biniyordu
     (İK kabulü, 10.12.2026). Sayfa akışta uzuyor. */
  return <main className="talep cari ekip talepler teklifler hedefler-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">İNSAN KAYNAKLARI</small>
        <h1>Ücret ve Hakediş</h1>
        <p className="ek-alt">{ayEtiketi(`${donem}-01`)} prim taslağı: kaynak kayıtlardan prim kurallarıyla hesaplanır. Onaylanan primler Hakedişler&apos;e aktarılır; ödeme orada ayrıca kaydedilir.</p>
      </div>
      <div className="talep-bas-eylem">
        <MusavirDosyasi etiket="Dökümü indir (CSV)" ipucu="Süzgece uyan prim satırları: kaynak işlem, kural, esas, oran ve tutar"
          basliklar={["Personel", "Ekip", "Dönem", "Kaynak işlem", "Olay tarihi", "Kural", "Hesaplama esası", "Oran (%)", "Sabit tutar", "Prim", "Onaylı", "Fark", "Para birimi", "Durum"]}
          satirlar={satirlar.map((s) => [ad(s.personelId), s.ekip === "satis" ? "Satış" : "Operasyon", s.donem.slice(0, 7), s.kaynakRef, s.olayTarihi ?? "", String(s.kuralOzeti.ad ?? ""),
            csvTutar(s.matrah || null), s.oran != null ? String(s.oran).replace(".", ",") : "", csvTutar(s.sabitTutar), csvTutar(s.tutar), csvTutar(s.onayli), csvTutar(s.fark || null), s.paraBirimi, DURUM[s.durum].ad])}
          dosyaAdi={`prim-${donem}.csv`} />
      </div>
    </header>

    {sekmeler}

    <nav className="kayit-serit talep-serit" aria-label="Prim özeti">
      <dl>
        <div><dt>Dönem primi</dt><dd><BirimliTutar toplamlar={birimli(paraToplamlari(satirlar.filter((s) => s.donem.slice(0, 7) === donem)))} /></dd><small>{satirlar.filter((s) => s.donem.slice(0, 7) === donem).length} satır</small></div>
        <div><dt>Onay bekleyen</dt><dd className={bekleyen.length ? "talep-uyari" : "talep-bos"}>{bekleyen.length ? <BirimliTutar toplamlar={birimli(paraToplamlari(bekleyen, "fark"))} /> : "—"}</dd><small>{bekleyen.filter((s) => s.durum === "yeni").length} yeni · {bekleyen.filter((s) => s.durum === "duzeltme").length} düzeltme</small></div>
        <div><dt>Doğrulanamayan</dt><dd className={eksikler.length ? "talep-uyari" : undefined}>{eksikler.length}</dd><small>hesaba girmedi</small></div>
        <div><dt>Uygulanmayan kural</dt><dd>{dislananlar.length}</dd><small>çakışma önceliği</small></div>
      </dl>
    </nav>

    <form className="ek-arac hedefler-arac ucret-suzgec" action="/panel/hr/ucret" method="get">
      <input type="hidden" name="sekme" value="prim-hesaplama" />
      {suzgec.ekip ? <input type="hidden" name="ekip" value={suzgec.ekip} /> : null}
      <Secici name="donem" etiket="Dönem" deger={donem} otomatikGonder secenekler={secenekler.map((s) => ({ deger: s, etiket: ayEtiketi(`${s}-01`) }))} />
      <Secici name="personel" etiket="Personel" deger={suzgec.personel} otomatikGonder secenekler={kisiSecenek} />
      <Secici name="departman" etiket="Departman" deger={suzgec.departman} otomatikGonder secenekler={[{ deger: "", etiket: "Tüm departmanlar" }, ...kaynak.departmanlar.map((d) => ({ deger: d.id, etiket: d.ad }))]} />
      <SekmeBaglantilari etiket="Prim ekibi" sekmeler={[["", "Tümü"], ["satis", "Satış"], ["operasyon", "Operasyon"]].map(([k, v]) => ({ kimlik: k || "tumu", etiket: v, href: primAdresi(a, { ekip: k || undefined }), secili: suzgec.ekip === k }))} />
    </form>

    <section className="panel-card talep-bilgi hedefler-kart" aria-label="Prim dökümü">
      {satirlar.length === 0 ? (
        <div className="panel-empty hedefler-bos">
          <b>Bu dönemde prim yok</b>
          <p>{kaynak.kurallar.length ? "Süzgece uyan kaynak kayıt prim doğurmadı. Doğrulanamayan kayıtlar aşağıda." : <>Önce <Link href="/panel/hr/ucret?sekme=prim-kurallari">Prim Kuralları</Link>&apos;nda kural tanımlayın.</>}</p>
        </div>
      ) : (
        <div className="talep-tablo crm-table-wrap hedefler-tablo-sarmal fn-ortak-tablo">
          <table className="crm-data-table">
            <thead>
              <tr><th>Personel</th><th>Kaynak işlem</th><th>Olay tarihi</th><th>Kural</th><th className="crm-col-amount">Hesaplama esası</th><th>Oran / sabit</th><th className="crm-col-amount">Prim</th><th className="crm-col-amount">Onaylı</th><th>Durum</th></tr>
            </thead>
            <tbody>
              {satirlar.map((s) => {
                const adres = kaynakAdresi(s);
                const kural = String(s.kuralOzeti.ad ?? "—");
                return (
                  <tr key={s.anahtar} data-durum={s.durum}>
                    <td data-label="Personel"><span className="maaslar-deger">{ad(s.personelId)}<small>{s.ekip === "satis" ? "Satış" : "Operasyon"}{s.donem.slice(0, 7) !== donem ? ` · ${ayEtiketi(s.donem)} dönemi` : ""}</small></span></td>
                    <td data-label="Kaynak işlem">{adres ? <Link href={adres}>{s.kaynakRef}</Link> : s.kaynakRef}</td>
                    <td data-label="Olay tarihi">{gun(s.olayTarihi)}</td>
                    <td data-label="Kural"><span className="maaslar-deger">{kural}<small>{TUR_ADI[s.kuralOzeti.tur as PrimTur] ?? ""}{s.bilesenler.aciklama ? ` · ${s.bilesenler.aciklama}` : ""}</small></span></td>
                    <td className="crm-col-amount" data-label="Hesaplama esası">{s.matrah ? <span className="fn-birimli">{tl(s.matrah, s.paraBirimi)}</span> : <span className="talep-bos">—</span>}</td>
                    <td data-label="Oran / sabit">{s.oran != null ? `%${s.oran.toLocaleString("tr-TR")}` : s.sabitTutar != null ? tl(s.sabitTutar, s.paraBirimi) : "—"}</td>
                    <td className="crm-col-amount" data-label="Prim"><b className="fn-birimli">{tl(s.tutar, s.paraBirimi)}</b></td>
                    <td className="crm-col-amount" data-label="Onaylı">{s.onayli === null ? <span className="talep-bos">—</span> : <span className="maaslar-deger"><span className="fn-birimli">{tl(s.onayli, s.paraBirimi)}</span>{s.fark ? <small className={s.fark < 0 ? "talep-uyari" : undefined}>fark {s.fark > 0 ? "+" : ""}{tl(s.fark, s.paraBirimi)}</small> : null}</span>}</td>
                    <td data-label="Durum"><DurumEtiketi ton={DURUM[s.durum].ton}>{DURUM[s.durum].ad}</DurumEtiketi></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="fn-toplam-satiri" aria-label="Süzgece uyan primlerin toplamı">
              <tr>
                <td colSpan={6} className="fn-toplam-etiket">Toplam (para birimine göre ayrı)</td>
                <td className="crm-col-amount fn-toplam-tutar"><BirimliTutar toplamlar={birimli(paraToplamlari(satirlar))} /></td>
                <td className="crm-col-amount fn-toplam-tutar"><BirimliTutar toplamlar={birimli(paraToplamlari(satirlar.filter((s) => s.onayli !== null).map((s) => ({ ...s, tutar: s.onayli! }))))} /></td>
                <td data-bos />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {onaylar ? (
        <form action={primOnayla} className="panel-form kayit-formu ucret-onay">
          <input type="hidden" name="donem" value={donem} />
          <input type="hidden" name="personel" value={suzgec.personel} />
          <input type="hidden" name="departman" value={suzgec.departman} />
          <input type="hidden" name="ekip" value={suzgec.ekip} />
          <input type="hidden" name="iz" value={iz} />
          <div className="wide panel-form-actions kayit-formu-eylem">
            <p>{yuk.length ? <>Onay, süzgece uyan <b>{bekleyen.filter((s) => s.durum === "yeni").length} yeni</b> ve <b>{bekleyen.filter((s) => s.durum === "duzeltme").length} düzeltme</b> satırını yazar; kişi, ekip ve para birimi başına Hakedişler&apos;e kayıt açar. Doğrulanamayan kayıtlar onaya girmez.</> : "Onaylanacak yeni prim ya da düzeltme yok; tekrar onay hiçbir şey yazmaz."}</p>
            {yuk.length ? (
              <PrimOnayDugmesi istek={{
                ust: `${ayEtiketi(`${donem}-01`)} · prim dökümü`, baslik: "Primler onaylansın mı?", onayEtiketi: "Onayla ve aktar",
                metin: `${yuk.length} satır yazılacak ve ödeme bekleyen hakediş olarak Hakedişler'e aktarılacak. Onaylanan satır geri alınmaz; sonradan değişen kaynak düzeltme olarak gelir.`,
                uyarilar: eksikler.length ? [`${eksikler.length} doğrulanamayan kayıt onaya girmiyor.`] : undefined,
              }}>Seçili dökümü onayla</PrimOnayDugmesi>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>

    {eksikler.length ? (
      <section className="panel-card ucret-ek-kart" aria-label="Doğrulanamayan kayıtlar">
        <h2>Doğrulanamayan kayıtlar <small>hesaba girmedi</small></h2>
        <div className="talep-tablo crm-table-wrap">
          <table className="crm-data-table">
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
                        {onaylar && e.gerekce === "İmza anındaki satış temsilcisi doğrulanamadı" && e.kaynakTuru === "sozlesme" ? (
                          <form action={imzaTemsilcisiDogrula} className="ucret-dogrula">
                            <input type="hidden" name="sozlesme" value={e.kaynakId} />
                            <Secim etiket="İmzadaki temsilci" etiketGizli name="personel" required defaultValue="">
                              <option value="" disabled>İmzadaki temsilciyi seçin</option>
                              {kaynak.personel.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}
                            </Secim>
                            <CekmeceFormEylemi bekleyen="Doğrulanıyor…">Doğrula</CekmeceFormEylemi>
                          </form>
                        ) : null}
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
  return <main className="talep cari ekip talepler teklifler liste-sayfa hedefler-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">İNSAN KAYNAKLARI</small>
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
    <nav className="kayit-serit talep-serit" aria-label="Prim özetim">
      <dl>
        <div><dt>Seçili dönem</dt><dd>{ayEtiketi(`${donem}-01`)}</dd><small>{satirlar.length} prim satırı</small></div>
        <div><dt>Onaylı primim</dt><dd>{satirlar.length ? <BirimliTutar toplamlar={toplam} /> : "—"}</dd><small>düzeltmeler dahil</small></div>
      </dl>
    </nav>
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
