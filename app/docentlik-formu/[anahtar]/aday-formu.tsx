"use client";

import { useActionState, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import {
  BELGE_TURLERI, DIL_SINAVLARI, DOKTORA_TURLERI, FAALIYET_ALANLARI, INDEKSLER, TEMEL_ALANLAR, UNVANLAR,
  YAYIN_DURUMLARI, YAYIN_TURLERI, adayBeyaniniOku, gunYazisi, type AdayBeyani, type AdayYayini,
} from "@/lib/docentlik/beyan";
import { AYDINLATMA_BOLUMLERI, type AydinlatmaMetni } from "@/lib/docentlik/aydinlatma";
import type { AdayIslemDurumu, BelgeDurumu, RizaDurumu } from "../actions";
import "./aday.css";

type Eylem<S> = (onceki: S, fd: FormData) => Promise<S>;
type Belge = { id: string; tur: string; ad: string; boyut: number };

const ADIMLAR = [
  "Kişisel ve akademik bilgiler",
  "Başvuru durumu",
  "Akademik yayınlar",
  "Atıf ve ders",
  "Diğer faaliyetler ve dil",
  "Belgeler",
  "Gözden geçir ve gönder",
] as const;

const BOS_ISLEM: AdayIslemDurumu = { durum: "bos", mesaj: null, eksikler: [], an: null };
const BOS_BELGE: BelgeDurumu = { durum: "bos", mesaj: null, belgeler: null };
const BOS_RIZA: RizaDurumu = { durum: "bos", mesaj: null, rizaVar: null };

export type KvkkBilgisi = { okunduAt: string; metin: AydinlatmaMetni; acikRizaMetni: string | null; acikRiza: boolean; acikRizaGeri: boolean };

/* Teslim eksiğinin hangi adımda düzeltileceği (lib/docentlik/beyan teslimEksikleri metinleri). */
function eksikAdimi(eksik: string): number {
  if (/Adınızı/.test(eksik)) return 0;
  if (/temel alan|başvuru dönemi/i.test(eksik)) return 1;
  return ADIMLAR.length - 1;
}

function Gonder({ children, bekleyen, className, formAction }: { children: string; bekleyen: string; className: string; formAction?: (fd: FormData) => void }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} formAction={formAction} disabled={pending} aria-busy={pending}>{pending ? bekleyen : children}</button>;
}

