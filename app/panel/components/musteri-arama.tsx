"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dugme } from "./ui";
import "../crm/musteri-sorgu.css";
import "./musteri-arama.css";

/*
  ORTAK MÜŞTERİ ARAMASI (09.12.2026, Finans son düzenlemeleri). CRM
  Talepler çekmecesinin "Müşteri sorgula" görünümü (talep-cekmecesi.tsx →
  MusteriSorgu, musteri-sorgu.css) ile AYNI arama alanı, AYNI müşteri
  kartı, AYNI seçim (radyo kart, Enter ile seç) ve AYNI alt işlem alanı
  ("Yeni kayıt aç" · "Müşteriyi seç"). Finans'ta iki yerde:

  - Yeni müşteri: yazdıkça sunucuda cari kayıtlarında aranır (ara);
    eşleşme seçilirse mevcut kaydın çekmecesi açılır, "Yeni kayıt aç"
    kompakt formu açar.
  - Tahsilat kaydet: açık bakiyeli müşteriler kartlarda ad ve para
    birimi bazında bakiyeyle (kartlar, tarayıcıda süzülür); seçilince
    aynı çekmecede o müşterinin açık kalemleri ve formu açılır.

  Eskiden Yeni müşteri kendi "Ara" formunu (gönder → sayfa yenilenir),
  Tahsilat uzun bir yerel <select>'i kullanıyordu: 300 müşteride listede
  kaydırarak arama, bakiye yalnızca TRY.

  Seçim adresi kalıpla verilir ({id}, {metin}): sunucu bileşeninden
  istemciye işlev geçirilemiyor.
*/
export type MusteriKarti = { id: string; ad: string; telefon?: string | null; eposta?: string | null; ek?: string[]; etiket?: string | null };
export type MusteriAramaYaniti = { ok: true; kartlar: MusteriKarti[]; kesik?: boolean } | { ok: false; message: string };

const GECIKME_MS = 250;
const normal = (s: string) => s.toLocaleLowerCase("tr-TR").normalize("NFC").replace(/\s+/g, " ").trim();
const rakam = (s: string) => s.replace(/\D/g, "");
const basHarfler = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");

function yerelSuz(kartlar: MusteriKarti[], metin: string) {
  const n = normal(metin);
  if (!n) return kartlar;
  const r = rakam(metin);
  return kartlar.filter((k) => normal(k.ad).includes(n) || (k.eposta ?? "").toLowerCase().includes(n) || (r.length >= 3 && rakam(k.telefon ?? "").includes(r)));
}

