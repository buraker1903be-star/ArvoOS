"use client";

import { useState } from "react";
import { Dugme, Girdi, MetinAlani, Secim } from "./ui";
import { GONDERIM_EN_COK, SORU_EN_UZUN, SORU_TURLERI, SORU_TURU_ADLARI, type SoruTuru } from "@/lib/musteri-sorulari";

/*
  SERBEST SORU SATIRLARI (13.12.2026). Şablonda olmayan soru: metin, tür
  (seçenek / tarih / kısa metin) ve seçenekli soruda her satıra bir
  seçenek. Satır sayısı istemcide; alan adları sunucunun okuduğu
  `serbest_*_<n>` (lib/musteri-sorulari soruFormunuOku). Boş satır
  gönderilmez.
*/
export function SerbestSorular() {
  const [satirlar, setSatirlar] = useState<{ n: number; tur: SoruTuru }[]>([{ n: 0, tur: "kisa_metin" }]);
  const sonraki = satirlar.length ? Math.max(...satirlar.map((s) => s.n)) + 1 : 0;
  return (
    <div className="msoru-serbest">
      {satirlar.map((satir, sira) => (
        <fieldset key={satir.n} className="msoru-serbest-satir">
          <legend className="msoru-sr">Serbest soru {sira + 1}</legend>
          <Girdi etiket={`Soru ${sira + 1}`} name={`serbest_soru_${satir.n}`} maxLength={SORU_EN_UZUN} placeholder="Örn. Danışmanınızın adı nedir?" />
          <Secim etiket="Yanıt türü" name={`serbest_tur_${satir.n}`} value={satir.tur}
            onChange={(e) => { const tur = e.target.value as SoruTuru; setSatirlar((l) => l.map((x) => x.n === satir.n ? { ...x, tur } : x)); }}>
            {SORU_TURLERI.map((tur) => <option key={tur} value={tur}>{SORU_TURU_ADLARI[tur]}</option>)}
          </Secim>
          {satir.tur === "secenek" ? (
            <MetinAlani etiket="Seçenekler" name={`serbest_secenek_${satir.n}`} rows={3} placeholder={"Her satıra bir seçenek\nEvet\nHayır"} aciklama="En az iki seçenek; her satır bir seçenek." />
          ) : null}
          {satirlar.length > 1 ? (
            <Dugme tur="sessiz" boyut="sik" type="button" onClick={() => setSatirlar((l) => l.filter((x) => x.n !== satir.n))}>Satırı kaldır</Dugme>
          ) : null}
        </fieldset>
      ))}
      {satirlar.length < GONDERIM_EN_COK ? (
        <Dugme tur="ikincil" boyut="sik" type="button" onClick={() => setSatirlar((l) => [...l, { n: sonraki, tur: "kisa_metin" }])}>Soru ekle</Dugme>
      ) : null}
    </div>
  );
}