/*
  ADAY FORMU (13.12.2026). AkademikMerkez'in eski tek dosyalık HTML
  formunun alanları, telefonda adım adım. Bütün adımlar aynı <form>'un
  içinde ve gizli adımlar DOM'da kalır: "Taslağı kaydet" her adımda
  formun TAMAMINI gönderir, aday hangi adımda olursa olsun yazdığı
  kaybolmaz. Belgeler ayrı bir formla yüklenir (dosya, taslak isteğine
  binmesin; sunucu işlem sınırı 6 MB).

  Eskiden form "JSON indir" düğmesiyle bitiyordu ve aday dosyayı
  e-postayla danışmana gönderiyordu.
*/
export function AdayFormu({ taslakEylemi, teslimEylemi, belgeEylemi, rizaEylemi, kvkk, taslak, varsayilan, donemler, ilkBelgeler, taslakAn }: {
  taslakEylemi: Eylem<AdayIslemDurumu>;
  teslimEylemi: Eylem<AdayIslemDurumu>;
  belgeEylemi: Eylem<BelgeDurumu>;
  rizaEylemi: Eylem<RizaDurumu>;
  kvkk: KvkkBilgisi;
  taslak: AdayBeyani | null;
  varsayilan: { ad: string; eposta: string; temel_alan: string; donem: string };
  donemler: { deger: string; ad: string }[];
  ilkBelgeler: Belge[];
  taslakAn: string | null;
}) {
  const [adim, setAdim] = useState(0);
  const [taslakDurumu, taslakKaydet] = useActionState(taslakEylemi, BOS_ISLEM);
  const [teslimDurumu, teslimEt] = useActionState(teslimEylemi, BOS_ISLEM);
  const [belgeDurumu, belgeIslemi, belgeBekliyor] = useActionState(belgeEylemi, BOS_BELGE);
  const [rizaDurumu, rizaIslemi, rizaBekliyor] = useActionState(rizaEylemi, BOS_RIZA);
  const rizaVar = rizaDurumu.rizaVar ?? kvkk.acikRiza;
  /* Geri alınan rıza yeniden verilemez (veritabanı kuralı). Eskiden geri alma sonrası ekran
     "Açık rıza verilmedi" yazıp "Açık rıza veriyorum" düğmesini geri getiriyordu; basınca ret geliyordu. */
  const rizaGeri = rizaVar ? false : rizaDurumu.rizaVar === false || kvkk.acikRizaGeri;
  const belgeler = belgeDurumu.belgeler ?? ilkBelgeler;
  const t = taslak;
  const formRef = useRef<HTMLFormElement>(null);
  /* Son adımdaki gözden geçirme, formun O ANKİ alanlarından (alanlar kontrolsüz; DOM'da kalıyor). */
  const [ozet, setOzet] = useState<AdayBeyani | null>(null);
  const sonAdim = ADIMLAR.length - 1;
  // Ad ve e-posta CRM kaydından; temel alan ve dönem bağlantıyla verildiyse onlar da yeniden sorulmaz.
  const alanKilitli = Boolean(varsayilan.temel_alan) && TEMEL_ALANLAR.some((a) => a === varsayilan.temel_alan);
  const donemKilitli = Boolean(varsayilan.donem) && donemler.some((d) => d.deger === varsayilan.donem);

  const ilkYayinlar: (AdayYayini | null)[] = t?.yayinlar.length ? t.yayinlar : [null];
  const [yayinlar, setYayinlar] = useState(() => ilkYayinlar.map((y, i) => ({ n: i, y })));
  const [sonraki, setSonraki] = useState(ilkYayinlar.length);
  const [onceki, setOnceki] = useState(t?.basvuru.onceki ?? "");

  /* Teslim hatası gelince ilgili adıma git: durum değişimi çizim sırasında izlenir (set-state-in-effect yok). */
  const [gorulenTeslim, setGorulenTeslim] = useState(teslimDurumu);
  if (teslimDurumu !== gorulenTeslim) {
    setGorulenTeslim(teslimDurumu);
    if (teslimDurumu.eksikler.length) setAdim(Math.min(...teslimDurumu.eksikler.map(eksikAdimi)));
  }

  const git = (yeni: number) => {
    const hedef = Math.max(0, Math.min(sonAdim, yeni));
    if (hedef === sonAdim && formRef.current) setOzet(adayBeyaniniOku(new FormData(formRef.current)));
    setAdim(hedef);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const sonKayit = taslakDurumu.an ?? taslakAn;
  const kayitSaati = sonKayit ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", day: "numeric", month: "long" }).format(new Date(sonKayit)) : null;

  return (
    <div className="dfa-govde">
      <details className="dfa-kvkk">
        <summary>
          <span><b>Kişisel verileriniz</b> · Aydınlatma metnini {new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(kvkk.okunduAt))} tarihinde okudunuz</span>
          {kvkk.acikRizaMetni ? <span className="dfa-kvkk-riza" data-var={rizaVar ? "1" : undefined}>{rizaVar ? "Açık rıza verildi" : rizaGeri ? "Açık rıza geri alındı" : "Açık rıza verilmedi"}</span> : null}
        </summary>
        <AydinlatmaMetniGoster metin={kvkk.metin} />
      </details>
      {kvkk.acikRizaMetni ? (
        <section className="dfa-riza" aria-label="Açık rıza">
          <h2>Açık rıza <small>(isteğe bağlı, ayrı bir onaydır)</small></h2>
          <p>{kvkk.acikRizaMetni}</p>
          {rizaGeri
            ? <p className="dfa-not">Açık rızanızı geri aldınız; geri alınan rıza bu bağlantı üzerinden yeniden verilemez. Bu, formu göndermenize engel değildir.</p>
            : <p className="dfa-not">Açık rıza vermemeniz formu göndermenize engel değildir. Verdiğiniz rızayı form gönderilene kadar buradan geri alabilirsiniz.</p>}
          {rizaGeri ? null : <form action={rizaIslemi} className="dfa-riza-eylem">
            {rizaVar
              ? <button type="submit" name="riza" value="geri" className="dfa-ikincil" disabled={rizaBekliyor} aria-busy={rizaBekliyor}>{rizaBekliyor ? "İşleniyor…" : "Açık rızamı geri alıyorum"}</button>
              : <button type="submit" name="riza" value="ver" className="dfa-birincil" disabled={rizaBekliyor} aria-busy={rizaBekliyor}>{rizaBekliyor ? "İşleniyor…" : "Açık rıza veriyorum"}</button>}
          </form>}
          {rizaDurumu.mesaj ? <p className="dfa-uyari" data-ton={rizaDurumu.durum === "hata" ? "hata" : "tamam"} role="status">{rizaDurumu.mesaj}</p> : null}
        </section>
      ) : null}
      <div className="dfa-duzen">
      <nav className="dfa-yan" aria-label="Form adımları">
      <ol className="dfa-adimlar">
        {ADIMLAR.map((a, i) => (
          <li key={a}>
            <button type="button" className="dfa-adim" aria-current={adim === i ? "step" : undefined} data-gecti={i < adim ? "1" : undefined} onClick={() => git(i)}>
              <span className="dfa-adim-no">{i + 1}</span><span className="dfa-adim-ad">{a}</span>
            </button>
          </li>
        ))}
      </ol>
      </nav>
      <div className="dfa-icerik">
      <p className="dfa-ilerleme" aria-live="polite"><b>Adım {adim + 1} / {ADIMLAR.length}</b> · {ADIMLAR[adim]}</p>

      {taslakDurumu.mesaj ? <p className="dfa-uyari" data-ton={taslakDurumu.durum === "hata" ? "hata" : "tamam"} role="status">{taslakDurumu.mesaj}</p> : null}
      {teslimDurumu.mesaj ? (
        <div className="dfa-uyari" data-ton="hata" role="alert">
          <p>{teslimDurumu.mesaj}</p>
          {teslimDurumu.eksikler.length ? <ul>{teslimDurumu.eksikler.map((e) => <li key={e}>{e}</li>)}</ul> : null}
        </div>
      ) : null}

      <form id="dfa-form" ref={formRef} className="dfa-form" action={teslimEt} noValidate>
        <section className="dfa-adim-kart" hidden={adim !== 0} aria-label={ADIMLAR[0]}>
          <h2>1. Kişisel ve akademik bilgiler</h2>
          <p className="dfa-not">Yıldızlı (<b className="dfa-yildiz">*</b>) alanlar zorunlu; “isteğe bağlı” yazanları boş bırakabilirsiniz. Diğer alanlar ön değerlendirmenin doğruluğunu artırır.</p>
          {/* Ad ve e-posta danışmanınızın kaydından gelir; formda yeniden sorulmaz (KVKK: yalnızca gereken veri). */}
          <dl className="dfa-crm">
            <div><dt>Adı soyadı</dt><dd>{varsayilan.ad}</dd></div>
            {varsayilan.eposta ? <div><dt>E-posta</dt><dd>{varsayilan.eposta}</dd></div> : null}
            <p className="dfa-aciklama">Bu bilgiler danışmanınızın kaydından alındı. Yanlışsa danışmanınıza bildirin.</p>
          </dl>
          <input type="hidden" name="ad" value={varsayilan.ad} />
          <input type="hidden" name="eposta" value={varsayilan.eposta} />
          <div className="dfa-izgara">
            <Alan etiket="Mevcut akademik unvan">
              <select name="unvan" defaultValue={t?.kisisel.unvan ?? ""}><option value="">Seçiniz</option>{UNVANLAR.map((u) => <option key={u}>{u}</option>)}</select>
            </Alan>
            <Alan etiket="Telefon" istegeBagli><input name="telefon" type="tel" defaultValue={t?.kisisel.telefon ?? ""} maxLength={40} autoComplete="tel" /></Alan>
            <Alan etiket="Üniversite / kurum"><input name="kurum" defaultValue={t?.kisisel.kurum ?? ""} maxLength={200} /></Alan>
            <Alan etiket="Fakülte / enstitü"><input name="fakulte" defaultValue={t?.kisisel.fakulte ?? ""} maxLength={200} /></Alan>
            <Alan etiket="Bölüm / anabilim dalı"><input name="bolum" defaultValue={t?.kisisel.bolum ?? ""} maxLength={200} /></Alan>
            <Alan etiket="ORCID" istegeBagli><input name="orcid" defaultValue={t?.kisisel.orcid ?? ""} maxLength={40} placeholder="0000-0000-0000-0000" /></Alan>
            <Alan etiket="YÖKSİS / Google Scholar bağlantısı" istegeBagli genis><input name="profil_url" type="url" defaultValue={t?.kisisel.profil_url ?? ""} maxLength={300} /></Alan>
          </div>
          <h3>Mezuniyet bilgileri</h3>
          <div className="dfa-izgara">
            <Alan etiket="Lisans: üniversite ve bölüm"><input name="lisans" defaultValue={t?.kisisel.lisans ?? ""} maxLength={200} /></Alan>
            <Alan etiket="Lisans mezuniyet yılı"><input name="lisans_yil" inputMode="numeric" defaultValue={t?.kisisel.lisans_yil ?? ""} maxLength={4} /></Alan>
            <Alan etiket="Yüksek lisans: üniversite ve program"><input name="yl" defaultValue={t?.kisisel.yl ?? ""} maxLength={200} /></Alan>
            <Alan etiket="Yüksek lisans mezuniyet yılı"><input name="yl_yil" inputMode="numeric" defaultValue={t?.kisisel.yl_yil ?? ""} maxLength={4} /></Alan>
            <Alan etiket="Doktora / uzmanlık türü">
              <select name="doktora_turu" defaultValue={t?.kisisel.doktora_turu ?? "Doktora"}>{DOKTORA_TURLERI.map((d) => <option key={d}>{d}</option>)}</select>
            </Alan>
            <Alan etiket="Doktora / uzmanlık: üniversite ve program"><input name="doktora_kurum" defaultValue={t?.kisisel.doktora_kurum ?? ""} maxLength={200} /></Alan>
            <Alan etiket="Doktora / uzmanlık bitiş (diploma) tarihi" aciklama="Doktora sonrası puan bu tarihe göre hesaplanır.">
              <TarihSecici name="doktora_tarihi" defaultValue={t?.kisisel.doktora_tarihi || null} />
            </Alan>
            <Alan etiket="Doktora / uzmanlık tez başlığı" genis><input name="tez_basligi" defaultValue={t?.kisisel.tez_basligi ?? ""} maxLength={400} /></Alan>
          </div>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 1} aria-label={ADIMLAR[1]}>
          <h2>2. Doçentlik başvuru durumu</h2>
          <div className="dfa-izgara">
            {alanKilitli ? (
              <div className="dfa-alan"><span className="dfa-etiket">Başvurmayı planladığınız temel alan</span><p className="dfa-sabit">{varsayilan.temel_alan}</p><input type="hidden" name="temel_alan" value={varsayilan.temel_alan} /></div>
            ) : (
              <Alan etiket="Başvurmayı planladığınız temel alan" zorunlu>
                <select name="temel_alan" defaultValue={t?.basvuru.temel_alan || varsayilan.temel_alan}><option value="">Seçiniz</option>{TEMEL_ALANLAR.map((a) => <option key={a}>{a}</option>)}</select>
              </Alan>
            )}
            {donemKilitli ? (
              <div className="dfa-alan"><span className="dfa-etiket">Hedeflediğiniz başvuru dönemi</span><p className="dfa-sabit">{donemler.find((d) => d.deger === varsayilan.donem)?.ad}</p><input type="hidden" name="donem" value={varsayilan.donem} /></div>
            ) : (
              <Alan etiket="Hedeflediğiniz başvuru dönemi" zorunlu>
                <select name="donem" defaultValue={t?.basvuru.donem || varsayilan.donem}><option value="">Seçiniz</option>{donemler.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}</select>
              </Alan>
            )}
            <Alan etiket="Başvuracağınız bilim alanı" genis><input name="bilim_alani" defaultValue={t?.basvuru.bilim_alani ?? ""} maxLength={200} placeholder="ÜAK listesindeki bilim alanı ve anahtar kelimeler" /></Alan>
          </div>
          <fieldset className="dfa-secenekler">
            <legend>Daha önce doçentlik başvurusu yaptınız mı?</legend>
            <label><input type="radio" name="onceki" value="h" checked={onceki === "h"} onChange={() => setOnceki("h")} /> Hayır, ilk başvurum olacak</label>
            <label><input type="radio" name="onceki" value="e" checked={onceki === "e"} onChange={() => setOnceki("e")} /> Evet, yeniden başvuracağım</label>
          </fieldset>
          <div className="dfa-izgara" hidden={onceki !== "e"}>
            <Alan etiket="Önceki başvuru dönemi"><input name="onceki_donem" defaultValue={t?.basvuru.onceki_donem ?? ""} maxLength={40} placeholder="Ör. Ekim 2025" /></Alan>
            <Alan etiket="Sonuç">
              <select name="onceki_sonuc" defaultValue={t?.basvuru.onceki_sonuc ?? ""}>
                <option value="">Seçiniz</option>
                <option>Süreç devam ediyor</option>
                <option>Belge eksikliği nedeniyle olumsuz</option>
                <option>Asgari koşullar sağlanamadı</option>
                <option>Etik ihlal kararı</option>
                <option>Jüri değerlendirmesinde olumsuz</option>
              </select>
            </Alan>
            <Alan etiket="Kısa açıklama (varsa jüri/komisyon gerekçesi)" genis><textarea name="onceki_aciklama" rows={3} defaultValue={t?.basvuru.aciklama ?? ""} maxLength={1000} /></Alan>
          </div>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 2} aria-label={ADIMLAR[2]}>
          <h2>3. Akademik yayınlar</h2>
          <p className="dfa-not">Her yayını ayrı satırda girin. Kabul edilmiş ya da hakemdeki yayınlar listede görünür ama yayımlanana kadar puana katılmaz.</p>
          <ol className="dfa-yayinlar">
            {yayinlar.map(({ n, y }, sira) => (
              <li key={n} className="dfa-yayin">
                <div className="dfa-yayin-bas">
                  <b>Yayın {sira + 1}</b>
                  {yayinlar.length > 1 ? <button type="button" className="dfa-bag" onClick={() => setYayinlar((l) => l.filter((x) => x.n !== n))}>Kaldır</button> : null}
                </div>
                <div className="dfa-izgara">
                  <Alan etiket="Başlık" genis><input name={`yayin_${n}_baslik`} defaultValue={y?.baslik ?? ""} maxLength={400} /></Alan>
                  <Alan etiket="Tür"><select name={`yayin_${n}_tur`} defaultValue={y?.tur ?? "mak"}>{YAYIN_TURLERI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                  <Alan etiket="İndeks"><select name={`yayin_${n}_indeks`} defaultValue={y?.indeks ?? "yok"}>{INDEKSLER.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                  <Alan etiket="Çeyrek (SCIE/SSCI)"><select name={`yayin_${n}_q`} defaultValue={y?.q ?? ""}><option value="">Bilmiyorum / yok</option>{["1", "2", "3", "4"].map((q) => <option key={q} value={q}>Q{q}</option>)}</select></Alan>
                  <Alan etiket="Durum"><select name={`yayin_${n}_durum`} defaultValue={y?.durum ?? "yay"}>{YAYIN_DURUMLARI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                  <Alan etiket="Yazar sayısı"><input name={`yayin_${n}_yazar_sayisi`} inputMode="numeric" defaultValue={String(y?.yazar_sayisi ?? 1)} maxLength={3} /></Alan>
                  <Alan etiket="Yazar sıranız"><input name={`yayin_${n}_sira`} inputMode="numeric" defaultValue={String(y?.sira ?? 1)} maxLength={3} /></Alan>
                  <Alan etiket="Yayın tarihi"><TarihSecici name={`yayin_${n}_tarih`} defaultValue={y?.tarih || null} /></Alan>
                  <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_sorumlu`} defaultChecked={y?.sorumlu ?? false} /> Sorumlu yazar / danışmanım</label>
                  <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_tezden`} defaultChecked={y?.tezden ?? false} /> Lisansüstü tezimden üretildi</label>
                </div>
              </li>
            ))}
          </ol>
          <button type="button" className="dfa-ikincil" onClick={() => { setYayinlar((l) => [...l, { n: sonraki, y: null }]); setSonraki((s) => s + 1); }}>+ Yayın ekle</button>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 3} aria-label={ADIMLAR[3]}>
          <h2>4. Atıf bilgileri</h2>
          <p className="dfa-not">Doktora/uzmanlık tarihinizden SONRA yayımlanan eserlerinize yapılan atıfların sayısı (kendi atıflarınız hariç).</p>
          <div className="dfa-izgara">
            <Alan etiket="SCIE / SSCI / AHCI / ESCI"><input name="atif_wos" inputMode="numeric" defaultValue={String(t?.atif.wos ?? 0)} /></Alan>
            <Alan etiket="Scopus"><input name="atif_scopus" inputMode="numeric" defaultValue={String(t?.atif.scopus ?? 0)} /></Alan>
            <Alan etiket="BKCI"><input name="atif_bkci" inputMode="numeric" defaultValue={String(t?.atif.bkci ?? 0)} /></Alan>
            <Alan etiket="TR Dizin"><input name="atif_trd" inputMode="numeric" defaultValue={String(t?.atif.trd ?? 0)} /></Alan>
            <Alan etiket="Diğer (Google Scholar vb.)"><input name="atif_diger" inputMode="numeric" defaultValue={String(t?.atif.diger ?? 0)} /></Alan>
          </div>
          <h3>5. Eğitim ve ders verme</h3>
          <div className="dfa-izgara">
            <Alan etiket="Doktora sonrası ders verdiğiniz yarıyıl (Güz/Bahar) sayısı"><input name="ders_yariyil" inputMode="numeric" defaultValue={String(t?.ders.yariyil ?? 0)} /></Alan>
          </div>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 4} aria-label={ADIMLAR[4]}>
          <h2>6. Diğer akademik faaliyetler</h2>
          <div className="dfa-izgara">
            {FAALIYET_ALANLARI.map(([k, a]) => <Alan key={k} etiket={a}><input name={`faaliyet_${k}`} inputMode="numeric" defaultValue={String(t?.faaliyet[k] ?? 0)} /></Alan>)}
            <label className="dfa-isaret"><input type="checkbox" name="faaliyet_h5" defaultChecked={t?.faaliyet.h5 ?? false} /> h-indeksim 5 veya üzeri</label>
            <label className="dfa-isaret"><input type="checkbox" name="faaliyet_yurtdisi" defaultChecked={t?.faaliyet.yurtdisi ?? false} /> İlk 300 üniversiteden birinde en az 6 ay araştırma</label>
          </div>
          <h3>7. Yabancı dil bilgisi</h3>
          <div className="dfa-izgara">
            <Alan etiket="Sınav"><select name="dil_tur" defaultValue={t?.dil.tur ?? ""}><option value="">Seçiniz</option>{DIL_SINAVLARI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
            <Alan etiket="Puan"><input name="dil_puan" inputMode="decimal" defaultValue={t?.dil.puan ? String(t.dil.puan).replace(".", ",") : ""} maxLength={6} /></Alan>
            <Alan etiket="Sınav tarihi"><TarihSecici name="dil_tarih" defaultValue={t?.dil.tarih || null} /></Alan>
          </div>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 5} aria-label={ADIMLAR[5]}>
          <h2>8. Belge yükleme alanı</h2>
          <p className="dfa-not">PDF, JPG, PNG ya da Word (DOCX); dosya başına en çok 5 MB. Belgeyi şimdi ya da formu göndermeden önce istediğiniz zaman yükleyebilirsiniz.</p>
          <div className="dfa-izgara">
            <Alan etiket="Belge türü"><select name="belge_tur" form="dfa-belge" defaultValue="cv">{BELGE_TURLERI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
            <Alan etiket="Dosya"><input type="file" name="belge" form="dfa-belge" accept="application/pdf,image/jpeg,image/png,.docx" /></Alan>
          </div>
          {/* useFormStatus en yakın ÜST formu okur (ana form); belge formunun durumu useActionState'ten. */}
          <button type="submit" form="dfa-belge" className="dfa-ikincil" disabled={belgeBekliyor} aria-busy={belgeBekliyor}>{belgeBekliyor ? "İşleniyor…" : "Belgeyi yükle"}</button>
          {belgeDurumu.mesaj ? <p className="dfa-uyari" data-ton={belgeDurumu.durum === "hata" ? "hata" : "tamam"} role="status">{belgeDurumu.mesaj}</p> : null}
          {belgeler.length ? (
            <ul className="dfa-belgeler">
              {belgeler.map((g) => (
                <li key={g.id}>
                  <span><b>{g.ad}</b><small>{BELGE_TURLERI.find(([k]) => k === g.tur)?.[1] ?? g.tur} · {Math.max(1, Math.round(g.boyut / 1024))} KB</small></span>
                  <button type="submit" form="dfa-belge" name="sil" value={g.id} className="dfa-bag" disabled={belgeBekliyor}>Kaldır</button>
                </li>
              ))}
            </ul>
          ) : <p className="dfa-not">Henüz belge yüklenmedi.</p>}
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 6} aria-label={ADIMLAR[6]}>
          <h2>Gözden geçirin ve gönderin</h2>
          <p className="dfa-not">Göndermeden önce beyanınızı ve eklerinizi kontrol edin; düzeltmek için ilgili bölümün yanındaki “Düzenle”ye basın. Gönderdiğiniz bilgiler danışmanınızın kaydına iletilir ve beyanınıza göre bir ön değerlendirme hazırlanır. Ön değerlendirme resmî bir puan değildir; uzman belgelerinizi inceledikten sonra size dönüş yapar. Gönderdikten sonra form değiştirilemez.</p>
          {ozet ? <Gozden ozet={ozet} belgeler={belgeler} donemler={donemler} duzenle={git} /> : null}
          <Alan etiket="Eklemek istedikleriniz" istegeBagli genis><textarea name="notlar" rows={4} defaultValue={t?.notlar ?? ""} maxLength={2000} /></Alan>
          {/* Doğruluk beyanı yalnızca doğruluk içindir; açık rıza bundan AYRI (yukarıda) verilir. Eskiden tek kutu ikisini birden kapsıyordu. */}
          <label className="dfa-isaret dfa-beyan"><input type="checkbox" name="beyan" defaultChecked={t?.beyan ?? false} /> Bu formda verdiğim bilgilerin doğru ve eksiksiz olduğunu beyan ederim.<b className="dfa-yildiz" aria-hidden="true"> *</b></label>
        </section>

        {/* Üç düğme her adımda AYNI çubukta; son adımda "Devam et"in yerini "Formu gönder" alır. */}
        <div className="dfa-cubuk">
          <button type="button" className="dfa-ikincil" onClick={() => git(adim - 1)} disabled={adim === 0}>Geri</button>
          <Gonder className="dfa-ikincil" formAction={taslakKaydet} bekleyen="Kaydediliyor…">Taslağı kaydet</Gonder>
          {adim < sonAdim
            ? <button type="button" className="dfa-birincil dfa-ileri" onClick={() => git(adim + 1)}>Devam et</button>
            : <Gonder className="dfa-birincil dfa-ileri" bekleyen="Gönderiliyor…">Formu gönder</Gonder>}
        </div>
        {kayitSaati ? <p className="dfa-kayit">Son kayıt: {kayitSaati}</p> : null}
      </form>
      </div>
      </div>
      {/* Belge formu ana formun DIŞINDA; alanlar form="dfa-belge" ile bağlanır. */}
      <form id="dfa-belge" action={belgeIslemi} hidden />
    </div>
  );
}

