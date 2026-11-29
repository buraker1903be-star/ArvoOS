/*
  ÜRÜNÜN PARA BİRİMİ DURUMU (28.11.2026).

  "ArvoLab USD'ye geçti mi" sorusunun cevabı tek bir bayrakta değil:
  yayımlanmış USD fiyatı, doğrulanmış USD tahsilat kanalı ve ürün
  anahtarı birlikte karar veriyor (lib/satis-para-birimi.ts). Kart
  üçünü de AYRI AYRI yazıyor, çünkü "USD kapalı" cümlesi tek başına
  hangi parçanın eksik olduğunu söylemiyor ve kurucu neyi
  düzelteceğini bilemiyor.

  Karar mantığı burada DEĞİL: bu dosya yalnızca çiziyor. Saf kural
  ayrı dosyada ve birim testli, yoksa ekranla sunucunun kararı
  ayrışırdı.
*/
import { KANAL_ADI, type UrunParaDurumu } from "@/lib/satis-para-birimi";
import { usdSatisiniAyarla } from "../actions";
import { KKart, KListe, KNot, KOge } from "../../konsol-ui";
import { KDugme } from "../../../components/konsol-kontrol";

export function ParaBirimiKarti({ durum, urun, anahtarAcik, adayMi, anahtarNotu }: {
  durum: UrunParaDurumu;
  urun: string;
  /** platform_urun_para_ayarlari.usd_satis_acik */
  anahtarAcik: boolean;
  /** Koşullar sağlanınca USD'ye kendiliğinden geçen ürün mü. */
  adayMi: boolean;
  /** Anahtar okunamadıysa sebebi; okunduysa null. */
  anahtarNotu: string | null;
}) {
  const usd = durum.birimler.find((b) => b.paraBirimi === "USD")!;
  return (
    <KKart
      baslik="Satış para birimi"
      aciklama={durum.varsayilanNedeni}
      sag={adayMi ? null : (
        /* Aday üründe anahtar yok: ArvoLab'ın USD'ye geçişi iş kararı
           ve koda yazılı. Anahtarı orada da göstermek "kapatabilirim"
           izlenimi verirdi. */
        <form action={usdSatisiniAyarla}>
          <input type="hidden" name="urun" value={urun} />
          <input type="hidden" name="acik" value={anahtarAcik ? "hayir" : "evet"} />
          <KDugme tur="ikincil" type="submit">
            {anahtarAcik ? "USD satışını kapat" : "USD satışını aç"}
          </KDugme>
        </form>
      )}
    >
      <KListe>
        {/* Sebep kartın açıklamasında bir kez yazılıyor; burada
            tekrarlamak aynı cümleyi üst üste iki kez gösteriyordu. */}
        <KOge baslik="Yeni satışların varsayılanı" alt="Yeni abonelikler bu birimde açılır" deger={durum.varsayilan} />
        {durum.birimler.map((b) => (
          <KOge
            key={b.paraBirimi}
            baslik={`${b.paraBirimi} ile satış`}
            alt={b.neden ?? `Fiyat yayımlı · ${b.kanallar.filter((k) => k.kullanilabilir).map((k) => KANAL_ADI[k.kanal]).join(", ")}`}
            durum={b.satilabilir ? { etiket: "Açık", ton: "success" } : { etiket: "Kapalı", ton: "warning" }}
            deger={b.fiyatVar ? "fiyat var" : "fiyat yok"}
          />
        ))}
        {/* Kanal kırılımı: "USD kapalı" demek yetmiyor, hangi kanalın
            neden kapalı olduğu yazılı olmalı. */}
        {usd.kanallar.map((k) => (
          <KOge
            key={k.kanal}
            baslik={`USD · ${KANAL_ADI[k.kanal]}`}
            alt={k.neden ?? "Kullanılabilir."}
            durum={k.kullanilabilir ? { etiket: "Açık", ton: "success" } : { etiket: "DOĞRULANMADI", ton: "warning" }}
          />
        ))}
      </KListe>
      {adayMi ? (
        <KNot>
          Bu ürün koşullar sağlandığında USD&apos;ye kendiliğinden geçer (iş kararı); ayrı bir anahtarı yoktur.
        </KNot>
      ) : (
        <KNot>
          Anahtar {anahtarAcik ? "AÇIK" : "KAPALI"}. Anahtarın açık olması tek başına yetmez: yayımlanmış USD fiyatı
          ve doğrulanmış USD tahsilat kanalı da gerekir.
        </KNot>
      )}
      {anahtarNotu ? <KNot ton="tehlike">{anahtarNotu}</KNot> : null}
    </KKart>
  );
}
