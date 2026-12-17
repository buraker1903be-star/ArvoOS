"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { Alan, Dugme, DurumEtiketi, Girdi, MetinAlani, OnayKutusu, Secim } from "../../../components/ui";
import { TarihSecici } from "../../../components/tarih-secici";
import {
  DONEM_SECENEKLERI, DURUM_GRUPLARI, NOT_SINIRI, MESAJ_SINIRI, KONU_SINIRI, gunYazisi, paraYazisi,
  type DonemSecimi, type DurumGrubu, type RaporModeli,
} from "@/lib/is-raporu";
import type { IsListeParametreleri } from "../is-listesi";
import { raporGonder, raporKapsamiAl, raporOnizle, type KapsamSonucu, type OnizlemeSonucu } from "./actions";
import "./rapor-cekmecesi.css";

/*
  RAPOR HAZIRLA ÇEKMECESİ (17.12.2026). Personel dönemini, rapora girecek
  işleri ve alıcı yöneticiyi seçer, kısa bir değerlendirme yazar; önizler,
  PDF indirir ya da e-postayla iletir.

  Çekmece LİSTENİN SÜZGEÇLERİYLE başlar (sayfa adresindeki süzgeç
  çekmeceye prop olarak geliyor; değiştirmek için çekmeceyi kapatıp
  listeyi süzmek yeter). Aday işler sunucudan, listeyle AYNI süzgeç
  işlevinden gelir ve hepsi seçili başlar; personel tek tek çıkarabilir.

  Önizleme, PDF ve e-posta aynı OLUŞTURMA ANIYLA üretilir: önizledikten
  sonra indirilen dosya ile postadaki ek bayt bayt aynı. Kapsamda bir şey
  değişince (dönem, seçim, not, alıcı) önizleme düşer — eski önizlemeyi
  göndermek mümkün olmasın.
*/

