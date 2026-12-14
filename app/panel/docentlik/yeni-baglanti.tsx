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
export function YeniBaglantiCekmecesi({ talepler, temelAlanlar, donemler, dogrulanmis, demolar, onSecili, aydinlatmaOnayli }: {
  talepler: Talep[];
  temelAlanlar: string[];
  donemler: { deger: string; ad: string }[];
  dogrulanmis: string[];
  demolar: string[];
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
  const demoVar = alan && donem ? demolar.includes(`${alan}|${donem}`) : false;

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
      kompakt
      baslangicAcik={Boolean(ilk)}
      kicker="DOÇENTLİK · ADAY FORMU"
      title="Yeni form bağlantısı"
      description="Adaya özel, süreli ve iptal edilebilir bir bağlantı. Aday formu adım adım doldurur, taslak kaydedebilir ve belge ekleyebilir."
    >
      <form action={baglantiOlustur} className="panel-form kayit-formu dct-form">
        <div className="dct-form-govde">
          {aydinlatmaOnayli ? null : (
            <p className="dct-not" data-ton="bekliyor" role="status">
              KVKK aydınlatma metni onaylı değil: bağlantı oluşturulamaz ve aday formu açılmaz. <Link href="/panel/docentlik?sekme=aydinlatma">Aydınlatma metnine git</Link>
            </p>
          )}
          <label className="dct-etiket">
            <span>CRM talebi<b className="req" aria-hidden="true">*</b></span>
            <AramaliSecici kip="secim" name="opportunity_id" listeEtiketi="CRM talepleri" placeholder="Müşteri ya da talep adıyla arayın"
              secenekler={talepler.map((t) => ({ deger: t.id, etiket: t.musteri || t.baslik, aciklama: t.baslik }))}
              deger={talep} onSecim={talepSecildi} required
              bosListe="Görebildiğiniz bir CRM talebi yok." />
          </label>
          <Girdi etiket="Adayın adı soyadı" name="aday_ad" required value={ad} onChange={(e) => setAd(e.target.value)} maxLength={120} />
          <Girdi etiket="Adayın e-postası" name="aday_eposta" type="email" value={eposta} onChange={(e) => setEposta(e.target.value)} maxLength={200} aciklama="Bağlantıyı siz gönderirsiniz; e-posta yalnızca kayıt içindir." />
          <Secim etiket="Temel alan (isteğe bağlı)" name="temel_alan" value={alan} onChange={(e) => setAlan(e.target.value)}>
            <option value="">Aday seçsin</option>
            {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
          </Secim>
          <Secim etiket="Başvuru dönemi (isteğe bağlı)" name="donem" value={donem} onChange={(e) => setDonem(e.target.value)}>
            <option value="">Aday seçsin</option>
            {donemler.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
          </Secim>
          <label className="dct-onay">
            <OnayKutusu name="deneme" checked={deneme} onChange={(e) => setDeneme(e.target.checked)} />
            <span>Deneme (test verisi) — gerçek aday için işaretlemeyin</span>
          </label>
          {kriterVar === true ? <p className="dct-not" data-ton="tamam">Bu alan ve dönem için yetkili uzmanın onayladığı resmî kriter seti var; teslimde ön puan otomatik hesaplanır.</p> : null}
          {kriterVar === false && deneme && demoVar ? <p className="dct-not" data-ton="bekliyor">Deneme formu: onaylı resmî set yok; teslim demo kriter setiyle puanlanır ve sonuç “Demo · Resmî doğrulama bekliyor” olarak gösterilir.</p> : null}
          {kriterVar === false && !(deneme && demoVar) ? <p className="dct-not" data-ton="bekliyor">Kriter doğrulaması bekleniyor: bu alan ve dönem için onaylı resmî kriter seti yok. Form teslim alınır, ön puan hesaplanmaz.</p> : null}
          <Secim etiket="Bağlantı geçerliliği" name="gun" defaultValue="14">
            <option value="3">3 gün</option>
            <option value="7">7 gün</option>
            <option value="14">14 gün</option>
            <option value="30">30 gün</option>
          </Secim>
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Oluşturuluyor…">Bağlantıyı oluştur</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}
