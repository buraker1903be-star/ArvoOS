"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { Dugme, Girdi, OnayKutusu } from "../../../components/ui";
import { NOT_SINIRI, RAPOR_SUTUNLARI } from "@/lib/is-raporu";
import type { IsListeParametreleri } from "../is-listesi";
import { raporKapsamiAl, type KapsamSonucu } from "./actions";
import "./rapor-cekmecesi.css";

/*
  RAPOR HAZIRLA ÇEKMECESİ (17.12.2026, ikinci sürüm). Personel rapora
  girecek işleri seçer, her satıra yöneticiye iletmek istediği notu yazar
  ve Excel indirir. Sütunlar çekmecede ve dosyada aynı: Müşteri · Görev
  Adımı · Not. Önceki sürümün PDF'i, yönetici seçimi ve e-postası kaldırıldı.

  Çekmece LİSTENİN SÜZGEÇLERİYLE açılır (sayfa adresindeki süzgeç prop
  olarak geliyor; değiştirmek için çekmeceyi kapatıp listeyi süzmek yeter).
  Hiçbir iş önceden seçili gelmez: rapor personelin seçtiği işlerden oluşur.
  Bir satıra not yazmak o işi seçer.

  Notlar yalnızca bu ekranın durumunda tutulur ve Excel isteğiyle sunucuya
  gider; hiçbir yere kaydedilmez, iş kaydının notlarını değiştirmez.
  Çekmece kapanınca (içerik yalnızca açıkken çizilir) notlar silinir.
*/

type Aday = Extract<KapsamSonucu, { ok: true }>["adaylar"][number];

export function RaporCekmecesi({ suzgec }: { suzgec: IsListeParametreleri }) {
  const kimlik = useId();
  const [kapsam, setKapsam] = useState<string[]>([]);
  const [adaylar, setAdaylar] = useState<Aday[] | null>(null);
  const [okumaHatasi, setOkumaHatasi] = useState<string | null>(null);
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const [notlar, setNotlar] = useState<Record<string, string>>({});
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [indiriliyor, setIndiriliyor] = useState(false);
  const [okunuyor, okumaGecisi] = useTransition();

  useEffect(() => {
    okumaGecisi(async () => {
      const k = await raporKapsamiAl(suzgec);
      if (!k.ok) { setOkumaHatasi(k.hata); setAdaylar([]); return; }
      setKapsam(k.kapsam);
      setAdaylar(k.adaylar);
    });
  }, [suzgec]);

  const liste = adaylar ?? [];
  /* Dosyadaki sıra listedeki sıradır (personelin gördüğü sıra). */
  const secilenler = liste.filter((a) => secili.has(a.id));

  function sec(id: string, acik: boolean) {
    setSecili((once) => { const s = new Set(once); if (acik) s.add(id); else s.delete(id); return s; });
    setBilgi(null);
  }
  function notYaz(id: string, metin: string) {
    setNotlar((once) => ({ ...once, [id]: metin }));
    if (metin.trim()) sec(id, true);
  }

  async function excelIndir() {
    setHata(null); setBilgi(null); setIndiriliyor(true);
    try {
      const yanit = await fetch("/panel/operations/isler/rapor/excel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ satirlar: secilenler.map((a) => ({ id: a.id, not: notlar[a.id] ?? "" })) }),
      });
      if (!yanit.ok) { setHata((await yanit.text()) || "Excel indirilemedi."); return; }
      const ad = dosyaAdi(yanit.headers.get("content-disposition")) ?? "İş raporu.xlsx";
      const adres = URL.createObjectURL(await yanit.blob());
      const a = document.createElement("a");
      a.href = adres; a.download = ad;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(adres), 10_000);
      setBilgi(`${secilenler.length} işlik rapor indirildi: ${ad}`);
    } catch {
      setHata("Excel indirilemedi: sunucuya ulaşılamadı.");
    } finally {
      setIndiriliyor(false);
    }
  }

  return (
    <div className="isr" data-testid="rapor-cekmecesi">
      <div className="isr-ust">
        <div className="isr-cipler" aria-label="Liste süzgeçleri">
          {kapsam.map((k) => <span key={k} className="isr-cip">{k}</span>)}
        </div>
        <p className="isr-ipucu">Liste süzgeçleriyle başlar; değiştirmek için çekmeceyi kapatıp listeyi süzün. Notlar yalnızca bu rapora yazılır, iş kaydındaki notlar değişmez.</p>
      </div>

      {okumaHatasi ? <p className="isr-uyari" role="alert">{okumaHatasi}</p> : null}
      {adaylar === null || okunuyor ? <p className="isr-ipucu" aria-live="polite">İşler okunuyor…</p> : null}
      {adaylar && !okunuyor && !okumaHatasi && !liste.length ? <p className="isr-bos">Bu süzgeçte iş yok.</p> : null}

      {liste.length ? (
        <>
          <div className="isr-bolum-bas">
            <p className="isr-sayac" aria-live="polite" data-testid="rapor-sayac"><strong>Rapora {secilenler.length} iş girecek</strong> · {liste.length} iş listede</p>
            <span className="isr-tumu">
              <Dugme tur="sessiz" boyut="sik" onClick={() => setSecili(new Set(liste.map((a) => a.id)))}>Tümünü seç</Dugme>
              <Dugme tur="sessiz" boyut="sik" onClick={() => setSecili(new Set())}>Hiçbiri</Dugme>
            </span>
          </div>
          <div className="isr-liste">
            <table className="isr-tablo">
              <thead>
                <tr>
                  <th scope="col" className="isr-sec"><span className="isr-gizli">Seç</span></th>
                  {RAPOR_SUTUNLARI.map((s) => <th key={s} scope="col">{s}</th>)}
                </tr>
              </thead>
              <tbody>
                {liste.map((a) => {
                  const acik = secili.has(a.id);
                  return (
                    <tr key={a.id} data-is={a.id} data-secili={acik || undefined}>
                      <td className="isr-sec"><OnayKutusu checked={acik} onChange={(e) => sec(a.id, e.target.checked)} aria-label={`${a.musteri} · ${a.is} rapora girsin`} /></td>
                      <td className="isr-musteri"><span>{a.musteri}</span><small>{a.is}</small></td>
                      <td className="isr-adim">{a.adim}</td>
                      <td className="isr-not">
                        <Girdi etiket={`${a.is} için not`} etiketGizli value={notlar[a.id] ?? ""} maxLength={NOT_SINIRI}
                          placeholder="Yöneticiye not" onChange={(e) => notYaz(a.id, e.target.value)} id={`${kimlik}-${a.id}`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {hata ? <p className="isr-uyari" role="alert">{hata}</p> : null}
      {bilgi ? <p className="isr-basari" role="status" data-testid="rapor-bilgi">{bilgi}</p> : null}
      <div className="isr-eylem">
        <Dugme onClick={excelIndir} yukleniyor={indiriliyor} disabled={!secilenler.length} data-testid="rapor-excel">Excel İndir</Dugme>
      </div>
    </div>
  );
}

/** content-disposition'dan Türkçe dosya adı (filename*), yoksa ASCII olan. */
function dosyaAdi(baslik: string | null): string | null {
  if (!baslik) return null;
  const utf = /filename\*=UTF-8''([^;]+)/i.exec(baslik);
  if (utf) { try { return decodeURIComponent(utf[1]); } catch { /* ASCII adına düş */ } }
  return /filename="([^"]+)"/i.exec(baslik)?.[1] ?? null;
}
