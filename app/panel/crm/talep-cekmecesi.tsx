"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { TembelBaglanti as Link } from "../components/tembel-baglanti";
import { usePanelCekmece } from "../components/panel-drawer";
import { Dugme } from "../components/ui";
import { RequestEntryForm } from "./request-entry-form";
import { NEW_REQUEST_PREFILL_EVENT, type NewRequestPrefill } from "./customer-history-keys";
import { musteriSorgula, type MusteriSorguYaniti } from "./musteri-sorgu-actions";
import { basHarfler, listeAramaDegeri, sorguTuru, type KayitTuru } from "./musteri-sorgu";
/* os5-gizli, os5-girdi doğrudan bu bileşende kullanılıyor: stili kendisi alıyor (AGENTS.md). */
import "../components/ui/os5-bilesenler.css";
import "./musteri-sorgu.css";

/*
  TALEPLER ÇEKMECESİ: MÜŞTERİ SORGULA ↔ TALEP GİRİŞİ (02.12.2026, onaylı
  görsel). Tek sağ çekmece (PanelDrawer, telefonda alttan sayfa), iki
  görünüm:

  - "Müşteri sorgula" (sayfanın başlığındaki düğme): tek arama alanında ad,
    telefon ya da e-posta; eşleşen müşterilerin özeti ve kullanıcının
    ERİŞEBİLDİĞİ talep, teklif, sözleşme sayıları (musteri-sorgu-actions.ts:
    kullanıcının kendi oturumu, RLS). Birden fazla eşleşmede seçimi
    kullanıcı yapar; tek eşleşme kendiliğinden seçili gelir.
  - "Talep Girişi" ("Yeni talep" ya da "Müşteriyi seç"): seçilen müşteri
    üstte kompakt özet, form eşleşen bilgilerle dolu (ad, telefon,
    e-posta; künye yalnızca boş alanlara). "Değiştir" sorgulamaya döner.

  FORM HEP BAĞLI: iki görünüm de çizili, yalnızca biri görünür. "Değiştir"
  ile sorgulamaya dönüp başka müşteri seçmek yazılmış talep bilgilerini
  silmiyor; ön doldurma yalnızca müşteri alanlarını yazıyor.
*/

export const TALEP_CEKMECESI_OLAYI = "crm:talep-cekmecesi";
type Gorunum = "sorgu" | "giris";
type FormProps = ComponentProps<typeof RequestEntryForm>;
type Musteri = Extract<MusteriSorguYaniti, { ok: true }>["musteriler"][number];

const GECIKME_MS = 300;

/** Sayfanın başlığındaki "Müşteri sorgula": aynı çekmeceyi sorgulama görünümünde açar. */
export function MusteriSorgulaDugmesi() {
  return (
    <Dugme tur="ikincil" className="crm-lookup-trigger" aria-haspopup="dialog" onClick={() => window.dispatchEvent(new CustomEvent(TALEP_CEKMECESI_OLAYI, { detail: { gorunum: "sorgu" } }))}>
      <AramaSimgesi />
      Müşteri sorgula
    </Dugme>
  );
}

