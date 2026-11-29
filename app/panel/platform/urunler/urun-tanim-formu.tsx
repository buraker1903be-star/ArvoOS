"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { MobilSatir } from "../../crm/table-cells";
import { OnayPenceresi, type OnayIstegi } from "../../components/onay-penceresi";
// Ortak kayıt formu düzeni (alan görünümü, zorunlu alan işareti).
import "../../components/kayit-formu.css";

/*
  ÜRÜN TANIMLARI — LİSTE VE FORM (29.11.2026).

  Kurucunun buradaki işi: yeni bir ürünü satışa açmak. Form bir ürünün
  PANELDEN girilebilen her şeyini soruyor (ad, kod, rozet, açıklama,
  adres, köprü ayarı); gerisi ürünün kendi ekranlarında.

  KOD KUTUSU YALNIZCA EKLERKEN AÇIK. Lisans, abonelik, ödeme isteği,
  proforma ve WhatsApp satırları bu kodu taşıyor: sonradan değiştirmek
  hepsini kopuk bırakırdı ("metinde ArvoCal, kodda randevu" —
  AGENTS.md). Veritabanı da reddediyor (private.arvo_guard_platform_urunu),
  yani kutuyu kapatmak kolaylık değil, kuralın görünür hâli.

  KODDA TANIMLI DÖRT ÜRÜN SALT OKUNUR. Adları ve rozetleri
  lib/products.ts'te ve ekranda kod kazanıyor (arka plan işleri kataloğu
  okumadan ada ulaşmak zorunda). Onlarda panelden değişebilen tek şey
  listede görünüp görünmediği.

  Pencere <dialog>: odak tuzağı, Esc ile kapanma ve arka planın
  erişilemez olması tarayıcıdan geliyor (urun-kartlari.tsx'teki gerekçe).
*/

export type UrunTanimSatiri = {
  kod: string;
  ad: string;
  rozet: string;
  aciklama: string;
  adres: string | null;
  kopruAdresi: string | null;
  kopruSirDegiskeni: string | null;
  koddaTanimli: boolean;
  cekirdek: boolean;
  acik: boolean;
  sira: number;
};

const BOS: UrunTanimSatiri = {
  kod: "", ad: "", rozet: "", aciklama: "", adres: null, kopruAdresi: null, kopruSirDegiskeni: null,
  koddaTanimli: false, cekirdek: false, acik: true, sira: 100,
};

