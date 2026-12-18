import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DurumEtiketi, DugmeBaglanti, Girdi, MetinAlani, OnayKutusu, Secim } from "../../../components/ui";
import { GonderDugmesi } from "../../../components/gonder-dugmesi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { kimlikMi } from "@/lib/kimlik";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import { docentlikBaglami, KRITER_SUTUNLARI, kriterBelgeleri, kriterUzmanlari, type KriterSetiSatiri } from "@/lib/docentlik/erisim";
import { donemAdi, kriterDonemSecenekleri, TEMEL_ALANLAR } from "@/lib/docentlik/beyan";
import { kurallariDenetle, puanYazisi, type KriterKurallari, type OnPuan } from "@/lib/docentlik/puan";
import { kaynaklariDenetle, kurallarinKaynaklari, type KaynakSonucu } from "@/lib/docentlik/kaynak-denetimi";
import { cozulmemisDesteklenmeyen, kuralDegeri, SET_DURUM_ADI, SET_DURUM_TONU } from "@/lib/docentlik/kriter-durumu";
import { surumFarki, type FarkSatiri } from "@/lib/docentlik/surum-farki";
import { sayfaKapsami } from "@/lib/docentlik/sayfa-kapsami";
import { KuralListesi, OnayFormu, setGorunumu, TaslakCekmecesi } from "../../kriter-setleri";
import { desteklenmeyenCoz, kriterDonemiDogrula, kriterIncelemeyeGonder } from "../../kriter-actions";
import { TabloBasligi } from "../../../crm/tablo/tablo-basligi";
import { KayitMenusu } from "../../../crm/kayit-menusu/kayit-menusu";
import "../../../crm/crm.css";
import "../../../crm/kayit-detay/kayit-detay.css";
import "../../../components/kayit-formu.css";
import "../../docentlik.css";
import "./kriter-inceleme.css";

export const metadata: Metadata = { title: "Kriter seti incelemesi" };

/* Sayfa 1'in genel hesaplama kuralları: kabulde ayrı ayrı gösterilen beş kural (toplam, doktora sonrası + hariç, tez yayınları, tek bölüm, yazar payı). */
const GENEL_YERLER = ["kosul:toplam", "kosul:doktora_sonrasi", "haric", "genel:tez_yayinlari", "genel:tek_bolum", "ortak_yazarlik"];

type Duzeltme = { yer?: string; etiket?: string; degisiklikler?: { alan: string; eski: unknown; yeni: unknown }[]; notu?: string; ad?: string | null; at?: string };
type FormSatiri = { id: string; aday_ad: string; donem: string | null; teslim_at: string | null; deneme: boolean; on_puan: OnPuan | null };

