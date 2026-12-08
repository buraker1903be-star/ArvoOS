import Link from "next/link";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { PanelDrawer } from "../../components/panel-drawer";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { Girdi, Secim, MetinAlani, DugmeBaglanti } from "../../components/ui";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { finansBaglami, type FinansBaglami } from "@/lib/finans/veri";
import { FnBaslik, FnKartHatasi, FnSekmeler, IstekAnahtari, adresKur, gunYaz, oku, tl } from "../fn/ortak";
import { CekmeceAdresi } from "../fn/istemci";
import { faturaKaydet } from "../fn/actions";
import { FATURALAR, MALIYETLER, tahsilatAdresi } from "../fn/adresler";

/*
  FATURALAR (08.12.2026, Finans yenilemesi). Satış ve alış faturaları
  BELGE kaydıdır: fatura bağlamak cari bakiyeyi ikinci kez artırmaz.
  Borcun kaynağı sözleşme + ek hizmettir (bakiye kuralı); fatura onu
  belgeler. Eskiden kiracının kendi müşterisine kestiği fatura için tablo
  yoktu (billing_invoices platform faturası; check:rakamlar tuzağı).
  PDF özel kovada, yalnızca yetki denetimli rotadan açılır
  (faturalar/[id]/pdf).
*/
type Sorgu = { yon?: string; ara?: string; fatura?: string; yeni?: string };
type Fatura = {
  id: string; yon: "satis" | "alis"; fatura_no: string; party_id: string | null; contract_id: string | null; maliyet_kalemi_id: string | null; gider_id: string | null;
  belge_tarihi: string; vade_tarihi: string | null; ara_toplam: number; kdv_orani: number; kdv_tutari: number; toplam: number; para_birimi: string; pdf_yolu: string | null; aciklama: string | null;
};

async function faturaVerisi(ctx: FinansBaglami) {
  const org = ctx.membership.organization_id;
  const [faturalar, taraflar, sozlesmeler, kalemler, giderler] = await Promise.all([
    tumSatirlar<Fatura>("faturalar", (a, b) => ctx.supabase.from("finans_faturalari")
      .select("id,yon,fatura_no,party_id,contract_id,maliyet_kalemi_id,gider_id,belge_tarihi,vade_tarihi,ara_toplam,kdv_orani,kdv_tutari,toplam,para_birimi,pdf_yolu,aciklama")
      .eq("organization_id", org).order("belge_tarihi", { ascending: false }).order("id").range(a, b)),
    tumSatirlar<{ id: string; name: string; party_type: string }>("taraflar", (a, b) => ctx.supabase.from("account_parties").select("id,name,party_type").eq("organization_id", org).order("name").order("id").range(a, b)),
    tumSatirlar<{ id: string; contract_no: string; title: string; party_id: string | null; status: string }>("sözleşmeler", (a, b) => ctx.supabase.from("crm_contracts").select("id,contract_no,title,party_id,status").eq("organization_id", org).order("id").range(a, b)),
    tumSatirlar<{ id: string; description: string; contract_id: string }>("maliyet kalemleri", (a, b) => ctx.supabase.from("contract_cost_items").select("id,description,contract_id").eq("organization_id", org).order("id").range(a, b)),
    tumSatirlar<{ id: string; title: string; category: string | null }>("giderler", (a, b) => ctx.supabase.from("finance_transactions").select("id,title,category").eq("organization_id", org).eq("transaction_type", "expense").order("id").range(a, b)),
  ]);
  return { faturalar, taraflar, sozlesmeler, kalemler, giderler: giderler.filter((g) => g.category !== "Hizmet maliyeti") };
}

