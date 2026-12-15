"use client";

import { useState } from "react";
import { AcilirMenu } from "../components/acilir-menu";
import { Girdi } from "../components/ui";
import { uakAdresiOnerisi } from "@/lib/docentlik/uak-belge";
import "../components/acilir-menu.css";

/*
  Kriter setleri sekmesinin tarayıcı parçaları (14.12.2026). Çekmeceler
  sunucuda çiziliyor (tetikleyicisiz PanelDrawer + acmaOlayi); burada
  yalnızca onları açan olayı yayan iki düğme var.
*/

/** Setin detay çekmecesini açar (satır tıklaması da bunu `.satir-ac` üzerinden tetikler: crm/satir-tiklama.tsx). */
export function SetAcDugmesi({ olay, children, etiket }: { olay: string; children: React.ReactNode; etiket: string }) {
  return (
    <button type="button" className="satir-ac dct-set-ac" aria-label={etiket} onClick={() => window.dispatchEvent(new CustomEvent(olay))}>
      {children}
    </button>
  );
}

/*
  Teknik işlemler menüsü (yalnızca crm.docentlik.kriter). JSON ile set ve
  alanı/dönemi elle seçilen eski PDF yolu personel akışı değil, yedek
  yollar: ana eylem "ÜAK PDF'i yükle". Eskiden JSON düğmesi ana eylemle
  yan yanaydı; 15.12.2026'dan beri elle PDF yolu da buraya taşındı.
*/
export function DigerIslemler({ islemler }: { islemler: { olay: string; etiket: string }[] }) {
  return (
    <AcilirMenu etiket="Teknik işlemler" tetik={<span>Teknik ⋯</span>} tetikSinif="panel-secondary dct-diger">
      {(kapat) => islemler.map((x) => (
        <button key={x.olay} type="button" role="menuitem" className="os-menu-item" onClick={() => { kapat(); window.dispatchEvent(new CustomEvent(x.olay)); }}>
          {x.etiket}
        </button>
      ))}
    </AcilirMenu>
  );
}

/*
  PDF yükle alanı (15.12.2026). Personel bir ya da birden fazla ÜAK PDF'i
  seçer; her dosya için ÜAK adresi ayrı satırda istenir, çünkü kurallar
  bu adrese ve sayfa numarasına bağlanır. Dosya adı ÜAK'ın
  /documents/documents/<onaltılık>.pdf kalıbındaysa adres önerilir
  (değiştirilebilir); değilse boş kalır, uydurma adres üretilmez. Adres
  kutuları dosya sırasıyla gönderilir: sunucu i. dosyayı i. adresle eşler.
*/
export function PdfDosyalari({ sinir }: { sinir: number }) {
  const [dosyalar, setDosyalar] = useState<string[]>([]);
  return (
    <div className="dct-pdf-dosyalar">
      <Girdi etiket="ÜAK PDF'leri" name="pdf" type="file" accept="application/pdf" multiple required className="dct-dosya"
        aciklama={`Bir ya da birden fazla temel alan tablosu (en çok ${sinir}). Temel alan, tablo numarası ve dönem PDF'in kendi metninden okunur.`}
        onChange={(e) => setDosyalar(Array.from(e.currentTarget.files ?? []).map((f) => f.name))} />
      {dosyalar.map((ad, i) => (
        <Girdi key={`${i}-${ad}`} etiket={`${ad} · ÜAK adresi`} name="pdf_url" type="url" required maxLength={500}
          defaultValue={uakAdresiOnerisi(ad)} placeholder="https://www.uak.gov.tr/documents/documents/…pdf" />
      ))}
    </div>
  );
}