/*
  KRİTER SETİ İNCELEME SAYFASI (15.12.2026). Personel akışının ikinci ve
  üçüncü adımı: PDF yüklendikten sonra taslak burada açılır.

  Eskiden set yalnızca listenin sağ çekmecesinde okunuyordu: dönem
  "PDF'in dönemi" diye elle seçiliyordu ve belgede yazmasa da kaydediliyordu,
  önceki dönemle farkı görmenin yolu yoktu, bir puanı düzeltmek bütün JSON'u
  yeniden yazmak demekti. Burada:
    - Dönem PDF'te yazmıyorsa personel ÜAK duyurusundan doğrular (tahmin
      yok); doğrulanmadan uzmana gönderilemez.
    - Her kural ÜAK bendi, puan/koşul, PDF sayfası ve alıntıyla yan yana;
      okunamayan, çelişkili ve motorun desteklemediği kurallar işaretli ve
      çözülene kadar onay kapalı (veritabanı da kilitli).
    - Yeni dönem taslağı önceki sete bağlıysa eklenen / değişen / kaldırılan
      kurallar listelenir.
    - Bu sürümle hesaplanmış raporlar kendi sürümünde kalır (form satırı
      set kimliğini ve puan anlık görüntüsünü taşır).
  JSON düzenleme yalnızca crm.docentlik.kriter'e, Teknik bölümünde.
*/
export default async function KriterIncelemesi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!kimlikMi(id)) notFound();
  const { supabase, membership, izin, userId } = await docentlikBaglami("crm.docentlik.kullan");
  const kurum = membership.organization_id;
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI).eq("id", id).eq("organization_id", kurum).maybeSingle();
  if (error) throw new Error("Kriter seti okunamadı: " + error.message);
  if (!data) notFound();
  const s = data as KriterSetiSatiri;

  const [oncekiSonuc, sonrakiSonuc, formSonuc, uzmanlar] = await Promise.all([
    s.onceki_set_id ? supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI).eq("id", s.onceki_set_id).eq("organization_id", kurum).maybeSingle() : Promise.resolve({ data: null, error: null }),
    supabase.from("docentlik_kriter_setleri").select("id,donem,surum,durum,donem_durumu").eq("organization_id", kurum).eq("onceki_set_id", s.id).order("created_at"),
    supabase.from("docentlik_formlari").select("id,aday_ad,donem,teslim_at,deneme,on_puan").eq("organization_id", kurum).eq("kriter_set_id", s.id).order("teslim_at", { ascending: false }).limit(50),
    kriterUzmanlari(supabase, kurum),
  ]);
  if (oncekiSonuc.error) throw new Error("Önceki sürüm okunamadı: " + oncekiSonuc.error.message);
  if (sonrakiSonuc.error) throw new Error("Sonraki sürümler okunamadı: " + sonrakiSonuc.error.message);
  if (formSonuc.error) throw new Error("Bu sürümle hesaplanan formlar okunamadı: " + formSonuc.error.message);
  const onceki = oncekiSonuc.data as KriterSetiSatiri | null;
  const sonrakiler = (sonrakiSonuc.data ?? []) as { id: string; donem: string; surum: number; durum: string; donem_durumu: string | null }[];
  const formlar = (formSonuc.data ?? []) as FormSatiri[];

  const kurallar = kurallariDenetle(s.kurallar).kurallar as KriterKurallari | null;
  const belgeler = kurallar ? await kriterBelgeleri(supabase, kurum, kurallarinKaynaklari(kurallar).map((y) => y.kaynak?.url ?? "")) : [];
  const g = setGorunumu(s, kurallar ? kaynaklariDenetle(kurallar, belgeler) : null);
  const { kod, denetim, incelemeler, ozet, engel } = g;
  /* İşlenen sayfalar (15.12.2026): ArvoAI'nın sayfa raporu + kaynakların sayfası; kurala bağlanmayan hüküm sayfası "incelemede" kalır. */
  const sayfalar = kurallar ? sayfaKapsami(kurallar, belgeler) : [];
  const islenen = sayfalar.filter((x) => x.durum === "islendi").length;

  const uzman = uzmanlar.some((u) => u.user_id === userId);
  const kriterYoneticisi = izin("crm.docentlik.kriter");
  const taslak = s.durum === "taslak";
  const duzeltilebilir = taslak && kod !== "deneme" && (uzman || kriterYoneticisi);
  const incelenebilir = uzman && kod === "uzman_incelemesi";
  const onaylanabilir = incelenebilir && !engel;
  const oncekiKurallar = onceki ? (kurallariDenetle(onceki.kurallar).kurallar as KriterKurallari | null) : null;
  const fark = oncekiKurallar && kurallar ? surumFarki(oncekiKurallar, kurallar) : null;
  const acikDestek = cozulmemisDesteklenmeyen(kurallar);
  const isaretli = denetim?.sonuclar.filter((r) => r.kaynak?.belirsiz || r.kaynak?.celiski) ?? [];
  const sorunluKaynak = denetim?.sonuclar.filter((r) => r.durum !== "tamam") ?? [];
  const genel = GENEL_YERLER.map((y) => denetim?.sonuclar.find((r) => r.yer === y)).filter((r): r is KaynakSonucu => Boolean(r));
  const duzeltmeler = (Array.isArray(s.duzeltmeler) ? s.duzeltmeler : []) as Duzeltme[];
  const donemYazisi = s.donem_durumu === "dogrulanacak" ? "Doğrulanmalı" : donemAdi(s.donem);
  const kanit = s.donem_kaniti as { kaynak?: string; sayfa?: number; metin?: string; url?: string; ad?: string | null } | null;
  const pdf = kurallar?.cikarim?.pdfler?.[0];

  const adim = (n: 1 | 2 | 3): "tamam" | "simdi" | "bekliyor" => {
    if (n === 1) return "tamam";
    if (n === 2) return s.incelemeye_gonderildi_at || !s.kaynak_sha256 || kod === "onayli" || kod === "eski" ? "tamam" : "simdi";
    return kod === "onayli" || kod === "eski" ? "tamam" : kod === "uzman_incelemesi" || kod === "donem_belgesi" ? "simdi" : "bekliyor";
  };

  return (
    <main className="talep dct dct-ki">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker"><Link href="/panel/docentlik?sekme=kriterler">← KRİTER SETLERİ</Link></small>
          <h1>{s.temel_alan}{s.tablo_no ? ` · Tablo ${s.tablo_no}` : ""} · sürüm {s.surum}</h1>
          <p className="dct-alt">
            <DurumEtiketi ton={SET_DURUM_TONU[kod]}>{SET_DURUM_ADI[kod]}</DurumEtiketi>
            <span>Dönem: {donemYazisi}</span>
            {onceki ? <span>Önceki: <Link href={`/panel/docentlik/kriter/${onceki.id}`}>{donemAdi(onceki.donem)} · sürüm {onceki.surum}</Link></span> : null}
          </p>
        </div>
        {kriterYoneticisi && taslak ? (
          <div className="talep-bas-eylem">
            <TaslakCekmecesi baslik="Teknik: JSON'u düzenle" temelAlanlar={[...TEMEL_ALANLAR]} donemler={kriterDonemSecenekleri(todayInIstanbul()).map((d) => ({ deger: d, ad: donemAdi(d) }))} kaynak={s} />
          </div>
        ) : null}
      </header>

      {s.kaynak_sha256 ? (
        <ol className="dct-ki-adimlar" aria-label="Akış">
          {(["PDF yüklendi", "Taslağı incele", "Uzman onayı"] as const).map((ad, i) => {
            const d = adim((i + 1) as 1 | 2 | 3);
            return <li key={ad} data-durum={d} aria-current={d === "simdi" ? "step" : undefined}><b>{i + 1}</b><span>{ad}</span></li>;
          })}
        </ol>
      ) : null}

      <section className="panel-card dct-kart" aria-label="Belge kimliği">
        <h2>Belge kimliği</h2>
        <dl className="dct-detay-ozet">
          <div><dt>Temel alan</dt><dd>{s.temel_alan}</dd></div>
          <div><dt>Tablo</dt><dd>{s.tablo_no ? `Tablo ${s.tablo_no}` : "—"}</dd></div>
          <div><dt>Başvuru dönemi</dt><dd>{donemYazisi}{s.donem_durumu === "pdf" ? <DurumEtiketi ton="success">PDF&apos;te yazıyor</DurumEtiketi> : s.donem_durumu === "dogrulandi" ? <DurumEtiketi ton="info">Personel doğruladı</DurumEtiketi> : s.donem_durumu === "dogrulanacak" ? <DurumEtiketi ton="warning">PDF&apos;te yazmıyor</DurumEtiketi> : null}</dd></div>
          <div><dt>Kaynak PDF</dt><dd>{kurallar?.belge ? <a href={kurallar.belge.tablo_url} target="_blank" rel="noreferrer">{pdf?.ad ?? kurallar.belge.ad}</a> : s.kaynak_adi ?? "—"}{pdf ? <small className="dct-ki-sha">{pdf.sayfa_sayisi} sayfa · SHA-256 {pdf.sha256.slice(0, 12)}…</small> : null}</dd></div>
          <div><dt>Çıkarım</dt><dd>{kurallar?.cikarim ? `${kurallar.cikarim.saglayici} · ${istanbulDateTime(kurallar.cikarim.tarih, { dateStyle: "medium", timeStyle: "short" })}` : "Elle hazırlandı"}</dd></div>
          <div><dt>Gönderim</dt><dd>{s.incelemeye_gonderildi_at ? `${s.incelemeye_gonderen_ad ?? "Personel"} · ${istanbulDateTime(s.incelemeye_gonderildi_at, { dateStyle: "medium", timeStyle: "short" })}` : s.kaynak_sha256 ? "Henüz gönderilmedi" : "—"}</dd></div>
          <div><dt>Onay</dt><dd>{s.dogrulama_at ? `${s.dogrulayan_ad ?? "—"} · ${istanbulDateTime(s.dogrulama_at, { dateStyle: "medium", timeStyle: "short" })}` : "Onaylanmadı"}</dd></div>
        </dl>
        {kanit?.metin ? <p className="dct-not" data-ton="tamam">Dönem kanıtı: {kanit.kaynak === "pdf" ? `PDF s. ${kanit.sayfa}` : "ÜAK duyurusu"} · “{kanit.metin}”{kanit.url ? <> · <a href={kanit.url} target="_blank" rel="noreferrer">duyuru</a></> : null}</p> : null}
        {kurallar?.belge?.not ? <p className="dct-set-belge-not">{kurallar.belge.not}</p> : null}
      </section>

      {sayfalar.length ? (
        <section className="panel-card dct-kart" aria-label="İşlenen sayfalar">
          <h2>İşlenen sayfalar <small>{islenen}/{sayfalar.length}</small></h2>
          <p className="dct-not" data-ton={islenen === sayfalar.length ? "tamam" : "bekliyor"}>
            {islenen === sayfalar.length
              ? "PDF'in her sayfası okundu; tablolar, dipnotlar ve genel hükümler kurallara bağlandı."
              : "Okunamayan ya da anlamı belirsiz hüküm içeren sayfalar incelemede; ilgili hükümler aşağıda Puan motorunun hesaplamadığı kurallar listesinde."}
          </p>
          <div className="dct-tablo">
            <table className="crm-data-table dct-ki-sayfalar">
              <thead><tr><th>Sayfa</th><th>ArvoAI okuması</th><th>Kural</th><th>Durum</th></tr></thead>
              <tbody>
                {sayfalar.map((x) => (
                  <tr key={`${x.url}#${x.sayfa}`} data-durum={x.durum === "islendi" ? "tamam" : "eksik"}>
                    <td data-label="Sayfa"><a href={`${x.url}#page=${x.sayfa}`} target="_blank" rel="noreferrer">s. {x.sayfa}</a>{sayfalar.some((y) => y.url !== x.url) ? <small>{x.ad}</small> : null}</td>
                    <td data-label="ArvoAI okuması">{x.okuma?.ozet || "Sayfa raporu yok"}{x.okuma?.icerik.length ? <small>{x.okuma.icerik.join(" · ")}</small> : null}</td>
                    <td data-label="Kural">{x.kural}</td>
                    <td data-label="Durum">
                      <DurumEtiketi ton={x.durum === "islendi" ? "success" : "warning"}>{x.durum === "islendi" ? "İşlendi" : "İncelemede"}</DurumEtiketi>
                      {x.neden ? <small>{x.neden}</small> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {s.donem_durumu === "dogrulanacak" && taslak ? (
        <section className="panel-card dct-kart" aria-label="Dönem doğrulaması">
          <h2>Başvuru dönemini doğrulayın</h2>
          <p className="dct-not" data-ton="bekliyor">Bu PDF&apos;te başvuru dönemi yazmıyor; dönem tahmin edilmez. Tablonun hangi dönem için geçerli olduğunu ÜAK duyurusundan doğrulayın. Dönem doğrulanmadan taslak uzmana gönderilemez ve hiçbir dönemin puanlamasında kullanılmaz.</p>
          <form action={kriterDonemiDogrula} className="panel-form kayit-formu dct-form">
            <input type="hidden" name="set_id" value={s.id} />
            <div className="dct-ikili">
              <Secim etiket="Başvuru dönemi" name="donem" defaultValue="" required>
                <option value="">Seçin</option>
                {kriterDonemSecenekleri(todayInIstanbul()).map((d) => <option key={d} value={d}>{donemAdi(d)}</option>)}
              </Secim>
              <Girdi etiket="ÜAK duyurusunun adresi" name="donem_belgesi_url" type="url" required maxLength={500} placeholder="https://www.uak.gov.tr/…" />
            </div>
            <label className="dct-onay"><OnayKutusu name="dogruladim" required /> <span>Bu tablonun seçtiğim dönem için geçerli olduğunu ÜAK duyurusundan doğruladım.</span></label>
            <div className="kayit-formu-eylem">
              <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Kaydediliyor…">Dönemi doğrula</GonderDugmesi>
            </div>
          </form>
        </section>
      ) : null}

      {kod !== "deneme" && taslak ? (
        <section className="panel-card dct-kart" aria-label="İşaretler">
          <h2>Onayı engelleyenler</h2>
          <ul className="dct-ki-isaretler">
            <li data-ton={sorunluKaynak.length ? "uyari" : "tamam"}><b>{sorunluKaynak.length}</b> kuralın kaynağı PDF&apos;te doğrulanamadı</li>
            <li data-ton={isaretli.length ? "uyari" : "tamam"}><b>{isaretli.length}</b> kural okunamadı ya da çelişkili</li>
            <li data-ton={acikDestek.length ? "uyari" : "tamam"}><b>{acikDestek.length}</b> kural puan motorunca desteklenmiyor, çözülmedi</li>
            <li data-ton={ozet?.inceleme ? "uyari" : "tamam"}><b>{ozet?.inceleme ?? 0}</b> kural uzman incelemesi bekliyor</li>
          </ul>
          {engel ? <p className="dct-not" data-ton="bekliyor">Onay kapalı: {engel}</p> : <p className="dct-not" data-ton="tamam">Onaya hazır.</p>}
          {kod === "personel_incelemesi" ? (
            <form action={kriterIncelemeyeGonder} className="dct-ki-gonder">
              <input type="hidden" name="set_id" value={s.id} />
              <p className="dct-alan-not">Kuralları kaynaklarıyla gözden geçirdiyseniz taslağı atanmış kriter onay uzmanına gönderin. Uzman kural kural inceler, düzeltir ve onaylar.</p>
              <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Gönderiliyor…">Uzman onayına gönder</GonderDugmesi>
            </form>
          ) : kod === "donem_dogrulama" ? <p className="dct-alan-not">Uzman onayına göndermek için önce dönemi doğrulayın.</p> : null}
          {kod === "uzman_incelemesi" && !uzman ? <p className="dct-alan-not">Kuralları yalnızca atanmış kriter onay uzmanı ({uzmanlar.map((u) => u.uzman_ad ?? "Personel").join(", ") || "atanmadı"}) inceler ve onaylar.</p> : null}
        </section>
      ) : null}

      {genel.length ? (
        <section className="panel-card dct-kart" aria-label="Genel hesaplama kuralları">
          <h2>Genel hesaplama kuralları</h2>
          <div className="dct-kural-tablo-kap">
            {/* 17.12.2026: CRM tablo başlığı ve dişli (kaynağı aç), kural listesiyle (kriter-setleri.tsx → KuralListesi) aynı standart. */}
            <table className="crm-data-table dct-kaynak-tablo dct-kural-tablo">
              <TabloBasligi sutunlar={[{ anahtar: "bent", ad: "ÜAK bendi" }, { anahtar: "puan", ad: "Puan / koşul" }, { anahtar: "sayfa", ad: "Sayfa" }, { anahtar: "alinti", ad: "Kaynak alıntısı" }, { anahtar: "denetim", ad: "Kaynak denetimi" }]} />
              <tbody>
                {genel.map((r) => (
                  <tr key={r.yer} data-yer={r.yer}>
                    <td data-label="ÜAK bendi"><b>{r.kaynak?.bent ?? "Bent yok"}</b><small>{r.etiket}</small></td>
                    <td data-label="Puan / koşul">{kurallar ? kuralDegeri(kurallar, r.yer) : "—"}</td>
                    <td data-label="Sayfa">{r.kaynak ? <a href={`${r.kaynak.url}#page=${r.kaynak.sayfa}`} target="_blank" rel="noreferrer">s. {r.kaynak.sayfa}</a> : "—"}</td>
                    <td data-label="Kaynak alıntısı">{r.kaynak?.alinti ? <q className="dct-alinti">{r.kaynak.alinti}</q> : "—"}</td>
                    <td data-label="Kaynak denetimi"><DurumEtiketi ton={r.durum === "tamam" ? "success" : "danger"}>{r.durum === "tamam" ? "PDF'te bulundu" : "Bulunamadı"}</DurumEtiketi></td>
                    <td className="crm-table-actions">
                      {r.kaynak?.url ? <KayitMenusu kayit={{ tur: "docentlik", id: `${s.id}:${r.yer}`, no: r.kaynak.bent || r.yer, musteri: r.etiket, konu: r.etiket, detay: "", talepId: "" }}
                        eylemler={[{ anahtar: "ekstre", etiket: `Kaynağı aç (s. ${r.kaynak.sayfa})`, ton: "normal", href: `${r.kaynak.url}#page=${r.kaynak.sayfa}`, yeniSekme: true }]} /> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {fark ? (
        <section className="panel-card dct-kart" aria-label="Sürüm farkı">
          <h2>Önceki sürümle fark</h2>
          <p className="dct-alan-not">Önceki: <Link href={`/panel/docentlik/kriter/${onceki!.id}`}>{onceki!.temel_alan} · {donemAdi(onceki!.donem)} · sürüm {onceki!.surum}</Link> ({SET_DURUM_ADI[setGorunumu(onceki!, null).kod]}){oncekiKurallar?.belge ? <> · <a href={oncekiKurallar.belge.tablo_url} target="_blank" rel="noreferrer">önceki dönem PDF&apos;i</a></> : null}. {fark.ayni} kural aynı.</p>
          <FarkTablosu baslik="Eklenen" ton="success" satirlar={fark.eklenen} />
          <FarkTablosu baslik="Değişen" ton="warning" satirlar={fark.degisen} />
          <FarkTablosu baslik="Kaldırılan" ton="danger" satirlar={fark.kaldirilan} />
        </section>
      ) : null}

      {kurallar?.desteklenmeyen?.length ? (
        <section className="panel-card dct-kart" aria-label="Motorun desteklemediği kurallar">
          <h2>Puan motorunun hesaplamadığı kurallar <small>{kurallar.desteklenmeyen.length}</small></h2>
          <p className="dct-alan-not">Bu kurallar ön puana girmez. Uzman her biri için “elle değerlendirilir” (raporda uzmanın bakacağı not) ya da “kapsam dışı” der; çözülmeyen kural kaldıkça set onaylanamaz.</p>
          <ul className="dct-ki-destek">
            {kurallar.desteklenmeyen.map((d) => (
              <li key={d.kod} data-cozuldu={d.cozum ? "evet" : undefined}>
                <div className="dct-ki-destek-metin">
                  <b>{d.ad}</b>
                  <span>{d.aciklama}</span>
                  {d.kaynak ? <small>{d.kaynak.bent} · <a href={`${d.kaynak.url}#page=${d.kaynak.sayfa}`} target="_blank" rel="noreferrer">s. {d.kaynak.sayfa}</a>{d.kaynak.alinti ? <> · <q className="dct-alinti">{d.kaynak.alinti}</q></> : null}</small> : null}
                  {d.cozum ? <small className="dct-ki-cozum">{d.cozum.karar === "elle" ? "Elle değerlendirilir" : "Kapsam dışı"} · {d.cozum.notu}{d.cozum.ad ? ` · ${d.cozum.ad}` : ""}</small> : null}
                </div>
                <div className="dct-ki-destek-eylem">
                  <DurumEtiketi ton={d.cozum ? "success" : "warning"}>{d.cozum ? "Çözüldü" : "Çözülmedi"}</DurumEtiketi>
                  {uzman && taslak ? (d.cozum ? (
                    <form action={desteklenmeyenCoz}>
                      <input type="hidden" name="set_id" value={s.id} /><input type="hidden" name="kod" value={d.kod} /><input type="hidden" name="karar" value="sil" />
                      <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Geri alınıyor…" ariaLabel={`${d.ad} kararını geri al`}>Kararı geri al</GonderDugmesi>
                    </form>
                  ) : (
                    <details className="dct-uyusmaz">
                      <summary className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })}>Çöz</summary>
                      <form action={desteklenmeyenCoz} className="dct-uyusmaz-form">
                        <input type="hidden" name="set_id" value={s.id} /><input type="hidden" name="kod" value={d.kod} />
                        <Secim etiket="Karar" name="karar" defaultValue="" required>
                          <option value="">Seçin</option>
                          <option value="elle">Elle değerlendirilir</option>
                          <option value="kapsam_disi">Kapsam dışı</option>
                        </Secim>
                        <MetinAlani etiket="Gerekçe" name="notu" rows={2} maxLength={500} required />
                        <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Kaydediliyor…">Kararı kaydet</GonderDugmesi>
                      </form>
                    </details>
                  )) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="panel-card dct-kart" aria-label="Kurallar">
        <h2>Kurallar ve kaynakları {ozet ? <small>{ozet.toplam}</small> : null}</h2>
        {kurallar && denetim && ozet ? (
          <KuralListesi setId={s.id} kurallar={kurallar} denetim={denetim} incelemeler={incelemeler} ozet={ozet} incelenebilir={incelenebilir} gosterUzman={kod !== "deneme"} duzeltilebilir={duzeltilebilir} />
        ) : <p className="dct-not" data-ton="bekliyor">Kurallar okunamıyor.</p>}
        {onaylanabilir ? <OnayFormu set={s} belge={kurallar?.belge?.ad ?? null} /> : null}
      </section>

      {duzeltmeler.length ? (
        <section className="panel-card dct-kart" aria-label="Düzeltme geçmişi">
          <h2>Düzeltme geçmişi <small>{duzeltmeler.length}</small></h2>
          <ul className="dct-ki-gecmis">
            {[...duzeltmeler].reverse().map((d, i) => (
              <li key={i}>
                <b>{d.etiket ?? d.yer}</b>
                <span>{(d.degisiklikler ?? []).map((x) => `${x.alan}: ${x.eski ?? "—"} → ${x.yeni ?? "—"}`).join(" · ")}</span>
                <small>{d.ad ?? "—"}{d.at ? ` · ${istanbulDateTime(d.at, { dateStyle: "medium", timeStyle: "short" })}` : ""}{d.notu ? ` — ${d.notu}` : ""}</small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="panel-card dct-kart" aria-label="Bu sürümle hesaplanan raporlar">
        <h2>Bu sürümle hesaplanan raporlar <small>{formlar.length}</small></h2>
        {sonrakiler.length ? <p className="dct-alan-not">Bu sürümden türeyen: {sonrakiler.map((x, i) => <span key={x.id}>{i ? ", " : ""}<Link href={`/panel/docentlik/kriter/${x.id}`}>{x.donem_durumu === "dogrulanacak" ? "dönem doğrulanmalı" : donemAdi(x.donem)} · sürüm {x.surum}</Link></span>)}. Buradaki raporlar yeni sürümle yeniden hesaplanmaz; kendi sürümlerinde kalır.</p> : null}
        {formlar.length ? (
          <ul className="dct-ki-raporlar">
            {formlar.map((f) => (
              <li key={f.id}>
                <Link href={`/panel/docentlik/${f.id}`}>{f.aday_ad}</Link>
                <span>{donemAdi(f.donem)}{f.deneme ? " · deneme" : ""}</span>
                <span className="dct-sayi">{typeof f.on_puan?.toplam === "number" ? puanYazisi(f.on_puan.toplam) : "—"}</span>
                <small>{f.on_puan?.kriter ? `${f.on_puan.kriter.ad} · sürüm ${f.on_puan.kriter.surum}` : ""}</small>
                <DugmeBaglanti href={`/panel/docentlik/${f.id}/rapor`} boyut="sik" tur="ikincil">Rapor</DugmeBaglanti>
              </li>
            ))}
          </ul>
        ) : <p className="dct-alan-not">Bu sürümle henüz puanlanmış form yok.</p>}
      </section>
    </main>
  );
}

function FarkTablosu({ baslik, ton, satirlar }: { baslik: string; ton: "success" | "warning" | "danger"; satirlar: FarkSatiri[] }) {
  return (
    <div className="dct-ki-fark" data-tur={ton}>
      <h3><DurumEtiketi ton={ton}>{baslik}</DurumEtiketi> <small>{satirlar.length}</small></h3>
      {satirlar.length ? (
        <table className="dct-kaynak-tablo">
          <thead><tr><th>Kural</th><th>Önceki sürüm</th><th>Bu sürüm</th></tr></thead>
          <tbody>
            {satirlar.map((r) => (
              <tr key={r.anahtar}><td data-label="Kural">{r.etiket}</td><td data-label="Önceki sürüm">{r.eski ?? "—"}</td><td data-label="Bu sürüm">{r.yeni ?? "—"}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className="dct-alan-not">Yok.</p>}
    </div>
  );
}
