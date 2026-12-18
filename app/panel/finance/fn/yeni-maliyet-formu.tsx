"use client";

import { useState } from "react";
import { Girdi, Secim, TarihAlani } from "../../components/ui";
import { FormEylemi } from "./form-eylemi";
import { maliyetEkle } from "./actions";
import "./fn-gider.css";

/*
  MALİYET EKLE (09.12.2026, Finans son düzenlemeleri). Operasyon'un Yeni iş
  formuyla (operations/yeni-is-formu.tsx) aynı çekmece düzeni: bölüm
  başlıkları, ortak os5 alanları, altta yapışık Vazgeç · Kaydet.

  - Bağlı iş yalnızca "İşe bağlı maliyet"te görünür ve zorunludur;
    sunucu da kimliği ve kurumu yeniden doğruluyor (maliyetEkle).
    Eskiden alan her iki kapsamda görünüyor, etiketi "(işe bağlı maliyet
    için)" diye uyarıyor, zorunluluğu yalnızca sunucu söylüyordu.
  - Serbest tedarikçi adı yalnızca "Yeni tedarikçi" seçilince açılır ve
    o zaman zorunludur. Eskiden kayıtlı tedarikçi seçiliyken de boş bir
    "Tedarikçi adı (kayıtlı değilse)" kutusu duruyordu.
  - Geniş çekmecede ikili satırlar (09.12.2026, fn-gider.css): Kapsam |
    Bağlı iş, Açıklama | Kategori, Tedarikçi | Yeni tedarikçi adı, Tutar |
    Tarih (vade). Eskiden 520 px'lik çekmecede her alan alt alta diziliyordu.
  - Tutar alanı işlemin para birimini söyler. İş maliyeti kaleminin
    (contract_cost_items) para birimi sütunu yok, genel gider bu
    formdan TRY yazılıyor: ikisi de TRY. Bağlı iş döviz ise bu açıkça
    yazılır (kur çevrimi yok).
*/
export type MaliyetIsi = { id: string; contract_no: string; title: string; musteriAdi: string | null; currency: string | null };
export const YENI_TEDARIKCI = "__yeni";

export function YeniMaliyetFormu({ isler, tedarikciler, bugun, kapsam: ilkKapsam, istekAnahtari }: { isler: MaliyetIsi[]; tedarikciler: { id: string; name: string }[]; bugun: string; kapsam: "is" | "genel"; /** Sunucuda üretilir: istemcide üretilse hidrasyonda iki ayrı değer olurdu. */ istekAnahtari: string }) {
  const [kapsam, setKapsam] = useState(ilkKapsam);
  const [isId, setIsId] = useState("");
  const [tedarikci, setTedarikci] = useState("");
  const [denendi, setDenendi] = useState(false);
  const is = isler.find((s) => s.id === isId) ?? null;
  const isBirimi = is?.currency || "TRY";
  return (
    <form
      action={maliyetEkle}
      className={denendi ? "panel-form kayit-formu fn-maliyet-formu fn-denendi" : "panel-form kayit-formu fn-maliyet-formu"}
      onInvalidCapture={() => setDenendi(true)}
    >
      <input type="hidden" name="istek_anahtari" value={istekAnahtari} readOnly />
      <fieldset className="fn-form-bolum">
        <legend className="kayit-formu-bolum">Maliyet</legend>
        <div className="fn-gd-izgara">
        <Secim etiket="Kapsam" name="kapsam" required value={kapsam} onChange={(o) => setKapsam(o.target.value === "genel" ? "genel" : "is")} aciklama={kapsam === "genel" ? "Genel gider (kira, iletişim, kırtasiye) hiçbir işe yüklenmez." : "İşin kârlılığına yazılır; müşteriye yansıtılabilir."}>
          <option value="is">İşe bağlı maliyet</option><option value="genel">Genel gider</option>
        </Secim>
        {kapsam === "is" ? (
          <Secim etiket="Bağlı iş" name="contract_id" required value={isId} onChange={(o) => setIsId(o.target.value)}>
            <option value="">İşi seçin</option>
            {isler.map((s) => <option key={s.id} value={s.id}>{s.contract_no} · {s.musteriAdi ?? s.title}{s.currency && s.currency !== "TRY" ? ` · ${s.currency}` : ""}</option>)}
          </Secim>
        ) : null}
        <Girdi etiket="Açıklama" name="aciklama" required minLength={2} maxLength={300} autoComplete="off" />
        <Girdi etiket="Kategori" name="kategori" maxLength={80} placeholder="Dış hizmet, Baskı, Kira…" autoComplete="off" />
        </div>
      </fieldset>
      <fieldset className="fn-form-bolum">
        <legend className="kayit-formu-bolum">Tedarikçi ve tutar</legend>
        <div className="fn-gd-izgara">
        <Secim etiket="Tedarikçi" name="tedarikci_id" value={tedarikci} onChange={(o) => setTedarikci(o.target.value)}>
          <option value="">Tedarikçi yok</option>
          {tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          <option value={YENI_TEDARIKCI}>+ Yeni tedarikçi</option>
        </Secim>
        {tedarikci === YENI_TEDARIKCI ? <Girdi etiket="Yeni tedarikçi adı" name="tedarikci_adi" required minLength={2} maxLength={180} autoComplete="off" autoFocus /> : null}
        <Girdi
          etiket="Tutar (TRY, ₺)"
          name="tutar"
          required
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          aciklama={kapsam === "is" && is && isBirimi !== "TRY" ? `Bağlı iş ${isBirimi}; iş maliyeti TRY kaydedilir, kur çevrimi yapılmaz.` : undefined}
        />
        <TarihAlani etiket={kapsam === "is" ? "Maliyet tarihi" : "Vade"} name="tarih" required defaultValue={bugun} />
        </div>
      </fieldset>
      <FormEylemi>Maliyeti kaydet</FormEylemi>
    </form>
  );
}