/*
  `sorgulayabilir` = crm.musteri.sorgula (sayfa izin() ile veriyor). Yoksa
  sorgu görünümü hiç çizilmiyor, "Müşteri sorgula" bağlantısı da yok;
  çekmece hangi yoldan açılırsa açılsın talep girişinde. Sunucu işlemi de
  aynı yeteneği ayrıca istiyor (musteri-sorgu-actions.ts).
*/
export function TalepCekmecesi({ sorgulayabilir, ...formProps }: FormProps & { sorgulayabilir: boolean }) {
  const cekmece = usePanelCekmece();
  const [gorunum, setGorunum] = useState<Gorunum>("giris");
  const [secili, setSecili] = useState<Musteri | null>(null);
  const aramaRef = useRef<HTMLInputElement>(null);
  const formKapRef = useRef<HTMLDivElement>(null);

  /* Hangi yoldan açıldı: "Müşteri sorgula" olayı → sorgu; tetikleyici
     ("Yeni talep", postadan ya da eski sorgulamadan ön doldurma) → giriş. */
  const acilisSira = cekmece?.acilis.sira ?? 0;
  const acilisDetay = cekmece?.acilis.detay as { gorunum?: Gorunum } | null | undefined;
  const [sonAcilis, setSonAcilis] = useState(0);
  if (acilisSira !== sonAcilis) {
    setSonAcilis(acilisSira);
    setGorunum(sorgulayabilir && acilisDetay?.gorunum === "sorgu" ? "sorgu" : "giris");
  }

  // Başlık görünüme göre (PanelDrawer bağlamı).
  const baslikAyarla = cekmece?.baslikAyarla;
  const girisBasligi = formProps.academicMode ? "Talep Girişi" : "Yeni talep";
  useEffect(() => {
    baslikAyarla?.(
      gorunum === "sorgu"
        ? { title: "Müşteri sorgula", description: "Mevcut bir müşteriyi bulup seçebilir veya yeni bir müşteri kaydı açabilirsiniz." }
        : { title: girisBasligi, description: secili ? "Seçilen müşteri için yeni bir talep kaydı oluşturun." : undefined },
    );
  }, [gorunum, secili, girisBasligi, baslikAyarla]);

  /* Görünüm değişince odak: sorguda arama alanı. Açılışta çekmecenin odak
     tuzağı odağı pencereye bir karede alıyor (odak-tuzagi.ts); arama alanı
     ondan SONRA odaklanmalı, yoksa yazılanlar hiçbir yere gitmiyordu
     (ölçüldü: odak pencerede kaldı). */
  useEffect(() => {
    if (gorunum !== "sorgu") return;
    const zamanlayici = window.setTimeout(() => aramaRef.current?.focus({ preventScroll: true }), 80);
    return () => window.clearTimeout(zamanlayici);
  }, [gorunum, acilisSira]);

  // Kayıt başarılı: seçim sıfırlanır (form kendini sıfırlıyor, çekmece kapanıyor).
  useEffect(() => {
    const sifirla = () => setSecili(null);
    window.addEventListener("arvo:action-success", sifirla);
    return () => window.removeEventListener("arvo:action-success", sifirla);
  }, []);

  const doldur = (detay: NewRequestPrefill) => window.dispatchEvent(new CustomEvent<NewRequestPrefill>(NEW_REQUEST_PREFILL_EVENT, { detail: detay }));

  const musteriyiSec = (m: Musteri) => {
    setSecili(m);
    setGorunum("giris");
    doldur({ name: m.ad, phone: m.telefonGorunen ?? m.telefon, email: m.eposta, kunye: m.kunye });
  };

  /* Kayıtlı müşteriden yeni müşteriye geçiş: seçilen müşterinin bilgileri
     boşalır (künye: yalnızca otomatik gelenler), talep bilgileri kalır. */
  const musteriyiBirak = (yazilan: NewRequestPrefill | Record<string, never> = {}) => {
    setSecili(null);
    doldur({ name: "", phone: null, email: null, kunye: {}, ...yazilan });
  };

  const yeniKayit = (metin: string) => {
    setGorunum("giris");
    /* Aranan bilgi kendi alanına yazılır. Yeni müşteri taslağından
       "Kayıtlı müşteri"ye bakıp hiçbir şey yazmadan dönen kullanıcının
       yazdığı müşteri bilgileri SİLİNMEZ: eskiden "Yeni kayıt aç" her
       zaman müşteri alanlarını boşaltıyordu. */
    const s = sorguTuru(metin);
    const yazilan = !s || s.tur === "kisa" ? null : s.tur === "eposta" ? { email: metin.trim() } : s.tur === "telefon" ? { phone: metin.trim() } : { name: metin.trim() };
    if (secili) musteriyiBirak(yazilan ?? {});
    else if (yazilan) doldur(yazilan);
  };

  return (
    <div className="talep-cekmecesi">
      {sorgulayabilir ? (
        <MusteriSorgu
          gorunur={gorunum === "sorgu"}
          aramaRef={aramaRef}
          seciliAnahtar={secili?.anahtar ?? null}
          onSec={musteriyiSec}
          onYeniKayit={yeniKayit}
          onKapat={() => cekmece?.kapat()}
        />
      ) : null}
      <div ref={formKapRef} hidden={gorunum !== "giris"} className="talep-giris-gorunum">
        {/*
          YENİ MÜŞTERİ / KAYITLI MÜŞTERİ (02.12.2026, onaylı Talep Girişi
          mockup'ı). Seçim çekmecenin en üstünde: kayıtlıda seçilen
          müşterinin tam adı ve "Değiştir", yenide müşteri alanları formun
          başında. "Kayıtlı müşteri" sorguyu AYNI çekmecede açıyor; form
          gizlenip çizili kaldığı için yazılan talep bilgileri yerinde.
          Seçim yalnızca crm.musteri.sorgula'sı olana: yoksa çekmece tek
          kipte (yeni müşteri), sorgu hiç çizilmiyor.
        */}
        {sorgulayabilir ? (
          <div className="musteri-kipi" role="radiogroup" aria-label="Müşteri">
            <button type="button" role="radio" aria-checked={!secili} className="musteri-kipi-secenek" onClick={() => { if (secili) musteriyiBirak(); }}>Yeni müşteri</button>
            <button type="button" role="radio" aria-checked={Boolean(secili)} className="musteri-kipi-secenek" onClick={() => setGorunum("sorgu")}>Kayıtlı müşteri</button>
          </div>
        ) : null}
        {secili ? (
          <section className="secili-musteri" aria-label="Seçilen müşteri">
            <span className="musteri-avatar" aria-hidden="true">{basHarfler(secili.ad)}</span>
            <div className="secili-musteri-bilgi">
              <b>{secili.ad}</b>
              <small>{[secili.telefonGorunen, secili.eposta].filter(Boolean).join(" · ") || "İletişim bilgisi yok"}</small>
            </div>
            <Dugme tur="sessiz" boyut="sik" onClick={() => setGorunum("sorgu")} aria-label={`Müşteriyi değiştir (şu an ${secili.ad})`}>Değiştir</Dugme>
          </section>
        ) : null}
        <RequestEntryForm {...formProps} musteriGizli={Boolean(secili)} seciciler="panel" />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */

const KAYIT_KARTI: Record<KayitTuru, { etiket: string; adres: (q: string) => string; simge: ReactNode }> = {
  talep: { etiket: "Talep", adres: (q) => `/panel/crm?durum=tumu&arama=${encodeURIComponent(q)}`, simge: <TalepSimgesi /> },
  teklif: { etiket: "Teklif", adres: (q) => `/panel/crm/proposals?status=tumu&search=${encodeURIComponent(q)}`, simge: <BelgeSimgesi /> },
  sozlesme: { etiket: "Sözleşme", adres: (q) => `/panel/crm/contracts?status=tumu&search=${encodeURIComponent(q)}`, simge: <SozlesmeSimgesi /> },
};

function MusteriSorgu({ gorunur, aramaRef, seciliAnahtar, onSec, onYeniKayit, onKapat }: {
  gorunur: boolean;
  aramaRef: React.RefObject<HTMLInputElement | null>;
  seciliAnahtar: string | null;
  onSec: (m: Musteri) => void;
  onYeniKayit: (metin: string) => void;
  onKapat: () => void;
}) {
  const aramaId = useId();
  const [metin, setMetin] = useState("");
  const [yanit, setYanit] = useState<{ anahtar: string; yanit: MusteriSorguYaniti } | null>(null);
  const [bekleyen, setBekleyen] = useState<string | null>(null);
  const [secim, setSecim] = useState<string | null>(seciliAnahtar);
  const [deneme, setDeneme] = useState(0);
  const sira = useRef(0);

  const sorgu = sorguTuru(metin);
  const anahtar = sorgu && sorgu.tur !== "kisa" ? `${sorgu.tur}:${sorgu.desen}` : null;

  // Yazdıkça gecikmeli sorgu; yalnızca son isteğin yanıtı işlenir.
  useEffect(() => {
    if (!anahtar) { sira.current += 1; return; }
    const zamanlayici = window.setTimeout(() => {
      const bilet = ++sira.current;
      setBekleyen(anahtar);
      musteriSorgula(metin)
        .then((y) => { if (bilet === sira.current) setYanit({ anahtar, yanit: y }); })
        .catch(() => { if (bilet === sira.current) setYanit({ anahtar, yanit: { ok: false, message: "Sorgu şu an yapılamadı. Bağlantınızı kontrol edip tekrar deneyin." } }); })
        .finally(() => { if (bilet === sira.current) setBekleyen(null); });
    }, GECIKME_MS);
    return () => window.clearTimeout(zamanlayici);
    // metin anahtarla birlikte değişiyor; deneme "Tekrar dene"yi tetikler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anahtar, deneme]);

  const guncel = anahtar && yanit?.anahtar === anahtar ? yanit.yanit : null;
  const yukleniyor = Boolean(anahtar) && (bekleyen === anahtar || !guncel);
  const musteriler = guncel?.ok ? guncel.musteriler : [];
  // Tek eşleşme kendiliğinden seçili; birden fazlada seçimi kullanıcı yapar.
  const seciliMusteri = musteriler.length === 1 ? musteriler[0] : musteriler.find((m) => m.anahtar === secim) ?? null;

  let govde: ReactNode;
  if (!sorgu) {
    govde = (
      <div className="musteri-sorgu-durum">
        <span className="musteri-sorgu-durum-simge"><AramaSimgesi /></span>
        <b>Ad, telefon ya da e-posta yazın</b>
        <p>Erişebildiğiniz talep, teklif ve sözleşmelerde aranır; eşleşen müşteriyi seçip talep girişine geçersiniz.</p>
      </div>
    );
  } else if (sorgu.tur === "kisa") {
    govde = (
      <div className="musteri-sorgu-durum">
        <b>{sorgu.ipucu === "telefon" ? "En az 3 rakam yazın" : "En az 2 harf yazın"}</b>
      </div>
    );
  } else if (guncel && !guncel.ok) {
    govde = (
      <div className="musteri-sorgu-durum is-hata" role="alert">
        <b>Sorgu yapılamadı</b>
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
  } else if (!musteriler.length) {
    govde = (
      <div className="musteri-sorgu-durum" role="status">
        <b>Eşleşen müşteri bulunamadı</b>
        <p>Yazımı kontrol edin ya da başka bir bilgiyle arayın. Yeni müşteriyse “Yeni kayıt aç” ile bu bilgiyle talep girebilirsiniz.</p>
      </div>
    );
  } else {
    govde = (
      <>
        <fieldset className="musteri-sorgu-sonuc" aria-busy={yukleniyor || undefined}>
          <legend>{musteriler.length === 1 ? "Eşleşen müşteri" : `Eşleşen müşteriler (${musteriler.length}) — birini seçin`}</legend>
          {musteriler.map((m) => {
            const seciliMi = seciliMusteri?.anahtar === m.anahtar;
            return (
              <label key={m.anahtar} className={seciliMi ? "musteri-kart is-secili" : "musteri-kart"}>
                <span className="musteri-avatar" aria-hidden="true">{basHarfler(m.ad)}</span>
                <span className="musteri-kart-govde">
                  <b>{m.ad}</b>
                  <small>
                    {m.telefonGorunen ? <span><TelefonSimgesi />{m.telefonGorunen}</span> : null}
                    {m.eposta ? <span><EpostaSimgesi />{m.eposta}</span> : null}
                    {!m.telefonGorunen && !m.eposta ? <span>İletişim bilgisi yok</span> : null}
                  </small>
                </span>
                <input type="radio" name="musteri-secimi" value={m.anahtar} checked={seciliMi} onChange={() => setSecim(m.anahtar)} aria-label={`${m.ad} müşterisini seç`} />
              </label>
            );
          })}
        </fieldset>
        {guncel?.ok && guncel.kesik ? <p className="musteri-sorgu-not">Çok sayıda kayıt eşleşti; sayılar en az değerlerdir. Aramayı daraltın.</p> : null}
        {seciliMusteri ? (
          <section className="ilgili-kayitlar" aria-label={`İlgili kayıtlar: ${seciliMusteri.ad}`}>
            <h3>İlgili kayıtlar <span>({seciliMusteri.ad})</span></h3>
            <ul>
              {(["talep", "teklif", "sozlesme"] as const).map((tur) => {
                const kart = KAYIT_KARTI[tur];
                const adet = seciliMusteri.sayilar[tur];
                const ic = (
                  <>
                    <span className="ilgili-simge" aria-hidden="true">{kart.simge}</span>
                    <span className="ilgili-metin"><b>{kart.etiket}</b><small>{adet} kayıt</small></span>
                    {adet ? <span className="ilgili-ok" aria-hidden="true">›</span> : null}
                  </>
                );
                return (
                  <li key={tur}>
                    {adet
                      ? <Link className="ilgili-kart" href={kart.adres(listeAramaDegeri(seciliMusteri))} onClick={onKapat}>{ic}</Link>
                      : <span className="ilgili-kart is-bos">{ic}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </>
    );
  }

  return (
    <section className="musteri-sorgu" hidden={!gorunur} aria-label="Müşteri sorgula">
      <div className="musteri-sorgu-alan" data-mesgul={yukleniyor || undefined}>
        <label className="os5-gizli" htmlFor={aramaId}>Ad, telefon veya e-posta</label>
        <span className="musteri-sorgu-alan-simge" aria-hidden="true"><AramaSimgesi /></span>
        <input
          ref={aramaRef}
          id={aramaId}
          className="os5-girdi"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          maxLength={120}
          placeholder="Ad, telefon veya e-posta ile ara"
          value={metin}
          onChange={(olay) => { setMetin(olay.target.value); setSecim(null); }}
          onKeyDown={(olay) => {
            if (olay.key === "Enter") {
              olay.preventDefault();
              if (seciliMusteri) onSec(seciliMusteri);
            }
          }}
        />
        {yukleniyor ? <span className="musteri-sorgu-cark" aria-hidden="true" /> : null}
        {metin ? (
          <button type="button" className="musteri-sorgu-temizle" aria-label="Aramayı temizle" onClick={() => { setMetin(""); setSecim(null); aramaRef.current?.focus(); }}>×</button>
        ) : null}
      </div>
      <p className="os5-gizli" aria-live="polite">
        {guncel?.ok ? (musteriler.length ? `${musteriler.length} müşteri bulundu` : "Eşleşen müşteri yok") : ""}
      </p>
      <div className="musteri-sorgu-govde">{govde}</div>
      <div className="panel-form-actions kayit-formu-eylem musteri-sorgu-eylem">
        <Dugme tur="sessiz" onClick={() => onYeniKayit(metin)}>Yeni kayıt aç</Dugme>
        <Dugme disabled={!seciliMusteri} onClick={() => seciliMusteri && onSec(seciliMusteri)}>Müşteriyi seç</Dugme>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------------- */
/* Simgeler                                                                 */
/* ---------------------------------------------------------------------- */
const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
function AramaSimgesi() { return <svg {...svg}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>; }
function TelefonSimgesi() { return <svg {...svg}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>; }
function EpostaSimgesi() { return <svg {...svg}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></svg>; }
function TalepSimgesi() { return <svg {...svg}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></svg>; }
function BelgeSimgesi() { return <svg {...svg}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></svg>; }
function SozlesmeSimgesi() { return <svg {...svg}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h4" /></svg>; }
