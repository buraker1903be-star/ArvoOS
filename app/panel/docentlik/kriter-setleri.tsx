import { PanelDrawer } from "../components/panel-drawer";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { VazgecDugmesi } from "../components/vazgec-dugmesi";
import { AramaliSecici, DugmeBaglanti, DurumEtiketi, Girdi, MetinAlani, OnayKutusu, Secim, TarihAlani } from "../components/ui";
import { MobilSatir } from "../crm/table-cells";
import { SatirTiklama } from "../crm/satir-tiklama";
import { TabloBasligi } from "../crm/tablo/tablo-basligi";
import { KayitMenusu } from "../crm/kayit-menusu/kayit-menusu";
import type { KayitEylemi } from "@/lib/crm-kayit-eylemleri";
import type { Sutun } from "@/lib/tablo-tercihleri";
import { ListeSuzgeci } from "../crm/liste-suzgeci";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { donemAdi } from "@/lib/docentlik/beyan";
import { kurallariDenetle, type KriterKurallari } from "@/lib/docentlik/puan";
import type { KriterSetiSatiri, KriterUzmani } from "@/lib/docentlik/erisim";
import type { KaynakDenetimi, KaynakSonucu } from "@/lib/docentlik/kaynak-denetimi";
import {
  belirsizMi, dogrulamaOzeti, donemBelgesiNedeni, incelemeleriOku, kaynakDonemi, kuralDegeri, kuralKumesi, KUME_ADI, KUME_TONU,
  onayEngeli, ozetYazisi, SET_DURUM_ADI, SET_DURUM_SIRASI, SET_DURUM_TONU, setDurumu,
  type DogrulamaOzeti, type Incelemeler, type SetDurumKodu,
} from "@/lib/docentlik/kriter-durumu";
import { kriterSetiniDogrula, kriterTaslagiKaydet, kriterTaslagiPdften, kriterUzmaniAta, kuralIncele } from "./actions";
import { kriterPdfYukle, kuralDuzelt } from "./kriter-actions";
import { DigerIslemler, KuralDuzeltIcerigi, KurallarJsonAlani, PdfYukleFormu, SetAcDugmesi, SetCekmeceYonlendirici, type KuralDuzeltVerisi } from "./kriter-istemci";
import "../crm/crm.css";
import "../crm/crm-liste.css";
import "../components/kayit-formu.css";
import "../crm/talep-kontrolleri.css";
import "./docentlik.css";

const JSON_OLAYI = "dct-json-yeni";
const ELLE_PDF_OLAYI = "dct-elle-pdf";
export const PDF_YUKLE_OLAYI = "dct-pdf-yukle";
/** Yükleme çekmecesini adresle açar (kural düzeltme çekmecesinin "PDF yüklenmedi" yönlendirmesi). */
export const PDF_YUKLE_ADRESI = "/panel/docentlik?sekme=kriterler&islem=pdf-yukle";
const setOlayi = (id: string) => `dct-set-ac:${id}`;
const kuralDuzeltOlayi = (setId: string) => `dct-kural-duzelt:${setId}`;
const yeniSurumOlayi = (id: string) => `dct-yeni-surum:${id}`;
/* Dişli menüsünden set ayrıntısı: kriter-istemci.tsx → SetCekmeceYonlendirici adrese ?set= yazar ve çekmeceyi açar. */
const SET_ISTEK_OLAYI = "dct-set-istek";

/*
  KRİTER SETLERİ VE KURAL TABLOLARI CRM STANDARDINDA (17.12.2026): başlık
  TabloBasligi, işlemler satır sonundaki dişli menüsünde (KayitMenusu; sağa
  yapışık işlem sütunu). Eskiden "İşlemler" sütununda yan yana "İncele" /
  "Ayrıntı" / "Yeni sürüm oluştur" düğmeleri vardı ve sütun genişliği satıra
  göre değişiyordu. Satıra tıklamak yine ?set= çekmecesini açar
  (SetAcDugmesi, .satir-ac).
*/
const SET_SUTUNLARI: Sutun[] = [
  { anahtar: "set", ad: "Alan ve dönem" },
  { anahtar: "surum", ad: "Sürüm", sag: true },
  { anahtar: "durum", ad: "Durum" },
  { anahtar: "dogrulama", ad: "Kural doğrulaması" },
  { anahtar: "belge", ad: "Kaynak belge" },
];
const KURAL_SUTUNLARI: Sutun[] = [
  { anahtar: "bent", ad: "ÜAK bendi" },
  { anahtar: "puan", ad: "Puan / koşul" },
  { anahtar: "sayfa", ad: "Sayfa" },
  { anahtar: "alinti", ad: "Kaynak alıntısı" },
  { anahtar: "dogrulama", ad: "Doğrulama" },
];

export type KriterSuzgeci = { alan: string; donem: string; durum: SetDurumKodu | "" };

/** Satırın hesaplanmış hâli: tablo, çekmece ve süzgeç aynı değerleri okur. */
export type SetGorunumu = {
  s: KriterSetiSatiri;
  kod: SetDurumKodu;
  kurallar: KriterKurallari | null;
  denetim: KaynakDenetimi | null;
  incelemeler: Incelemeler;
  ozet: DogrulamaOzeti | null;
  engel: string | null;
  kaynakDonem: string | null;
};

export function setGorunumu(s: KriterSetiSatiri, denetim: KaynakDenetimi | null): SetGorunumu {
  const { kurallar } = kurallariDenetle(s.kurallar);
  const incelemeler = incelemeleriOku(s.kural_incelemeleri);
  const ozet = denetim ? dogrulamaOzeti(denetim.sonuclar, incelemeler) : null;
  return { s, kod: setDurumu(s), kurallar: kurallar as KriterKurallari | null, denetim, incelemeler, ozet, engel: onayEngeli(s, ozet), kaynakDonem: kaynakDonemi(s) };
}

/* Durum hücresinin altındaki tek satır: neden kullanımda / neden bekliyor. */
function kisaNeden(g: SetGorunumu, sonrakiSurum: number | null): string {
  if (g.kod === "onayli") return `Kullanımda · ${g.s.dogrulayan_ad ?? "uzman"}${g.s.dogrulama_at ? `, ${istanbulDateTime(g.s.dogrulama_at, { dateStyle: "medium" })}` : ""}`;
  if (g.kod === "eski") return sonrakiSurum ? `Yerine sürüm ${sonrakiSurum} onaylandı` : "Geri çekildi";
  if (g.kod === "deneme") return "Yalnızca test formlarını puanlar";
  if (g.kod === "donem_dogrulama") return "PDF'te dönem yazmıyor; personel doğrulamalı";
  if (g.kod === "personel_incelemesi") return "Personel taslağı inceleyip uzmana gönderecek";
  if (g.kod === "donem_belgesi") return g.kaynakDonem && g.kaynakDonem !== g.s.donem ? `${donemAdi(g.kaynakDonem)} belgesinden; ${donemAdi(g.s.donem)} belgesi bekleniyor` : "Dönem belgesi yüklenmedi";
  return g.engel ? `Onay kapalı: ${g.engel}` : "Onaya hazır";
}

