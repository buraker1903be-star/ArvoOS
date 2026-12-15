import { DurumEtiketi } from "./ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { DURUM_ADI, DURUM_TONU, type Dayanak, type HesapDurumu } from "@/lib/docentlik/on-hesap";
import { puanYazisi, type OnPuan } from "@/lib/docentlik/puan";
import "./docentlik-dayanak.css";

/*
  DOÇENTLİK SONUCUNUN DAYANAĞI (15.12.2026). Otomatik ön hesaplamada
  (lib/docentlik/on-hesap.ts) personel her puanın hangi ÜAK bendine, PDF
  sayfasına ve alıntıya dayandığını görmeli; doğrulanmayan kural
  "İnceleme gerekli" diye nedeniyle yazılır. Talep detayı, Operasyona aktar
  çekmecesi ve form sayfası aynı bileşeni kullanır.

  Kaynak PDF ÜAK'taki adresinde açılır (#page=N): PDF'in kendisi
  saklanmıyor, yalnızca sayfa metni (docentlik_kriter_belgeleri);
  alıntının sayfada geçtiği o metinle denetlendi.
*/
const pdfAdresi = (url: string, sayfa: number | null) => (sayfa ? `${url}#page=${sayfa}` : url);

function DayanakSatiri({ yer, d }: { yer: string; d: Dayanak }) {
  return (
    <li className="ddy-kural" data-gecti={d.gecti ? "evet" : "hayir"} data-yer={yer}>
      <span className="ddy-kural-bas">
        <b>{d.etiket}</b>
        {d.bent ? <span>Bent: {d.bent}</span> : null}
        {d.url && d.sayfa ? <a href={pdfAdresi(d.url, d.sayfa)} target="_blank" rel="noopener noreferrer">PDF s. {d.sayfa}</a> : <span>Sayfa yok</span>}
      </span>
      {d.alinti ? <q className="ddy-alinti">{d.alinti}</q> : null}
      {!d.gecti && d.neden ? <span className="ddy-neden">İnceleme gerekli · {d.neden}</span> : null}
    </li>
  );
}

