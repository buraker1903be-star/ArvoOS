"use client";

import { useState, useTransition, type ChangeEvent, type KeyboardEvent } from "react";
import { Alan, AramaliSecici, Dugme, Girdi, Secim, TarihAlani } from "../../components/ui";
import { FormEylemi } from "./form-eylemi";
import { maliyetEkle, tedarikciEkle } from "./actions";
import "./fn-gider.css";

/*
  MALİYET EKLE (09.12.2026, Finans son düzenlemeleri). Operasyon'un Yeni iş
  formuyla (operations/yeni-is-formu.tsx) aynı çekmece düzeni: bölüm
  başlıkları, ortak os5 alanları, altta yapışık Vazgeç · Kaydet.

  - Bağlı iş yalnızca "İşe bağlı maliyet"te görünür ve zorunludur;
    sunucu da kimliği ve kurumu yeniden doğruluyor (maliyetEkle).
    Eskiden alan her iki kapsamda görünüyor, etiketi "(işe bağlı maliyet
    için)" diye uyarıyor, zorunluluğu yalnızca sunucu söylüyordu.
  - Tedarikçi (18.12.2026) kurumun aktif tedarikçi KAYITLARINDAN, yazarak
    süzülen listeden (AramaliSecici) seçilir; "Tedarikçi yok" listenin
    başında. "+ Yeni tedarikçi" formun İÇİNDE küçük bir bölüm açar ve
    kaydı hemen açar (tedarikciEkle): yeni kayıt listeye eklenip seçilir,
    açıklama, tutar ve tarih yerinde kalır. Eskiden "+ Yeni tedarikçi"
    yalnızca bir ad kutusu açıyordu ve ad maliyete METİN olarak yazılıyor,
    tedarikçi kaydı hiç oluşmuyordu — liste bu yüzden hep boştu. Bölümün
    kutularının name'i yok: ana formla gönderilmezler ve boş kalmaları
    maliyetin kaydını engellemez.
  - Geniş çekmecede ikili satırlar (09.12.2026, fn-gider.css): Kapsam |
    Bağlı iş, Açıklama | Kategori, Tedarikçi | Yeni tedarikçi adı, Tutar |
    Tarih (vade). Eskiden 520 px'lik çekmecede her alan alt alta diziliyordu.
  - Tutar alanı işlemin para birimini söyler. İş maliyeti kaleminin
    (contract_cost_items) para birimi sütunu yok, genel gider bu
    formdan TRY yazılıyor: ikisi de TRY. Bağlı iş döviz ise bu açıkça
    yazılır (kur çevrimi yok).
*/
export type MaliyetIsi = { id: string; contract_no: string; title: string; musteriAdi: string | null; currency: string | null };

