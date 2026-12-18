"use client";

import { useState } from "react";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { PanelDrawer } from "../components/panel-drawer";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { VazgecDugmesi } from "../components/vazgec-dugmesi";
import { AramaliSecici, Girdi, OnayKutusu, Secim } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { baglantiOlustur } from "./actions";
import "../components/kayit-formu.css";
import "../crm/talep-kontrolleri.css";
import "./docentlik.css";

type Talep = { id: string; baslik: string; musteri: string; eposta: string };

/*
  YENİ FORM BAĞLANTISI (13.12.2026). Satışçı CRM talebini seçer; aday adı
  ve e-postası talepten dolar (değiştirilebilir). Temel alan ve dönem
  isteğe bağlı ön seçim: aday formda değiştirebilir. Seçilen alan + dönem
  için doğrulanmış kriter seti yoksa satışçıya baştan söylenir — form yine
  teslim alınır ama ön puan "Kriter doğrulaması bekleniyor" kalır.
  "Deneme (test verisi)" işaretli bağlantı onaylı set yoksa demo setle
  puanlanır; demo puan gerçek adaya hiçbir koşulda verilmez.

  KVKK uyarısı (14.12.2026): kurumun aydınlatma metni onaylı değilse
  bağlantı açılmaz; uyarı formun başında. Eskiden yalnızca sayfanın
  üstündeydi ve Kriter setleri sekmesinde de görünüyordu — bağlantıyla
  ilgisi olmayan sekmede kalabalık, bağlantıyı oluşturan kişinin baktığı
  yerde yoktu.
*/
export function YeniBaglantiCekmecesi({ talepler, temelAlanlar, donemler, dogrulanmis, demolar, onHesaplar, onSecili, aydinlatmaOnayli }: {
  talepler: Talep[];
  temelAlanlar: string[];
  donemler: { deger: string; ad: string }[];
  dogrulanmis: string[];
  demolar: string[];
  /** "alan|dönem|durum": PDF'ten çıkarılmış taslak ya da onaylı resmî set. */
  onHesaplar: string[];
  onSecili: string;
  aydinlatmaOnayli: boolean;
}) {
  const ilk = talepler.find((t) => t.id === onSecili);
  const [talep, setTalep] = useState(ilk?.id ?? "");
  const [ad, setAd] = useState(ilk?.musteri ?? "");
  const [eposta, setEposta] = useState(ilk?.eposta ?? "");
  const [alan, setAlan] = useState("");
  const [donem, setDonem] = useState("");
  const [deneme, setDeneme] = useState(false);
  const kriterVar = alan && donem ? dogrulanmis.includes(`${alan}|${donem}`) : null;
  const secilenTalep = talepler.find((t) => t.id === talep);
  const demoVar = alan && donem ? demolar.includes(`${alan}|${donem}`) : false;
  // 15.12.2026: onaylı set yoksa aynı alanın PDF taslağıyla (ya da başka dönemin onaylı setiyle) ön hesaplama yapılır.
  // Eskiden burada "ön puan hesaplanmaz" yazıyordu; otomatik ön hesaplamadan sonra satışçıyı yanıltıyordu.
  const onHesapVar = alan && donem ? onHesaplar.some((x) => {
    const [a, d, durum] = x.split("|");
    return a === alan && (durum === "taslak" || d !== donem);
  }) : false;

  const talepSecildi = (id: string) => {
    setTalep(id);
    const t = talepler.find((x) => x.id === id);
    if (t) { setAd(t.musteri); setEposta(t.eposta); }
  };

  return (
    <PanelDrawer
      triggerLabel="Yeni form bağlantısı"
      triggerClassName={dugmeSinifi({})}
      yerlesim="sag"
      baslangicAcik={Boolean(ilk)}
      kicker="DOÇENTLİK · ADAY FORMU"
      title="Yeni form bağlantısı"
      description="Adaya özel, süreli ve iptal edilebilir bir bağlantı. Aday formu adım adım doldurur, taslak kaydedebilir ve belge ekleyebilir."
    >
      {/*
        ÇEKMECE DÜZENİ (15.12.2026, panel standardı: Talep Girişi ve Yeni iş
        ile aynı `cekmece-formu`). Eskiden form `panel-form`un çekmecedeki
        iki sütunlu ızgarasına düşüyordu: bütün alanlar tek bir sarmalayıcıyla
        sol sütuna sıkışıyor, Vazgeç ve Bağlantıyı oluştur sağ sütunun
        ortasında kalıyordu. Artık başlık üstte, iki kısa bölüm ortada
        kayıyor, işlem düğmeleri yapışık alt çubukta.
      */}
      <form action={baglantiOlustur} className="panel-form kayit-formu cekmece-formu dct-cekmece-formu">
        {aydinlatmaOnayli ? null : (
          <p className="dct-not dct-kvkk-engel" data-ton="bekliyor" role="status">
            <b>KVKK aydınlatma metni onaylı değil.</b> Bağlantı oluşturulamaz ve aday formu açılmaz. Kurum Sahibi ya da yönetici metni onaylayınca bu düğme açılır.{" "}
            <Link href="/panel/docentlik?sekme=aydinlatma">Aydınlatma metnine git</Link>
          </p>
        )}
        <fieldset className="talep-bolum" data-bolum="aday">
          <legend className="kayit-formu-bolum">Aday bilgileri</legend>
          <label className="dct-etiket">
            <span>CRM talebi<b className="req" aria-hidden="true">*</b></span>
            <AramaliSecici kip="secim" name="opportunity_id" listeEtiketi="CRM talepleri" placeholder="Müşteri ya da talep adıyla arayın"
              secenekler={talepler.map((t) => ({ deger: t.id, etiket: t.musteri || t.baslik, aciklama: t.musteri ? t.baslik : undefined }))}
              deger={talep} onSecim={talepSecildi} required
              bosListe="Görebildiğiniz bir CRM talebi yok." />
          </label>
          {secilenTalep?.musteri ? <p className="dct-secili-talep" title={secilenTalep.baslik}>Talep: {secilenTalep.baslik}</p> : null}
          <Girdi etiket="Adayın adı soyadı" name="aday_ad" required value={ad} onChange={(e) => setAd(e.target.value)} maxLength={120} />
          <Girdi etiket="Adayın e-postası" name="aday_eposta" type="email" value={eposta} onChange={(e) => setEposta(e.target.value)} maxLength={200} aciklama="Bağlantıyı siz gönderirsiniz; e-posta yalnızca kayıt içindir." />
        </fieldset>
        <fieldset className="talep-bolum" data-bolum="ayarlar">
          <legend className="kayit-formu-bolum">Bağlantı ayarları</legend>
          <div className="dct-ikili">
            <Secim etiket="Temel alan (isteğe bağlı)" name="temel_alan" value={alan} onChange={(e) => setAlan(e.target.value)}>
              <option value="">Aday seçsin</option>
              {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
            </Secim>
            <Secim etiket="Başvuru dönemi (isteğe bağlı)" name="donem" value={donem} onChange={(e) => setDonem(e.target.value)}>
              <option value="">Aday seçsin</option>
              {donemler.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
            </Secim>
          </div>
          {kriterVar === true ? <p className="dct-not" data-ton="tamam">Bu alan ve dönem için yetkili uzmanın onayladığı resmî kriter seti var; teslimde ön puan otomatik hesaplanır.</p> : null}
          {kriterVar === false && deneme && demoVar ? <p className="dct-not" data-ton="bekliyor">Deneme formu: onaylı resmî set yok; teslim demo kriter setiyle puanlanır ve sonuç “Demo · Resmî doğrulama bekliyor” olarak gösterilir.</p> : null}
          {kriterVar === false && !(deneme && demoVar) && onHesapVar ? <p className="dct-not" data-ton="bekliyor">Onaylı resmî set henüz yok: teslimde ÜAK PDF’inden çıkarılan kurallarla ön puan otomatik hesaplanır ve “Ön hesaplama · PDF ile kontrol edin” olarak gösterilir. Uzman seti onaylayınca sonuç Doğrulandı olur.</p> : null}
          {kriterVar === false && !(deneme && demoVar) && !onHesapVar ? <p className="dct-not" data-ton="bekliyor">Kriter doğrulaması bekleniyor: bu alan için ÜAK PDF’i yüklenmedi ve onaylı resmî kriter seti yok. Form teslim alınır, ön puan hesaplanmaz.</p> : null}
          <Secim etiket="Bağlantı geçerliliği" name="gun" defaultValue="14">
            <option value="3">3 gün</option>
            <option value="7">7 gün</option>
            <option value="14">14 gün</option>
            <option value="30">30 gün</option>
          </Secim>
          <label className="dct-onay">
            <OnayKutusu name="deneme" checked={deneme} onChange={(e) => setDeneme(e.target.checked)} />
            <span>Deneme (test verisi) — gerçek aday için işaretlemeyin</span>
          </label>
        </fieldset>
        {/* KVKK onayı yoksa düğme pasif; sunucu da aynı engeli ayrıca uyguluyor (actions.ts → baglantiOlustur). */}
        <div className="panel-form-actions kayit-formu-eylem talep-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Oluşturuluyor…" kapali={!aydinlatmaOnayli}>Bağlantıyı oluştur</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}