/*
  KRİTER SETLERİ (13.12.2026; ilk ekran 14.12.2026'da yeniden). İlk
  bakışta üç şey okunur: hangi set KULLANIMDA (Onaylı), hangisi İNCELEME
  bekliyor, onay NEDEN kapalı (durumun altındaki satır). Uzun açıklamalar
  (belge notu, deneme açıklaması, çıkarım izi, kural kural kaynaklar)
  setin detay çekmecesinde; satıra tıklayınca açılır.

  Eskiden her setin altında açıklama paragrafları ve açılır kural tablosu
  vardı, üstte dört cümlelik bir bilgi notu, uzman atama kutusu ve
  aydınlatma uyarısı duruyordu: iki set ekranı dolduruyor, hangisinin
  kullanımda olduğu ancak okuyarak anlaşılıyordu.

  Onaylı set varsa ön puan o setle hesaplanır; yoksa uygun ÜAK PDF
  kurallarıyla ön hesaplama yapılır ve sonuç "PDF ile kontrol edin"
  uyarısı taşır (lib/docentlik/on-hesap). Onay ve kural incelemesi yetkisi ROL değil açık uzman atamasıdır; ikisi
  de sunucuda (işlem + veritabanı) ayrıca sorulur.
*/
export function KriterSetleri({ gorunumler, toplamSet, arvoai, duzenleyebilir, onaylayabilir, uzmanlar, atanabilir, temelAlanlar, donemler, suzgec, cikar, pdfYukleAcik = false, acikSet = null }: {
  gorunumler: SetGorunumu[];
  /** Süzgeçten önceki set sayısı (boş durum cümlesi için). */
  toplamSet: number;
  arvoai: { acik: boolean; saglayici: string; neden: string | null };
  duzenleyebilir: boolean;
  /** Oturumdaki kişi kurumun AÇIKÇA atadığı kriter onay uzmanı mı (rol yetmez). */
  onaylayabilir: boolean;
  uzmanlar: KriterUzmani[];
  atanabilir: { user_id: string; ad: string }[];
  temelAlanlar: string[];
  donemler: { deger: string; ad: string }[];
  suzgec: KriterSuzgeci;
  /** "Dönem belgesinden yeni taslak çıkar": PDF çekmecesi bu setin alanı ve hedef dönemiyle açık gelir. */
  cikar: KriterSetiSatiri | null;
  /** Adresle açılış (`?islem=pdf-yukle`): yükleme çekmecesi açık gelir. */
  pdfYukleAcik?: boolean;
  /** ?set=<kimlik>: çekmecesi açık çizilecek set (yalnızca o; ötekiler sayfaya gömülmez). */
  acikSet?: string | null;
}) {
  const sonOnayli = (s: KriterSetiSatiri) => gorunumler
    .filter((g) => g.kod === "onayli" && g.s.temel_alan === s.temel_alan && g.s.donem === s.donem && g.s.surum > s.surum)
    .map((g) => g.s.surum)[0] ?? null;
  const ornek = gorunumler.find((g) => g.kod === "onayli")?.s ?? gorunumler.find((g) => g.s.tur === "resmi")?.s ?? gorunumler[0]?.s ?? null;
  const suzgecVar = Boolean(suzgec.alan || suzgec.donem || suzgec.durum);
  return (
    <section className="panel-card talep-bilgi dct-kriterler" aria-label="Kriter setleri">
      <div className="dct-kriter-bas">
        <p className="dct-kriter-alt">Onaylı set varsa hesaplama bu setle yapılır. Onaylı set yoksa uygun ÜAK PDF kurallarıyla ön hesaplama yapılır ve sonuçta ‘PDF ile kontrol edin’ uyarısı gösterilir. {uzmanlar.length ? `Onay uzmanı: ${uzmanlar.map((u) => u.uzman_ad ?? "Personel").join(", ")}.` : "Atanmış onay uzmanı yok."}</p>
        <div className="dct-set-eylem">
          <PdfYukleCekmecesi arvoai={arvoai} acik={pdfYukleAcik} />
          {duzenleyebilir ? <UzmanCekmecesi uzmanlar={uzmanlar} atanabilir={atanabilir} /> : null}
          {duzenleyebilir ? <DigerIslemler islemler={[{ olay: ELLE_PDF_OLAYI, etiket: "PDF'ten taslak (alan ve dönem elle)" }, { olay: JSON_OLAYI, etiket: "JSON ile yeni set" }]} /> : null}
        </div>
      </div>
      {!arvoai.acik ? <p className="dct-not" data-ton="bekliyor">{arvoai.neden}</p> : null}

      <ListeSuzgeci
        eylem="/panel/docentlik"
        sekmeler={[]}
        gizli={[["sekme", "kriterler"]]}
        ekSecimler={[
          { ad: "alan", etiket: "Temel alan", deger: suzgec.alan, secenekler: [{ deger: "", etiket: "Tüm alanlar" }, ...temelAlanlar.map((a) => ({ deger: a, etiket: a }))] },
          { ad: "donem", etiket: "Başvuru dönemi", deger: suzgec.donem, secenekler: [{ deger: "", etiket: "Tüm dönemler" }, ...donemler.map((d) => ({ deger: d.deger, etiket: d.ad }))] },
          { ad: "durum", etiket: "Durum", deger: suzgec.durum, secenekler: [{ deger: "", etiket: "Tüm durumlar" }, ...SET_DURUM_SIRASI.map((k) => ({ deger: k, etiket: SET_DURUM_ADI[k] }))] },
        ]}
        temizle={suzgecVar ? "/panel/docentlik?sekme=kriterler" : null}
      />

      {gorunumler.length ? (
        <div className="talep-tablo">
          <table className="crm-data-table dct-set-tablo">
            <colgroup><col className="dct-col-set" /><col className="dct-col-surum" /><col className="dct-col-durum" /><col className="dct-col-dogrulama" /><col className="dct-col-belge" /><col className="dct-col-islem" /></colgroup>
            <TabloBasligi sutunlar={SET_SUTUNLARI} />
            <tbody>
              {gorunumler.map((g) => {
                const { s } = g;
                const neden = kisaNeden(g, sonOnayli(s));
                const belge = g.kurallar?.belge;
                return (
                  <tr key={s.id} data-durum={g.kod}>
                    <td data-label="Alan ve dönem">
                      <SetAcDugmesi olay={setOlayi(s.id)} etiket={`${s.temel_alan} · ${donemAdi(s.donem)} · sürüm ${s.surum} ayrıntısı`}>
                        <span className="crm-table-title">{s.temel_alan}</span>
                      </SetAcDugmesi>
                      <small className="dct-donemler"><span>Hedef: {s.donem_durumu === "dogrulanacak" ? "dönem doğrulanmalı" : donemAdi(s.donem)}</span>{s.tablo_no ? <span>Tablo {s.tablo_no}</span> : null}<span>Kaynak: {g.kaynakDonem ? `${donemAdi(g.kaynakDonem)} belgesi` : "belge yok"}</span></small>
                    </td>
                    <td data-label="Sürüm" className="dct-sayi">{s.surum}</td>
                    <td data-label="Durum">
                      <DurumEtiketi ton={SET_DURUM_TONU[g.kod]}>{SET_DURUM_ADI[g.kod]}</DurumEtiketi>
                      <small className="dct-neden" data-engel={g.kod !== "onayli" && g.kod !== "eski" && g.engel ? "evet" : undefined}>{neden}</small>
                    </td>
                    <td data-label="Kural doğrulaması">
                      {g.kod === "deneme" ? <span className="dct-bos">Örnek tablo</span>
                        : g.ozet ? <DogrulamaHucresi ozet={g.ozet} />
                        : <span className="dct-bekleniyor">Kurallar okunamıyor</span>}
                    </td>
                    <td data-label="Kaynak belge" className="dct-set-kaynak">
                      {belge ? <a href={belge.tablo_url} target="_blank" rel="noreferrer">{belge.ad}</a>
                        : s.kaynak_url ? <a href={s.kaynak_url} target="_blank" rel="noreferrer">{s.kaynak_adi}</a> : <span>{s.kaynak_adi ?? "—"}</span>}
                      {g.kurallar?.cikarim ? <small>{g.kurallar.cikarim.saglayici} · {g.kurallar.cikarim.pdfler.length} PDF</small> : null}
                    </td>
                    <td className="crm-table-actions">
                      <KayitMenusu kayit={{ tur: "docentlik", id: s.id, no: `${s.temel_alan} · sürüm ${s.surum}`, musteri: s.temel_alan, konu: donemAdi(s.donem), detay: `/panel/docentlik/kriter/${s.id}`, talepId: "" }}
                        eylemler={setEylemleri(s, duzenleyebilir && (g.kod === "onayli" || g.kod === "eski"))} />
                      {duzenleyebilir && (g.kod === "onayli" || g.kod === "eski") ? <TaslakCekmecesi baslik="Yeni sürüm oluştur" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} yeni acmaOlayi={yeniSurumOlayi(s.id)} /> : null}
                    </td>
                    <MobilSatir baslik={`${s.temel_alan} · ${s.donem_durumu === "dogrulanacak" ? "dönem doğrulanmalı" : donemAdi(s.donem)} · sürüm ${s.surum}`} durum={{ etiket: SET_DURUM_ADI[g.kod], ton: SET_DURUM_TONU[g.kod] }}
                      alt={[neden, g.ozet && g.kod !== "deneme" ? ozetYazisi(g.ozet) : null]} ok />
                  </tr>
                );
              })}
            </tbody>
          </table>
          <SatirTiklama />
        </div>
      ) : (
        <div className="dct-bos-durum">
          <b>{toplamSet ? "Bu süzgece uyan kriter seti yok" : "Kriter seti yok"}</b>
          <p>{toplamSet ? "Süzgeçleri değiştirin ya da temizleyin." : "ÜAK PDF'i yüklenip taslak atanmış uzmanca onaylanana kadar teslimler “Kriter doğrulaması bekleniyor” olarak kalır."}</p>
        </div>
      )}

      {/* Yalnızca adresteki set (?set=): kapalı çekmeceler artık sayfaya gömülmüyor (kriter-istemci.tsx → SetAcDugmesi). */}
      {gorunumler.filter((g) => g.s.id === acikSet).map((g) => (
        <SetDetayi key={g.s.id} g={g} onaylayabilir={onaylayabilir} duzenleyebilir={duzenleyebilir} temelAlanlar={temelAlanlar} donemler={donemler} sonrakiSurum={sonOnayli(g.s)} />
      ))}
      <SetCekmeceYonlendirici />
      {duzenleyebilir ? <ArvoaiCekmecesi arvoai={arvoai} temelAlanlar={temelAlanlar} donemler={donemler} onSecim={cikar} acmaOlayi={ELLE_PDF_OLAYI} /> : null}
      {duzenleyebilir ? <TaslakCekmecesi baslik="JSON ile yeni set" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={ornek} yeni acmaOlayi={JSON_OLAYI} /> : null}
    </section>
  );
}