export function YeniMaliyetFormu({ isler, tedarikciler, bugun, kapsam: ilkKapsam, istekAnahtari }: { isler: MaliyetIsi[]; tedarikciler: { id: string; name: string }[]; bugun: string; kapsam: "is" | "genel"; /** Sunucuda üretilir: istemcide üretilse hidrasyonda iki ayrı değer olurdu. */ istekAnahtari: string }) {
  const [kapsam, setKapsam] = useState(ilkKapsam);
  const [isId, setIsId] = useState("");
  const [tedarikci, setTedarikci] = useState("");
  const [liste, setListe] = useState(tedarikciler);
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
        <TedarikciSecimi liste={liste} deger={tedarikci} onSecim={setTedarikci}
          onEklendi={(t) => { setListe((l) => (l.some((x) => x.id === t.id) ? l : [...l, t].sort((a, b) => a.name.localeCompare(b.name, "tr")))); setTedarikci(t.id); }} />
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

/*
  TEDARİKÇİ SEÇİMİ (18.12.2026). Seçilen kimlik gizli alanla
  (tedarikci_id) gider; boş değer "Tedarikçi yok". Yeni tedarikçi
  bölümü bir <form> DEĞİL (form içinde form olmaz): düğme sunucu
  işlemini doğrudan çağırır, Enter da aynı işi yapar ve ana formu
  göndermez.
*/
function TedarikciSecimi({ liste, deger, onSecim, onEklendi }: { liste: { id: string; name: string }[]; deger: string; onSecim: (id: string) => void; onEklendi: (t: { id: string; name: string }) => void }) {
  const [acik, setAcik] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [bekliyor, basla] = useTransition();
  const [veri, setVeri] = useState({ ad: "", vergiNo: "", telefon: "", eposta: "" });
  const alan = (k: keyof typeof veri) => ({ value: veri[k], onChange: (e: ChangeEvent<HTMLInputElement>) => setVeri((v) => ({ ...v, [k]: e.target.value })), onKeyDown: enter });
  const kaydet = () => {
    setHata(null);
    if (veri.ad.trim().length < 2) { setHata("Tedarikçinin adını ya da unvanını yazın."); document.getElementById("fn-ym-t-ad")?.focus(); return; }
    basla(async () => {
      const r = await tedarikciEkle(veri);
      if (!r.ok) { setHata(r.message); return; }
      onEklendi({ id: r.id, name: r.ad });
      setBilgi(r.mevcut ? `“${r.ad}” zaten kayıtlıydı; seçildi.` : `“${r.ad}” tedarikçi olarak kaydedildi ve seçildi.`);
      setAcik(false);
      setVeri({ ad: "", vergiNo: "", telefon: "", eposta: "" });
    });
  };
  function enter(e: KeyboardEvent<HTMLInputElement>) { if (e.key === "Enter") { e.preventDefault(); kaydet(); } }
  return (
    <>
      <Alan kimlik="fn-ym-tedarikci" etiket="Tedarikçi" aciklama={bilgi ?? (liste.length ? undefined : "Kayıtlı tedarikçi yok; “Yeni tedarikçi” ile ekleyin.")}
        sonEk={!acik ? <button type="button" className="fn-kaynak fn-ym-yeni" onClick={() => { setAcik(true); setBilgi(null); setHata(null); }}>+ Yeni tedarikçi</button> : null}>
        <AramaliSecici kip="secim" id="fn-ym-tedarikci" name="tedarikci_id" listeEtiketi="Tedarikçi" placeholder="Tedarikçi arayın ya da seçin" deger={deger} onSecim={onSecim}
          secenekler={[{ deger: "", etiket: "Tedarikçi yok", sabit: true }, ...liste.map((t) => ({ deger: t.id, etiket: t.name }))]}
          gecersizMesaji="Listeden bir tedarikçi seçin ya da “Tedarikçi yok”u bırakın."
          sonucYok={(sorgu) => <>“{sorgu}” adlı tedarikçi yok. Altındaki <b>+ Yeni tedarikçi</b> ile ekleyin.</>} />
      </Alan>
      {acik ? (
        <div className="fn-ym-tedarikci" role="group" aria-labelledby="fn-ym-t-baslik">
          <p id="fn-ym-t-baslik" className="fn-ym-t-baslik">Yeni tedarikçi</p>
          <div className="fn-gd-izgara">
            <Girdi id="fn-ym-t-ad" etiket="Ad / unvan" maxLength={180} autoComplete="off" autoFocus {...alan("ad")} hata={hata ?? undefined} />
            <Girdi etiket="Vergi no" maxLength={20} autoComplete="off" inputMode="numeric" {...alan("vergiNo")} />
            <Girdi etiket="Telefon" maxLength={40} autoComplete="off" inputMode="tel" {...alan("telefon")} />
            <Girdi etiket="E-posta" maxLength={200} autoComplete="off" type="text" inputMode="email" {...alan("eposta")} />
          </div>
          <div className="fn-ym-t-eylem">
            <Dugme type="button" tur="ikincil" onClick={() => { setAcik(false); setHata(null); }} disabled={bekliyor}>Vazgeç</Dugme>
            <Dugme type="button" tur="birincil" onClick={kaydet} yukleniyor={bekliyor}>Tedarikçiyi kaydet</Dugme>
          </div>
        </div>
      ) : null}
    </>
  );
}
