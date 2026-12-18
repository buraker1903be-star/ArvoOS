import { TembelBaglanti as Link } from "./tembel-baglanti";
import { DugmeBaglanti, DurumEtiketi } from "./ui";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { ADAY_TURLERI, DIL_SINAVLARI, donemAdi, FAALIYET_ALANLARI, gunYazisi, INDEKSLER, PATENT_TURLERI, YAYIN_TURLERI, type AdayBeyani } from "@/lib/docentlik/beyan";
import { puanYazisi, type OnPuan } from "@/lib/docentlik/puan";
import { sonucDurumu } from "@/lib/docentlik/on-hesap";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { onHesabiYenile } from "../docentlik/actions";
import { GonderDugmesi } from "./gonder-dugmesi";
import { DocentlikDayanak, HesapDurumEtiketi } from "./docentlik-dayanak";
import "./docentlik-ozeti.css";

export type DocentlikOzetVerisi = {
  id: string;
  aday_ad: string;
  temel_alan: string | null;
  donem: string | null;
  teslim_at: string | null;
  kriter_durumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor" | null;
  on_puan: OnPuan | null;
  uzman_puan: number | string | null;
  uzman_ad: string | null;
  deneme?: boolean;
  /** Adayın teslim ettiği beyan (15.12.2026): CRM'de adayın girdiği bilgiler puanın yanında görünür. */
  teslim?: AdayBeyani | null;
};

const ad = <T extends string>(liste: readonly (readonly [T, string])[], k: string) => liste.find(([x]) => x === k)?.[1] ?? k;
const pdfAdresi = (url: string, sayfa: number | null) => (sayfa ? `${url}#page=${sayfa}` : url);

/*
  Puanın yanındaki "PDF'te aç" (15.12.2026): toplamın dayandığı maddelerin
  ilk sayfası. Eskiden PDF yalnızca dayanak ayrıntısının içinden, sayfasız
  açılıyordu; satışçı puanı hangi sayfayla karşılaştıracağını aramak
  zorundaydı.
*/
function ilkSayfa(p: OnPuan): { url: string; sayfa: number | null } | null {
  const h = p.hesap;
  if (!h) return null;
  const sayfalar = p.maddeler.map((m) => h.dayanaklar[`madde:${m.kod}`]).filter((d) => d?.url && d.sayfa) as { url: string; sayfa: number }[];
  if (sayfalar.length) { const d = sayfalar.reduce((a, b) => (b.sayfa < a.sayfa ? b : a)); return { url: d.url, sayfa: d.sayfa }; }
  return h.pdfler[0] ? { url: h.pdfler[0].url, sayfa: null } : null;
}