/* Set satırının dişli menüsü: ayrıntı çekmecesi (?set=), PDF'li sette kaynak incelemesi sayfası, onaylı/eski sette yeni sürüm çekmecesi. */
function setEylemleri(s: KriterSetiSatiri, yeniSurum: boolean): KayitEylemi[] {
  const e: KayitEylemi[] = [{ anahtar: "ac", etiket: "Ayrıntıyı aç", ton: "normal", olay: SET_ISTEK_OLAYI, olayDetay: s.id }];
  if (s.kaynak_sha256) e.push({ anahtar: "ekstre", etiket: "Kaynak incelemesini aç", ton: "normal", href: `/panel/docentlik/kriter/${s.id}`, tamSayfa: true });
  if (yeniSurum) e.push({ anahtar: "revizyonlar", etiket: "Yeni sürüm oluştur", ton: "normal", olay: yeniSurumOlayi(s.id) });
  return e;
}

function DogrulamaHucresi({ ozet }: { ozet: DogrulamaOzeti }) {
  return (
    <span className="dct-dogrulama">
      <span className="dct-dogrulama-sayi"><b>{ozet.dogrulandi}</b>/{ozet.toplam} doğrulandı</span>
      <span className="dct-dogrulama-kume">
        {ozet.uyusmazlik ? <span data-kume="uyusmazlik">{ozet.uyusmazlik} uyuşmazlık</span> : null}
        {ozet.inceleme ? <span data-kume="inceleme">{ozet.inceleme} inceleme bekliyor</span> : null}
        {ozet.belirsiz ? <span data-kume="belirsiz">{ozet.belirsiz} belirsiz</span> : null}
      </span>
    </span>
  );
}