export function MusteriArama({ etiket, zorunlu, ipucu, bosBaslik, bosMetin, kartlar, ara, secAdresi, yeniAdresi, secEtiketi = "Müşteriyi seç", yeniEtiketi = "Yeni kayıt aç", ilkMetin = "", otomatikOdak = true }: {
  etiket: string;
  zorunlu?: boolean;
  ipucu: string;
  /** Arama yapılmadan önceki boş durum (yalnızca sunucu aramasında). */
  bosBaslik?: string;
  bosMetin?: string;
  /** Tarayıcıda süzülen hazır liste (Tahsilat: açık bakiyeli müşteriler). */
  kartlar?: MusteriKarti[];
  /** Sunucu araması (Yeni müşteri). */
  ara?: (metin: string) => Promise<MusteriAramaYaniti>;
  /** Seçim adresi; {id} yerine kayıt kimliği yazılır. */
  secAdresi: string;
  /** "Yeni kayıt aç" adresi; {metin} yerine aranan metin yazılır. Verilmezse düğme yok. */
  yeniAdresi?: string;
  secEtiketi?: string;
  yeniEtiketi?: string;
  ilkMetin?: string;
  otomatikOdak?: boolean;
}) {
  const router = useRouter();
  const kimlik = useId();
  const girdi = useRef<HTMLInputElement>(null);
  const [metin, setMetin] = useState(ilkMetin);
  const [secim, setSecim] = useState<string | null>(null);
  const [yanit, setYanit] = useState<{ anahtar: string; yanit: MusteriAramaYaniti } | null>(null);
  const [bekleyen, setBekleyen] = useState<string | null>(null);
  const [deneme, setDeneme] = useState(0);
  const [gidiyor, setGidiyor] = useState(false);
  const sira = useRef(0);

  useEffect(() => { if (otomatikOdak) girdi.current?.focus({ preventScroll: true }); }, [otomatikOdak]);

  const n = normal(metin);
  const kisa = Boolean(ara) && n.length > 0 && n.length < 2 && rakam(metin).length < 3;
  const anahtar = ara && n.length >= 2 ? n : null;

  // Yazdıkça gecikmeli sunucu sorgusu; yalnızca son isteğin yanıtı işlenir (CRM sorgusuyla aynı).
  useEffect(() => {
    if (!ara || !anahtar) { sira.current += 1; return; }
    const z = window.setTimeout(() => {
      const bilet = ++sira.current;
      setBekleyen(anahtar);
      ara(metin)
        .then((y) => { if (bilet === sira.current) setYanit({ anahtar, yanit: y }); })
        .catch(() => { if (bilet === sira.current) setYanit({ anahtar, yanit: { ok: false, message: "Arama şu an yapılamadı. Bağlantınızı kontrol edip tekrar deneyin." } }); })
        .finally(() => { if (bilet === sira.current) setBekleyen(null); });
    }, GECIKME_MS);
    return () => window.clearTimeout(z);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anahtar, deneme]);

  const guncel = ara ? (anahtar && yanit?.anahtar === anahtar ? yanit.yanit : null) : { ok: true as const, kartlar: yerelSuz(kartlar ?? [], metin) };
  const yukleniyor = Boolean(ara && anahtar) && (bekleyen === anahtar || !guncel);
  const liste = guncel?.ok ? guncel.kartlar : [];
  const secili = liste.length === 1 && ara ? liste[0] : liste.find((k) => k.id === secim) ?? null;

  const sec = (k: MusteriKarti | null) => {
    if (!k) return;
    setGidiyor(true);
    router.push(secAdresi.replace("{id}", encodeURIComponent(k.id)), { scroll: false });
  };

  let govde: ReactNode;
  if (ara && !n) {
    govde = (
      <div className="musteri-sorgu-durum">
        <span className="musteri-sorgu-durum-simge"><AramaSimgesi /></span>
        <b>{bosBaslik ?? "Ad, telefon ya da e-posta yazın"}</b>
        {bosMetin ? <p>{bosMetin}</p> : null}
      </div>
    );
  } else if (kisa) {
    govde = <div className="musteri-sorgu-durum"><b>{/\p{L}/u.test(metin) ? "En az 2 harf yazın" : "En az 3 rakam yazın"}</b></div>;
  } else if (guncel && !guncel.ok) {
    govde = (
      <div className="musteri-sorgu-durum is-hata" role="alert">
        <b>Arama yapılamadı</b>
        <p>{guncel.message}</p>
        <Dugme tur="ikincil" boyut="sik" onClick={() => setDeneme((d) => d + 1)}>Tekrar dene</Dugme>
      </div>
    );
  } else if (yukleniyor && !guncel) {
    govde = (
      <div className="musteri-sorgu-iskelet" aria-busy="true" aria-label="Aranıyor">
        {[0, 1].map((i) => (
          <div key={i} className="musteri-kart is-iskelet" aria-hidden="true">
            <span className="musteri-avatar" />
            <span className="musteri-kart-govde"><span className="iskelet-cizgi" /><span className="iskelet-cizgi is-kisa" /></span>
          </div>
        ))}
      </div>
    );
  } else if (!liste.length) {
    govde = (
      <div className="musteri-sorgu-durum" role="status">
        <b>{kartlar && !kartlar.length ? "Açık bakiyesi olan müşteri yok" : "Eşleşen müşteri bulunamadı"}</b>
        <p>{yeniAdresi ? "Yazımı kontrol edin ya da başka bir bilgiyle arayın. Yeni müşteriyse “Yeni kayıt aç” ile kaydedin." : "Yazımı kontrol edin ya da başka bir bilgiyle arayın."}</p>
      </div>
    );
  } else {
    govde = (
      <>
        <fieldset className="musteri-sorgu-sonuc" aria-busy={yukleniyor || undefined}>
          <legend>{liste.length === 1 ? "Eşleşen müşteri" : `${ara || n ? "Eşleşen müşteriler" : "Müşteriler"} (${liste.length}) — birini seçin`}</legend>
          {liste.map((k) => {
            const seciliMi = secili?.id === k.id;
            return (
              <label key={k.id} className={seciliMi ? "musteri-kart is-secili" : "musteri-kart"} onDoubleClick={() => sec(k)}>
                <span className="musteri-avatar" aria-hidden="true">{basHarfler(k.ad)}</span>
                <span className="musteri-kart-govde">
                  <b>{k.ad}</b>
                  <small>
                    {k.telefon ? <span><TelefonSimgesi />{k.telefon}</span> : null}
                    {k.eposta ? <span><EpostaSimgesi />{k.eposta}</span> : null}
                    {k.etiket ? <span className="musteri-arama-etiket">{k.etiket}</span> : null}
                    {!k.telefon && !k.eposta && !k.etiket && !k.ek?.length ? <span>İletişim bilgisi yok</span> : null}
                  </small>
                </span>
                {k.ek?.length ? <span className="musteri-arama-ek">{k.ek.map((x) => <b key={x}>{x}</b>)}</span> : null}
                <input type="radio" name={`${kimlik}-secim`} value={k.id} checked={seciliMi} onChange={() => setSecim(k.id)} aria-label={`${k.ad} müşterisini seç`} />
              </label>
            );
          })}
        </fieldset>
        {guncel?.ok && guncel.kesik ? <p className="musteri-sorgu-not">Çok sayıda kayıt eşleşti; ilk sonuçlar gösteriliyor. Aramayı daraltın.</p> : null}
      </>
    );
  }

  return (
    <section className="musteri-sorgu musteri-arama" aria-label={etiket}>
      <div className="os5-alan">
        <label className="os5-etiket" htmlFor={`${kimlik}-ara`}>{etiket}{zorunlu ? <span className="os5-zorunlu" aria-hidden="true">*</span> : null}</label>
        <div className="musteri-sorgu-alan" data-mesgul={yukleniyor || undefined}>
          <span className="musteri-sorgu-alan-simge" aria-hidden="true"><AramaSimgesi /></span>
          <input
            ref={girdi}
            id={`${kimlik}-ara`}
            className="os5-girdi"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            maxLength={120}
            placeholder={ipucu}
            value={metin}
            required={zorunlu && !secili}
            onChange={(o) => { setMetin(o.target.value); setSecim(null); }}
            onKeyDown={(o) => { if (o.key === "Enter") { o.preventDefault(); sec(secili); } }}
          />
          {yukleniyor ? <span className="musteri-sorgu-cark" aria-hidden="true" /> : null}
          {metin ? <button type="button" className="musteri-sorgu-temizle" aria-label="Aramayı temizle" onClick={() => { setMetin(""); setSecim(null); girdi.current?.focus(); }}>×</button> : null}
        </div>
      </div>
      <p className="os5-gizli" aria-live="polite">{guncel?.ok && (n || !ara) ? (liste.length ? `${liste.length} müşteri` : "Eşleşen müşteri yok") : ""}</p>
      <div className="musteri-sorgu-govde">{govde}</div>
      <div className="panel-form-actions kayit-formu-eylem musteri-sorgu-eylem">
        {yeniAdresi ? <Dugme tur="sessiz" onClick={() => { setGidiyor(true); router.push(yeniAdresi.replace("{metin}", encodeURIComponent(metin.trim())), { scroll: false }); }}>{yeniEtiketi}</Dugme> : null}
        <Dugme disabled={!secili} yukleniyor={gidiyor} onClick={() => sec(secili)}>{secEtiketi}</Dugme>
      </div>
    </section>
  );
}