function Alan({ etiket, zorunlu, istegeBagli, genis, aciklama, children }: { etiket: string; zorunlu?: boolean; istegeBagli?: boolean; genis?: boolean; aciklama?: string; children: React.ReactNode }) {
  return (
    <label className="dfa-alan" data-genis={genis ? "1" : undefined}>
      <span className="dfa-etiket">{etiket}{zorunlu ? <b aria-hidden="true"> *</b> : null}{istegeBagli ? <span className="dfa-istege"> (isteğe bağlı)</span> : null}</span>
      {children}
      {aciklama ? <small className="dfa-aciklama">{aciklama}</small> : null}
    </label>
  );
}

/** Aydınlatma metninin altı bölümü; hem ilk ekranda hem formun üstündeki açılır kutuda. */
export function AydinlatmaMetniGoster({ metin }: { metin: AydinlatmaMetni }) {
  return (
    <dl className="dfa-aydinlatma">
      {AYDINLATMA_BOLUMLERI.map(([k, ad]) => (
        <div key={k}><dt>{ad}</dt><dd>{metin[k]}</dd></div>
      ))}
    </dl>
  );
}

/* Son adım: beyan ve ekler. Değerler formun o anki alanlarından (adayBeyaniniOku, sunucuyla aynı okuma). */
function Gozden({ ozet, belgeler, donemler, duzenle }: { ozet: AdayBeyani; belgeler: Belge[]; donemler: { deger: string; ad: string }[]; duzenle: (adim: number) => void }) {
  const k = ozet.kisisel;
  const faaliyet = FAALIYET_ALANLARI.filter(([x]) => ozet.faaliyet[x] > 0).map(([x, a]) => `${a}: ${ozet.faaliyet[x]}`);
  if (ozet.faaliyet.h5) faaliyet.push("h-indeksi 5 ve üzeri");
  if (ozet.faaliyet.yurtdisi) faaliyet.push("İlk 300 üniversitede en az 6 ay araştırma");
  const atif = ozet.atif.wos + ozet.atif.scopus + ozet.atif.bkci + ozet.atif.trd + ozet.atif.diger;
  const bos = <span className="dfa-gz-bos">Girilmedi</span>;
  return (
    <div className="dfa-gozden" aria-label="Gözden geçirme">
      <GzBolum baslik="Kişisel ve akademik bilgiler" adim={0} duzenle={duzenle}>
        <Gz ad="Adı soyadı" deger={k.ad || bos} />
        <Gz ad="Unvan · kurum" deger={[k.unvan, k.kurum, k.bolum].filter(Boolean).join(" · ") || bos} />
        <Gz ad="Doktora / uzmanlık" deger={[k.doktora_turu, k.doktora_kurum, k.doktora_tarihi ? `bitiş ${gunYazisi(k.doktora_tarihi)}` : null].filter(Boolean).join(" · ") || bos} />
      </GzBolum>
      <GzBolum baslik="Başvuru" adim={1} duzenle={duzenle}>
        <Gz ad="Temel alan" deger={ozet.basvuru.temel_alan || bos} />
        <Gz ad="Dönem" deger={donemler.find((d) => d.deger === ozet.basvuru.donem)?.ad ?? bos} />
      </GzBolum>
      <GzBolum baslik={`Yayınlar (${ozet.yayinlar.length})`} adim={2} duzenle={duzenle}>
        {ozet.yayinlar.length ? (
          <ol className="dfa-gz-liste">
            {ozet.yayinlar.map((y, i) => (
              <li key={i}><b>{y.baslik}</b><span>{[YAYIN_TURLERI.find(([x]) => x === y.tur)?.[1], (INDEKSLER.find(([x]) => x === y.indeks)?.[1] ?? "") + (y.q ? ` Q${y.q}` : ""), YAYIN_DURUMLARI.find(([x]) => x === y.durum)?.[1], y.tarih ? gunYazisi(y.tarih) : "tarih yok"].filter(Boolean).join(" · ")}</span></li>
            ))}
          </ol>
        ) : <p className="dfa-gz-bos">Yayın girilmedi</p>}
      </GzBolum>
      <GzBolum baslik="Atıf ve ders" adim={3} duzenle={duzenle}>
        <Gz ad="Atıf (doktora sonrası)" deger={atif ? `${atif} atıf` : bos} />
        <Gz ad="Ders verilen yarıyıl" deger={ozet.ders.yariyil ? String(ozet.ders.yariyil) : bos} />
      </GzBolum>
      <GzBolum baslik="Diğer faaliyetler ve dil" adim={4} duzenle={duzenle}>
        <Gz ad="Faaliyetler" deger={faaliyet.length ? faaliyet.join(" · ") : bos} />
        <Gz ad="Yabancı dil" deger={ozet.dil.tur ? `${DIL_SINAVLARI.find(([x]) => x === ozet.dil.tur)?.[1]} · ${String(ozet.dil.puan).replace(".", ",")}${ozet.dil.tarih ? ` · ${gunYazisi(ozet.dil.tarih)}` : ""}` : bos} />
      </GzBolum>
      <GzBolum baslik={`Ekler (${belgeler.length})`} adim={5} duzenle={duzenle}>
        {belgeler.length ? (
          <ul className="dfa-gz-liste">{belgeler.map((g) => <li key={g.id}><b>{g.ad}</b><span>{BELGE_TURLERI.find(([x]) => x === g.tur)?.[1] ?? g.tur}</span></li>)}</ul>
        ) : <p className="dfa-gz-bos">Belge yüklenmedi</p>}
      </GzBolum>
    </div>
  );
}

function GzBolum({ baslik, adim, duzenle, children }: { baslik: string; adim: number; duzenle: (adim: number) => void; children: React.ReactNode }) {
  return (
    <section className="dfa-gz-bolum">
      <div className="dfa-gz-bas"><h3>{baslik}</h3><button type="button" className="dfa-bag dfa-duzenle" onClick={() => duzenle(adim)}>Düzenle</button></div>
      {children}
    </section>
  );
}
function Gz({ ad, deger }: { ad: string; deger: React.ReactNode }) {
  return <p className="dfa-gz"><span>{ad}</span><b>{deger}</b></p>;
}