/*
  SETİN DETAY ÇEKMECESİ. Üstte hedef dönem ile kaynak dönem AYRI yazılır
  (Mart 2027 seti Ekim 2026 belgesinden hazırlandıysa ikisi farklıdır ve
  set "Dönem belgesi bekleniyor"da kalır). Altında kural kural ÜAK bendi,
  puan ya da koşul, belge sayfası, kaynak alıntısı, otomatik denetim ve
  uzman kararı. Süzgeç (Tümü / İncelenmemiş / Uyuşmazlık / Belirsiz)
  yalnızca CSS: seçim sunucuya gitmez, liste anında daralır.
*/
function SetDetayi({ g, onaylayabilir, duzenleyebilir, temelAlanlar, donemler, sonrakiSurum }: {
  g: SetGorunumu; onaylayabilir: boolean; duzenleyebilir: boolean; temelAlanlar: string[]; donemler: { deger: string; ad: string }[]; sonrakiSurum: number | null;
}) {
  const { s, kod, kurallar, denetim, incelemeler, ozet, engel } = g;
  const incelenebilir = onaylayabilir && kod === "uzman_incelemesi";
  const onaylanabilir = onaylayabilir && kod === "uzman_incelemesi" && !engel;
  const donemNedeni = donemBelgesiNedeni(s);
  return (
    <PanelDrawer triggerLabel="Kriter seti" tetikleyicisiz acmaOlayi={setOlayi(s.id)} yerlesim="sag" genis basaridaAcikKal baslangicAcik
      kicker="DOÇENTLİK · KRİTER SETİ" title={`${s.temel_alan} · ${donemAdi(s.donem)} · sürüm ${s.surum}`}
      baslikEki={<DurumEtiketi ton={SET_DURUM_TONU[kod]}>{SET_DURUM_ADI[kod]}</DurumEtiketi>}>
      <div className="dct-detay">
        <dl className="dct-detay-ozet">
          <div><dt>Hedef dönem</dt><dd>{donemAdi(s.donem)}</dd></div>
          <div><dt>Kaynak dönem</dt><dd>{g.kaynakDonem ? `${donemAdi(g.kaynakDonem)} belgesi` : "Belge yok"}{g.kaynakDonem && g.kaynakDonem !== s.donem ? <DurumEtiketi ton="warning">Eşleşmiyor</DurumEtiketi> : null}</dd></div>
          <div><dt>Kaynak belge</dt><dd>{kurallar?.belge ? <a href={kurallar.belge.tablo_url} target="_blank" rel="noreferrer">{kurallar.belge.ad}</a> : s.kaynak_adi ?? "—"}</dd></div>
          <div><dt>Dönem belgesi</dt><dd>{s.donem_belgesi_url ? <a href={s.donem_belgesi_url} target="_blank" rel="noreferrer">ÜAK bağlantısı</a> : "Yüklenmedi"}</dd></div>
          <div><dt>Kural doğrulaması</dt><dd>{kod === "deneme" ? "Örnek tablo (incelenmez)" : ozet ? ozetYazisi(ozet) : "Kurallar okunamıyor"}</dd></div>
          <div><dt>Onay</dt><dd>{s.dogrulama_at ? `${s.dogrulayan_ad ?? "—"} · ${istanbulDateTime(s.dogrulama_at, { dateStyle: "medium", timeStyle: "short" })}` : "Onaylanmadı"}</dd></div>
        </dl>

        {kod === "onayli" ? <p className="dct-not" data-ton="tamam">Kullanımda: {s.temel_alan} · {donemAdi(s.donem)} adayları bu sürümle puanlanır; puanlanan her form ve raporu bu sürümü kaydeder. Değişiklik “Yeni sürüm oluştur” ile başlar, bu sürüm değişmez.</p> : null}
        {kod === "eski" ? <p className="dct-not" data-ton="bilgi">{sonrakiSurum ? `Yerine sürüm ${sonrakiSurum} onaylandı.` : "Geri çekildi."} Bu sürümle puanlanmış formlar bu sürüme bağlı kalır; yeni puanlamada kullanılmaz.</p> : null}
        {kod === "deneme" ? <p className="dct-not" data-ton="bilgi">Örnek tablo: yalnızca deneme (test verisi) formlarında demo puan üretir; gerçek adayda kullanılmaz ve onaylanamaz.</p> : null}
        {donemNedeni ? (
          <div className="dct-not" data-ton="bekliyor">
            <p>{donemNedeni}</p>
            {/* Düz bağlantı (Link değil): sayfa yeniden kurulunca PDF çekmecesi baslangicAcik ile açık gelir; istemci geçişinde kurulu çekmece açılmazdı. */}
            {duzenleyebilir ? <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={`/panel/docentlik?sekme=kriterler&cikar=${s.id}`}>{donemAdi(s.donem)} PDF&apos;inden taslak çıkar</a> : null}
          </div>
        ) : null}
        {kod === "uzman_incelemesi" && engel ? <p className="dct-not" data-ton="bekliyor">Onay kapalı: {engel}</p> : null}
        {kod === "uzman_incelemesi" && !onaylayabilir ? <p className="dct-not" data-ton="bilgi">Kuralları yalnızca atanmış kriter onay uzmanı inceler ve onaylar.</p> : null}
        {kurallar?.belge?.not ? <p className="dct-set-belge-not">{kurallar.belge.not}</p> : null}
        {s.dogrulama_notu ? <p className="dct-set-belge-not">Onay notu: {s.dogrulama_notu}</p> : null}
        {kurallar?.cikarim ? <p className="dct-set-belge-not">Çıkarım: {kurallar.cikarim.saglayici} · {istanbulDateTime(kurallar.cikarim.tarih, { dateStyle: "medium", timeStyle: "short" })} · {kurallar.cikarim.pdfler.map((x) => `${x.ad} (${x.sayfa_sayisi} s.)`).join(", ")}</p> : null}

        {kurallar && denetim && ozet ? <KuralListesi setId={s.id} kurallar={kurallar} denetim={denetim} incelemeler={incelemeler} ozet={ozet} incelenebilir={incelenebilir} gosterUzman={kod !== "deneme"} /> : null}

        {onaylanabilir ? <OnayFormu set={s} belge={kurallar?.belge?.ad ?? null} /> : null}
      </div>
      {/*
        Alt çubuk (15.12.2026): setin işlemleri diğer çekmecelerdeki gibi
        yapışık tek çubukta. Eskiden düğme 70 kurallık tablonun ALTINDAYDI;
        görmek için listenin sonuna inmek gerekiyordu. Onaylı sete değişiklik
        yeni sürümle başlar; telefonda satırda İşlemler hücresi olmadığı için
        burada da.
      */}
      {/* Tam sayfa inceleme (15.12.2026): sürüm farkı, dönem doğrulaması, kural düzeltme ve bu sürümle hesaplanan raporlar orada. */}
      <div className="panel-form-actions kayit-formu-eylem talep-eylem dct-detay-cubuk">
        <DugmeBaglanti href={`/panel/docentlik/kriter/${s.id}`} boyut="sik" tur={s.durum === "taslak" ? "birincil" : "ikincil"}>İnceleme sayfasını aç</DugmeBaglanti>
      </div>
      {duzenleyebilir && (s.durum === "taslak" || kod === "onayli" || kod === "eski") ? (
        <div className="panel-form-actions kayit-formu-eylem talep-eylem dct-detay-cubuk">
          {s.durum === "taslak" ? <TaslakCekmecesi baslik="Teknik: JSON'u düzenle" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} /> : null}
          {kod === "onayli" || kod === "eski" ? <TaslakCekmecesi baslik="Yeni sürüm oluştur" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} yeni /> : null}
        </div>
      ) : null}
    </PanelDrawer>
  );
}

