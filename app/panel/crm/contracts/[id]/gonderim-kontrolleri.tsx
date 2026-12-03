"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PanelDrawer, usePanelCekmece } from "@/app/panel/components/panel-drawer";
import { Dugme } from "@/app/panel/components/ui";
import { Satirlar } from "../../kayit-detay/detay/bolum";
import { bolumAcmaOlayi } from "../../kayit-detay/detay/bolum-cekmecesi";
import { kayitIslemOlayi, SOZLESME_GONDER_OLAYI } from "../../kayit-menusu/tipler";
import { sozlesmeGonderimiTamamla } from "../../sozlesme-gonderim-actions";
import "../../kayit-detay/detay/detay.css";
import "./gonderim-kontrolleri.css";

/*
  SÖZLEŞMEYİ MÜŞTERİYE GÖNDER: KONTROLLER (02.12.2026). Kural ve
  zorunlu alanlar lib/sozlesme-gonderim.ts'te, gönderim
  sozlesme-gonderim-actions.ts'te.

  Sırayla üç adım, sağ çekmecede:
    1. "Müşteri bilgilerini kontrol ettiniz mi?" — Evet sonraki adım;
       Düzenle YALNIZCA müşteri bilgileri çekmecesini açar.
    2. "Ödeme planını ve iş planını girdiniz mi?" — Düzenle önce hangi
       bölüm diye sorar (Ödeme planı / İş planı), yalnızca seçilen
       bölümün çekmecesi açılır.
    3. Son onay — alıcı, gönderim yolu ve "Sözleşmeyi gönder".

  Düzenle bu çekmeceyi kapatıp bölümün çekmecesini açıyor; o çekmece
  kapanınca (kayıt ya da vazgeç) kontrol AYNI adımda yeniden açılıyor.
  Kayıt sayfayı sunucuda yeniden çiziyor ve buradaki satırlar ile eksik
  listesi o çizimden geliyor: dönülen adım sözleşmenin güncel verisini
  gösterir. Eksik varsa Evet kapalı ve eksik alanlar yazılı; sunucu
  gönderimde aynı listeyi yeniden kurup reddediyor.

  Liste ve satır menüsü buraya gelir (detaya `?islem=gonder`); listede
  ikinci bir gönderim yolu yok.
*/

type Satir = [string, ReactNode];
type Kanal = "eposta" | "whatsapp-web" | "whatsapp-panel";

export type GonderimKontrolleriProps = {
  sozlesmeId: string;
  /** Kontrolde gösterilen verinin sürümü (sayfa kurar): değişince sunucu çizimi gelmiş demektir. */
  surum: string;
  no: string;
  baslangicAcik: boolean;
  alici: { ad: string; eposta: string | null; telefon: string | null };
  baglanti: string;
  musteri: { satirlar: Satir[]; eksik: string[]; duzenlenebilir: boolean };
  odeme: { satirlar: Satir[]; eksik: string[]; duzenlenebilir: boolean };
  plan: { satirlar: Satir[]; eksik: string[]; duzenlenebilir: boolean };
  /** Gönderim yolları: e-posta (mailto), WhatsApp (kurum numarası ya da WhatsApp Web). */
  kanallar: { eposta?: string; whatsapp?: { yol: "panel" } | { yol: "web"; href: string } };
};

export function GonderimKontrolleri(props: GonderimKontrolleriProps) {
  return (
    <PanelDrawer
      tetikleyicisiz
      triggerLabel="Müşteriye gönder"
      acmaOlayi={SOZLESME_GONDER_OLAYI}
      baslangicAcik={props.baslangicAcik}
      yerlesim="sag"
      kicker={`SÖZLEŞME · ${props.no}`}
      title="Müşteriye gönder"
      description="Göndermeden önce iki kontrol ve son onay. Sözleşme yalnızca gönderimden sonra İmza bekliyor olur."
    >
      <Icerik {...props} />
    </PanelDrawer>
  );
}

const ADIMLAR = ["Müşteri bilgileri", "Ödeme ve iş planı", "Son onay"] as const;