/*
  SEÇİLİ MÜŞTERİ KARTI (09.12.2026, Tahsilat kaydet). Aramadaki kartın
  AYNISI (avatar · ad · telefon/e-posta · bakiye) ama seçim değil bilgi:
  radyo yerine kartın eylemleri (Cari ekstre, Değiştir). Tahsilatlar'ın üst
  düğmesinden ve Alacak detayından açılan tahsilat formu bunu paylaşır.
  Eskiden üst düğmede elle yazılmış bir kopya, alacak detayında tek
  satırlık ayrı bir şerit vardı; iki giriş farklı görünüyordu.
*/
/* `altBilgi` (09.12.2026, gider ödemesi): iletişim satırı yerine kaydın kendi bilgisi (tedarikçi · kategori); kart müşteri dışı bir kaydı da taşır. */
export function SeciliMusteriKarti({ kart, eylemler, etiket = "Müşteri", zorunlu = false, altBilgi }: { kart: MusteriKarti; eylemler?: ReactNode; etiket?: string; zorunlu?: boolean; altBilgi?: string[] }) {
  /* Etiket aramadaki gibi ("Müşteri *"): seçimden önce ve sonra aynı alan. */
  return (
    <div className="musteri-arama musteri-secili os5-alan">
      <span className="os5-etiket">{etiket}{zorunlu ? <span className="os5-zorunlu" aria-hidden="true">*</span> : null}</span>
      <div className="musteri-kart is-secili is-sabit">
        <span className="musteri-avatar" aria-hidden="true">{basHarfler(kart.ad)}</span>
        <span className="musteri-kart-govde">
          <b>{kart.ad}</b>
          <small>
            {altBilgi ? altBilgi.map((x) => <span key={x}>{x}</span>) : null}
            {altBilgi ? null : kart.telefon ? <span><TelefonSimgesi />{kart.telefon}</span> : null}
            {altBilgi ? null : kart.eposta ? <span><EpostaSimgesi />{kart.eposta}</span> : null}
            {altBilgi ? null : !kart.telefon && !kart.eposta ? <span>İletişim bilgisi yok</span> : null}
          </small>
        </span>
        {kart.ek?.length ? <span className="musteri-arama-ek" aria-label="Açık bakiye">{kart.ek.map((x) => <b key={x}>{x}</b>)}</span> : null}
        {eylemler ? <span className="musteri-secili-eylem">{eylemler}</span> : null}
      </div>
    </div>
  );
}

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
function AramaSimgesi() { return <svg {...svg}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>; }
function TelefonSimgesi() { return <svg {...svg}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>; }
function EpostaSimgesi() { return <svg {...svg}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></svg>; }
