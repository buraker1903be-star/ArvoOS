"use client";

import { useState } from "react";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { usePanelCekmece } from "../../components/cekmece-baglami";
import { Girdi, Secim, TarihAlani } from "../../components/ui";
import { paraYaz } from "@/lib/para";
import { kurusOku } from "@/lib/turkish-amount";
import { BELGE_ADI, hakedisNeti } from "@/lib/maas";
import { hakedisKaydet } from "../maas-actions";
import "./ucret.css";

/*
  YENİ HAKEDİŞ ÇEKMECESİ (12.12.2026, onaylı mockup). Eskiden ortada açılan
  bir pencereydi ve "Ödenecek" kaydedildikten sonra listede görünüyordu;
  kullanıcı stopajı yanlış yazdığını ancak satırda fark ediyordu. Artık
  sağ çekmecede ve Ödenecek salt okunur olarak canlı hesaplanır — kural
  sunucuyla aynı işlevden (lib/maas hakedisNeti: tutar − stopaj, eksiye
  düşmez). Kaydedilen tutarı yine sunucu kayıttan hesaplar; buradaki
  yalnızca önizleme.

  Alanlar denetimli: React işlem formunu her sonuçta sıfırlıyor, hata
  dönünce yazılan kalsın. Çekmece her açıldığında (acilis.sira) form
  ilk hâline döner.
*/

type Kisi = { id: string; ad: string };

export function YeniHakedisFormu(ozellik: { kisiler: Kisi[]; bugun: string }) {
  const sira = usePanelCekmece()?.acilis.sira ?? 0;
  return <YeniHakedisFormuIc key={sira} {...ozellik} />;
}

/* Sunucunun okuduğu yoldan (kurusOku): önizleme ile kaydedilen ayrışmasın. Boş kutu null, okunamayan NaN. */
const kurus = (metin: string) => {
  if (!metin.trim()) return null;
  const k = kurusOku(metin);
  return Number.isFinite(k) && k >= 0 ? k : NaN;
};

function YeniHakedisFormuIc({ kisiler, bugun }: { kisiler: Kisi[]; bugun: string }) {
  const [kisi, setKisi] = useState("");
  const [is, setIs] = useState("");
  const [tutar, setTutar] = useState("");
  const [stopaj, setStopaj] = useState("");
  const [belge, setBelge] = useState("smm");
  const [belgeNo, setBelgeNo] = useState("");
  const [not, setNot] = useState("");
  const t = kurus(tutar);
  const s = kurus(stopaj) ?? 0;
  const okunamadi = Number.isNaN(t) || Number.isNaN(s);
  const stopajFazla = t !== null && !okunamadi && s >= t && t > 0;
  const net = t !== null && !okunamadi ? hakedisNeti({ tutar: t, stopaj: s }) : null;

  return (
    <form action={hakedisKaydet} className="panel-form kayit-formu">
      <div className="wide">
        <Secim etiket="Çalışan" name="employee_id" required value={kisi} onChange={(e) => setKisi(e.target.value)}>
          <option value="" disabled>Seçin</option>
          {kisiler.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
        </Secim>
      </div>
      <div className="wide"><TarihAlani etiket="Tarih" name="tarih" required defaultValue={bugun} /></div>
      <div className="wide">
        <Girdi etiket="Yapılan iş" name="aciklama" required minLength={2} maxLength={200} placeholder="ör. Aralık ayı kurulum işleri" value={is} onChange={(e) => setIs(e.target.value)} />
      </div>
      {/* Para kutusu metin + inputMode="decimal" (AGENTS.md): sayı kutusu "12.500" yazımını geçersiz sayıyor. */}
      <Girdi etiket="Tutar (₺)" name="tutar" type="text" inputMode="decimal" autoComplete="off" required placeholder="12.500,00" value={tutar} onChange={(e) => setTutar(e.target.value)} />
      <Girdi etiket="Stopaj (₺)" name="stopaj" type="text" inputMode="decimal" autoComplete="off" placeholder="Müşavirin söylediği" value={stopaj} onChange={(e) => setStopaj(e.target.value)}
        hata={stopajFazla ? "Stopaj tutardan küçük olmalı." : undefined} />
      <Secim etiket="Belge" name="belge_turu" value={belge} onChange={(e) => setBelge(e.target.value)}>
        {Object.entries(BELGE_ADI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </Secim>
      <Girdi etiket="Belge no" name="belge_no" maxLength={60} value={belgeNo} onChange={(e) => setBelgeNo(e.target.value)} />
      <div className="wide ucret-odenecek" aria-live="polite">
        <span>Ödenecek</span>
        <strong data-hakedis-odenecek>{okunamadi ? "Tutar okunamadı" : net === null ? "—" : paraYaz({ altBirim: net, paraBirimi: "TRY" })}</strong>
        <small>Tutar − stopaj · hesaplanır, elle yazılmaz</small>
      </div>
      <div className="wide"><Girdi etiket="Not" name="notlar" maxLength={500} value={not} onChange={(e) => setNot(e.target.value)} /></div>
      <CekmeceFormEylemi bekleyen="Kaydediliyor…">Kaydet</CekmeceFormEylemi>
    </form>
  );
}
