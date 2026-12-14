import { PanelDrawer } from "../components/panel-drawer";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { VazgecDugmesi } from "../components/vazgec-dugmesi";
import { DurumEtiketi, Girdi, MetinAlani, OnayKutusu, Secim, TarihAlani } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { donemAdi } from "@/lib/docentlik/beyan";
import { kaynaksizlar, kurallariDenetle, type KriterKurallari } from "@/lib/docentlik/puan";
import { DEMO_ETIKETI, type KriterSetiSatiri, type KriterUzmani } from "@/lib/docentlik/erisim";
import type { KaynakDenetimi } from "@/lib/docentlik/kaynak-denetimi";
import { denemeSetiAciklamasi } from "@/lib/docentlik/deneme-seti";
import { kriterSetiniDogrula, kriterTaslagiKaydet, kriterTaslagiPdften, kriterUzmaniAta } from "./actions";
import "../components/kayit-formu.css";
import "./docentlik.css";

const DURUM_ADI = { taslak: "Taslak", dogrulandi: "Uzman onaylı", geri_cekildi: "Geri çekildi" } as const;
const DURUM_TONU = { taslak: "warning", dogrulandi: "success", geri_cekildi: "neutral" } as const;

/* Setin ekrandaki durumu: demo ve "dönem belgesi yayımlanmadı" taslağı ayrı yazılır. */
function setEtiketi(s: KriterSetiSatiri): string {
  if (s.tur === "demo") return DEMO_ETIKETI;
  if (s.durum === "taslak") return s.donem_belgesi_url ? "Taslak · Uzman onayı bekliyor" : "Taslak · Dönem belgesi yayımlanmadı";
  return DURUM_ADI[s.durum];
}

/* Onay neden kapalı: veritabanındaki kuralın ekrandaki karşılığı (boşsa onaylanabilir). */
function onayEngeli(s: KriterSetiSatiri, kurallar: KriterKurallari | null, denetim: KaynakDenetimi | null): string | null {
  if (s.tur === "demo") return "Demo set onaylanamaz; resmî ÜAK belgesinden hazırlanan set onaylanır.";
  if (s.durum !== "taslak") return null;
  if (!kurallar) return "Kurallar okunamıyor.";
  if (!s.donem_belgesi_url) return `${donemAdi(s.donem)} dönemi belgesi ÜAK'ta henüz yayımlanmadı; set taslakta kalır.`;
  const eksik = kaynaksizlar(kurallar);
  if (eksik.length) return `Kaynağı (bağlantı + sayfa) eksik satırlar: ${eksik.join(", ")}.`;
  // 14.12.2026: her kural yüklenen PDF'in sayfasına, bendine ve o sayfadaki alıntıya bağlı olmalı.
  if (denetim?.sorunlu) return `${denetim.sorunlu} kuralın kaynağı PDF'le doğrulanamadı (sayfa, bent, alıntı ya da sayı); tablodaki işaretli satırları düzeltin.`;
  return null;
}

