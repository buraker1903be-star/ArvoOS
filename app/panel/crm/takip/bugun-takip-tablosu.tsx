import Link from "next/link";
import { kayitAdresi, takipDurumu, takipTarihSaati, type KayitTuru, type TakipSuzgeci } from "@/lib/crm-takip";
import { formatPersonName } from "@/lib/format-name";
import { basHarfler } from "../../os/os-apps";
import { SatirTiklama } from "../satir-tiklama";
import { TakipEylemleri } from "./takip-bilesenleri";
import type { GenelBakisTakibi } from "./takip-sunucu";
import { SekmeBaglantilari } from "../../components/ui/sekme-baglantilari";
import "./takip.css";
import "./bugun-takip.css";

/*
  GENEL BAKIŞ'IN ÜSTÜ: BUGÜN VE GECİKEN TAKİPLER (02.12.2026, onaylı
  Genel Bakış tasarımı). Eskiden ad, tür ve zamanı iki satıra sıkıştıran
  bir listeydi; sorumlu kişi hiç yazmıyordu ve yönetici kimin takibi
  olduğunu satırı açmadan göremiyordu. Artık tablo: Kayıt (müşteri + tür
  rozeti) · Sonraki adım · Sorumlu · Takip zamanı · Ertele / Tamamla.

  Süzgeç adreste (?takip=geciken|bugun): sunucuda süzülüyor, sekmelerin
  sayıları süzgeçten bağımsız (takip-sunucu.ts). Satırın boş alanı kaydı
  açıyor (SatirTiklama, müşteri adındaki gerçek bağlantı üzerinden); kayda
  bağlı olmayan eski Takvim randevusunun açılacak sayfası yok, satırı da
  tıklanmıyor.

  Telefonda tablo satırları kartlara dönüyor (bugun-takip.css): başlık
  satırı gizli, her hücre kendi yerinde.
*/
const TUR_ADI: Record<KayitTuru, string> = { talep: "Talep", teklif: "Teklif", sozlesme: "Sözleşme" };

const SEKMELER: { anahtar: TakipSuzgeci; ad: string }[] = [
  { anahtar: "tumu", ad: "Tümü" },
  { anahtar: "geciken", ad: "Geciken" },
  { anahtar: "bugun", ad: "Bugün" },
];

const sekmeAdresi = (anahtar: TakipSuzgeci) => (anahtar === "tumu" ? "/panel/crm/genel-bakis" : `/panel/crm/genel-bakis?takip=${anahtar}`);

export function BugunTakipTablosu({ takipler, toplam, gecikmis, suzgec, simdi, hata = false }: {
  takipler: GenelBakisTakibi[];
  toplam: number;
  gecikmis: number;
  suzgec: TakipSuzgeci;
  simdi: Date;
  hata?: boolean;
}) {
  const sayilar: Record<TakipSuzgeci, number> = { tumu: toplam, geciken: gecikmis, bugun: Math.max(0, toplam - gecikmis) };
  const gosterilen = sayilar[suzgec];
  const bos = suzgec === "geciken" ? "Geciken takip yok." : suzgec === "bugun" ? "Bugün için kalan takip yok." : "Bugün için açık takip yok.";
  return (
    <section className="panel-card bugun-takip" aria-labelledby="bugun-takip-baslik">
      <header className="bugun-takip-bas">
        <h2 id="bugun-takip-baslik">Bugün ve geciken takipler</h2>
        {hata ? null : (
          /* Panelin sekme standardının görsel referansı (10.12.2026): görünüm artık ortak bileşende (SekmeBaglantilari, os5-bilesenler.css); eskiden bu kartın kendi stiliydi. */
          <SekmeBaglantilari
            etiket="Takipleri süz"
            kaydirmasiz
            sekmeler={SEKMELER.map((s) => ({ kimlik: s.anahtar, etiket: s.ad, href: sekmeAdresi(s.anahtar), secili: suzgec === s.anahtar, sayi: sayilar[s.anahtar], ton: s.anahtar === "geciken" && sayilar.geciken ? "danger" : undefined }))}
          />
        )}
      </header>
      {hata ? (
        <p className="bugun-takip-bos" data-tone="danger">Takipler okunamadı; sayfayı yenileyin.</p>
      ) : takipler.length ? (
        <div className="bugun-takip-kap">
          <table className="bugun-takip-tablo">
            <thead>
              <tr>
                <th scope="col">Kayıt</th>
                <th scope="col">Sonraki adım</th>
                <th scope="col">Sorumlu</th>
                <th scope="col">Takip zamanı</th>
                <th scope="col"><span className="os5-gizli">İşlemler</span></th>
              </tr>
            </thead>
            <tbody>
              {takipler.map((t) => {
                const an = new Date(t.starts_at);
                const durum = takipDurumu(an, simdi);
                const ad = formatPersonName(t.musteri) || t.title;
                const sorumlu = formatPersonName(t.sorumlu);
                return (
                  <tr key={t.id} data-baglantili={t.kayit_turu && t.kayit_id ? true : undefined}>
                    {/* Hücre table-cell kalıyor, düzen içteki kutuda: td'ye flex verince hücre satırdan kopuyor ve çizgiler kayıyordu. */}
                    <td className="bugun-takip-kayit">
                      <span className="bugun-takip-kayit-ic">
                        {t.kayit_turu && t.kayit_id
                          ? <Link className="crm-row-link bugun-takip-ad" href={kayitAdresi(t.kayit_turu, t.kayit_id)}>{ad}</Link>
                          : <span className="bugun-takip-ad">{ad}</span>}
                        <span className="bugun-takip-tur" data-tur={t.kayit_turu ?? "randevu"}>{t.kayit_turu ? TUR_ADI[t.kayit_turu] : "Randevu"}</span>
                      </span>
                    </td>
                    <td className="bugun-takip-adim" title={t.note ?? undefined}>{t.title}</td>
                    <td className="bugun-takip-sorumlu">
                      {sorumlu ? <><span className="bugun-takip-avatar" aria-hidden="true">{basHarfler(sorumlu)}</span><span>{sorumlu}</span></> : <span className="bugun-takip-yok">—</span>}
                    </td>
                    <td className="bugun-takip-zaman">
                      <time dateTime={t.starts_at} data-durum={durum}>{takipTarihSaati(an)}</time>
                      <span className="bugun-takip-durum" data-durum={durum}>{durum === "gecikti" ? "Geciken" : "Bugün"}</span>
                    </td>
                    <td className="bugun-takip-eylem"><TakipEylemleri id={t.id} birincilTamamla /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <SatirTiklama />
          {gosterilen > takipler.length ? <p className="bugun-takip-not">İlk {takipler.length} takip gösteriliyor · toplam {gosterilen}.</p> : null}
        </div>
      ) : (
        <p className="bugun-takip-bos">{bos}</p>
      )}
    </section>
  );
}