export default async function FaturalarSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const ctx = await finansBaglami();
  const kayitYonetir = ctx.isPlatformOwner || ctx.izin("finance.kayit.yonet");
  const yon = q.yon === "alis" ? "alis" : "satis";
  const ara = (q.ara ?? "").trim().slice(0, 80);
  const mevcut = { yon: yon === "alis" ? "alis" : undefined, ara: ara || undefined };
  const veri = await oku("fatura verisi", () => faturaVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const ad = new Map((v?.taraflar ?? []).map((t) => [t.id, t.name]));
  const soz = new Map((v?.sozlesmeler ?? []).map((s) => [s.id, s]));
  const kalem = new Map((v?.kalemler ?? []).map((k) => [k.id, k]));
  const gider = new Map((v?.giderler ?? []).map((g) => [g.id, g]));
  const araN = ara.toLocaleLowerCase("tr-TR");
  const uyar = (f: Fatura) => !araN || [f.fatura_no, f.party_id ? ad.get(f.party_id) ?? "" : "", f.aciklama ?? "", f.contract_id ? soz.get(f.contract_id)?.contract_no ?? "" : ""].some((x) => x.toLocaleLowerCase("tr-TR").includes(araN));
  const yonFat = (y: string) => (v?.faturalar ?? []).filter((f) => f.yon === y && uyar(f));
  const liste = yonFat(yon);
  const kaynak = (f: Fatura): { ad: string; href: string } | null => {
    if (f.contract_id) { const s = soz.get(f.contract_id); return s ? { ad: s.contract_no, href: tahsilatAdresi({ sekme: "acik", alacak: s.id }) } : null; }
    if (f.maliyet_kalemi_id) { const k = kalem.get(f.maliyet_kalemi_id); return k ? { ad: k.description, href: `${MALIYETLER}?maliyet=kalem:${k.id}` } : null; }
    if (f.gider_id) { const g = gider.get(f.gider_id); return g ? { ad: g.title, href: `${MALIYETLER}?maliyet=gider:${g.id}` } : null; }
    return null;
  };
  const secili = v && q.fatura ? v.faturalar.find((f) => f.id === q.fatura) ?? null : null;

  return (
    <main className="fn" aria-labelledby="fn-fa-baslik">
      <FnBaslik baslik="Faturalar" aciklama="Satış ve alış faturaları; bağlı kaynak ve PDF">
        {kayitYonetir ? <DugmeBaglanti href={adresKur(FATURALAR, mevcut, { yeni: "fatura" })} tur="birincil">Fatura ekle</DugmeBaglanti> : null}
      </FnBaslik>
      <h2 id="fn-fa-baslik" className="fn-gizli">Fatura listesi</h2>
      <FnSekmeler etiket="Fatura türü" sekmeler={[
        { ad: "Satış", href: adresKur(FATURALAR, mevcut, { yon: null }), secili: yon === "satis", sayi: v ? yonFat("satis").length : null },
        { ad: "Alış", href: adresKur(FATURALAR, mevcut, { yon: "alis" }), secili: yon === "alis", sayi: v ? yonFat("alis").length : null },
      ]} />
      <form className="fn-suzgec" action={FATURALAR} method="get" role="search" aria-label="Fatura ara">
        {yon === "alis" ? <input type="hidden" name="yon" value="alis" /> : null}
        <Girdi etiket="Ara" name="ara" type="search" defaultValue={ara} placeholder="Fatura no, cari, sözleşme" />
        <button type="submit" className="os5-dugme os5-dugme--ikincil">Ara</button>
      </form>
      <section className="fn-kart fn-kart--genis" aria-label="Liste">
        {!v ? <FnKartHatasi ad="Faturalar" /> : liste.length === 0 ? <p className="fn-bos">{ara ? "Aramaya uyan fatura yok." : "Bu türde fatura yok."}</p> : (
          <div className="fn-tablo-kap">
              <SatirTiklama />
            <table className="fn-tablo">
              <thead><tr><th>Fatura no</th><th>{yon === "satis" ? "Müşteri" : "Tedarikçi"}</th><th>Belge tarihi</th><th>Vade</th><th>Bağlı kaynak</th><th className="fn-sag">Tutar</th><th>PDF</th></tr></thead>
              <tbody>
                {liste.map((f) => {
                  const k = kaynak(f);
                  return (
                    <tr key={f.id} data-secili={secili?.id === f.id ? "" : undefined}>
                      <td data-etiket="Fatura no"><Link className="fn-satir-baglanti crm-row-link" href={adresKur(FATURALAR, mevcut, { fatura: f.id })} scroll={false}>{f.fatura_no}</Link></td>
                      <td data-etiket={yon === "satis" ? "Müşteri" : "Tedarikçi"}>{f.party_id ? ad.get(f.party_id) ?? "—" : "—"}</td>
                      <td data-etiket="Belge tarihi">{gunYaz(f.belge_tarihi)}</td>
                      <td data-etiket="Vade">{gunYaz(f.vade_tarihi)}</td>
                      <td data-etiket="Bağlı kaynak">{k ? <Link className="fn-kaynak" href={k.href}>{k.ad}</Link> : <span className="fn-not">Bağlı değil</span>}</td>
                      <td data-etiket="Tutar" className="fn-sag">{tl(f.toplam, f.para_birimi)}</td>
                      <td data-etiket="PDF">{f.pdf_yolu ? <a className="fn-kaynak" href={`/panel/finance/faturalar/${f.id}/pdf`} target="_blank" rel="noopener">PDF</a> : <span className="fn-not">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td colSpan={5}>Toplam (TRY, KDV dahil)</td><td className="fn-sag">{tl(liste.filter((f) => f.para_birimi === "TRY").reduce((t, f) => t + Number(f.toplam), 0))}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </section>

      {v && q.fatura ? (
        <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi="fn-fatura-ac" baslangicAcik kompakt title={secili ? `Fatura · ${secili.fatura_no}` : "Fatura"}>
          <CekmeceAdresi olay="fn-fatura-ac" degiskenler={["fatura"]} />
          {!secili ? <p className="fn-bos">Fatura bulunamadı ya da bu kuruma ait değil.</p> : (
            <div className="fn-cekmece">
              <section className="fn-bolum" aria-label="Fatura">
                <dl className="fn-bilgi">
                  <dt>Tür</dt><dd>{secili.yon === "satis" ? "Satış faturası" : "Alış faturası"}</dd>
                  <dt>{secili.yon === "satis" ? "Müşteri" : "Tedarikçi"}</dt><dd>{secili.party_id ? ad.get(secili.party_id) ?? "—" : "—"}</dd>
                  <dt>Belge tarihi</dt><dd>{gunYaz(secili.belge_tarihi)}</dd>
                  <dt>Vade</dt><dd>{gunYaz(secili.vade_tarihi)}</dd>
                  <dt>Bağlı kaynak</dt><dd>{(() => { const k = kaynak(secili); return k ? <Link className="fn-kaynak" href={k.href}>{k.ad}</Link> : "Bağlı değil"; })()}</dd>
                  {secili.aciklama ? <><dt>Açıklama</dt><dd>{secili.aciklama}</dd></> : null}
                </dl>
                <div className="fn-ekstre-ozet">
                  <div><span>Ara toplam</span><strong>{tl(secili.ara_toplam, secili.para_birimi)}</strong></div>
                  <div><span>KDV (%{Number(secili.kdv_orani).toLocaleString("tr-TR")})</span><strong>{tl(secili.kdv_tutari, secili.para_birimi)}</strong></div>
                  <div><span>Toplam</span><strong>{tl(secili.toplam, secili.para_birimi)}</strong></div>
                </div>
                <p className="fn-not">Fatura belge kaydıdır; müşterinin bakiyesini değiştirmez.</p>
              </section>
              <div className="fn-cekmece-eylem">
                {secili.pdf_yolu ? <a className="os5-dugme os5-dugme--ikincil" href={`/panel/finance/faturalar/${secili.id}/pdf`} target="_blank" rel="noopener">PDF’i aç</a> : <span className="fn-not">PDF eklenmemiş.</span>}
              </div>
            </div>
          )}
        </PanelDrawer>
      ) : null}

      {v && kayitYonetir && q.yeni === "fatura" ? (
        <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi="fn-fatura-yeni" baslangicAcik kompakt title={yon === "satis" ? "Satış faturası ekle" : "Alış faturası ekle"}>
          <CekmeceAdresi olay="fn-fatura-yeni" degiskenler={["yeni"]} />
          <div className="fn-cekmece">
            <form action={faturaKaydet} className="panel-form kayit-formu" encType="multipart/form-data">
              <IstekAnahtari />
              <input type="hidden" name="yon" value={yon} />
              <Girdi etiket="Fatura no" name="fatura_no" required maxLength={60} />
              <Secim etiket={yon === "satis" ? "Müşteri" : "Tedarikçi"} name="party_id" required defaultValue="">
                <option value="">Seçin</option>
                {v.taraflar.filter((t) => (yon === "satis" ? t.party_type !== "supplier" : t.party_type !== "customer")).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Secim>
              <Secim etiket="Bağlı kaynak" name="baglanti" defaultValue="">
                <option value="">Bağlama</option>
                {yon === "satis"
                  ? v.sozlesmeler.filter((s) => ["signed", "completed"].includes(s.status)).map((s) => <option key={s.id} value={`sozlesme:${s.id}`}>{s.contract_no} · {s.party_id ? ad.get(s.party_id) ?? s.title : s.title}</option>)
                  : <>
                    {v.kalemler.map((k) => <option key={k.id} value={`kalem:${k.id}`}>İş maliyeti · {k.description}{soz.get(k.contract_id) ? ` (${soz.get(k.contract_id)!.contract_no})` : ""}</option>)}
                    {v.giderler.map((g) => <option key={g.id} value={`gider:${g.id}`}>Genel gider · {g.title}</option>)}
                  </>}
              </Secim>
              <Girdi etiket="Belge tarihi" name="belge_tarihi" type="date" required defaultValue={todayInIstanbul()} />
              <Girdi etiket="Vade tarihi" name="vade_tarihi" type="date" />
              <Girdi etiket="Ara toplam (₺, KDV hariç)" name="ara_toplam" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
              <Secim etiket="KDV oranı" name="kdv_orani" defaultValue="20">
                {["0", "1", "10", "20"].map((o) => <option key={o} value={o}>%{o}</option>)}
              </Secim>
              <Girdi etiket="PDF (en çok 10 MB)" name="pdf" type="file" accept="application/pdf" />
              <MetinAlani etiket="Açıklama" name="aciklama" rows={2} maxLength={500} />
              <p className="fn-not">Fatura bakiyeyi değiştirmez; borç sözleşme ve ek hizmetten gelir.</p>
              <div className="panel-form-actions kayit-formu-eylem"><GonderDugmesi>Faturayı kaydet</GonderDugmesi></div>
            </form>
          </div>
        </PanelDrawer>
      ) : null}
    </main>
  );
}