/*
  DOÇENTLİK ÖN DEĞERLENDİRME ÖZETİ (13.12.2026). Talep detayında ve
  Operasyona aktar çekmecesinde aynı cümle: beyana dayalı ön puan, uzman
  onaylı puan (AYRI), kriter durumu ve ilk eksikler. Ön puan ile uzman
  puanı yan yana ama ayrı etiketlerle — biri ötekinin yerine okunmasın.
*/
export function DocentlikOzeti({ veri, baglanti = true }: { veri: DocentlikOzetVerisi; baglanti?: boolean }) {
  const p = veri.on_puan;
  // Demo puan (yalnızca deneme formu) gösterilir ama resmî ön puan gibi değil: etiketi ayrı.
  const demo = veri.kriter_durumu === "demo";
  /* 15.12.2026: PDF taslağıyla otomatik ön hesaplama ('on_hesap') da puan gösterir; durumu ve dayanağı ayrı (DocentlikDayanak). */
  const dogrulandi = (veri.kriter_durumu === "dogrulandi" || veri.kriter_durumu === "on_hesap" || demo) && p;
  const durum = sonucDurumu(veri.kriter_durumu, p);
  const onHesap = Boolean(dogrulandi && durum && durum !== "dogrulandi" && !demo);
  const kaynak = dogrulandi ? ilkSayfa(p) : null;
  const pdf = dogrulandi ? p.hesap?.pdfler[0] ?? null : null;
  const sart = dogrulandi ? p.kosullar : [];
  // Puanı oluşmamış ya da ön hesaplanmış teslim, adaydan yeni form istenmeden yeniden hesaplanır (onaylı set varsa işlem nedenini yazar).
  const yenilenir = baglanti && Boolean(veri.teslim_at) && (veri.kriter_durumu === "bekleniyor" || veri.kriter_durumu === "on_hesap");
  return (
    <div className="dozet" data-durum={veri.kriter_durumu ?? "bekliyor"}>
      <p className="dozet-bas">
        <b>{veri.aday_ad}</b>
        {veri.deneme ? <DurumEtiketi ton="neutral">Deneme</DurumEtiketi> : null}
        <span>{veri.temel_alan ?? "Temel alan seçilmedi"} · {donemAdi(veri.donem)}</span>
        {veri.teslim_at ? <time dateTime={veri.teslim_at}>Teslim {istanbulDateTime(veri.teslim_at, { dateStyle: "medium", timeStyle: "short" })}</time> : null}
      </p>
      <dl className="dozet-puanlar">
        <div>
          <dt>{demo ? "Demo puan · Resmî doğrulama bekliyor" : "Beyana dayalı ön puan"}</dt>
          <dd className="dozet-puan">{dogrulandi ? puanYazisi(p.toplam) : <DurumEtiketi ton="warning">Kriter doğrulaması bekleniyor</DurumEtiketi>}{durum ? <HesapDurumEtiketi durum={durum} /> : null}</dd>
          {/* Uyarı ve PDF sayfası PUANIN YANINDA (15.12.2026): ön hesaplama uzman onayı beklemeden gösterilir, okuyan kaynağa tek tıkla bakabilmeli. */}
          {onHesap ? (
            <dd className="dozet-uyari">
              <b>Ön hesaplama · PDF ile kontrol edin</b>
              {kaynak ? <a href={pdfAdresi(kaynak.url, kaynak.sayfa)} target="_blank" rel="noopener noreferrer">{kaynak.sayfa ? `PDF s. ${kaynak.sayfa}’yi aç` : "PDF’yi aç"}</a> : null}
            </dd>
          ) : null}
        </div>
        {dogrulandi ? <div><dt>Doktora sonrası</dt><dd>{puanYazisi(p.doktoraSonrasi)}</dd></div> : null}
        <div>
          <dt>Uzman doğrulaması</dt>
          <dd>{veri.uzman_puan != null ? puanYazisi(Number(veri.uzman_puan)) : <span className="dozet-yok">Henüz yok</span>}</dd>
          {veri.uzman_puan != null && veri.uzman_ad ? <dd className="dozet-kriter">{veri.uzman_ad} · ön puandan ayrı kayıtlı</dd> : null}
        </div>
      </dl>
      {dogrulandi ? (
        <p className="dozet-kriter">
          Kriter seti: <b>{p.kriter.ad} · sürüm {p.kriter.surum}</b>{p.hesap ? (p.hesap.setDurumu === "dogrulandi" ? (durum === "dogrulandi" ? " · uzman onaylı" : " · onaylı (başka dönem)") : " · ÜAK PDF'inden çıkarıldı, uzman onayı bekliyor") : ""}
          {pdf ? <> · Kaynak: <a href={pdf.url} target="_blank" rel="noopener noreferrer">{pdf.ad}</a></> : null}
        </p>
      ) : null}
      {dogrulandi ? (
        <div className="dozet-tablo">
          <table className="dozet-bent">
            <thead><tr><th>Madde</th><th>ÜAK bendi</th><th>Puan</th></tr></thead>
            <tbody>
              {p.maddeler.map((m) => {
                const d = p.hesap?.dayanaklar[`madde:${m.kod}`];
                return (
                  <tr key={m.kod} data-durum={m.disarida || m.inceleme ? "eksik" : "tamam"}>
                    <td data-label="Madde"><b>{m.ad}</b></td>
                    <td data-label="ÜAK bendi">{d?.bent ?? "—"}{d?.url && d.sayfa ? <> · <a href={pdfAdresi(d.url, d.sayfa)} target="_blank" rel="noopener noreferrer">s. {d.sayfa}</a></> : null}</td>
                    <td data-label="Puan">
                      {m.disarida ? <><DurumEtiketi ton="warning" title={m.disarida}>Dışarıda</DurumEtiketi> <small>olası {puanYazisi(m.olasi ?? 0)}</small></>
                        : <><b>{puanYazisi(m.sayilan)}</b>{m.tavan != null ? <small> / tavan {puanYazisi(m.tavan)}</small> : null}{m.inceleme ? <> <DurumEtiketi ton="warning" title={m.inceleme}>İnceleme</DurumEtiketi></> : null}</>}
                    </td>
                  </tr>
                );
              })}
              <tr className="dozet-toplam">
                <td data-label="Madde"><b>Toplam</b></td>
                <td data-label="ÜAK bendi">{p.disarida?.length ? `${p.disarida.length} madde toplama girmedi` : "—"}</td>
                <td data-label="Puan"><b>{puanYazisi(p.toplam)}</b></td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
      {sart.length ? (
        <div className="dozet-kosullar">
          <div>
            <p className="dozet-eksik-bas">Sağlanan koşullar</p>
            {sart.some((c) => c.karsilaniyor && !c.inceleme) ? (
              <ul className="dozet-saglanan">{sart.filter((c) => c.karsilaniyor && !c.inceleme).map((c) => <li key={c.kod}>{c.ad} · {c.mevcut}</li>)}</ul>
            ) : <p className="dozet-kriter">Yok</p>}
          </div>
          <div>
            <p className="dozet-eksik-bas">Eksik ya da incelemede</p>
            {sart.some((c) => !c.karsilaniyor || c.inceleme) ? (
              <ul className="dozet-eksikler" aria-label="Eksikler">
                {sart.filter((c) => !c.karsilaniyor || c.inceleme).map((c) => <li key={c.kod}>{c.ad}{c.eksik ? ` · eksik ${c.eksik}` : ""}{c.inceleme ? ` · ${c.inceleme}` : ""}</li>)}
              </ul>
            ) : <p className="dozet-tamam">Ön değerlendirmede eksik görünmüyor.</p>}
          </div>
        </div>
      ) : null}
      {dogrulandi && durum && p.hesap ? <DocentlikDayanak p={p} durum={durum} uyariYok /> : null}
      {veri.teslim ? <AdayBilgileri b={veri.teslim} /> : null}
      {/* Rapor (14.12.2026): teslim edilmiş formda, kriter beklense de açılır — rapor "Kriter doğrulaması
          bekleniyor" ve ek soruları gösterir; satışçı eksikleri doğrulamayı beklemeden sorabilir. */}
      {baglanti ? (
        <div className="dozet-eylem">
          {veri.teslim_at ? <DugmeBaglanti href={`/panel/docentlik/${veri.id}/rapor`} boyut="sik">Raporu aç</DugmeBaglanti> : null}
          {veri.teslim_at ? <DugmeBaglanti href={`/panel/docentlik/${veri.id}/rapor/pdf`} tur="ikincil" boyut="sik" download>PDF indir</DugmeBaglanti> : null}
          {yenilenir ? (
            <form action={onHesabiYenile}>
              <input type="hidden" name="form_id" value={veri.id} />
              <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Hesaplanıyor…">{dogrulandi ? "Yeniden hesapla" : "Şimdi hesapla"}</GonderDugmesi>
            </form>
          ) : null}
          <Link href={`/panel/docentlik/${veri.id}`} className="dozet-ac">Ön değerlendirmeyi aç</Link>
        </div>
      ) : null}
    </div>
  );
}

/* Adayın formda girdiği bilgiler (15.12.2026): puanı okuyan, hangi beyana dayandığını aynı kartta görür. */
function AdayBilgileri({ b }: { b: AdayBeyani }) {
  const k = b.kisisel;
  const satirlar: [string, string][] = ([
    ["Unvan · kurum", [k.unvan, k.kurum, k.bolum].filter(Boolean).join(" · ")],
    ["Doktora", [k.doktora_kurum, gunYazisi(k.doktora_tarihi)].filter(Boolean).join(" · ")],
    ["Bilim alanı", b.basvuru.bilim_alani ?? ""],
    ["Aday türü", b.basvuru.aday_turu ? ad(ADAY_TURLERI, b.basvuru.aday_turu) : ""],
    ["Atıf", `WoS ${b.atif.wos} · Scopus ${b.atif.scopus} · BKCI ${b.atif.bkci} · TR Dizin ${b.atif.trd} · diğer ${b.atif.diger}${b.atif.teyit ? " · teyitli" : ""}`],
    ["Ders", [`${b.ders.yariyil} yarıyıl`, b.ders.yillik_yil ? `${b.ders.yillik_yil} yıllık` : "", b.ders.kadro_yil ? `${b.ders.kadro_yil} yıl kadro` : ""].filter(Boolean).join(" · ")],
    ["Yabancı dil", b.dil.tur ? `${ad(DIL_SINAVLARI, b.dil.tur)} · ${puanYazisi(b.dil.puan)}` : "Beyan edilmedi"],
    ["Faaliyetler", FAALIYET_ALANLARI.filter(([x]) => b.faaliyet[x] > 0).map(([x, e]) => `${e}: ${b.faaliyet[x]}`).join(" · ")],
    ["Patentler", (b.patentler ?? []).map((x) => `${ad(PATENT_TURLERI, x.tur)} (${x.kisi} buluşçu)`).join(" · ")],
  ] as [string, string][]).filter(([, v]) => v);
  return (
    <details className="dozet-aday">
      <summary>Adayın girdiği bilgiler · {b.yayinlar.length} yayın</summary>
      <dl>{satirlar.map(([e, v]) => <div key={e}><dt>{e}</dt><dd>{v}</dd></div>)}</dl>
      {b.yayinlar.length ? (
        <ol>
          {b.yayinlar.map((y, i) => (
            <li key={i}>{y.baslik} — {ad(YAYIN_TURLERI, y.tur)} · {ad(INDEKSLER, y.indeks)}{y.q ? ` Q${y.q}` : ""} · {y.yazar_sayisi} yazar{y.kitap ? ` · ${y.kitap}` : ""}{y.toplanti ? ` · ${y.toplanti}` : ""}{y.tarih ? ` · ${gunYazisi(y.tarih)}` : ""}</li>
          ))}
        </ol>
      ) : null}
    </details>
  );
}