export function UrunTanimFormu({ satirlar, tanimla, duzenle, acKapat, sil }: {
  satirlar: UrunTanimSatiri[];
  /* `void | Promise<void>`: <form action> bunu bekliyor; sarmalayıcıların
     (runPanelAction) dönüşü kullanılmıyor, bildirimi çerez taşıyor. */
  tanimla: (formData: FormData) => void | Promise<void>;
  duzenle: (formData: FormData) => void | Promise<void>;
  acKapat: (formData: FormData) => void | Promise<void>;
  sil: (formData: FormData) => void | Promise<void>;
}) {
  /* null: pencere kapalı. "yeni": ekleme. Başka bir değer: o ürünün kodu. */
  const [acik, setAcik] = useState<string | null>(null);
  const [calisiyor, basla] = useTransition();
  const [onay, setOnay] = useState<{ istek: OnayIstegi; uygula: () => void } | null>(null);
  const pencere = useRef<HTMLDialogElement>(null);

  /* showModal() elle çağrılıyor: <dialog open> pencereyi kipsiz yapıyor,
     yani arka plan tıklanabilir kalıyor ve Esc çalışmıyor. */
  useEffect(() => {
    const oge = pencere.current;
    if (!oge) return;
    if (acik && !oge.open) oge.showModal();
    if (!acik && oge.open) oge.close();
  }, [acik]);

  const yeni = acik === "yeni";
  const secili = yeni ? BOS : satirlar.find((s) => s.kod === acik) ?? null;

  const listeDurumu = (satir: UrunTanimSatiri, acilacak: boolean) => {
    const uygula = () => basla(async () => {
      const veri = new FormData();
      veri.set("kod", satir.kod);
      veri.set("acik", acilacak ? "evet" : "hayir");
      await acKapat(veri);
      setOnay(null);
    });
    /*
      Kapatmak satışı durduruyor ama var olan lisansı BOZMUYOR: satır
      yerinde kalıyor, ürün yalnızca listelerden ve lisans formundan
      çekiliyor. Onay yine soruluyor — yanlış satıra dokunmak, bir
      ürünü sessizce satıştan çıkarmak demek.
    */
    setOnay({
      uygula,
      istek: acilacak
        ? { ust: satir.ad, baslik: `${satir.ad} listeye geri alınsın mı?`, metin: "Ürün yeniden lisans formunda, proformada ve ürün listesinde görünür.", onayEtiketi: "Aç" }
        : { ust: satir.ad, baslik: `${satir.ad} listeden kapatılsın mı?`, metin: "Yeni lisans, proforma ve ödeme isteği ekranlarında görünmez. Mevcut lisanslar ve kayıtlar olduğu gibi kalır.", onayEtiketi: "Kapat", tehlike: true },
    });
  };

  const silmeyiSor = (satir: UrunTanimSatiri) => {
    setOnay({
      uygula: () => basla(async () => {
        const veri = new FormData();
        veri.set("kod", satir.kod);
        await sil(veri);
        setOnay(null);
      }),
      istek: {
        ust: satir.ad,
        baslik: `${satir.ad} tanımı silinsin mi?`,
        metin: "Ürün katalogdan tamamen kalkar. Bağlı bir kayıt (lisans, ödeme isteği, proforma) varsa silme reddedilir; o durumda ürünü kapatın.",
        onayEtiketi: "Sil",
        tehlike: true,
      },
    });
  };

  return (
    <>
      <div className="ek-arac">
        <button type="button" className="panel-primary" onClick={() => setAcik("yeni")}>+ Yeni ürün</button>
      </div>

      <div className="talep-tablo fn-ic-tablo">
        <table className="crm-data-table">
          <thead><tr><th>Ürün</th><th>Kod</th><th>Adres</th><th>Köprü</th><th>Listede</th><th></th></tr></thead>
          <tbody>
            {satirlar.map((satir) => {
              const durum = { etiket: satir.acik ? "Listede" : "Kapalı", ton: satir.acik ? "success" : "neutral" };
              return (
                <tr key={satir.kod} className={satir.acik ? undefined : "is-pasif"}>
                  <td data-label="Ürün">
                    <span className="ek-kisi">
                      {/* Rozet ürünün tanımından: dört ürün adı da "Arvo" ile
                          başlıyor, baş harf hiçbir şey ayırt etmiyor. */}
                      <span className="ek-avatar" aria-hidden="true">{satir.rozet}</span>
                      <span className="ek-kisi-metin">
                        <span className="crm-table-title">{satir.ad}</span>
                        <span className="crm-table-sub">{satir.aciklama || "—"}</span>
                      </span>
                    </span>
                  </td>
                  <td data-label="Kod">
                    <span className="crm-table-title">{satir.kod}</span>
                    <span className="crm-table-sub">{satir.koddaTanimli ? "kodda tanımlı" : "panelden"}</span>
                  </td>
                  <td data-label="Adres">
                    {satir.adres
                      ? <a href={satir.adres} target="_blank" rel="noreferrer">{satir.adres.replace(/^https:\/\//, "")}</a>
                      : <span className="crm-table-sub">—</span>}
                  </td>
                  <td data-label="Köprü">
                    {satir.koddaTanimli
                      ? <span className="crm-table-sub">kodda</span>
                      : satir.kopruAdresi
                        ? <span className="crm-table-sub">{satir.kopruSirDegiskeni ?? "anahtarsız"}</span>
                        : <span className="crm-table-sub">yok</span>}
                  </td>
                  <td data-label="Listede">
                    <button
                      type="button"
                      className={satir.acik ? "plt-switch is-on" : "plt-switch is-off"}
                      role="switch"
                      aria-checked={satir.acik}
                      aria-label={`${satir.ad} listede: ${satir.acik ? "kapat" : "aç"}`}
                      title={satir.acik ? "Listeden kapat" : "Listeye al"}
                      disabled={calisiyor}
                      onClick={() => listeDurumu(satir, !satir.acik)}
                    ><i /></button>
                  </td>
                  <td className="crm-table-actions">
                    {/* Kodda tanımlı üründe düzenlenecek bir şey yok: adı
                        ve rozeti kodda, liste durumu yandaki anahtarda. */}
                    {satir.koddaTanimli ? null : (
                      <button type="button" className="panel-secondary" onClick={() => setAcik(satir.kod)} aria-label={`${satir.ad} tanımını düzenle`}>Düzenle</button>
                    )}
                    {/* SİLME ENGELİ SUNUCUDA, düğmede değil: bağlı kayıt
                        sayısını burada saymak ürün × tablo kadar sorgu
                        demekti ve engelin asıl yeri yabancı anahtarlar.
                        İşlem reddederse sebebi adıyla yazıyor
                        (urun-tanim-actions.ts). */}
                    {satir.koddaTanimli ? null : (
                      <button type="button" className="panel-secondary" onClick={() => silmeyiSor(satir)} aria-label={`${satir.ad} tanımını sil`}>Sil</button>
                    )}
                  </td>
                  <MobilSatir baslik={satir.ad} durum={durum} alt={[satir.kod, satir.aciklama || null]} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <dialog
        ref={pencere}
        className="plt-pencere"
        aria-label={yeni ? "Yeni ürün" : secili ? `${secili.ad} tanımı` : "Ürün"}
        onClose={() => setAcik(null)}
        onClick={(olay) => { if (olay.target === pencere.current) setAcik(null); }}
      >
        {secili ? (
          <div className="plt-pencere-govde">
            <header className="plt-pencere-bas">
              <div>
                <small>Ürün tanımı</small>
                <h2>{yeni ? "Yeni ürün" : secili.ad}</h2>
              </div>
              <button type="button" className="plt-pencere-kapat" aria-label="Kapat" onClick={() => setAcik(null)}>×</button>
            </header>
            {/* `key`: form alanları useState ile başlıyor; pencere kapanınca
                bileşen zaten sökülüyor (secili null olur) ama anahtar bunu
                yazılı hâle getiriyor — başka ürüne geçiş eski değerleri
                taşımasın. */}
            <Alanlar key={yeni ? "yeni" : secili.kod} satir={secili} yeni={yeni} kaydet={yeni ? tanimla : duzenle} />
          </div>
        ) : null}
      </dialog>

      <OnayPenceresi
        istek={onay?.istek ?? null}
        calisiyor={calisiyor}
        onIptal={() => { if (!calisiyor) setOnay(null); }}
        onOnay={() => onay?.uygula()}
      />
    </>
  );
}

function Alanlar({ satir, yeni, kaydet }: {
  satir: UrunTanimSatiri;
  yeni: boolean;
  kaydet: (formData: FormData) => void | Promise<void>;
}) {
  const [deger, setDeger] = useState({
    kod: satir.kod,
    ad: satir.ad,
    rozet: satir.rozet,
    aciklama: satir.aciklama,
    adres: satir.adres ?? "",
    kopruAdresi: satir.kopruAdresi ?? "",
    kopruSirDegiskeni: satir.kopruSirDegiskeni ?? "",
    sira: String(satir.sira),
  });

  return (
    <form className="panel-form kayit-formu plt-urun-formu" action={kaydet}>
      <label>
        Ürün adı<b className="req" aria-hidden="true">*</b>
        <input name="ad" required maxLength={60} autoComplete="off" value={deger.ad}
          placeholder="ArvoDesk" onChange={(o) => setDeger({ ...deger, ad: o.target.value })} />
        <small className="kota-olcum">Ekranlarda, proformada ve ödeme isteğinde bu ad görünür.</small>
      </label>

      <label>
        Ürün kodu<b className="req" aria-hidden="true">*</b>
        {/* Düzenlemede kutu salt okunur ama ALANI gönderiyor (readOnly,
            disabled değil): sunucu hangi satırın değiştiğini ondan
            okuyor. İkinci bir gizli alan koymak aynı adı iki kez
            göndermek olurdu. */}
        <input name="kod" required readOnly={!yeni} value={deger.kod} autoComplete="off"
          pattern="[a-z][a-z0-9_]{1,30}" placeholder="arvodesk"
          onChange={(o) => setDeger({ ...deger, kod: o.target.value.toLowerCase() })} />
        <small className="kota-olcum">
          {yeni
            ? "Küçük harf, rakam ve alt çizgi. Lisans, ödeme ve proforma satırları bu kodu taşır; SONRADAN DEĞİŞTİRİLEMEZ."
            : "Kod değiştirilemez: lisans, ödeme isteği ve proforma satırları ona bağlı."}
        </small>
      </label>

      <label>
        Rozet<b className="req" aria-hidden="true">*</b>
        <input name="rozet" required maxLength={2} value={deger.rozet} autoComplete="off"
          pattern="[A-Za-z0-9]{2}" placeholder="DK"
          onChange={(o) => setDeger({ ...deger, rozet: o.target.value.toUpperCase() })} />
        <small className="kota-olcum">İki karakter, listedeki simge. Benzersiz olmalı: ürün adlarının hepsi &quot;Arvo&quot; ile başladığı için baş harf ayırt etmiyor.</small>
      </label>

      <label>
        Sıra
        <input name="sira" type="number" min={0} max={9999} value={deger.sira}
          onChange={(o) => setDeger({ ...deger, sira: o.target.value })} />
        <small className="kota-olcum">Listedeki yeri; küçük sayı üstte (kodda tanımlı ürünler 10-40).</small>
      </label>

      <label className="wide">
        Açıklama
        <input name="aciklama" maxLength={200} autoComplete="off" value={deger.aciklama}
          placeholder="Tek cümleyle ne yaptığı" onChange={(o) => setDeger({ ...deger, aciklama: o.target.value })} />
      </label>

      <label className="wide">
        Ürün adresi
        <input name="adres" type="url" autoComplete="off" value={deger.adres}
          placeholder="https://desk.arvo-os.com" onChange={(o) => setDeger({ ...deger, adres: o.target.value })} />
        <small className="kota-olcum">Ürünün giriş adresi; listedeki &quot;Bağlantı&quot; sütunu buradan. https ve genel bir alan adı olmalı.</small>
      </label>

      <label className="wide">
        Köprü yoklama adresi
        <input name="kopru_adresi" type="url" autoComplete="off" value={deger.kopruAdresi}
          placeholder="https://desk.arvo-os.com/api/kopru/saglik" onChange={(o) => setDeger({ ...deger, kopruAdresi: o.target.value })} />
        <small className="kota-olcum">
          Konsol bu adresi &quot;ayakta mı&quot; diye yoklar; lisans YANSITMAZ. Panelden tanımlanan ürün lisansını
          ArvoOS&apos;tan kendisi sorar. Boş bırakılırsa ürün &quot;Bağlı değil&quot; görünür.
        </small>
      </label>

      <label className="wide">
        Köprü anahtarının değişken adı
        <input name="kopru_sir_degiskeni" autoComplete="off" value={deger.kopruSirDegiskeni}
          pattern="[A-Za-z][A-Za-z0-9_]{2,60}" placeholder="ARVODESK_BRIDGE_SECRET"
          onChange={(o) => setDeger({ ...deger, kopruSirDegiskeni: o.target.value.toUpperCase() })} />
        <small className="kota-olcum">
          Anahtarın KENDİSİ buraya yazılmaz; yalnızca onu taşıyan ortam değişkeninin adı. Sırlar ortam
          değişkenlerinde kalır — tabloya yazılan bir anahtar yedekte, dökümde ve her okumada dolaşırdı.
        </small>
      </label>

      <div className="wide panel-form-actions kayit-formu-eylem">
        <p>{yeni ? "Ürün tanımlandıktan sonra lisans formunda, proformada ve ödeme isteğinde seçilebilir." : "Kod ve liste durumu bu formda değişmez."}</p>
        <button type="submit" className="panel-primary">{yeni ? "Ürünü tanımla" : "Kaydet"}</button>
      </div>
    </form>
  );
}