/* `uyariYok`: CRM özeti uyarıyı ve PDF sayfasını puanın yanında kendisi gösterir; şerit ikinci kez çizilmez. */
export function DocentlikDayanak({ p, durum, acik = false, uyariYok = false }: { p: OnPuan; durum: HesapDurumu; acik?: boolean; uyariYok?: boolean }) {
  const h = p.hesap;
  const pdf = h?.pdfler[0] ?? null;
  const dayanaklar = h?.dayanaklar ?? {};
  const onHesap = durum !== "dogrulandi";
  const maddeler = p.maddeler.filter((m) => m.yerler?.length);
  const incelemedeki = maddeler.filter((m) => m.inceleme || m.disarida).length + p.kosullar.filter((c) => c.inceleme).length;
  return (
    <div className="ddy" data-durum={durum}>
      {onHesap && uyariYok ? null : onHesap ? (
        <div className="ddy-uyari" role="note">
          <span className="ddy-uyari-metin">
            <b>Ön hesaplama · PDF ile kontrol edin</b>
            <span>
              {h?.setDurumu === "dogrulandi"
                ? "Başka dönemin onaylı kriter setiyle hesaplandı."
                : "Kurallar ÜAK PDF'inden çıkarıldı; uzman onayı bekleniyor. Kaynak denetiminden geçen kurallar kullanıldı."}
            </span>
          </span>
          {pdf ? <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={pdf.url} target="_blank" rel="noopener noreferrer">Kaynak PDF’yi aç</a> : null}
        </div>
      ) : (
        <p className="ddy-dogrulandi">
          <DurumEtiketi ton="success">Doğrulandı</DurumEtiketi>
          <span>Kriter: {p.kriter.ad} · sürüm {p.kriter.surum}</span>
          {h?.onceki ? <span>Ön hesaplama {puanYazisi(h.onceki.toplam)} puandı (sürüm {h.onceki.kriter.surum}, {DURUM_ADI[h.onceki.durum].toLocaleLowerCase("tr")})</span> : null}
          {pdf ? <a href={pdf.url} target="_blank" rel="noopener noreferrer">Kaynak PDF’yi aç</a> : null}
        </p>
      )}
      {h?.nedenler.length ? (
        <ul className="ddy-nedenler" aria-label="İnceleme nedenleri">
          {h.nedenler.map((n) => <li key={n}>{n}</li>)}
        </ul>
      ) : null}
      {/* Kısmi ön hesaplama (15.12.2026): toplama girmeyen her madde, nedeni ve olası puanıyla AÇIKTA yazılır — ayrıntı kapalıyken de görünsün. */}
      {p.disarida?.length ? (
        <div className="ddy-disarida" role="note">
          <b>Toplama girmeyen {p.disarida.length} madde</b>
          <ul>
            {p.disarida.map((d) => <li key={d.madde}><b>{d.ad}</b> · {d.neden} · olası {puanYazisi(d.olasi)} puan</li>)}
          </ul>
        </div>
      ) : null}
      {maddeler.length || p.kosullar.length ? (
        <details className="ddy-ayrinti" open={acik}>
          <summary>
            Puanların dayanağı · {maddeler.length} madde, {p.kosullar.length} koşul
            {incelemedeki ? <DurumEtiketi ton="warning">{incelemedeki} İnceleme gerekli</DurumEtiketi> : null}
          </summary>
          <ol className="ddy-maddeler">
            {maddeler.map((m) => (
              <li key={m.kod} className="ddy-madde" data-inceleme={m.inceleme || m.disarida ? "evet" : undefined}>
                <p className="ddy-madde-bas">
                  <b>{m.ad}</b>
                  <span className="ddy-puan">{m.disarida ? `toplama girmedi · olası ${puanYazisi(m.olasi ?? 0)}` : `${puanYazisi(m.sayilan)} puan`}{m.tavan != null ? ` · tavan ${puanYazisi(m.tavan)}` : ""}</span>
                  {m.disarida ? <DurumEtiketi ton="warning" title={m.disarida}>Dışarıda</DurumEtiketi>
                    : m.inceleme ? <DurumEtiketi ton="warning" title={m.inceleme}>İnceleme gerekli</DurumEtiketi> : null}
                </p>
                {m.disarida ? <p className="ddy-neden">Dışarıda kaldı · {m.disarida}</p> : m.inceleme ? <p className="ddy-neden">{m.inceleme}</p> : null}
                <ul className="ddy-kurallar">
                  {(m.yerler ?? []).filter((y) => dayanaklar[y]).map((y) => <DayanakSatiri key={y} yer={y} d={dayanaklar[y]} />)}
                </ul>
                {p.yayinlar.some((y) => y.madde === m.kod) ? (
                  <ul className="ddy-yayinlar" aria-label={`${m.ad} yayınları`}>
                    {p.yayinlar.filter((y) => y.madde === m.kod).map((y) => (
                      <li key={y.sira} data-inceleme={y.inceleme ? "evet" : undefined}>
                        <span>{y.baslik}</span>
                        <span className="ddy-puan">{y.sinif} · {puanYazisi(y.puan)} puan{dayanaklar[y.yer ?? ""]?.bent ? ` · bent ${dayanaklar[y.yer!].bent}` : ""}{dayanaklar[y.yer ?? ""]?.sayfa ? ` · s. ${dayanaklar[y.yer!].sayfa}` : ""}</span>
                        {y.inceleme ? <span className="ddy-neden">İnceleme gerekli · puan sayılmadı</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
          {p.kosullar.length ? (
            <>
              <p className="ddy-alt-bas">Başvuru koşulları</p>
              <ul className="ddy-kosullar">
                {p.kosullar.map((c) => {
                  const d = c.yer ? dayanaklar[c.yer] : undefined;
                  return (
                    <li key={c.kod} data-inceleme={c.inceleme ? "evet" : undefined}>
                      <p className="ddy-madde-bas">
                        <b>{c.ad}</b>
                        {c.inceleme ? <DurumEtiketi ton="warning" title={c.inceleme}>İnceleme gerekli</DurumEtiketi>
                          : <DurumEtiketi ton={c.karsilaniyor ? "success" : "danger"}>{c.karsilaniyor ? "Karşılanıyor" : "Eksik"}</DurumEtiketi>}
                        <span className="ddy-puan">{c.mevcut}{c.eksik ? ` · eksik ${c.eksik}` : ""}</span>
                      </p>
                      {c.inceleme ? <p className="ddy-neden">{c.inceleme}</p> : null}
                      {d ? <ul className="ddy-kurallar"><DayanakSatiri yer={c.yer!} d={d} /></ul> : null}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          {h?.nitel?.length ? (
            <>
              <p className="ddy-alt-bas">Uzmanın değerlendireceği şartlar (puanı değiştirmez)</p>
              <ul className="ddy-kosullar">
                {h.nitel.map((n) => {
                  const d = dayanaklar[`nitel:${n.kod}`];
                  return (
                    <li key={n.kod}>
                      <p className="ddy-madde-bas"><b>{n.ad}</b><DurumEtiketi ton="neutral">Uzman değerlendirir</DurumEtiketi></p>
                      {n.aciklama ? <p className="ddy-puan">{n.aciklama}</p> : null}
                      {d ? <ul className="ddy-kurallar"><DayanakSatiri yer={`nitel:${n.kod}`} d={d} /></ul> : null}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </details>
      ) : null}
    </div>
  );
}

/** Durum etiketi (liste ve özet başlığında aynı). */
export function HesapDurumEtiketi({ durum }: { durum: HesapDurumu }) {
  return <DurumEtiketi ton={DURUM_TONU[durum]}>{DURUM_ADI[durum]}</DurumEtiketi>;
}