export function KuralListesi({ setId, kurallar, denetim, incelemeler, ozet, incelenebilir, gosterUzman, duzeltilebilir = false }: {
  setId: string; kurallar: KriterKurallari; denetim: KaynakDenetimi; incelemeler: Incelemeler; ozet: DogrulamaOzeti; incelenebilir: boolean; gosterUzman: boolean;
  /** Atanmış uzman ya da kriter yöneticisi, taslakta: satırda "Düzelt" formu. */
  duzeltilebilir?: boolean;
}) {
  const ad = `dct-suz-${setId}`;
  const secenekler: [string, string, number][] = [
    ["tumu", "Tümü", ozet.toplam], ["incelenmemis", "İncelenmemiş", ozet.incelenmemis], ["uyusmazlik", "Uyuşmazlık", ozet.uyusmazlik], ["belirsiz", "Belirsiz", ozet.belirsiz],
  ];
  return (
    <div className="dct-kurallar">
      {gosterUzman ? (
        <fieldset className="dct-kural-suzgec">
          <legend>Kuralları süz</legend>
          {secenekler.map(([deger, etiket, n]) => (
            <label key={deger}><input type="radio" name={ad} value={deger} defaultChecked={deger === "tumu"} /><span>{etiket}</span><small>{n}</small></label>
          ))}
        </fieldset>
      ) : null}
      <div className="dct-kural-tablo-kap">
        <table className="crm-data-table dct-kaynak-tablo dct-kural-tablo">
          <TabloBasligi sutunlar={KURAL_SUTUNLARI} />
          <tbody>
            {denetim.sonuclar.map((r) => (
              <KuralSatiri key={r.yer} setId={setId} r={r} deger={kuralDegeri(kurallar, r.yer)} inceleme={incelemeler[r.yer]} incelenebilir={incelenebilir} gosterUzman={gosterUzman} duzelt={duzeltilebilir ? duzeltmeVerisi(kurallar, r) : null} />
            ))}
          </tbody>
        </table>
      </div>
      {duzeltilebilir ? (
        <PanelDrawer triggerLabel="Kuralı düzelt" title="Kuralı düzelt" tetikleyicisiz acmaOlayi={kuralDuzeltOlayi(setId)} yerlesim="sag" kicker="DOÇENTLİK · KRİTER">
          <KuralDuzeltIcerigi setId={setId} eylem={kuralDuzelt} yuklemeAdresi={PDF_YUKLE_ADRESI} />
        </PanelDrawer>
      ) : null}
    </div>
  );
}

function KuralSatiri({ setId, r, deger, inceleme, incelenebilir, gosterUzman, duzelt }: {
  setId: string; r: KaynakSonucu; deger: string; inceleme: Incelemeler[string] | undefined; incelenebilir: boolean; gosterUzman: boolean; duzelt: KuralDuzeltVerisi | null;
}) {
  const kume = kuralKumesi(r, inceleme);
  const belirsiz = belirsizMi(r);
  return (
    <tr data-kume={kume} data-incelenmemis={inceleme ? undefined : "evet"} data-belirsiz={belirsiz ? "evet" : undefined} data-yer={r.yer}>
      <td data-label="ÜAK bendi"><b>{r.kaynak?.bent || "Bent yok"}</b><small>{r.etiket}</small></td>
      <td data-label="Puan / koşul">{deger}</td>
      <td data-label="Sayfa">{r.kaynak?.url ? <a href={`${r.kaynak.url}#page=${r.kaynak.sayfa}`} target="_blank" rel="noreferrer">s. {r.kaynak.sayfa}</a> : <span className="dct-bekleniyor">Kaynak yok</span>}
        {r.kaynak?.sayfa_duzeltildi ? <small className="dct-sayfa-duzeltildi" title="ArvoAI başka sayfa yazmıştı; alıntı bu sayfada bulundu">ArvoAI: s. {r.kaynak.sayfa_duzeltildi}</small> : null}</td>
      <td data-label="Kaynak alıntısı">{r.kaynak?.alinti ? <q className="dct-alinti">{r.kaynak.alinti}</q> : "—"}
        {r.kaynak?.alinti_tamamlandi ? <small className="dct-sayfa-duzeltildi" title="ArvoAI'nın alıntısı kuralın bütün sayılarını içermiyordu; PDF'in sonraki satırlarıyla tamamlandı">ArvoAI alıntısı: “{r.kaynak.alinti_tamamlandi}”</small> : null}
        {r.kaynak?.belirsiz ? <small className="dct-belirsiz">Okunamadı / belirsiz: {r.kaynak.belirsiz}</small> : null}
        {r.kaynak?.celiski ? <small className="dct-belirsiz" data-tur="celiski">Çelişkili: {r.kaynak.celiski}</small> : null}</td>
      <td data-label="Doğrulama" className="dct-kural-karar">
        {gosterUzman ? <DurumEtiketi ton={KUME_TONU[kume]}>{KUME_ADI[kume]}</DurumEtiketi> : null}
        {r.durum !== "tamam" ? <small>{r.aciklama}</small> : <small>Alıntı sayfada, sayı alıntıda</small>}
        {inceleme ? <small>Uzman: {inceleme.karar === "uygun" ? "uygun" : "uyuşmuyor"}{inceleme.ad ? ` · ${inceleme.ad}` : ""}{inceleme.notu ? ` — ${inceleme.notu}` : ""}</small> : null}
        {incelenebilir ? <IncelemeFormlari setId={setId} yer={r.yer} karar={inceleme?.karar ?? null} otomatikTamam={r.durum === "tamam"} /> : null}
      </td>
      {/* İşlem sütunu: "Kuralı düzelt" ortak sağ çekmeceyi (KuralDuzeltIcerigi) olayla açar; sayfa bağlantısı PDF'i yeni sekmede. Eskiden "Düzelt" doğrulama hücresinde inceleme düğmelerinin arasındaydı. */}
      <td className="crm-table-actions">
        {kuralEylemleri(setId, r, duzelt).length ? (
          <KayitMenusu kayit={{ tur: "docentlik", id: `${setId}:${r.yer}`, no: r.kaynak?.bent || r.yer, musteri: r.etiket, konu: r.etiket, detay: "", talepId: "" }} eylemler={kuralEylemleri(setId, r, duzelt)} />
        ) : null}
      </td>
    </tr>
  );
}

function kuralEylemleri(setId: string, r: KaynakSonucu, duzelt: KuralDuzeltVerisi | null): KayitEylemi[] {
  const e: KayitEylemi[] = [];
  if (duzelt && r.kaynak) e.push({ anahtar: "duzenle", etiket: "Kuralı düzelt", ton: "normal", olay: kuralDuzeltOlayi(setId), olayDetay: duzelt });
  if (r.kaynak?.url) e.push({ anahtar: "ekstre", etiket: `Kaynağı aç (s. ${r.kaynak.sayfa})`, ton: "normal", href: `${r.kaynak.url}#page=${r.kaynak.sayfa}`, yeniSekme: true });
  return e;
}