function Eksikler({ liste, kimlik }: { liste: string[]; kimlik: string }) {
  if (!liste.length) return null;
  return (
    <div className="gk-eksik" id={kimlik} role="alert">
      <b>Eksik alanlar · Evet ile ilerlemek için doldurun</b>
      <ul>{liste.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function Icerik({ sozlesmeId, surum, alici, baglanti, musteri, odeme, plan, kanallar }: GonderimKontrolleriProps) {
  const cekmece = usePanelCekmece();
  const router = useRouter();
  const [adim, setAdim] = useState(0);
  const [bolumSecimi, setBolumSecimi] = useState(false);
  const [kanal, setKanal] = useState<Kanal | null>(null);
  const [onayBekliyor, setOnayBekliyor] = useState<Kanal | null>(null);
  const [mesaj, setMesaj] = useState<{ ton: "hata" | "bilgi"; metin: string } | null>(null);
  const [gonderiliyor, baslat] = useTransition();
  /* Düzenlemeden dönülecek adım ve beklenen çekmecenin açma olayı. */
  const donus = useRef<{ adim: number; olay: string; surum: string } | null>(null);
  const [donusAdimi, setDonusAdimi] = useState<number | null>(null);

  /*
    Yeni açılış (menü, başlık düğmesi, adres) ilk adımdan başlar;
    düzenlemeden dönüş kaldığı adımdan. Açılış sırası çekmeceden geliyor;
    durum çizim sırasında eşitleniyor (efektte setState yerine).
  */
  const sira = cekmece?.acilis.sira ?? 0;
  const [oncekiSira, setOncekiSira] = useState(sira);
  if (sira !== oncekiSira) {
    setOncekiSira(sira);
    setAdim(donusAdimi ?? 0);
    setDonusAdimi(null);
    setBolumSecimi(false);
    setOnayBekliyor(null);
    setMesaj(null);
  }

  /* Varsayılan gönderim yolu: e-posta, yoksa WhatsApp. */
  const varsayilanKanal: Kanal | null = kanallar.eposta ? "eposta" : kanallar.whatsapp ? (kanallar.whatsapp.yol === "panel" ? "whatsapp-panel" : "whatsapp-web") : null;
  const seciliKanal = kanal ?? varsayilanKanal;

  /*
    DÜZENLEMEDEN DÖNÜŞ GÜNCEL VERİYLE (02.12.2026, kabulde ölçüldü).
    Başarı bildirimi ("arvo:action-success") çerezden okunuyor ve
    sunucunun yeni çizimi bazen ondan SONRA geliyor: kontrol hemen geri
    açılınca bir an eski satırları (ör. "E-posta: Belirtilmedi")
    gösteriyordu. Kayıt olduysa kontrol, sayfanın verdiği `surum`
    değişene kadar bekliyor (en çok 6 sn); vazgeçildiyse hemen açılıyor.
  */
  const surumRef = useRef(surum);
  useEffect(() => { surumRef.current = surum; }, [surum]);
  const kayitBekleniyor = useRef<{ surum: string; zamanlayici: number } | null>(null);
  const kaydedildi = useRef(false);
  const yenidenAc = () => window.dispatchEvent(new CustomEvent(SOZLESME_GONDER_OLAYI));

  useEffect(() => {
    const basari = () => { if (donus.current) kaydedildi.current = true; };
    const kapandi = (olay: Event) => {
      const beklenen = donus.current;
      if (!beklenen || (olay as CustomEvent<{ olay: string | null }>).detail?.olay !== beklenen.olay) return;
      donus.current = null;
      setDonusAdimi(beklenen.adim);
      if (!kaydedildi.current) { window.setTimeout(yenidenAc, 60); return; }
      kaydedildi.current = false;
      const zamanlayici = window.setTimeout(() => { kayitBekleniyor.current = null; yenidenAc(); }, 6000);
      kayitBekleniyor.current = { surum: beklenen.surum, zamanlayici };
      /* Çizim bu arada gelmişse beklemeye gerek yok. */
      if (surumRef.current !== beklenen.surum) { window.clearTimeout(zamanlayici); kayitBekleniyor.current = null; window.setTimeout(yenidenAc, 60); }
    };
    window.addEventListener("arvo:action-success", basari);
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => { window.removeEventListener("arvo:action-success", basari); window.removeEventListener("panel-drawer-kapandi", kapandi); };
  }, []);

  useEffect(() => {
    const bekleyen = kayitBekleniyor.current;
    if (!bekleyen || bekleyen.surum === surum) return;
    window.clearTimeout(bekleyen.zamanlayici);
    kayitBekleniyor.current = null;
    yenidenAc();
  }, [surum]);

  const duzenle = (donulecekAdim: number, olay: string) => {
    donus.current = { adim: donulecekAdim, olay, surum };
    cekmece?.kapat();
    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(olay)));
  };

  const tamamla = (k: Kanal) => {
    setMesaj(null);
    baslat(async () => {
      const sonuc = await sozlesmeGonderimiTamamla(sozlesmeId, k);
      if (sonuc.sonuc === "hata") {
        setMesaj({ ton: "hata", metin: sonuc.mesaj ?? "Gönderilemedi." });
        return;
      }
      if (sonuc.sonuc === "zaten") setMesaj({ ton: "bilgi", metin: sonuc.mesaj ?? "Sözleşme zaten gönderilmiş." });
      setOnayBekliyor(null);
      router.refresh();
      if (sonuc.sonuc === "gonderildi") cekmece?.kapat();
    });
  };

  /*
    E-posta ve WhatsApp Web personelin kendi uygulamasında açılıyor;
    gidip gitmediğini panel göremez. Bağlantı açıldıktan sonra "Gönderdim"
    sorulur, durum o onayla değişir. Kurum numarasından WhatsApp ise
    doğrudan gönderilir ve durum yalnızca mesaj gidince değişir.
  */
  const gonder = () => {
    if (!seciliKanal) return;
    if (seciliKanal === "whatsapp-panel") return tamamla("whatsapp-panel");
    if (seciliKanal === "eposta" && kanallar.eposta) window.location.href = kanallar.eposta;
    if (seciliKanal === "whatsapp-web" && kanallar.whatsapp?.yol === "web") window.open(kanallar.whatsapp.href, "_blank", "noopener,noreferrer");
    setOnayBekliyor(seciliKanal);
  };

  const planEksik = [...odeme.eksik, ...plan.eksik];

  return (
    <div className="gk">
      <ol className="gk-adimlar" aria-label="Gönderim adımları">
        {ADIMLAR.map((ad, i) => (
          <li key={ad} data-durum={i < adim ? "tamam" : i === adim ? "simdi" : undefined} aria-current={i === adim ? "step" : undefined}>
            <span aria-hidden="true">{i + 1}</span>{ad}
          </li>
        ))}
      </ol>

      {adim === 0 ? (
        <section className="gk-adim" aria-labelledby="gk-soru-1">
          <h3 id="gk-soru-1" className="gk-soru">Müşteri bilgilerini kontrol ettiniz mi?</h3>
          <Satirlar satirlar={musteri.satirlar} />
          <Eksikler liste={musteri.eksik} kimlik="gk-eksik-1" />
          <div className="panel-form-actions gk-eylem">
            {musteri.duzenlenebilir ? <Dugme tur="ikincil" onClick={() => duzenle(0, kayitIslemOlayi("duzenle"))}>Düzenle</Dugme> : null}
            <Dugme disabled={musteri.eksik.length > 0} aria-describedby={musteri.eksik.length ? "gk-eksik-1" : undefined} onClick={() => setAdim(1)}>Evet</Dugme>
          </div>
        </section>
      ) : null}

      {adim === 1 ? (
        <section className="gk-adim" aria-labelledby="gk-soru-2">
          <h3 id="gk-soru-2" className="gk-soru">Ödeme planını ve iş planını girdiniz mi?</h3>
          <p className="gk-alt">Ödeme planı</p>
          <Satirlar satirlar={odeme.satirlar} />
          <p className="gk-alt">İş planı</p>
          <Satirlar satirlar={plan.satirlar} />
          <Eksikler liste={planEksik} kimlik="gk-eksik-2" />
          {bolumSecimi ? (
            <div className="gk-secim" role="group" aria-labelledby="gk-secim-baslik">
              <p id="gk-secim-baslik">Hangi bölümü düzenleyeceksiniz?</p>
              <div>
                {odeme.duzenlenebilir ? <Dugme tur="ikincil" onClick={() => duzenle(1, bolumAcmaOlayi("odeme"))}>Ödeme planını düzenle</Dugme> : null}
                {plan.duzenlenebilir ? <Dugme tur="ikincil" onClick={() => duzenle(1, bolumAcmaOlayi("plan"))}>İş planını düzenle</Dugme> : null}
                <Dugme tur="sessiz" onClick={() => setBolumSecimi(false)}>Vazgeç</Dugme>
              </div>
            </div>
          ) : null}
          <div className="panel-form-actions gk-eylem">
            <Dugme tur="sessiz" onClick={() => setAdim(0)}>Geri</Dugme>
            {odeme.duzenlenebilir || plan.duzenlenebilir ? <Dugme tur="ikincil" aria-expanded={bolumSecimi} onClick={() => setBolumSecimi((x) => !x)}>Düzenle</Dugme> : null}
            <Dugme disabled={planEksik.length > 0} aria-describedby={planEksik.length ? "gk-eksik-2" : undefined} onClick={() => { setBolumSecimi(false); setAdim(2); }}>Evet</Dugme>
          </div>
        </section>
      ) : null}

      {adim === 2 ? (
        <section className="gk-adim" aria-labelledby="gk-soru-3">
          <h3 id="gk-soru-3" className="gk-soru">Sözleşme bu alıcıya gönderilecek</h3>
          <Satirlar satirlar={[["Alıcı", alici.ad], ["E-posta", alici.eposta || null], ["Telefon", alici.telefon || null], ["İmza bağlantısı", <span key="b" className="gk-baglanti">{baglanti.replace(/^https:\/\//, "")}</span>]]} />
          <fieldset className="gk-kanal" disabled={gonderiliyor || Boolean(onayBekliyor)}>
            <legend>Gönderim yolu</legend>
            {kanallar.eposta ? (
              <label><input type="radio" name="gk-kanal" checked={seciliKanal === "eposta"} onChange={() => setKanal("eposta")} /> E-posta <small>{alici.eposta}</small></label>
            ) : null}
            {kanallar.whatsapp ? (
              <label>
                <input type="radio" name="gk-kanal" checked={seciliKanal === (kanallar.whatsapp.yol === "panel" ? "whatsapp-panel" : "whatsapp-web")} onChange={() => setKanal(kanallar.whatsapp?.yol === "panel" ? "whatsapp-panel" : "whatsapp-web")} />
                {" "}WhatsApp <small>{kanallar.whatsapp.yol === "panel" ? "kurumun numarasından" : "WhatsApp Web açılır"}</small>
              </label>
            ) : null}
          </fieldset>
          <p className="gk-not">Bağlantı gönderim anındaki sözleşmeyi açar: bağlantı oluşturulduktan sonra yapılan düzenlemeler müşterinin gördüğü metinde.</p>
          {onayBekliyor ? (
            <div className="gk-secim" role="status">
              <p>{onayBekliyor === "eposta" ? "Mesaj e-posta uygulamanızda hazır." : "Mesaj WhatsApp Web'de hazır."} Gönderdiyseniz onaylayın; sözleşme ancak o zaman İmza bekliyor olur.</p>
              <div>
                <Dugme yukleniyor={gonderiliyor} disabled={gonderiliyor} onClick={() => tamamla(onayBekliyor)}>Gönderdim</Dugme>
                <Dugme tur="ikincil" disabled={gonderiliyor} onClick={() => setOnayBekliyor(null)}>Göndermedim</Dugme>
              </div>
            </div>
          ) : null}
          {mesaj ? <p className="gk-mesaj" data-ton={mesaj.ton} role={mesaj.ton === "hata" ? "alert" : "status"}>{mesaj.metin}</p> : null}
          <div className="panel-form-actions gk-eylem">
            <Dugme tur="sessiz" disabled={gonderiliyor} onClick={() => setAdim(1)}>Geri</Dugme>
            <Dugme yukleniyor={gonderiliyor && !onayBekliyor} disabled={!seciliKanal || gonderiliyor || Boolean(onayBekliyor)} onClick={gonder}>Sözleşmeyi gönder</Dugme>
          </div>
        </section>
      ) : null}
    </div>
  );
}
