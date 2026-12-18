"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import {
  ADAY_TURLERI, BELGE_TURLERI, DIL_SINAVLARI, DOKTORA_TURLERI, FAALIYET_ALANLARI, INDEKSLER, PATENT_TURLERI, TEMEL_ALANLAR, UNVANLAR,
  YAYIN_DURUMLARI, YAYIN_TURLERI, adayBeyaniniOku, gunYazisi, type AdayBeyani, type AdayPatenti, type AdayYayini, type YayinTuru,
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
  if (/^Yayın \d+/.test(eksik)) return 2;
  if (/Atıf sayılarının/.test(eksik)) return 3;
  return ADIMLAR.length - 1;
}

/* Bekleme durumu useActionState'ten gelir: form artık action ile değil onSubmit ile gönderiliyor (aşağıda) ve useFormStatus onu görmez. */
function Gonder({ children, bekleyen, className, eylem, bekliyor, kilitli }: { children: string; bekleyen: string; className: string; eylem: "taslak" | "teslim"; bekliyor: boolean; kilitli: boolean }) {
  return <button type="submit" className={className} data-eylem={eylem} disabled={kilitli} aria-busy={bekliyor}>{bekliyor ? bekleyen : children}</button>;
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
  const [taslakDurumu, taslakKaydet, taslakBekliyor] = useActionState(taslakEylemi, BOS_ISLEM);
  const [teslimDurumu, teslimEt, teslimBekliyor] = useActionState(teslimEylemi, BOS_ISLEM);
  /*
    Form onSubmit ile gönderilir, <form action> ile DEĞİL (14.12.2026). React 19, action'a
    bağlı formun kontrolsüz alanlarını eylem bitince ilk değerlerine (sayfa açıldığındaki
    taslağa) döndürüyor. Eskiden eksik alanla "Gönder"e ya da "Taslağı kaydet"e basan adayın
    o oturumda yazdıkları ekrandan siliniyordu; düzeltip yeniden gönderdiğinde de boşalan
    alanlar gidiyordu (WebKit kabulünde yayınlar ve doktora tarihi rapora ulaşmadı).
    startTransition içinde çağrılan eylem formu sıfırlamaz. Hangi eylemin çalışacağını basılan
    düğme söyler; Enter'la örtük gönderimde tarayıcı ilk gönder düğmesini (Taslağı kaydet)
    seçiyor, eskiden de öyleydi.
  */
  const gonderimde = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const dugme = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const veri = new FormData(e.currentTarget);
    const taslakMi = dugme?.dataset.eylem === "taslak";
    startTransition(() => (taslakMi ? taslakKaydet : teslimEt)(veri));
  };
  const gonderiliyor = taslakBekliyor || teslimBekliyor;
  const [belgeDurumu, belgeIslemi, belgeBekliyor] = useActionState(belgeEylemi, BOS_BELGE);
  const [rizaDurumu, rizaIslemi, rizaBekliyor] = useActionState(rizaEylemi, BOS_RIZA);
  const rizaVar = rizaDurumu.rizaVar ?? kvkk.acikRiza;
  /* Geri alınan rıza yeniden verilemez (veritabanı kuralı). Eskiden geri alma sonrası ekran
     "Açık rıza verilmedi" yazıp "Açık rıza veriyorum" düğmesini geri getiriyordu; basınca ret geliyordu. */
  const rizaGeri = rizaVar ? false : rizaDurumu.rizaVar === false || kvkk.acikRizaGeri;
  const belgeler = belgeDurumu.belgeler ?? ilkBelgeler;
  const t = taslak;
  const formRef = useRef<HTMLFormElement>(null);
  const pencereRef = useRef<HTMLDialogElement>(null);
  /* Son adımdaki gözden geçirme, formun O ANKİ alanlarından (alanlar kontrolsüz; DOM'da kalıyor). */
  const [ozet, setOzet] = useState<AdayBeyani | null>(null);
  const sonAdim = ADIMLAR.length - 1;
  // Ad ve e-posta CRM kaydından; temel alan ve dönem bağlantıyla verildiyse onlar da yeniden sorulmaz.
  const alanKilitli = Boolean(varsayilan.temel_alan) && TEMEL_ALANLAR.some((a) => a === varsayilan.temel_alan);
  const donemKilitli = Boolean(varsayilan.donem) && donemler.some((d) => d.deger === varsayilan.donem);

  const ilkYayinlar: (AdayYayini | null)[] = t?.yayinlar.length ? t.yayinlar : [null];
  const [yayinlar, setYayinlar] = useState(() => ilkYayinlar.map((y, i) => ({ n: i, y })));
  const [sonraki, setSonraki] = useState(ilkYayinlar.length);
  /*
    Yayın türüne göre ek alanlar (15.12.2026): kitap bölümünde kitabın adı,
    bildiride toplantının adı, kitapta "ders kitabı mı". ÜAK "aynı kitaptan
    tek bölüm", "aynı toplantıdan tek çalışma" ve "ders kitabı puanlanmaz"
    diyor; eskiden bu bilgiler sorulmadığı için puan motoru bu kuralları
    uygulayamıyordu. Tür seçimi izlenir ki yalnızca ilgili alan görünsün.
  */
  const [turler, setTurler] = useState<Record<number, YayinTuru>>(() => Object.fromEntries(ilkYayinlar.map((y, i) => [i, y?.tur ?? "mak"])));
  /* Patent satırları (15.12.2026): ÜAK patent puanını buluşçu sayısına bölüyor; eskiden yalnızca "kaç patent" soruluyordu. */
  const ilkPatentler: AdayPatenti[] = t?.patentler ?? [];
  const [patentler, setPatentler] = useState<{ n: number; p: AdayPatenti | null }[]>(() => ilkPatentler.map((p, i) => ({ n: i, p })));
  const [sonrakiPatent, setSonrakiPatent] = useState(ilkPatentler.length);
  const [onceki, setOnceki] = useState(t?.basvuru.onceki ?? "");

  /* Teslim hatası gelince ilgili adıma git: durum değişimi çizim sırasında izlenir (set-state-in-effect yok). */
  const [gorulenTeslim, setGorulenTeslim] = useState(teslimDurumu);
  if (teslimDurumu !== gorulenTeslim) {
    setGorulenTeslim(teslimDurumu);
    if (teslimDurumu.eksikler.length) setAdim(Math.min(...teslimDurumu.eksikler.map(eksikAdimi)));
  }

  /* Gönderim hatası kartın üstünde çıkar; aday sayfanın altındaki "Gönder"e bastığı için hata görünür alana
     getirilip okunur (alt çubuk onu örtmesin). Eskiden adım değişiyor ama mesaj ekranın dışında kalıyordu. */
  const hataRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (teslimDurumu.mesaj && hataRef.current) { hataRef.current.scrollIntoView({ block: "start", behavior: "smooth" }); hataRef.current.focus({ preventScroll: true }); }
  }, [teslimDurumu]);

  const git = (yeni: number) => {
    const hedef = Math.max(0, Math.min(sonAdim, yeni));
    if (hedef === sonAdim && formRef.current) setOzet(adayBeyaniniOku(new FormData(formRef.current)));
    setAdim(hedef);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };
  /* KVKK tek satırda (onaylı tasarım, 14.12.2026): aydınlatma metnine erişim ve açık rıza durumu her an
     görünür, ayrıntılar pencerede. Eskiden formun üstünde açılır kutu + ayrı büyük rıza kartı vardı ve
     masaüstünde ilk alanlar ekranın altına itiliyordu. Rızanın verilmemesi/geri alınması gönderimi engellemez. */
  const rizaYazisi = !kvkk.acikRizaMetni ? null : rizaVar ? "Açık rıza verildi" : rizaGeri ? "Açık rıza geri alındı" : "Açık rıza verilmedi";
  const kvkkSatiri = (
    <div className="dfa-kvkk-satir">
      <b>Kişisel verileriniz</b>
      <button type="button" className="dfa-metin-bag" onClick={() => pencereRef.current?.showModal()} aria-haspopup="dialog">Aydınlatma metnini aç</button>
      {rizaYazisi ? <span className="dfa-kvkk-riza" data-var={rizaVar ? "1" : undefined}>{rizaYazisi}</span> : null}
    </div>
  );
  const sonKayit = taslakDurumu.an ?? taslakAn;
  const kayitSaati = sonKayit ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", day: "numeric", month: "long" }).format(new Date(sonKayit)) : null;

  return (
    <div className="dfa-govde">
      <div className="dfa-duzen">
      <aside className="dfa-yan">
      <nav aria-labelledby="dfa-adimlar-baslik">
      <h2 id="dfa-adimlar-baslik" className="dfa-yan-baslik">Başvuru adımları</h2>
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
      {kvkkSatiri}
      </aside>
      <div className="dfa-icerik">
      <div className="dfa-ilerleme-alani">
        <p className="dfa-ilerleme" aria-live="polite"><b>Adım {adim + 1} / {ADIMLAR.length}</b><span className="dfa-ilerleme-ad"> · {ADIMLAR[adim]}</span></p>
        <div className="dfa-ilerleme-cubuk" aria-hidden="true"><span style={{ width: `${((adim + 1) / ADIMLAR.length) * 100}%` }} /></div>
      </div>
      {/* Telefonda adım listesi yok; KVKK satırı ilerlemenin hemen altında. */}
      <div className="dfa-kvkk-tel">{kvkkSatiri}</div>

      {taslakDurumu.mesaj ? <p className="dfa-uyari" data-ton={taslakDurumu.durum === "hata" ? "hata" : "tamam"} role="status">{taslakDurumu.mesaj}</p> : null}
      {teslimDurumu.mesaj ? (
        <div ref={hataRef} tabIndex={-1} className="dfa-uyari" data-ton="hata" role="alert">
          <p>{teslimDurumu.mesaj}</p>
          {teslimDurumu.eksikler.length ? <ul>{teslimDurumu.eksikler.map((e) => <li key={e}>{e}</li>)}</ul> : null}
        </div>
      ) : null}

      <form id="dfa-form" ref={formRef} className="dfa-form" onSubmit={gonderimde} noValidate>
        <section className="dfa-adim-kart" hidden={adim !== 0} aria-labelledby="dfa-adim-0">
          <h2 id="dfa-adim-0">{ADIMLAR[0]}</h2>
          {/* Ad ve e-posta danışmanınızın kaydından gelir; formda yeniden sorulmaz (KVKK: yalnızca gereken veri). */}
          <section className="dfa-crm" aria-labelledby="dfa-crm-baslik">
            <h3 id="dfa-crm-baslik">Kayıtlı bilgiler</h3>
            <dl>
              <div><dt>Adı soyadı</dt><dd>{varsayilan.ad}</dd></div>
              {varsayilan.eposta ? <div><dt>E-posta</dt><dd>{varsayilan.eposta}</dd></div> : null}
            </dl>
            <p className="dfa-aciklama">Danışmanınızın kaydından alındı; yanlışsa danışmanınıza bildirin.</p>
          </section>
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

        <section className="dfa-adim-kart" hidden={adim !== 1} aria-labelledby="dfa-adim-1">
          <h2 id="dfa-adim-1">{ADIMLAR[1]}</h2>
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
            <Alan etiket="Başvuru türü" genis aciklama="Yabancı uyruklu ve yurt dışı denklik adaylarında bazı koşulların yerine ÜAK'ın tanımladığı istisna aranır.">
              <select name="aday_turu" defaultValue={t?.basvuru.aday_turu ?? ""}>{ADAY_TURLERI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select>
            </Alan>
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

        <section className="dfa-adim-kart" hidden={adim !== 2} aria-labelledby="dfa-adim-2">
          <h2 id="dfa-adim-2">{ADIMLAR[2]}</h2>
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
                  <Alan etiket="Tür"><select name={`yayin_${n}_tur`} defaultValue={y?.tur ?? "mak"} onChange={(e) => { const v = e.currentTarget.value as YayinTuru; setTurler((x) => ({ ...x, [n]: v })); }}>{YAYIN_TURLERI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                  <Alan etiket="İndeks"><select name={`yayin_${n}_indeks`} defaultValue={y?.indeks ?? "yok"}>{INDEKSLER.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                  <Alan etiket="Çeyrek (SCIE/SSCI)"><select name={`yayin_${n}_q`} defaultValue={y?.q ?? ""}><option value="">Bilmiyorum / yok</option>{["1", "2", "3", "4"].map((q) => <option key={q} value={q}>Q{q}</option>)}</select></Alan>
                  <Alan etiket="Durum"><select name={`yayin_${n}_durum`} defaultValue={y?.durum ?? "yay"}>{YAYIN_DURUMLARI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                  <Alan etiket="Yazar sayısı"><input name={`yayin_${n}_yazar_sayisi`} inputMode="numeric" defaultValue={String(y?.yazar_sayisi ?? 1)} maxLength={3} /></Alan>
                  <Alan etiket="Yazar sıranız"><input name={`yayin_${n}_sira`} inputMode="numeric" defaultValue={String(y?.sira ?? 1)} maxLength={3} /></Alan>
                  <Alan etiket="Yayın tarihi"><TarihSecici name={`yayin_${n}_tarih`} defaultValue={y?.tarih || null} /></Alan>
                  <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_sorumlu`} defaultChecked={y?.sorumlu ?? false} /> Sorumlu yazar / danışmanım</label>
                  <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_tezden`} defaultChecked={y?.tezden ?? false} /> Lisansüstü tezimden üretildi</label>
                  {turler[n] === "bol" || turler[n] === "ans" ? (
                    <>
                      {turler[n] === "ans"
                        ? <Alan etiket="Maddenin yer aldığı ansiklopedi" zorunlu genis aciklama="Ansiklopedinin adı ya da ISBN'i. ÜAK aynı ansiklopediden üç maddeyi bir kitap bölümü sayar."><input name={`yayin_${n}_kitap`} defaultValue={y?.kitap ?? ""} maxLength={300} /></Alan>
                        : <Alan etiket="Bölümün yer aldığı kitap" zorunlu genis aciklama="Kitabın adı ya da ISBN'i. ÜAK aynı kitaptaki bölümlerden yalnızca birini puanlar."><input name={`yayin_${n}_kitap`} defaultValue={y?.kitap ?? ""} maxLength={300} /></Alan>}
                      <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_editor_yoksis`} defaultChecked={y?.editor_yoksis ?? false} /> Kitabın editörü YÖKSİS&apos;e kayıtlı öğretim üyesi</label>
                    </>
                  ) : null}
                  {turler[n] === "kit" ? <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_ders_kitabi`} defaultChecked={y?.ders_kitabi ?? false} /> Ders kitabıdır (özgün bilimsel kitap değil)</label> : null}
                  {turler[n] === "bil" || turler[n] === "bilo" ? (
                    <>
                      <Alan etiket="Sunulduğu bilimsel toplantı" zorunlu genis aciklama="Toplantının adı ve yılı. ÜAK aynı toplantıdan en fazla bir çalışmayı puanlar."><input name={`yayin_${n}_toplanti`} defaultValue={y?.toplanti ?? ""} maxLength={300} /></Alan>
                      <label className="dfa-isaret"><input type="checkbox" name={`yayin_${n}_komite_temsilci`} defaultChecked={y?.komite_temsilci ?? false} /> Düzenleme komitesinde resmî görevlendirilmiş akademisyen temsilci vardı</label>
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          <button type="button" className="dfa-ikincil" onClick={() => { setYayinlar((l) => [...l, { n: sonraki, y: null }]); setTurler((x) => ({ ...x, [sonraki]: "mak" })); setSonraki((s) => s + 1); }}>+ Yayın ekle</button>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 3} aria-labelledby="dfa-adim-3">
          <h2 id="dfa-adim-3">{ADIMLAR[3]}</h2>
          <p className="dfa-not">Doktora/uzmanlık tarihinizden SONRA yayımlanan eserlerinize yapılan atıfların sayısı (kendi atıflarınız hariç).</p>
          <div className="dfa-izgara">
            <Alan etiket="SCIE / SSCI / AHCI / ESCI"><input name="atif_wos" inputMode="numeric" defaultValue={String(t?.atif.wos ?? 0)} /></Alan>
            <Alan etiket="Scopus"><input name="atif_scopus" inputMode="numeric" defaultValue={String(t?.atif.scopus ?? 0)} /></Alan>
            <Alan etiket="BKCI"><input name="atif_bkci" inputMode="numeric" defaultValue={String(t?.atif.bkci ?? 0)} /></Alan>
            <Alan etiket="TR Dizin"><input name="atif_trd" inputMode="numeric" defaultValue={String(t?.atif.trd ?? 0)} /></Alan>
            <Alan etiket="Diğer (Google Scholar vb.)"><input name="atif_diger" inputMode="numeric" defaultValue={String(t?.atif.diger ?? 0)} /></Alan>
          </div>
          <label className="dfa-isaret"><input type="checkbox" name="atif_teyit" defaultChecked={t?.atif.teyit ?? false} /> Sayılar kendi eserlerime yaptığım atıfları içermiyor; bir eserime aynı yayında yapılan birden çok atıfı bir saydım.</label>
          <h3>5. Eğitim ve ders verme</h3>
          <div className="dfa-izgara">
            <Alan etiket="Doktora sonrası ders verdiğiniz yarıyıl (Güz/Bahar) sayısı"><input name="ders_yariyil" inputMode="numeric" defaultValue={String(t?.ders.yariyil ?? 0)} /></Alan>
            <Alan etiket="Doktora sonrası yıllık programlarda ders verdiğiniz farklı yıl sayısı" aciklama="Dönemlik değil yıllık program yürüten bölümler için. Yalnız doktora sonrası yıllar sayılır."><input name="ders_yillik_yil" inputMode="numeric" defaultValue={String(t?.ders.yillik_yil ?? 0)} /></Alan>
            <Alan etiket="Doktora sonrası kadrolu öğretim elemanı olarak geçen tam yıl" aciklama="Yükseköğretim kurumunda kadrolu görev süresi."><input name="ders_kadro_yil" inputMode="numeric" defaultValue={String(t?.ders.kadro_yil ?? 0)} /></Alan>
          </div>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 4} aria-labelledby="dfa-adim-4">
          <h2 id="dfa-adim-4">{ADIMLAR[4]}</h2>
          <div className="dfa-izgara">
            {FAALIYET_ALANLARI.filter(([k]) => !PATENT_TURLERI.some(([p]) => p === k)).map(([k, a]) => <Alan key={k} etiket={a}><input name={`faaliyet_${k}`} inputMode="numeric" defaultValue={String(t?.faaliyet[k] ?? 0)} /></Alan>)}
            <label className="dfa-isaret"><input type="checkbox" name="faaliyet_h5" defaultChecked={t?.faaliyet.h5 ?? false} /> h-indeksim 5 veya üzeri</label>
            <label className="dfa-isaret"><input type="checkbox" name="faaliyet_yurtdisi" defaultChecked={t?.faaliyet.yurtdisi ?? false} /> İlk 300 üniversiteden birinde en az 6 ay araştırma</label>
          </div>
          <h3>Patent ve faydalı model</h3>
          <p className="dfa-not">Her tescil ya da başvuruyu ayrı satırda girin; puan buluşçu sayısına bölünür.</p>
          <input type="hidden" name="patent_satirlari" value="1" />
          {patentler.length ? (
            <ol className="dfa-yayinlar">
              {patentler.map(({ n, p }, sira) => (
                <li key={n} className="dfa-yayin">
                  <div className="dfa-yayin-bas">
                    <b>Patent {sira + 1}</b>
                    <button type="button" className="dfa-bag" onClick={() => setPatentler((l) => l.filter((x) => x.n !== n))}>Kaldır</button>
                  </div>
                  <div className="dfa-izgara">
                    <Alan etiket="Tür"><select name={`patent_${n}_tur`} defaultValue={p?.tur ?? "patent_ulusal"}>{PATENT_TURLERI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
                    <Alan etiket="Buluşçu sayısı (siz dahil)"><input name={`patent_${n}_kisi`} inputMode="numeric" defaultValue={String(p?.kisi ?? 1)} maxLength={3} /></Alan>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
          <button type="button" className="dfa-ikincil" onClick={() => { setPatentler((l) => [...l, { n: sonrakiPatent, p: null }]); setSonrakiPatent((x) => x + 1); }}>+ Patent / faydalı model ekle</button>
          <h3>7. Yabancı dil bilgisi</h3>
          <div className="dfa-izgara">
            <Alan etiket="Sınav"><select name="dil_tur" defaultValue={t?.dil.tur ?? ""}><option value="">Seçiniz</option>{DIL_SINAVLARI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
            <Alan etiket="Puan"><input name="dil_puan" inputMode="decimal" defaultValue={t?.dil.puan ? String(t.dil.puan).replace(".", ",") : ""} maxLength={6} /></Alan>
            <Alan etiket="Sınav tarihi"><TarihSecici name="dil_tarih" defaultValue={t?.dil.tarih || null} /></Alan>
          </div>
        </section>

        <section className="dfa-adim-kart" hidden={adim !== 5} aria-labelledby="dfa-adim-5">
          <h2 id="dfa-adim-5">{ADIMLAR[5]}</h2>
          <p className="dfa-not">PDF, JPG, PNG ya da Word (DOCX); dosya başına en çok 5 MB. Belgeyi şimdi ya da formu göndermeden önce istediğiniz zaman yükleyebilirsiniz.</p>
          <div className="dfa-izgara">
            <Alan etiket="Belge türü"><select name="belge_tur" form="dfa-belge" defaultValue="cv">{BELGE_TURLERI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}</select></Alan>
            <Alan etiket="Dosya"><input type="file" name="belge" form="dfa-belge" accept="application/pdf,image/jpeg,image/png,.docx" /></Alan>
          </div>
          {/* Belge düğmesi ayrı forma (dfa-belge) bağlı; durumu o formun useActionState'inden. */}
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

        <section className="dfa-adim-kart" hidden={adim !== 6} aria-labelledby="dfa-adim-6">
          <h2 id="dfa-adim-6">{ADIMLAR[6]}</h2>
          <p className="dfa-not">Göndermeden önce beyanınızı ve eklerinizi kontrol edin; düzeltmek için ilgili bölümün yanındaki “Düzenle”ye basın. Gönderdiğiniz bilgiler danışmanınızın kaydına iletilir ve beyanınıza göre bir ön değerlendirme hazırlanır. Ön değerlendirme resmî bir puan değildir; uzman belgelerinizi inceledikten sonra size dönüş yapar. Gönderdikten sonra form değiştirilemez.</p>
          {ozet ? <Gozden ozet={ozet} belgeler={belgeler} donemler={donemler} duzenle={git} /> : null}
          <Alan etiket="Eklemek istedikleriniz" istegeBagli genis><textarea name="notlar" rows={4} defaultValue={t?.notlar ?? ""} maxLength={2000} /></Alan>
          {/* Doğruluk beyanı yalnızca doğruluk içindir; açık rıza bundan AYRI (yukarıda) verilir. Eskiden tek kutu ikisini birden kapsıyordu. */}
          <label className="dfa-isaret dfa-beyan"><input type="checkbox" name="beyan" defaultChecked={t?.beyan ?? false} /> Bu formda verdiğim bilgilerin doğru ve eksiksiz olduğunu beyan ederim.<b className="dfa-yildiz" aria-hidden="true"> *</b></label>
        </section>

        {/* Düğmeler her adımda AYNI yapışkan çubukta; ilk adımda Geri yok, son adımda "Devam et"in yerini "Gönder" alır.
            Çubuk kartın akışında (sticky): alanların ve hata mesajlarının üstüne binmez, odaklanan alan
            scroll-padding ile çubuğun üstünde kalır. */}
        <div className="dfa-cubuk">
          {adim > 0 ? <button type="button" className="dfa-ikincil dfa-geri" onClick={() => git(adim - 1)}>Geri</button> : null}
          <Gonder className="dfa-ikincil" eylem="taslak" bekliyor={taslakBekliyor} kilitli={gonderiliyor} bekleyen="Kaydediliyor…">Taslağı kaydet</Gonder>
          {adim < sonAdim
            ? <button type="button" className="dfa-birincil dfa-ileri" onClick={() => git(adim + 1)}>Devam et</button>
            : <Gonder className="dfa-birincil dfa-ileri" eylem="teslim" bekliyor={teslimBekliyor} kilitli={gonderiliyor} bekleyen="Gönderiliyor…">Gönder</Gonder>}
        </div>
        {kayitSaati ? <p className="dfa-kayit">Son kayıt: {kayitSaati}</p> : null}
      </form>
      </div>
      </div>
      <dialog ref={pencereRef} className="dfa-pencere" aria-labelledby="dfa-pencere-baslik"
        onCancel={(e) => { e.preventDefault(); pencereRef.current?.close(); }}
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); pencereRef.current?.close(); } }}>
        {/* WebKit yerel Esc ile <dialog>'u kapatmıyordu (öykünmede ölçüldü); Esc elle de dinleniyor. */}
        <div className="dfa-pencere-bas">
          <h2 id="dfa-pencere-baslik">Kişisel verileriniz</h2>
          <button type="button" className="dfa-ikincil" onClick={() => pencereRef.current?.close()}>Kapat</button>
        </div>
        <p className="dfa-not">Aydınlatma metnini {new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(kvkk.okunduAt))} tarihinde okudunuz.</p>
        <AydinlatmaMetniGoster metin={kvkk.metin} />
        {kvkk.acikRizaMetni ? (
          <section className="dfa-riza" aria-labelledby="dfa-riza-baslik">
            <h3 id="dfa-riza-baslik">Açık rıza <small>(isteğe bağlı, ayrı bir onaydır)</small></h3>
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
      </dialog>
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
  const faaliyet = FAALIYET_ALANLARI.filter(([x]) => ozet.faaliyet[x] > 0 && !PATENT_TURLERI.some(([p]) => p === x)).map(([x, a]) => `${a}: ${ozet.faaliyet[x]}`);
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
        <Gz ad="Başvuru türü" deger={ADAY_TURLERI.find(([x]) => x === (ozet.basvuru.aday_turu ?? ""))?.[1] ?? bos} />
      </GzBolum>
      <GzBolum baslik={`Yayınlar (${ozet.yayinlar.length})`} adim={2} duzenle={duzenle}>
        {ozet.yayinlar.length ? (
          <ol className="dfa-gz-liste">
            {ozet.yayinlar.map((y, i) => (
              <li key={i}><b>{y.baslik}</b><span>{[YAYIN_TURLERI.find(([x]) => x === y.tur)?.[1], (INDEKSLER.find(([x]) => x === y.indeks)?.[1] ?? "") + (y.q ? ` Q${y.q}` : ""), YAYIN_DURUMLARI.find(([x]) => x === y.durum)?.[1], y.tarih ? gunYazisi(y.tarih) : "tarih yok", (y.tur === "bol" || y.tur === "ans") && y.kitap ? `${y.tur === "ans" ? "ansiklopedi" : "kitap"}: ${y.kitap}` : "", (y.tur === "bil" || y.tur === "bilo") && y.toplanti ? `toplantı: ${y.toplanti}` : "", y.tur === "kit" && y.ders_kitabi ? "ders kitabı" : ""].filter(Boolean).join(" · ")}</span></li>
            ))}
          </ol>
        ) : <p className="dfa-gz-bos">Yayın girilmedi</p>}
      </GzBolum>
      <GzBolum baslik="Atıf ve ders" adim={3} duzenle={duzenle}>
        <Gz ad="Atıf (doktora sonrası)" deger={atif ? `${atif} atıf${ozet.atif.teyit ? " · kendine atıf hariç, aynı yayında tek sayıldı" : " · teyit edilmedi"}` : bos} />
        <Gz ad="Ders verilen yarıyıl" deger={ozet.ders.yariyil ? String(ozet.ders.yariyil) : bos} />
        <Gz ad="Yıllık programda ders (yıl)" deger={ozet.ders.yillik_yil ? String(ozet.ders.yillik_yil) : bos} />
        <Gz ad="Kadrolu görev (yıl)" deger={ozet.ders.kadro_yil ? String(ozet.ders.kadro_yil) : bos} />
      </GzBolum>
      <GzBolum baslik="Diğer faaliyetler ve dil" adim={4} duzenle={duzenle}>
        <Gz ad="Faaliyetler" deger={faaliyet.length ? faaliyet.join(" · ") : bos} />
        <Gz ad="Patent / faydalı model" deger={ozet.patentler?.length ? ozet.patentler.map((p) => `${PATENT_TURLERI.find(([x]) => x === p.tur)?.[1]} (${p.kisi} buluşçu)`).join(" · ") : bos} />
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
