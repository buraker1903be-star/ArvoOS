"use client";

import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { useState } from "react";
import { PAKET_SECENEKLERI } from "@/lib/paket-adlari";
// Ortak kayıt formu düzeni (alan görünümü, zorunlu alan işareti).
import "../../components/kayit-formu.css";
import { paraYaz, tutar as paraTutari, type ParaBirimi } from "@/lib/para";
import { parseTurkishAmount } from "@/lib/turkish-amount";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { KayipNedeniAlani } from "./kayip-nedeni-alani";

/*
  Ek ürün aboneliği kartının formu (ArvoLab, ArvoARC, Randevu).

  Çekirdek lisans formu gruplanıp kaydet şeridi kazanınca bu üç kart eski
  düz formla kaldı: aynı sayfada iki ayrı form dili, hangisinin neyi
  kaydettiğini düşündürüyordu. Aynı kurallar burada da geçerli —

    - askı nedeni yalnızca durum Askıda iken,
    - ücret yazılırken altında ₺ karşılığı,
    - kaydet düğmesi değişiklik yokken kapalı.

  Kart dar olduğu için gruplar (fieldset) yok: üç alanlık bir formu
  başlıklara bölmek, yer kazandırmadan gürültü ekliyordu.

  Kota alanları yalnızca ÖLÇÜMÜ YAZILMIŞ ürünlerde çiziliyor; listeyi
  sunucu hazırlıyor (lib/urun-kotasi.ts). Ölçümü olmayan limit, kurucunun
  koruma sandığı boş bir sayı olurdu.
*/

export type KotaAlani = {
  anahtar: string;
  etiket: string;
  birim: string;
  donemsel: boolean;
  limit: string;
  /** null: ölçüm yok. Sayı: o anki kullanım. */
  kullanilan: number | null;
  asildi: boolean;
};

const DURUMLAR = [
  { kod: "inactive", ad: "Kapalı" },
  { kod: "trialing", ad: "Deneme" },
  { kod: "active", ad: "Aktif" },
  { kod: "past_due", ad: "Ödeme gecikmiş" },
  { kod: "suspended", ad: "Askıda" },
  { kod: "canceled", ad: "İptal" },
] as const;

// Paket adları tek kaynaktan, sitedeki adla aynı (lib/paket-adlari).
const PAKETLER = [{ kod: "", ad: "Belirtilmedi" }, ...PAKET_SECENEKLERI];

const sayiBicimi = new Intl.NumberFormat("tr-TR");
/*
  `parseTurkishAmount` LİRA döndürüyor (kuruş değil), `paraYaz` ise en
  küçük birimi bekliyor: aradaki 100'ü atlamak önizlemeyi "₺45,00"
  yapıyordu — lisans ₺4.500,00 olduğu hâlde. Ölçüldü (28.11.2026).
*/
const paraYazisi = (lira: number, birim: ParaBirimi | null) =>
  (birim ? paraYaz(paraTutari(Math.round(lira * 100), birim)) : null);

/** Tarihe ay ekler; <input type="date"> için ISO gün döner. */
function ayEkle(temel: string, ay: number) {
  /* Türkiye günü: sonuç bir <input type="date"> değeri ve toISOString
     UTC'ye çevirdiği için gece 00:00–03:00 arasında bir gün geri çıkıyordu. */
  const bugun = new Date(`${todayInIstanbul()}T00:00:00Z`);
  const baslangic = temel ? new Date(`${temel}T00:00:00`) : bugun;
  const hedef = Number.isNaN(baslangic.getTime()) ? bugun : baslangic;
  const yeni = new Date(hedef);
  yeni.setMonth(yeni.getMonth() + ay);
  return yeni.toISOString().slice(0, 10);
}