/*
  Kural başına inceleme. "Uygun" yalnızca otomatik denetimi tamam olan
  kuralda: alıntısı sayfada bulunmayan bir kurala "uygun" demek
  doğrulamayı hiçe sayar (veritabanı onayı yine reddederdi). "Uyuşmuyor"
  gerekçe ister; karar geri alınabilir.
*/
function IncelemeFormlari({ setId, yer, karar, otomatikTamam }: { setId: string; yer: string; karar: "uygun" | "uyusmaz" | null; otomatikTamam: boolean }) {
  const gizli = <><input type="hidden" name="set_id" value={setId} /><input type="hidden" name="yer" value={yer} /></>;
  if (karar) {
    return (
      <form action={kuralIncele} className="dct-inceleme">
        {gizli}<input type="hidden" name="karar" value="sil" />
        <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Geri alınıyor…" ariaLabel={`${yer} kararını geri al`}>Kararı geri al</GonderDugmesi>
      </form>
    );
  }
  return (
    <div className="dct-inceleme">
      {otomatikTamam ? (
        <form action={kuralIncele}>
          {gizli}<input type="hidden" name="karar" value="uygun" />
          <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Kaydediliyor…" ariaLabel={`${yer} uygun`}>Uygun</GonderDugmesi>
        </form>
      ) : null}
      <details className="dct-uyusmaz">
        <summary className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })}>Uyuşmuyor</summary>
        <form action={kuralIncele} className="dct-uyusmaz-form">
          {gizli}<input type="hidden" name="karar" value="uyusmaz" />
          <MetinAlani etiket="Belgede ne yazıyor?" name="notu" rows={2} maxLength={500} required />
          <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Kaydediliyor…">Uyuşmazlığı kaydet</GonderDugmesi>
        </form>
      </details>
    </div>
  );
}

/* Formdan düzeltilebilen sayı: hangi alan, şimdiki değeri. Bileşik koşulun ve metin kuralların sayısı yok (yalnızca kaynağı). */
type DuzeltmeAlani = { etiket: string | null; deger: string };
function duzeltmeAlani(k: KriterKurallari, yer: string): DuzeltmeAlani {
  const [tur, ad] = yer.includes(":") ? [yer.slice(0, yer.indexOf(":")), yer.slice(yer.indexOf(":") + 1)] : [yer, ""];
  const yaz = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));
  if (tur === "madde") return { etiket: "Madde üst sınırı (boş: sınırsız)", deger: yaz(k.maddeler.find((m) => m.kod === ad)?.tavan) };
  if (tur === "yayin") return { etiket: "Puan", deger: yaz(k.yayin_puanlari[Number(ad) - 1]?.puan) };
  if (tur === "faaliyet") return { etiket: "Puan", deger: yaz(k.faaliyetler.find((f) => f.alan === ad)?.puan) };
  if (tur === "grup") return { etiket: "Alt üst sınır", deger: yaz(k.grup_tavanlari?.[ad]) };
  if (tur === "kosul") {
    const c = k.kosullar.find((x) => x.kod === ad);
    return c && "asgari" in c.olcut ? { etiket: "Asgari", deger: yaz(c.olcut.asgari) } : { etiket: null, deger: "" };
  }
  // 15.12.2026: sayılı genel kurallar da formdan düzeltilir (JSON'a inmeden).
  if (yer === "genel:es_danisman") return { etiket: "İkinci danışmanın payı (ör. 0,5 = yarısı)", deger: yaz(k.genel?.es_danisman?.carpan) };
  if (yer === "genel:kadro_yili") return { etiket: "Almış sayılan puan", deger: yaz(k.genel?.kadro_yili?.puan) };
  return { etiket: null, deger: "" };
}

/*
  Kuralı düzeltme (15.12.2026): sayı + bent + sayfa + alıntı +
  belirsiz/çelişkili işaretini kaldırma; gerekçe zorunlu. Eskiden tek yol
  bütün JSON'u yeniden yazmaktı. Kaydedilince yalnızca BU kuralın
  incelemesi sıfırlanır, diğer kararlar yerinde kalır. Form ortak sağ
  çekmecede (kriter-istemci.tsx → KuralDuzeltIcerigi); satır yalnızca
  çekmeceyi açan düğmeyi ve bu veriyi taşır. Kaynağı hiç olmayan kurala
  kaynak buradan eklenmez (sunucu da reddeder): teknik menü.
*/
function duzeltmeVerisi(k: KriterKurallari, r: KaynakSonucu): KuralDuzeltVerisi {
  const alan = duzeltmeAlani(k, r.yer);
  return {
    yer: r.yer, etiket: r.etiket, kural: kuralDegeri(k, r.yer), alanEtiket: alan.etiket, alanDeger: alan.deger,
    bent: r.kaynak?.bent ?? "", sayfa: r.kaynak?.sayfa ?? null, alinti: r.kaynak?.alinti ?? "", url: r.kaynak?.url || null,
    belirsiz: r.kaynak?.belirsiz ?? null, celiski: r.kaynak?.celiski ?? null, durum: r.durum, aciklama: r.aciklama,
  };
}

/* Uzman onayı: detay çekmecesinin altında (iç içe çekmece yok). Yalnızca engel yoksa çizilir; sunucu yine her şeyi yeniden sorar. */
export function OnayFormu({ set, belge }: { set: KriterSetiSatiri; belge: string | null }) {
  return (
    <form action={kriterSetiniDogrula} className="panel-form kayit-formu dct-form dct-onay-formu">
      <input type="hidden" name="set_id" value={set.id} />
      <h3>Uzman onayı</h3>
      <p className="dct-set-belge-not">Onaylanan set değiştirilemez; {set.temel_alan} · {donemAdi(set.donem)} adayları bu sürümle puanlanır. Varsa önceki onaylı sürüm geri çekilir.</p>
      <div className="dct-form-govde">
        <Girdi etiket="Resmî kaynağın adı" name="kaynak_adi" required maxLength={300} defaultValue={belge ?? ""} placeholder="ÜAK Doçentlik Başvuru Şartları — temel alan tablosu" />
        <Girdi etiket="Resmî kaynağın adresi" name="kaynak_url" type="url" required maxLength={500} defaultValue={set.donem_belgesi_url ?? ""} placeholder="https://www.uak.gov.tr/…" />
        <TarihAlani etiket="Resmî metnin yayım tarihi" name="kaynak_tarihi" required />
        <MetinAlani etiket="Not (isteğe bağlı)" name="notu" rows={2} maxLength={1000} />
        <label className="dct-onay"><OnayKutusu name="karsilastirdim" required /> <span>Her kuralı ÜAK belgesindeki sayfası ve alıntısıyla karşılaştırdım.</span></label>
      </div>
      <div className="kayit-formu-eylem dct-onay-eylem">
        <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Onaylanıyor…">Onayla</GonderDugmesi>
      </div>
    </form>
  );
}