/*
  Kural → kaynak tablosu (14.12.2026). Eskiden yalnızca madde ve koşullar
  "s. N" bağlantısıyla listeleniyordu; uzman eşiği belgeyle kendisi
  karşılaştırmak zorundaydı. Artık her kural (yayın puanı, faaliyet,
  atıf, ortak yazarlık, grup tavanı dahil) sayfa · bent · alıntıyla ve
  yüklenen PDF'in o sayfasında yapılan denetimin sonucuyla görünür.
*/
function KuralTablosu({ denetim }: { denetim: KaynakDenetimi }) {
  return (
    <div className="dct-kural-tablo-kap">
      <table className="dct-kaynak-tablo dct-kural-tablo">
        <thead><tr><th>Kural</th><th>Değer</th><th>Sayfa · bent</th><th>Alıntı</th><th>Denetim</th></tr></thead>
        <tbody>
          {denetim.sonuclar.map((r) => (
            <tr key={r.yer} data-durum={r.durum === "tamam" ? "tamam" : "sorunlu"}>
              <td data-label="Kural">{r.etiket}<small>{r.yer}</small></td>
              <td data-label="Değer">{r.sayilar.length ? r.sayilar.join(" · ") : "—"}</td>
              <td data-label="Sayfa · bent">{r.kaynak ? <a href={r.kaynak.url} target="_blank" rel="noreferrer">s. {r.kaynak.sayfa}{r.kaynak.bent ? ` · ${r.kaynak.bent}` : ""}</a> : <span className="dct-bekleniyor">Kaynak yok</span>}</td>
              <td data-label="Alıntı">{r.kaynak?.alinti ? <q className="dct-alinti">{r.kaynak.alinti}</q> : "—"}</td>
              <td data-label="Denetim">
                {r.durum === "tamam"
                  ? <DurumEtiketi ton="success">Doğrulandı</DurumEtiketi>
                  : <><DurumEtiketi ton="danger">Sorunlu</DurumEtiketi><small>{r.aciklama}</small></>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/*
  KRİTER SETLERİ (13.12.2026). Ön puan YALNIZCA doğrulanmış setle
  hesaplanır. Doğrulama bir kişinin, resmî metnin adını, adresini ve
  yayım tarihini yazarak "madde madde karşılaştırdım" demesidir; kayıtta
  kim ve ne zaman olduğu kalır. Doğrulanmış set değiştirilemez, yeni
  sürüm açılır (eskisi geri çekilir).

  Eskiden eşikler AkademikMerkez'in HTML formuna gömülüydü ("kontrol
  tarihi 25.11.2026"); o eşikler burada güncel kural sayılmaz, yalnızca
  taslağın başlangıcı olabilir.
*/
export function KriterSetleri({ setler, denetimler, arvoai, duzenleyebilir, onaylayabilir, uzmanlar, atanabilir, temelAlanlar, donemler }: {
  setler: KriterSetiSatiri[];
  /** Set kimliği → yüklenen PDF'lerle kaynak denetimi (kurallar okunamıyorsa yok). */
  denetimler: Record<string, KaynakDenetimi>;
  arvoai: { acik: boolean; saglayici: string; neden: string | null };
  duzenleyebilir: boolean;
  /** Oturumdaki kişi kurumun AÇIKÇA atadığı kriter onay uzmanı mı (rol yetmez). */
  onaylayabilir: boolean;
  uzmanlar: KriterUzmani[];
  atanabilir: { user_id: string; ad: string }[];
  temelAlanlar: string[];
  donemler: { deger: string; ad: string }[];
}) {
  const ornek = setler.find((s) => s.tur === "resmi" && s.durum === "dogrulandi") ?? setler.find((s) => s.tur === "resmi") ?? setler[0];
  return (
    <section className="panel-card talep-bilgi dct-kriterler" aria-label="Kriter setleri">
      <div className="dct-kriter-bas">
        <p className="dct-not" data-ton="bilgi">
          Gerçek adayın ön puanı yalnızca yetkili uzmanın <b>onayladığı resmî</b> setle hesaplanır. Resmî set ÜAK belgesinden hazırlanır, her madde kaynak bağlantısı ve sayfasını taşır; başvuru döneminin belgesi yayımlanmadan onaylanamaz. Onaylı set yoksa teslim “Kriter doğrulaması bekleniyor” olarak kalır. Başka dönemin tablosundan hazırlanan set <b>Deneme</b>dir; demo set gibi gerçek adayda kullanılmaz.
        </p>
        {duzenleyebilir ? (
          <div className="dct-set-eylem">
            <ArvoaiCekmecesi arvoai={arvoai} temelAlanlar={temelAlanlar} donemler={donemler} />
            <TaslakCekmecesi baslik="JSON ile yeni set" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={ornek ?? null} yeni />
          </div>
        ) : null}
      </div>
      {duzenleyebilir && !arvoai.acik ? <p className="dct-not" data-ton="bekliyor">{arvoai.neden}</p> : null}
      <UzmanAtamalari uzmanlar={uzmanlar} atanabilir={atanabilir} atayabilir={duzenleyebilir} />
      {setler.length ? (
        /*
          SET TABLOSU (14.12.2026): Alan ve dönem / Sürüm / Durum / Kaynak /
          İşlemler. Eskiden her set alt alta bir kart ve dört paragraftı;
          iki set ekranı dolduruyor, sürüm ve durum karşılaştırılamıyordu.
          Her set kendi <tbody>'sinde: ilk satır özet, ikinci satır uyarı
          ve açılır kural tablosu (sayfa · bent · alıntı · denetim).
        */
        <div className="dct-set-tablo-kap">
          <table className="dct-set-tablo">
            <thead><tr><th>Alan ve dönem</th><th>Sürüm</th><th>Durum</th><th>Kaynak</th><th>İşlemler</th></tr></thead>
            {setler.map((s) => {
              const { kurallar } = kurallariDenetle(s.kurallar);
              const denetim = denetimler[s.id] ?? null;
              const deneme = denemeSetiAciklamasi(s);
              const engel = deneme ? null : onayEngeli(s, kurallar, denetim);
              const islemVar = (duzenleyebilir && s.durum === "taslak") || (onaylayabilir && s.durum === "taslak" && !engel && !deneme && kurallar) || (duzenleyebilir && s.durum !== "taslak");
              return (
                <tbody key={s.id} className="dct-set" data-durum={s.durum} data-tur={deneme ? "deneme" : s.tur}>
                  <tr className="dct-set-ozet">
                    <td data-label="Alan ve dönem">
                      <b>{s.temel_alan} · {donemAdi(s.donem)}</b>
                      {/* Set adı çoğunlukla "Sağlık Bilimleri · ÜAK Tablo 10 …" diye başlıyor; alan zaten üst satırda (14.12.2026). */}
                      <small>{s.ad.startsWith(`${s.temel_alan} · `) ? s.ad.slice(s.temel_alan.length + 3) : s.ad}</small>
                    </td>
                    <td data-label="Sürüm" className="dct-set-surum">{s.surum}</td>
                    <td data-label="Durum">
                      <span className="dct-set-etiketler">
                        {deneme ? <DurumEtiketi ton="neutral">Deneme</DurumEtiketi> : null}
                        <DurumEtiketi ton={s.tur === "demo" ? "warning" : DURUM_TONU[s.durum]}>{setEtiketi(s)}</DurumEtiketi>
                      </span>
                    </td>
                    <td data-label="Kaynak" className="dct-set-kaynak">
                      {kurallar?.belge
                        ? <><a href={kurallar.belge.tablo_url} target="_blank" rel="noreferrer">{kurallar.belge.ad}</a>{kurallar.belge.hazirlanan_donem ? <small>{donemAdi(kurallar.belge.hazirlanan_donem)} tablosu</small> : null}</>
                        : s.kaynak_url ? <a href={s.kaynak_url} target="_blank" rel="noreferrer">{s.kaynak_adi}</a> : <span>{s.kaynak_adi ?? "—"}</span>}
                      {s.dogrulama_at ? <small>Onay {s.dogrulayan_ad ?? "—"} · {istanbulDateTime(s.dogrulama_at, { dateStyle: "medium" })}</small> : null}
                      {kurallar?.cikarim ? <small>{kurallar.cikarim.saglayici} · {kurallar.cikarim.pdfler.map((x) => `${x.ad} (${x.sayfa_sayisi} s.)`).join(", ")}</small> : null}
                    </td>
                    <td data-label="İşlemler" className="dct-set-islem">
                      {islemVar ? (
                        <span className="dct-set-eylem">
                          {onaylayabilir && s.durum === "taslak" && !engel && !deneme && kurallar ? <DogrulaCekmecesi set={s} belge={kurallar.belge?.ad ?? null} /> : null}
                          {duzenleyebilir && s.durum === "taslak" ? <TaslakCekmecesi baslik="Düzenle" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} /> : null}
                          {duzenleyebilir && s.durum !== "taslak" ? <TaslakCekmecesi baslik="Yeni sürüm" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} yeni /> : null}
                        </span>
                      ) : <span className="dct-bos">—</span>}
                    </td>
                  </tr>
                  <tr className="dct-set-ayrinti-satir">
                    <td colSpan={5}>
                      {deneme ? <p className="dct-not" data-ton="bekliyor">Deneme seti: {deneme}</p>
                        : s.tur === "demo" ? <p className="dct-not" data-ton="bilgi">Örnek tablo: yalnızca deneme (test verisi) formlarında demo puan üretir; gerçek adayda kullanılmaz.</p>
                        : s.durum === "taslak" && engel ? <p className="dct-not" data-ton="bekliyor">Onaylanamaz: {engel}</p>
                        : s.durum === "taslak" && !onaylayabilir ? <p className="dct-not" data-ton="bekliyor">Onay bekliyor: yalnızca atanmış kriter onay uzmanı onaylayabilir.</p>
                        : null}
                      {kurallar && denetim ? (
                        <details className="dct-set-ayrinti" open={s.durum === "taslak" && s.tur === "resmi" && !deneme && denetim.sorunlu > 0}>
                          <summary>
                            {kurallar.maddeler.length} madde · {kurallar.kosullar.length} koşul · {denetim.sonuclar.length} kural: {denetim.tamam} doğrulandı{denetim.sorunlu ? `, ${denetim.sorunlu} sorunlu` : ""}
                          </summary>
                          {kurallar.belge?.not ? <p className="dct-set-belge-not">{kurallar.belge.not}</p> : null}
                          <KuralTablosu denetim={denetim} />
                        </details>
                      ) : <p className="dct-not" data-ton="bekliyor">Kurallar okunamıyor; bu set onaylanamaz.</p>}
                    </td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      ) : <div className="dct-bos-durum"><b>Kriter seti yok</b><p>Yönetici resmî ÜAK belgesinden bir taslak hazırlayıp yetkili uzman onaylayana kadar teslimler “Kriter doğrulaması bekleniyor” olarak kalır.</p></div>}
    </section>
  );
}

/*
  Kriter onay uzmanları (14.12.2026). Eskiden onayı rol veriyordu; artık
  kurum, resmî seti yayımlayabilecek kişiyi ADIYLA atar. Kurum Sahibi de
  atanmadıkça onaylayamaz ama kendini atayabilir (kilitlenme yok).
*/
function UzmanAtamalari({ uzmanlar, atanabilir, atayabilir }: { uzmanlar: KriterUzmani[]; atanabilir: { user_id: string; ad: string }[]; atayabilir: boolean }) {
  return (
    <div className="dct-uzmanlar" aria-label="Kriter onay uzmanları">
      <div className="dct-uzmanlar-bas">
        <b>Kriter onay uzmanları</b>
        <small>Resmî kriter setini yalnızca burada adıyla atanan kişi onaylar; rol tek başına onay yetkisi vermez.</small>
      </div>
      {uzmanlar.length ? (
        <ul className="dct-uzman-liste">
          {uzmanlar.map((u) => (
            <li key={u.user_id}>
              <span>{u.uzman_ad ?? "Personel"}<small>{u.atayan_ad ? `Atayan ${u.atayan_ad}` : ""}{u.created_at ? ` · ${istanbulDateTime(u.created_at, { dateStyle: "medium" })}` : ""}</small></span>
              {atayabilir ? (
                <form action={kriterUzmaniAta}>
                  <input type="hidden" name="user_id" value={u.user_id} />
                  <input type="hidden" name="islem" value="kaldir" />
                  <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Kaldırılıyor…">Kaldır</GonderDugmesi>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="dct-not" data-ton="bekliyor">Atanmış kriter onay uzmanı yok: hiçbir resmî set onaylanamaz.</p>}
      {atayabilir && atanabilir.length ? (
        <form action={kriterUzmaniAta} className="dct-uzman-ata">
          <Secim etiket="Uzman ata" name="user_id" required defaultValue="">
            <option value="">Personel seçin</option>
            {atanabilir.map((k) => <option key={k.user_id} value={k.user_id}>{k.ad}</option>)}
          </Secim>
          <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Atanıyor…">Uzman olarak ata</GonderDugmesi>
        </form>
      ) : null}
    </div>
  );
}

function TaslakCekmecesi({ baslik, temelAlanlar, donemler, kaynak, yeni = false }: {
  baslik: string; temelAlanlar: string[]; donemler: { deger: string; ad: string }[]; kaynak: KriterSetiSatiri | null; yeni?: boolean;
}) {
  const donemListesi = kaynak && !donemler.some((d) => d.deger === kaynak.donem) ? [{ deger: kaynak.donem, ad: donemAdi(kaynak.donem) }, ...donemler] : donemler;
  return (
    <PanelDrawer triggerLabel={baslik} triggerClassName={dugmeSinifi({ tur: yeni && !kaynak ? "birincil" : "ikincil", boyut: "sik" })} yerlesim="sag"
      kicker="DOÇENTLİK · KRİTER SETİ" title={baslik}
      description={yeni ? "Taslak olarak kaydedilir; ön puanda kullanılması için yetkili uzman onaylamalı." : "Yalnızca taslak düzenlenebilir."}>
      <form action={kriterTaslagiKaydet} className="panel-form kayit-formu dct-form">
        {!yeni && kaynak ? <input type="hidden" name="set_id" value={kaynak.id} /> : null}
        <div className="dct-form-govde">
          <Secim etiket="Temel alan" name="temel_alan" defaultValue={kaynak?.temel_alan ?? ""} required disabled={!yeni}>
            <option value="">Seçin</option>
            {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
          </Secim>
          {!yeni && kaynak ? <><input type="hidden" name="temel_alan" value={kaynak.temel_alan} /><input type="hidden" name="donem" value={kaynak.donem} /></> : null}
          <Secim etiket="Başvuru dönemi" name="donem" defaultValue={kaynak?.donem ?? ""} required disabled={!yeni}>
            <option value="">Seçin</option>
            {donemListesi.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
          </Secim>
          <Girdi etiket="Set adı" name="ad" required maxLength={200} defaultValue={kaynak?.ad ?? ""} />
          <Girdi etiket="Dönem belgesinin adresi" name="donem_belgesi_url" type="url" maxLength={500} defaultValue={yeni ? "" : kaynak?.donem_belgesi_url ?? ""}
            placeholder="https://www.uak.gov.tr/documents/…" aciklama="ÜAK bu dönem için tabloyu yayımlamadıysa boş bırakın; set taslakta kalır ve onaylanamaz." />
          <MetinAlani etiket="Kurallar (JSON)" name="kurallar" required rows={14} className="dct-json" defaultValue={kaynak ? JSON.stringify(kaynak.kurallar, null, 2) : ""}
            aciklama="Maddeler, yayın puanları, ortak yazarlık, atıf, faaliyet puanları ve asgari koşullar; her madde ve koşulda kaynak {url, sayfa}. Kaydederken denetlenir." />
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Kaydediliyor…">Taslak olarak kaydet</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}

function DogrulaCekmecesi({ set, belge }: { set: KriterSetiSatiri; belge: string | null }) {
  return (
    <PanelDrawer triggerLabel="Uzman onayı" triggerClassName={dugmeSinifi({ boyut: "sik" })} yerlesim="sag" kompakt
      kicker="DOÇENTLİK · UZMAN ONAYI" title="Kriter setini onayla"
      description={`${set.temel_alan} · ${donemAdi(set.donem)} · sürüm ${set.surum}. Onaylanan set değiştirilemez; bu alan ve dönemin gerçek adayları bu setle puanlanır.`}>
      <form action={kriterSetiniDogrula} className="panel-form kayit-formu dct-form">
        <input type="hidden" name="set_id" value={set.id} />
        <div className="dct-form-govde">
          <Girdi etiket="Resmî kaynağın adı" name="kaynak_adi" required maxLength={300} defaultValue={belge ?? ""} placeholder="ÜAK Doçentlik Başvuru Şartları — temel alan tablosu" />
          <Girdi etiket="Resmî kaynağın adresi" name="kaynak_url" type="url" required maxLength={500} defaultValue={set.donem_belgesi_url ?? ""} placeholder="https://www.uak.gov.tr/…" />
          <TarihAlani etiket="Resmî metnin yayım tarihi" name="kaynak_tarihi" required />
          <MetinAlani etiket="Not (isteğe bağlı)" name="notu" rows={3} maxLength={1000} />
          <label className="dct-onay"><OnayKutusu name="karsilastirdim" required /> <span>Eşikleri resmî metinle madde madde karşılaştırdım.</span></label>
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Onaylanıyor…">Onayla</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}


/*
  ArvoAI çekmecesi (14.12.2026): ÜAK tablosunun PDF'i (ve isteğe bağlı
  kılavuz) yüklenir, taslak her kural için sayfa + bent + alıntıyla çıkar
  ve aynı PDF'in metniyle denetlenir. Sonuç HER ZAMAN taslaktır.
*/
function ArvoaiCekmecesi({ arvoai, temelAlanlar, donemler }: { arvoai: { acik: boolean; saglayici: string; neden: string | null }; temelAlanlar: string[]; donemler: { deger: string; ad: string }[] }) {
  if (!arvoai.acik) return <button type="button" className={dugmeSinifi({ boyut: "sik" })} disabled title={arvoai.neden ?? undefined}>PDF&apos;ten taslak çıkar</button>;
  return (
    <PanelDrawer triggerLabel="PDF'ten taslak çıkar" triggerClassName={dugmeSinifi({ boyut: "sik" })} yerlesim="sag"
      kicker={`DOÇENTLİK · ${arvoai.saglayici.toLocaleUpperCase("tr-TR")}`} title="ÜAK PDF'inden kriter taslağı"
      description="Her kural PDF'in sayfasına, bendine ve o sayfadan birebir alıntıya bağlanır; alıntı yüklenen PDF'te denetlenir. Taslak, atanmış kriter onay uzmanı onaylamadan puanlamada kullanılmaz.">
      <form action={kriterTaslagiPdften} className="panel-form kayit-formu dct-form">
        <div className="dct-form-govde">
          <Secim etiket="Temel alan" name="temel_alan" defaultValue="" required>
            <option value="">Seçin</option>
            {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
          </Secim>
          <Secim etiket="Başvuru dönemi" name="donem" defaultValue="" required>
            <option value="">Seçin</option>
            {donemler.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
          </Secim>
          <Girdi etiket="Set adı" name="ad" required maxLength={200} placeholder="ÜAK Tablo 10 · Sağlık Bilimleri" />
          <Secim etiket="Tablonun ait olduğu dönem" name="tablo_donemi" defaultValue="" aciklama="PDF hangi dönemin tablosu? Başvuru döneminden farklıysa set Deneme olur: onaylanamaz, gerçek adayda kullanılmaz.">
            <option value="">Başvuru dönemiyle aynı</option>
            {donemler.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
          </Secim>
          <Girdi etiket="Temel alan tablosu (PDF)" name="tablo_pdf" type="file" accept="application/pdf" required className="dct-dosya" />
          <Girdi etiket="Tablonun ÜAK adresi" name="tablo_url" type="url" required maxLength={500} placeholder="https://www.uak.gov.tr/documents/…pdf"
            aciklama="Kurallar bu adrese ve sayfa numarasına bağlanır." />
          <Girdi etiket="Başvuru kılavuzu (PDF, isteğe bağlı)" name="kilavuz_pdf" type="file" accept="application/pdf" className="dct-dosya" />
          <Girdi etiket="Kılavuzun ÜAK adresi" name="kilavuz_url" type="url" maxLength={500} placeholder="https://www.uak.gov.tr/documents/…pdf"
            aciklama="Ortak yazarlık ve sayılan yayın durumu gibi genel kurallar kılavuzda." />
          <Girdi etiket="Dönem belgesinin adresi" name="donem_belgesi_url" type="url" maxLength={500} placeholder="https://www.uak.gov.tr/documents/…"
            aciklama="ÜAK bu dönem için tabloyu yayımlamadıysa boş bırakın; set taslakta kalır ve onaylanamaz." />
          <p className="dct-not" data-ton="bilgi">PDF&apos;lerin toplamı en çok 5 MB. Metin sunucuda sayfa sayfa çıkarılır; taranmış (resim) PDF okunamaz.</p>
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="ArvoAI okuyor…">Taslağı çıkar</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}