export function UrunFormu({
  organizationId,
  product,
  productName,
  baslangic,
  kotalar,
  kaydet,
  yenidenYansit,
  yansima,
  finansAcik = true,
}: {
  /** Ücret kutusu yalnızca finans yetkisiyle çiziliyor (lisans-bolumu.tsx'teki not). */
  finansAcik?: boolean;
  organizationId: string;
  product: string;
  productName: string;
  /* `paraBirimi` lisans satırından (28.11.2026): etiket "(TL)" yazarken
     kutuya USD ücret giriliyordu. Çözülemezse yazılmıyor. */
  baslangic: { status: string; planCode: string; monthlyFee: string; paraBirimi: ParaBirimi | null; currentPeriodEnd: string; suspensionReason: string; kapanisNedeni: string; kapanisNotu: string };
  kotalar: KotaAlani[];
  kaydet: (formData: FormData) => void;
  yenidenYansit: (formData: FormData) => void;
  /** Ürün veritabanındaki kopyanın durumu (lib/yansima-durumu.ts). */
  yansima: { uyari: boolean; notu: string };
}) {
  const [deger, setDeger] = useState(baslangic);
  const [kota, setKota] = useState<Record<string, string>>(
    () => Object.fromEntries(kotalar.map((alan) => [alan.anahtar, alan.limit])),
  );

  const kirli =
    (Object.keys(baslangic) as (keyof typeof baslangic)[]).some((alan) => deger[alan] !== baslangic[alan])
    || kotalar.some((alan) => kota[alan.anahtar] !== alan.limit);

  const askida = deger.status === "suspended";
  const kapali = deger.status === "inactive";
  /* Kayıp: İptal ya da Kapalı. Hiç açılmamış ürünün Kapalı kalması kayıp değil
     (lib/kapanis-nedeni); daha önce kapatılmış olanda neden yeniden istenmiyor. */
  const kayipDurumu = deger.status === "canceled" || kapali;
  const kapaniyor = kayipDurumu && !["canceled", "inactive"].includes(baslangic.status);
  const kayipAlani = kayipDurumu && (kapaniyor || baslangic.status === "canceled" || Boolean(deger.kapanisNedeni));
  // Kutu Türkçe tutar taşıyor; önizleme de aynı okumadan geçiyor.
  const ucret = parseTurkishAmount(deger.monthlyFee);

  const sifirla = () => {
    setDeger(baslangic);
    setKota(Object.fromEntries(kotalar.map((alan) => [alan.anahtar, alan.limit])));
  };

  return (
    <>
    <form className="panel-form kayit-formu plt-urun-formu" action={kaydet}>
      <input type="hidden" name="organization_id" value={organizationId} />
      <input type="hidden" name="product" value={product} />

      <label>
        Durum
        <select value={deger.status} onChange={(o) => setDeger({ ...deger, status: o.target.value })} name="status">
          {DURUMLAR.map((durum) => <option key={durum.kod} value={durum.kod}>{durum.ad}</option>)}
        </select>
      </label>

      <label>
        Paket
        <select value={deger.planCode} onChange={(o) => setDeger({ ...deger, planCode: o.target.value })} name="plan_code">
          {PAKETLER.map((paket) => <option key={paket.kod} value={paket.kod}>{paket.ad}</option>)}
        </select>
      </label>

      {finansAcik ? (
        <label>
          Aylık ücret ({deger.paraBirimi ?? "birim tanımsız"})
          <input
            name="monthly_fee" inputMode="decimal" autoComplete="off" value={deger.monthlyFee}
            placeholder="Boşsa kartla ödeme kapalı"
            onChange={(o) => setDeger({ ...deger, monthlyFee: o.target.value })}
          />
          <small className="kota-olcum">
            {deger.monthlyFee && Number.isFinite(ucret) && ucret > 0
              ? paraYazisi(ucret, deger.paraBirimi) ? `${paraYazisi(ucret, deger.paraBirimi)} / ay` : "Lisansın para birimi okunamadı; tutar birimsiz gösterilmiyor."
              : `${productName} kartla ödenemez`}
          </small>
        </label>
      ) : null}

      <label>
        Dönem bitişi
        <TarihSecici
          name="current_period_end" value={deger.currentPeriodEnd}
          onChange={(gun) => setDeger({ ...deger, currentPeriodEnd: gun })}
        />
        <span className="plt-hizli">
          {[{ ad: "+1 ay", ay: 1 }, { ad: "+1 yıl", ay: 12 }].map((secim) => (
            <button
              key={secim.ad} type="button"
              onClick={() => setDeger({ ...deger, currentPeriodEnd: ayEkle(deger.currentPeriodEnd, secim.ay) })}
            >{secim.ad}</button>
          ))}
        </span>
      </label>

      {kotalar.map((alan) => (
        <label key={alan.anahtar}>
          {alan.etiket} limiti ({alan.birim})
          <input
            name={`kota_${alan.anahtar}`} type="number" min={1} placeholder="Boşsa sınırsız"
            value={kota[alan.anahtar] ?? ""}
            onChange={(o) => setKota({ ...kota, [alan.anahtar]: o.target.value })}
          />
          <small className="kota-olcum" data-tone={alan.asildi ? "danger" : undefined}>
            {alan.kullanilan === null
              ? "kullanım ölçülemedi"
              : `şu an ${sayiBicimi.format(alan.kullanilan)} ${alan.birim}${alan.donemsel ? " (bu ay)" : ""}`}
          </small>
        </label>
      ))}

      {/* Askı nedeni yalnızca askıya alınırken. Kayıtta duran eski bir neden
          varsa gösteriliyor ki kurucu neyi geri aldığını görsün. */}
      {askida || deger.suspensionReason ? (
        <label className="wide" data-tone={askida ? "danger" : undefined}>
          Askıya alma nedeni
          <input
            name="suspension_reason" required={askida} value={deger.suspensionReason}
            placeholder="Müşteri arayınca bu yanıtı vereceğiz"
            onChange={(o) => setDeger({ ...deger, suspensionReason: o.target.value })}
          />
          <small className="kota-olcum">
            {askida ? "Kayda geçer." : "Durum Askıda olmadığı için kaydedilmeyecek."}
          </small>
        </label>
      ) : null}

      {kayipAlani ? (
        <KayipNedeniAlani neden={deger.kapanisNedeni} not={deger.kapanisNotu} zorunlu={kapaniyor}
          nedenDegisti={(v) => setDeger({ ...deger, kapanisNedeni: v })} notDegisti={(v) => setDeger({ ...deger, kapanisNotu: v })} />
      ) : null}

      {/* Kapalı ürünün ücreti ve kotası kaydediliyor ama kimseyi etkilemiyor;
          kurucu bunu bilerek hazırlayabilsin diye alanlar duruyor, karta da
          neden etkisiz olduğu yazılıyor. */}
      {kapali ? <p className="kota-olcum wide">Ürün kapalı: kiracı giremez, buradaki ücret ve limitler açılana kadar işlemez.</p> : null}

      <div className="wide plt-urun-kaydet" data-kirli={kirli}>
        <button type="button" className="panel-secondary" disabled={!kirli} onClick={sifirla}>Vazgeç</button>
        <button type="submit" className="panel-primary" disabled={!kirli}>Kaydet</button>
      </div>
    </form>

    {/*
      Yeniden yansıtma AYRI BİR FORM: yukarıdaki form değişiklik yokken
      kaydetmeye izin vermiyor ve yansıtma da yalnızca kaydederken
      çalışıyordu. Konsolda "Aktif" görünürken ürün tarafı "Deneme"
      gösterdiğinde kurucunun elinde tekrar denemek için hiçbir şey
      yoktu.

      Veriye dokunmuyor; yalnızca mevcut durumu ürün veritabanına
      yeniden yazıyor.
    */}
    <form action={yenidenYansit} className="plt-yansit" data-uyari={yansima.uyari}>
      <input type="hidden" name="organization_id" value={organizationId} />
      <input type="hidden" name="product" value={product} />
      {/*
        Metin artık genel bir hatırlatma değil, O KURUMUN o andaki
        kopyasının durumu. "Eski görünüyorsa yenileyin" demek, kurucudan
        göremediği bir şeyi fark etmesini istemekti: AkademikMerkez'de
        kopya altı gün eski kaldı ve kimse bilmiyordu.
      */}
      <small className="kota-olcum" data-tone={yansima.uyari ? "danger" : undefined}>{yansima.notu}</small>
      <button type="submit" className={yansima.uyari ? "panel-primary" : "panel-secondary"}>Ürüne yeniden yansıt</button>
    </form>
    </>
  );
}