/*
  Kriter onay uzmanları (14.12.2026). Eskiden onayı rol veriyordu; artık
  kurum, resmî seti yayımlayabilecek kişiyi ADIYLA atar. Kurum Sahibi de
  atanmadıkça onaylayamaz ama kendini atayabilir (kilitlenme yok). Atama
  yönetim işi: sekmenin gövdesinde değil, yalnızca yetkiliye görünen
  çekmecede (eskiden listenin üstünde herkese açık bir kutuydu).
*/
function UzmanCekmecesi({ uzmanlar, atanabilir }: { uzmanlar: KriterUzmani[]; atanabilir: { user_id: string; ad: string }[] }) {
  /*
    İki bölüm (15.12.2026): "Atanmış uzmanlar" listesi ve "Uzman ata"
    formu. Eskiden ikisi aynı kutudaydı; personel seçimi 320 px'lik yerel
    bir açılır listeydi ve düğme kutunun altında yalnız kalıyordu. Seçim
    artık panelin aramalı seçicisi, düğme çekmecenin alt çubuğunda. Atama
    ve kaldırma sunucuda crm.docentlik.kriter yetkisini ve
    docentlik_kriter_uzmani_ata işlevinin kendi denetimini geçer.
  */
  return (
    <PanelDrawer triggerLabel="Onay uzmanlarını yönet" triggerClassName={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} yerlesim="sag" basaridaAcikKal
      kicker="DOÇENTLİK · KRİTER ONAYI" title="Kriter onay uzmanları"
      description="Resmî kriter setini yalnızca burada adıyla atanan kişi inceler ve onaylar; rol tek başına onay yetkisi vermez.">
      <section className="dct-cekmece-bolum" aria-labelledby="dct-uzman-atanmis">
        <h3 className="dct-cekmece-bolum-baslik" id="dct-uzman-atanmis">Atanmış uzmanlar <small>{uzmanlar.length}</small></h3>
        {uzmanlar.length ? (
          <ul className="dct-uzman-liste">
            {uzmanlar.map((u) => (
              <li key={u.user_id}>
                <span className="dct-uzman-kisi"><b>{u.uzman_ad ?? "Personel"}</b><small>{u.atayan_ad ? `Atayan ${u.atayan_ad}` : ""}{u.created_at ? ` · ${istanbulDateTime(u.created_at, { dateStyle: "medium" })}` : ""}</small></span>
                <form action={kriterUzmaniAta}>
                  <input type="hidden" name="user_id" value={u.user_id} />
                  <input type="hidden" name="islem" value="kaldir" />
                  <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Kaldırılıyor…" ariaLabel={`${u.uzman_ad ?? "Personel"} uzmanlığını kaldır`}>Kaldır</GonderDugmesi>
                </form>
              </li>
            ))}
          </ul>
        ) : <p className="dct-not" data-ton="bekliyor">Atanmış kriter onay uzmanı yok: hiçbir resmî set onaylanamaz.</p>}
      </section>
      {atanabilir.length ? (
        <form action={kriterUzmaniAta} className="panel-form kayit-formu cekmece-formu dct-cekmece-formu">
          <fieldset className="talep-bolum" data-bolum="ata">
            <legend className="kayit-formu-bolum">Uzman ata</legend>
            <label className="dct-etiket">
              <span>Personel<b className="req" aria-hidden="true">*</b></span>
              <AramaliSecici kip="secim" name="user_id" listeEtiketi="Personel" placeholder="Ad ile arayın" required
                secenekler={atanabilir.map((k) => ({ deger: k.user_id, etiket: k.ad }))}
                bosListe="Atanabilecek personel yok." />
            </label>
            <p className="dct-alan-not">Atanan kişi kural kural inceler ve seti onaylar. Kurum Sahibi de atanmadıkça onaylayamaz.</p>
          </fieldset>
          <div className="panel-form-actions kayit-formu-eylem talep-eylem">
            <VazgecDugmesi />
            <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Atanıyor…">Uzman olarak ata</GonderDugmesi>
          </div>
        </form>
      ) : <p className="dct-not" data-ton="bilgi">Atanabilecek başka personel yok.</p>}
    </PanelDrawer>
  );
}

const KURALLAR_ACIKLAMASI = "Maddeler, yayın puanları, ortak yazarlık, atıf, faaliyet puanları ve asgari koşullar; her kuralda kaynak {url, sayfa, bent, alinti}. Kaydederken denetlenir.";

