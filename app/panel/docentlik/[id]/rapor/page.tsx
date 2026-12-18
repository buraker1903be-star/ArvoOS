import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DugmeBaglanti } from "../../../components/ui";
import { docentlikBaglami } from "@/lib/docentlik/erisim";
import { raporVerisi } from "@/lib/docentlik/rapor-verisi";
import { kaynakYazisi, maddeSayilanYazisi, onPuanYazisi, raporAlanlari, satirPuanYazisi, type RaporBelgesiGirdisi } from "@/lib/docentlik/rapor-belgesi";
import { puanYazisi } from "@/lib/docentlik/puan";
import { SATIR_DURUM_ADI } from "@/lib/docentlik/rapor";
import { arvoaiDurumu } from "@/lib/docentlik/arvoai";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { kimlikMi } from "@/lib/kimlik";
import { simdi } from "../../../os/genel-bakis";
import { EkSoruRaporu } from "./ek-soru-raporu";
import "../../../crm/crm.css";
import "../../../crm/kayit-detay/kayit-detay.css";
import "../../docentlik.css";
import "./rapor.css";

export const metadata: Metadata = { title: "Doçentlik değerlendirme raporu" };

/*
  ANTETLİ ÜAK DEĞERLENDİRME RAPORU (14.12.2026). CRM talebi → Doçentlik
  değerlendirmesi → "Raporu aç". Sayfa A4 ölçüsünde, kurumun logosu ve
  unvanıyla; "PDF indir" aynı veriden (lib/docentlik/rapor-verisi.ts) ve
  aynı metinden (lib/docentlik/rapor-belgesi.ts) üretilir. Yazdırma
  (Ctrl+P) de A4 verir; ama arşivlenecek belge PDF'tir (rapor no ve
  sayfa numarası her sayfada).
*/
export default async function DocentlikRaporu({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!kimlikMi(id)) notFound();
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kullan");
  const veri = await raporVerisi(supabase, membership.organization_id, id);
  if (!veri) notFound();
  const { form: f, kurum, rapor: r } = veri;

  // Ek sorular yalnızca imzalı ve işi açılmamış sözleşmeden gider (müşteri soru akışının kuralı).
  const { data: soz, error: sozHatasi } = await supabase.from("crm_contracts").select("id,contract_no,workflow_id,status")
    .eq("organization_id", membership.organization_id).eq("opportunity_id", f.opportunity_id).in("status", ["signed", "completed"])
    .order("signed_at", { ascending: false }).limit(1).maybeSingle();
  if (sozHatasi) throw new Error("Sözleşme okunamadı: " + sozHatasi.message);
  const sozlesme = soz as { id: string; contract_no: string | null; workflow_id: string | null } | null;
  const engel = !sozlesme ? "Bu talebin imzalı sözleşmesi yok: müşteri soru akışı imzalı sözleşmenin takip ekranından çalışır. Soruları kopyalayıp adaya başka kanaldan iletebilirsiniz."
    : sozlesme.workflow_id ? "Sözleşmenin işi açıldı: takip sorusunu işin operasyon sorumlusu iş detayından gönderir." : null;

  const girdi: RaporBelgesiGirdisi = {
    aday: f.aday_ad, temelAlan: f.temel_alan, donem: f.donem, deneme: f.deneme, setSurumu: veri.setSurumu, rapor: r,
    karsilastirma: veri.karsilastirma, uzmanPuan: f.uzman_puan === null ? null : Number(f.uzman_puan), uzmanAd: f.uzman_ad, kabulAd: f.kabul_ad,
  };
  const tarih = istanbulDateTime(new Date(simdi()).toISOString(), { dateStyle: "long" });
  const teslim = istanbulDateTime(f.teslim_at!, { dateStyle: "long", timeStyle: "short" });
  const logo = kurum.logo && (/^https:\/\//.test(kurum.logo) || /^data:image\/(png|jpeg|svg\+xml|webp);/.test(kurum.logo)) ? kurum.logo : null;
  const unvan = kurum.unvan || kurum.ad;

  return (
    <main className="talep dct dct-sonuc dct-rapor">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker"><Link href={`/panel/docentlik/${f.id}`}>DOÇENTLİK · {f.aday_ad.toLocaleUpperCase("tr-TR")}</Link></small>
          <h1>Değerlendirme raporu</h1>
          <p className="dct-alt">Rapor no {f.rapor_no ?? "—"} · Ekran ve PDF aynı kayıtlı hesaptan.</p>
        </div>
        <div className="talep-bas-eylem">
          <DugmeBaglanti href={`/panel/docentlik/${f.id}/rapor/pdf`} boyut="sik" download>PDF indir</DugmeBaglanti>
        </div>
      </header>

      <article className="dct-rapor-sayfa" aria-label="Antetli değerlendirme raporu">
        <header className="dct-rapor-antet">
          {logo ? <img src={logo} alt={`${kurum.ad} logosu`} className="dct-rapor-logo" /> : <span className="dct-rapor-harf" aria-hidden="true">{kurum.ad.slice(0, 1).toLocaleUpperCase("tr-TR")}</span>}
          <div><b>{unvan}</b>{kurum.unvan && kurum.unvan !== kurum.ad ? <small>{kurum.ad}</small> : null}</div>
        </header>
        <h2 className="dct-rapor-baslik">Doçentlik Ön Değerlendirme Raporu</h2>
        <p className="dct-rapor-ust">
          <span><b>Aday:</b> {f.aday_ad}</span>
          <span><b>Rapor no:</b> {f.rapor_no ?? "—"}</span>
          <span><b>Rapor tarihi:</b> {tarih}</span>
          <span><b>Teslim:</b> {teslim}</span>
        </p>
        {f.deneme ? <p className="dct-not" data-ton="bekliyor">DENEME · test verisi: bu rapor gerçek bir aday değerlendirmesi değildir.</p> : null}

        <dl className="dct-rapor-alanlar">
          {raporAlanlari(girdi).map((a) => (
            <div key={a.etiket}><dt>{a.etiket}</dt><dd><b>{a.deger}</b>{a.not ? <small>{a.not}</small> : null}</dd></div>
          ))}
        </dl>
        {r.uyarilar.length ? <ul className="dct-rapor-uyari">{r.uyarilar.map((u) => <li key={u}>{u}</li>)}</ul> : null}

        <h3>Satır satır döküm</h3>
        {r.satirlar.length ? (
          <div className="dct-rapor-tablo-kap">
            <table className="dct-rapor-tablo">
              <thead><tr><th scope="col">Beyan</th><th scope="col">ÜAK bendi</th><th scope="col">Hesaplama</th><th scope="col">Sayılan puan</th><th scope="col">PDF kaynak sayfası</th></tr></thead>
              <tbody>
                {r.satirlar.map((s, i) => (
                  <tr key={i} data-durum={s.durum}>
                    <td><span className="dct-rapor-bolum">{s.bolum}</span> {s.beyan}{s.not ? <small>{s.not}</small> : null}</td>
                    <td>{[s.madde, s.bent].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{s.hesaplama}</td>
                    <td className="dct-rapor-puan">{s.puan === null ? <span className="dct-rapor-bekliyor">{SATIR_DURUM_ADI[s.durum]}</span> : satirPuanYazisi(s)}</td>
                    <td>{s.kaynak ? <a href={`${s.kaynak.url}#page=${s.kaynak.sayfa}`} target="_blank" rel="noreferrer">{kaynakYazisi(s)}</a> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="dct-alt">Beyanda satır yok.</p>}

        {r.maddeler.length ? (
          <>
            <h3>Madde toplamları</h3>
            <div className="dct-rapor-tablo-kap">
              <table className="dct-rapor-tablo">
                <thead><tr><th scope="col">Madde</th><th scope="col">ÜAK bendi</th><th scope="col">Ham</th><th scope="col">Sayılan</th><th scope="col">PDF kaynak sayfası</th></tr></thead>
                <tbody>
                  {r.maddeler.map((m) => (
                    <tr key={m.kod} data-durum={m.disarida ? "disarida" : undefined}>
                      <td>{m.kod} · {m.ad}</td><td>{m.bent ?? "—"}</td><td className="dct-rapor-puan">{puanYazisi(m.ham)}</td>
                      <td className="dct-rapor-puan">{m.disarida ? <span className="dct-rapor-bekliyor">{maddeSayilanYazisi(m)}</span> : <><b>{puanYazisi(m.sayilan)}</b>{m.tavan !== null ? <small>tavan {puanYazisi(m.tavan)}</small> : null}</>}</td>
                      <td>{m.kaynak ? <a href={`${m.kaynak.url}#page=${m.kaynak.sayfa}`} target="_blank" rel="noreferrer">{kaynakYazisi(m)}</a> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><th scope="row" colSpan={3}>Toplam</th><td className="dct-rapor-puan"><b>{onPuanYazisi(r)}</b></td><td /></tr></tfoot>
              </table>
            </div>
          </>
        ) : null}

        {r.disarida.length ? (
          <>
            <h3>Toplama girmeyen maddeler</h3>
            <div className="dct-rapor-tablo-kap">
              <table className="dct-rapor-tablo">
                <thead><tr><th scope="col">Madde</th><th scope="col">Gerekçe</th><th scope="col">Olası puan</th><th scope="col">ÜAK bendi</th><th scope="col">PDF kaynak sayfası</th></tr></thead>
                <tbody>
                  {r.disarida.map((d) => (
                    <tr key={d.kod} data-durum="disarida">
                      <td>{d.kod} · {d.ad}</td><td>{d.neden}</td><td className="dct-rapor-puan">{puanYazisi(d.olasi)}</td><td>{d.bent ?? "—"}</td>
                      <td>{d.kaynak ? <a href={`${d.kaynak.url}#page=${d.kaynak.sayfa}`} target="_blank" rel="noreferrer">{kaynakYazisi(d)}</a> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {r.kosullar.length ? (
          <>
            <h3>Zorunlu koşullar</h3>
            <div className="dct-rapor-tablo-kap">
              <table className="dct-rapor-tablo">
                <thead><tr><th scope="col">Koşul</th><th scope="col">Durum</th><th scope="col">Mevcut / eksik</th><th scope="col">ÜAK bendi</th><th scope="col">PDF kaynak sayfası</th></tr></thead>
                <tbody>
                  {r.kosullar.map((k) => (
                    <tr key={k.kod} data-durum={k.karsilaniyor ? "sayildi" : "sayilmadi"}>
                      <td>{k.ad}</td><td><b>{k.karsilaniyor ? "Karşılanıyor" : "Karşılanmıyor"}</b></td>
                      <td>{k.mevcut}{k.eksik ? <small>eksik: {k.eksik}</small> : null}</td><td>{k.bent ?? "—"}</td>
                      <td>{k.kaynak ? <a href={`${k.kaynak.url}#page=${k.kaynak.sayfa}`} target="_blank" rel="noreferrer">{kaynakYazisi(k)}</a> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        <p className="dct-rapor-dipnot">Bu rapor adayın beyanına dayalı bir ön değerlendirmedir; ÜAK başvurusunun sonucu hakkında taahhüt içermez. Puanlar teslimde kaydedilen hesaptan alınmıştır; belirsiz bilgi sıfır sayılmaz, “Bilgi bekleniyor” olarak yazılır.</p>
        <footer className="dct-rapor-alt"><span>Rapor no {f.rapor_no ?? "—"} · {tarih}</span><span>{unvan}</span></footer>
      </article>

      <EkSoruRaporu formId={f.id} sorular={r.ekSorular} sozlesme={sozlesme ? { id: sozlesme.id, no: sozlesme.contract_no } : null} engel={engel} arvoaiAcik={arvoaiDurumu().acik} />
    </main>
  );
}