const TON: Record<DurumGrubu, string> = { tamamlandi: "success", gecikti: "danger", onay: "warning", devam: "info" };
const boyutYazisi = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`);

type Kapsam = Extract<KapsamSonucu, { ok: true }>;
type Onizleme = Extract<OnizlemeSonucu, { ok: true }>;
type Asama = "duzen" | "onizleme" | "gonder";

export function RaporCekmecesi({ suzgec }: { suzgec: IsListeParametreleri }) {
  const kimlik = useId();
  const [secim, setSecim] = useState<DonemSecimi>("bu-ay");
  const [bas, setBas] = useState("");
  const [son, setSon] = useState("");
  const [kapsam, setKapsam] = useState<Kapsam | null>(null);
  const [kapsamHatasi, setKapsamHatasi] = useState<string | null>(null);
  const [cikarilan, setCikarilan] = useState<Set<string>>(new Set());
  const [alici, setAlici] = useState("");
  const [not, setNot] = useState("");
  const [sonOnizleme, setOnizleme] = useState<(Onizleme & { imza: string }) | null>(null);
  const [asama, setAsama] = useState<Asama>("duzen");
  const [hata, setHata] = useState<string | null>(null);
  const [konu, setKonu] = useState("");
  const [mesaj, setMesaj] = useState("");
  const [sonuc, setSonuc] = useState<{ tur: "basari" | "hata"; metin: string } | null>(null);
  const [okunuyor, kapsamGecisi] = useTransition();
  const [hazirlaniyor, onizlemeGecisi] = useTransition();
  const [gonderiliyor, gonderimGecisi] = useTransition();
  const [indiriliyor, setIndiriliyor] = useState(false);
  const istekSirasi = useRef(0);

  const donem = useMemo(() => ({ secim, bas: secim === "ozel" ? bas : undefined, son: secim === "ozel" ? son : undefined }), [secim, bas, son]);
  const ozelEksik = secim === "ozel" && (!bas || !son);

  /* Dönem değişince adaylar yeniden okunur; seçimden çıkarılanlar korunur (aynı iş yeniden gelirse çıkarılmış kalır). */
  useEffect(() => {
    if (ozelEksik) return;
    const sira = ++istekSirasi.current;
    kapsamGecisi(async () => {
      const k = await raporKapsamiAl({ suzgec, donem });
      if (sira !== istekSirasi.current) return;
      if (!k.ok) { setKapsam(null); setKapsamHatasi(k.hata); return; }
      setKapsamHatasi(null);
      setKapsam(k);
      setAlici((once) => once || k.alicilar.find((a) => a.varsayilan)?.id || "");
    });
  }, [suzgec, donem, ozelEksik]);

  const adaylar = kapsam?.adaylar ?? [];
  const secilenler = adaylar.filter((a) => !cikarilan.has(a.id)).map((a) => a.id);
  /* Kapsam ya da içerik değişince eski önizleme geçersiz: önizleme hangi girdiyle
     üretildiğini taşır, eşleşmiyorsa yok sayılır (eski önizleme gönderilemesin). */
  const imza = JSON.stringify([donem, secilenler, not, alici]);
  const gecerliOnizleme = sonOnizleme && sonOnizleme.imza === imza ? sonOnizleme : null;
  const girdi = (olusturma?: string) => ({ suzgec, donem, isler: secilenler, not, olusturma });
  const aliciAdi = kapsam?.alicilar.find((a) => a.id === alici)?.ad ?? null;

  function degistir(id: string, secili: boolean) {
    setCikarilan((once) => { const s = new Set(once); if (secili) s.delete(id); else s.add(id); return s; });
  }

  function onizle() {
    setHata(null);
    onizlemeGecisi(async () => {
      const o = await raporOnizle(girdi(), alici || null);
      if (!o.ok) { setHata(o.hata); return; }
      setOnizleme({ ...o, imza });
      setSonuc(null);
      setKonu(o.konu);
      setMesaj(o.mesaj);
      setAsama("onizleme");
    });
  }

  async function pdfIndir() {
    const onizleme = gecerliOnizleme;
    if (!onizleme) return;
    setHata(null);
    setIndiriliyor(true);
    try {
      const yanit = await fetch("/panel/operations/isler/rapor/pdf", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(girdi(onizleme.model.olusturma)),
      });
      if (!yanit.ok) { setHata((await yanit.text()) || "PDF indirilemedi."); return; }
      const blob = await yanit.blob();
      const adres = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = adres;
      a.download = onizleme.pdf.ad;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(adres), 10_000);
    } catch {
      setHata("PDF indirilemedi: sunucuya ulaşılamadı.");
    } finally {
      setIndiriliyor(false);
    }
  }

  function gonder() {
    const onizleme = gecerliOnizleme;
    if (!onizleme) return;
    setSonuc(null);
    gonderimGecisi(async () => {
      const g = await raporGonder(girdi(onizleme.model.olusturma), { alici, konu, mesaj });
      setSonuc(g.ok
        ? { tur: "basari", metin: `Rapor ${g.alici} adlı yöneticiye gönderildi. Ek: ${g.ek.ad} (${boyutYazisi(g.ek.boyut)}).` }
        : { tur: "hata", metin: g.hata });
    });
  }

  const onizleme = gecerliOnizleme;
  if (asama !== "duzen" && onizleme) {
    return (
      <div className="isr" data-testid="rapor-cekmecesi" data-asama={asama}>
        {asama === "onizleme" ? (
          <>
            <RaporOnizlemesi model={onizleme.model} />
            {hata ? <p className="isr-uyari" role="alert">{hata}</p> : null}
            <div className="isr-eylem">
              <Dugme tur="ikincil" onClick={() => setAsama("duzen")}>Düzenle</Dugme>
              <Dugme tur="ikincil" onClick={pdfIndir} yukleniyor={indiriliyor} data-testid="rapor-pdf-indir">PDF indir</Dugme>
              <Dugme onClick={() => { setSonuc(null); setAsama("gonder"); }} disabled={!alici} title={alici ? undefined : "Önce bir alıcı yönetici seçin"} data-testid="rapor-eposta">E-postayla gönder</Dugme>
            </div>
          </>
        ) : (
          <div className="isr-gonderim" data-testid="rapor-gonderim">
            <h3 className="isr-baslik">Gönderimi gözden geçirin</h3>
            <dl className="isr-ozet-liste">
              <div><dt>Alıcı</dt><dd data-testid="rapor-alici-adi">{aliciAdi ?? "—"}</dd></div>
              <div><dt>Gönderen</dt><dd>ArvoOS (noreply@arvo-os.com); yanıtlar size gelir</dd></div>
            </dl>
            <Girdi etiket="Konu" value={konu} maxLength={KONU_SINIRI} onChange={(e) => setKonu(e.target.value)} required />
            <MetinAlani etiket="Mesaj" value={mesaj} maxLength={MESAJ_SINIRI} rows={8} onChange={(e) => setMesaj(e.target.value)} required />
            <div className="isr-ek" data-testid="rapor-ek">
              <span className="isr-ek-simge" aria-hidden="true">PDF</span>
              <span><strong>{onizleme.pdf.ad}</strong><small>{boyutYazisi(onizleme.pdf.boyut)} · önizlenen raporun aynısı</small></span>
            </div>
            {sonuc ? <p className={sonuc.tur === "basari" ? "isr-basari" : "isr-uyari"} role={sonuc.tur === "basari" ? "status" : "alert"} data-testid="rapor-sonuc" data-tur={sonuc.tur}>{sonuc.metin}</p> : null}
            <div className="isr-eylem">
              <Dugme tur="ikincil" onClick={() => setAsama("onizleme")} disabled={gonderiliyor}>Önizlemeye dön</Dugme>
              <Dugme onClick={gonder} yukleniyor={gonderiliyor} disabled={sonuc?.tur === "basari" || !konu.trim() || !mesaj.trim()} data-testid="rapor-gonder">Gönder</Dugme>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="isr" data-testid="rapor-cekmecesi" data-asama="duzen">
      <section className="isr-bolum" aria-labelledby={`${kimlik}-donem`}>
        <h3 className="isr-baslik" id={`${kimlik}-donem`}>Rapor dönemi</h3>
        <div className="isr-donem">
          <Secim etiket="Dönem" value={secim} onChange={(e) => setSecim(e.target.value as DonemSecimi)} data-testid="rapor-donem">
            {DONEM_SECENEKLERI.map((d) => <option key={d.kod} value={d.kod}>{d.ad}</option>)}
          </Secim>
          {secim === "ozel" ? (
            <>
              <Alan kimlik={`${kimlik}-bas`} etiket="Başlangıç" zorunlu><TarihSecici id={`${kimlik}-bas`} value={bas} onChange={setBas} max={son || undefined} /></Alan>
              <Alan kimlik={`${kimlik}-son`} etiket="Bitiş" zorunlu><TarihSecici id={`${kimlik}-son`} value={son} onChange={setSon} min={bas || undefined} /></Alan>
            </>
          ) : null}
        </div>
        {kapsam ? <p className="isr-ipucu" data-testid="rapor-donem-yazi">{kapsam.donem.yazi}</p> : null}
      </section>

      <section className="isr-bolum" aria-labelledby={`${kimlik}-kapsam`}>
        <div className="isr-bolum-bas">
          <h3 className="isr-baslik" id={`${kimlik}-kapsam`}>Kapsama girecek işler</h3>
          {adaylar.length ? (
            <span className="isr-tumu">
              <Dugme tur="sessiz" boyut="sik" onClick={() => setCikarilan(new Set())}>Tümünü seç</Dugme>
              <Dugme tur="sessiz" boyut="sik" onClick={() => setCikarilan(new Set(adaylar.map((a) => a.id)))}>Hiçbiri</Dugme>
            </span>
          ) : null}
        </div>
        {kapsam ? (
          <div className="isr-cipler" aria-label="Liste süzgeçleri">
            {kapsam.kapsam.map((k) => <span key={k} className="isr-cip">{k}</span>)}
          </div>
        ) : null}
        <p className="isr-ipucu">Liste süzgeçleriyle başlar. Süzgeci değiştirmek için çekmeceyi kapatıp listeyi süzün.</p>
        {kapsamHatasi ? <p className="isr-uyari" role="alert">{kapsamHatasi}</p> : null}
        {ozelEksik ? <p className="isr-ipucu">Özel dönem için başlangıç ve bitiş seçin.</p> : null}
        {kapsam && !adaylar.length ? <p className="isr-bos">Bu dönemde ve süzgeçte iş yok.</p> : null}
        {adaylar.length ? (
          <>
            <p className="isr-sayac" aria-live="polite" data-testid="rapor-sayac"><strong>Rapora {secilenler.length} iş girecek</strong> · {adaylar.length} aday</p>
            <div className="isr-liste" aria-busy={okunuyor || undefined}>
              <table className="isr-tablo">
                <thead><tr><th scope="col"><span className="isr-gizli">Seç</span></th><th scope="col">İş</th><th scope="col">Müşteri</th><th scope="col">Sorumlu</th><th scope="col">Durum</th><th scope="col">Teslim</th></tr></thead>
                <tbody>
                  {adaylar.map((a) => {
                    const secili = !cikarilan.has(a.id);
                    return (
                      <tr key={a.id} data-secili={secili || undefined} data-is={a.id}>
                        <td><OnayKutusu checked={secili} onChange={(e) => degistir(a.id, e.target.checked)} aria-label={`${a.is} rapora girsin`} /></td>
                        <td className="isr-is">{a.is}</td>
                        <td>{a.musteri}</td>
                        <td>{a.sorumlu}</td>
                        <td><DurumEtiketi ton={TON[a.grup]}>{a.durum}</DurumEtiketi></td>
                        <td className="isr-tarih">{a.teslim ? gunYazisi(a.teslim) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </section>

      <section className="isr-bolum" aria-labelledby={`${kimlik}-alici`}>
        <h3 className="isr-baslik" id={`${kimlik}-alici`}>Alıcı ve not</h3>
        {kapsam && !kapsam.alicilar.length ? (
          <p className="isr-ipucu">Kurumunuzda rapor gönderilebilecek bir yönetici (e-postası kayıtlı, ekip yükünü görebilen) yok. PDF’i indirip elle iletebilirsiniz.</p>
        ) : (
          <Secim etiket="Alıcı yönetici" value={alici} onChange={(e) => setAlici(e.target.value)} data-testid="rapor-alici" aciklama="Yalnızca kurumunuzun yöneticileri.">
            <option value="">Seçin</option>
            {kapsam?.alicilar.map((a) => <option key={a.id} value={a.id}>{a.ad}{a.unvan ? ` · ${a.unvan}` : ""}{a.varsayilan ? " (yöneticiniz)" : ""}</option>)}
          </Secim>
        )}
        <MetinAlani etiket="Değerlendirme ve sonraki adımlar" value={not} maxLength={NOT_SINIRI} rows={4} onChange={(e) => setNot(e.target.value)}
          placeholder="Dönemin kısa değerlendirmesi, riskler, sonraki adımlar" data-testid="rapor-not" />
      </section>

      {hata ? <p className="isr-uyari" role="alert">{hata}</p> : null}
      <div className="isr-eylem">
        <Dugme onClick={onizle} yukleniyor={hazirlaniyor} disabled={!secilenler.length || okunuyor || ozelEksik} data-testid="rapor-onizle">Önizle</Dugme>
      </div>
    </div>
  );
}

/** Ekrandaki önizleme: PDF ile AYNI modelden (raporAkisi'nin bölümleri, aynı sıra). */
function RaporOnizlemesi({ model: m }: { model: RaporModeli }) {
  return (
    <article className="isr-onizleme" data-testid="rapor-onizleme" aria-label="Rapor önizlemesi">
      <header className="isr-o-bas">
        <small>{m.kurum.unvan || m.kurum.ad}</small>
        <h3>İş Raporu</h3>
        <dl>
          <div><dt>Dönem</dt><dd>{m.donem.yazi}</dd></div>
          <div><dt>Hazırlayan</dt><dd>{m.hazirlayan}</dd></div>
          <div><dt>Oluşturma tarihi</dt><dd>{m.olusturmaYazisi}</dd></div>
          <div><dt>Kapsam</dt><dd>{m.kapsam.join(" · ")}</dd></div>
        </dl>
      </header>
      <div className="isr-o-ozet" data-testid="rapor-ozet">
        {DURUM_GRUPLARI.map((g) => <div key={g.kod} data-grup={g.kod}><strong>{m.ozet[g.kod]}</strong><span>{g.cogul}</span></div>)}
        <div data-grup="toplam"><strong>{m.ozet.toplam}</strong><span>Toplam</span></div>
      </div>
      {m.tutarGoster && m.toplamTutar.length ? <p className="isr-ipucu">Sözleşme tutarı toplamı: {m.toplamTutar.map((t) => paraYazisi(t.kurus, t.paraBirimi)).join(" + ")}</p> : null}
      {m.not ? <section className="isr-o-not"><h4>Değerlendirme ve sonraki adımlar</h4><p>{m.not}</p></section> : null}
      <div className="isr-liste">
        <table className="isr-tablo">
          <thead><tr><th scope="col">Müşteri</th><th scope="col">İş</th><th scope="col">Sorumlu</th><th scope="col">Aşama</th><th scope="col">Durum</th><th scope="col">Teslim</th>{m.tutarGoster ? <th scope="col">Tutar</th> : null}</tr></thead>
          <tbody>
            {m.isler.map((i) => (
              <tr key={i.id}>
                <td>{i.musteri}</td><td className="isr-is">{i.is}</td><td>{i.sorumlu}</td><td>{i.asama}</td>
                <td><DurumEtiketi ton={TON[i.grup]}>{i.durum}</DurumEtiketi></td>
                <td className="isr-tarih">{i.teslim ? gunYazisi(i.teslim) : "—"}</td>
                {m.tutarGoster ? <td className="isr-tutar">{typeof i.tutar === "number" ? paraYazisi(i.tutar, i.paraBirimi) : "—"}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