export function TaslakCekmecesi({ baslik, temelAlanlar, donemler, kaynak, yeni = false, acmaOlayi }: {
  baslik: string; temelAlanlar: string[]; donemler: { deger: string; ad: string }[]; kaynak: KriterSetiSatiri | null; yeni?: boolean; acmaOlayi?: string;
}) {
  const donemListesi = kaynak && !donemler.some((d) => d.deger === kaynak.donem) ? [{ deger: kaynak.donem, ad: donemAdi(kaynak.donem) }, ...donemler] : donemler;
  return (
    <PanelDrawer triggerLabel={baslik} triggerClassName={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} yerlesim="sag"
      tetikleyicisiz={Boolean(acmaOlayi)} acmaOlayi={acmaOlayi}
      kicker="DOÇENTLİK · KRİTER SETİ" title={baslik}
      description={yeni ? "Yeni sürüm taslak olarak kaydedilir; kural incelemesi sıfırdan başlar ve atanmış uzman onaylamadan puanlamada kullanılmaz." : "Yalnızca taslak düzenlenebilir; kurallar değişince uzman incelemesi sıfırlanır."}>
      <form action={kriterTaslagiKaydet} className="panel-form kayit-formu cekmece-formu dct-cekmece-formu">
        {!yeni && kaynak ? <input type="hidden" name="set_id" value={kaynak.id} /> : null}
        {!yeni && kaynak ? <><input type="hidden" name="temel_alan" value={kaynak.temel_alan} /><input type="hidden" name="donem" value={kaynak.donem} /></> : null}
        <fieldset className="talep-bolum" data-bolum="set">
          <legend className="kayit-formu-bolum">Set bilgileri</legend>
          <div className="dct-ikili">
            <Secim etiket="Temel alan" name="temel_alan" defaultValue={kaynak?.temel_alan ?? ""} required disabled={!yeni}>
              <option value="">Seçin</option>
              {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
            </Secim>
            <Secim etiket="Başvuru dönemi" name="donem" defaultValue={kaynak?.donem ?? ""} required disabled={!yeni}>
              <option value="">Seçin</option>
              {donemListesi.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
            </Secim>
          </div>
          <Girdi etiket="Set adı" name="ad" required maxLength={200} defaultValue={kaynak?.ad ?? ""} />
          <Girdi etiket="Dönem belgesinin adresi" name="donem_belgesi_url" type="url" maxLength={500} defaultValue={kaynak?.donem_belgesi_url ?? ""}
            placeholder="https://www.uak.gov.tr/documents/…" aciklama="ÜAK bu dönem için tabloyu yayımlamadıysa boş bırakın; set “Dönem belgesi bekleniyor”da kalır." />
        </fieldset>
        <fieldset className="talep-bolum" data-bolum="kurallar">
          <legend className="kayit-formu-bolum">Kurallar</legend>
          {/* Sarmalayıcı: MetinAlani kendi sınıfını yazıyor, verilen className'i taşımıyor. Eskiden "dct-json" bu yüzden hiç uygulanmıyor, JSON orantılı yazıyla görünüyordu. */}
          <div className="dct-json">
            {/* Yeni sürümde kurallar açılışta okunur (KurallarJsonAlani); taslağın kendi JSON'u ve boş şablon sayfayla gelir. */}
            {yeni && kaynak ? <KurallarJsonAlani setId={kaynak.id} aciklama={KURALLAR_ACIKLAMASI} /> : (
              <MetinAlani etiket="Kurallar (JSON)" name="kurallar" required rows={16} spellCheck={false} defaultValue={kaynak ? JSON.stringify(kaynak.kurallar, null, 2) : ""}
                aciklama={KURALLAR_ACIKLAMASI} />
            )}
          </div>
        </fieldset>
        <div className="panel-form-actions kayit-formu-eylem talep-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Kaydediliyor…">Taslak olarak kaydet</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}

/*
  ArvoAI çekmecesi (14.12.2026): ÜAK tablosunun PDF'i (ve isteğe bağlı
  kılavuz) yüklenir, taslak her kural için sayfa + bent + alıntıyla çıkar
  ve aynı PDF'in metniyle denetlenir. Sonuç HER ZAMAN taslaktır. Bir setin
  "Dönem belgesi bekleniyor" uyarısından gelinirse (?cikar=) alan ve hedef
  dönem dolu, açık gelir: hedef dönemin belgesiyle yeni taslak çıkarılır.
*/
function ArvoaiCekmecesi({ arvoai, temelAlanlar, donemler, onSecim, acmaOlayi }: {
  arvoai: { acik: boolean; saglayici: string; neden: string | null }; temelAlanlar: string[]; donemler: { deger: string; ad: string }[]; onSecim: KriterSetiSatiri | null; acmaOlayi: string;
}) {
  const etiket = "PDF'ten taslak (alan ve dönem elle)";
  if (!arvoai.acik) return null;
  const donemListesi = onSecim && !donemler.some((d) => d.deger === onSecim.donem) ? [{ deger: onSecim.donem, ad: donemAdi(onSecim.donem) }, ...donemler] : donemler;
  return (
    <PanelDrawer triggerLabel={etiket} tetikleyicisiz acmaOlayi={acmaOlayi} yerlesim="sag" baslangicAcik={Boolean(onSecim)}
      kicker={`DOÇENTLİK · TEKNİK · ${arvoai.saglayici.toLocaleUpperCase("tr-TR")}`} title="PDF'ten taslak · alan ve dönem elle"
      description="Her kural PDF'in sayfasına, bendine ve o sayfadan birebir alıntıya bağlanır; alıntı yüklenen PDF'te denetlenir. ArvoAI'nın emin olmadığı değerler “belirsiz” işaretlenir ve uzman incelemesine düşer.">
      <form action={kriterTaslagiPdften} className="panel-form kayit-formu cekmece-formu dct-cekmece-formu">
        <fieldset className="talep-bolum" data-bolum="hedef">
          <legend className="kayit-formu-bolum">Hedef set</legend>
          <div className="dct-ikili">
            <Secim etiket="Temel alan" name="temel_alan" defaultValue={onSecim?.temel_alan ?? ""} required>
              <option value="">Seçin</option>
              {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
            </Secim>
            <Secim etiket="Başvuru dönemi (hedef)" name="donem" defaultValue={onSecim?.donem ?? ""} required>
              <option value="">Seçin</option>
              {donemListesi.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
            </Secim>
          </div>
          <Girdi etiket="Set adı" name="ad" required maxLength={200} defaultValue={onSecim ? onSecim.ad : ""} placeholder="ÜAK Tablo 10 · Sağlık Bilimleri" />
          <Secim etiket="PDF'in ait olduğu dönem (kaynak)" name="tablo_donemi" defaultValue="" aciklama="Hedef dönemden farklıysa set “Dönem belgesi bekleniyor”da kalır: onaylanamaz, gerçek adayda kullanılmaz.">
            <option value="">Hedef dönemle aynı</option>
            {donemListesi.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
          </Secim>
        </fieldset>
        <fieldset className="talep-bolum" data-bolum="belgeler">
          <legend className="kayit-formu-bolum">ÜAK belgeleri</legend>
          <Girdi etiket="Temel alan tablosu (PDF)" name="tablo_pdf" type="file" accept="application/pdf" required className="dct-dosya" />
          <Girdi etiket="Tablonun ÜAK adresi" name="tablo_url" type="url" required maxLength={500} placeholder="https://www.uak.gov.tr/documents/…pdf"
            aciklama="Kurallar bu adrese ve sayfa numarasına bağlanır." />
          <Girdi etiket="Başvuru kılavuzu (PDF, isteğe bağlı)" name="kilavuz_pdf" type="file" accept="application/pdf" className="dct-dosya" />
          <Girdi etiket="Kılavuzun ÜAK adresi" name="kilavuz_url" type="url" maxLength={500} placeholder="https://www.uak.gov.tr/documents/…pdf"
            aciklama="Ortak yazarlık ve sayılan yayın durumu gibi genel kurallar kılavuzda." />
          <Girdi etiket="Dönem belgesinin adresi" name="donem_belgesi_url" type="url" maxLength={500} placeholder="https://www.uak.gov.tr/documents/…"
            aciklama="ÜAK hedef dönem için tabloyu yayımlamadıysa boş bırakın; set onaylanamaz." />
          <p className="dct-not" data-ton="bilgi">PDF&apos;lerin toplamı en çok 5 MB. Metin sunucuda sayfa sayfa çıkarılır; taranmış (resim) PDF okunamaz.</p>
        </fieldset>
        <div className="panel-form-actions kayit-formu-eylem talep-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="ArvoAI okuyor…">Taslağı çıkar</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}

/*
  ÜAK PDF'İ YÜKLE (15.12.2026): personel akışının ilk adımı. Alan, tablo
  ve dönem SORULMAZ, PDF'ten okunur; dönem yazmıyorsa taslak "Dönem
  doğrulanmalı" açılır. Tek PDF yüklenince taslağın inceleme sayfasına,
  birden fazlaysa bu listeye dönülür. Aynı PDF yeniden yüklenirse yeni
  taslak açılmaz, var olan açılır. Eskiden bu çekmece yalnızca
  yöneticiye görünüyordu ve alanı/dönemi elle seçtiriyordu (artık
  Teknik ⋯ menüsünde).
*/
function PdfYukleCekmecesi({ arvoai, acik = false }: { arvoai: { acik: boolean; saglayici: string; neden: string | null }; acik?: boolean }) {
  const etiket = "ÜAK PDF'i yükle";
  if (!arvoai.acik) return <button type="button" className={dugmeSinifi({ boyut: "sik" })} disabled title={arvoai.neden ?? undefined}>{etiket}</button>;
  return (
    <PanelDrawer triggerLabel={etiket} triggerClassName={dugmeSinifi({ boyut: "sik" })} yerlesim="sag" acmaOlayi={PDF_YUKLE_OLAYI} baslangicAcik={acik}
      kicker={`DOÇENTLİK · ${arvoai.saglayici.toLocaleUpperCase("tr-TR")}`} title="ÜAK PDF'inden kriter taslağı"
      description="1 PDF yükle → 2 Taslağı incele → 3 Uzman onayına gönder. Her kural PDF'in sayfasına, bendine ve o sayfadan birebir alıntıya bağlanır ve aynı PDF'te denetlenir.">
      <PdfYukleFormu eylem={kriterPdfYukle} />
    </PanelDrawer>
  );
}
