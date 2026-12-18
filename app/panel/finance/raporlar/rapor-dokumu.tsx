import { Fragment, type ReactNode } from "react";
import { TabloBasligi } from "../../crm/tablo/tablo-basligi";
import { TabloSutunlari } from "../../crm/tablo/tablo-sutunlari";
import { tabloTercihiOku } from "../../crm/tablo/tablo-tercih-sunucu";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { BOS_TERCIH, gorunurSutunlar, kullaniciKatalogu, sonrakiSiralama, type Sutun, type TabloAnahtari } from "@/lib/tablo-tercihleri";
import type { SiraAnahtarlari } from "@/lib/finans/liste-motoru";
import { dokumSirala, dokumSiralamasi } from "@/lib/rapor-dokum-sirasi";
import type { RaporGirdisi } from "./rapor-girdisi";
import { FinansSatiri } from "../fn/liste/finans-tablosu";
import { MobilSatir } from "../../crm/table-cells";
import { raporSatiriEylemleri } from "@/lib/finans/satir-eylemleri";
import { OZET_SATIR } from "./dokum-ozeti";
import "./dokum-ozeti.css";
import "../fn/liste/fn-liste.css";
import "../../crm/crm.css";
import "../../crm/crm-liste.css";
import "../../crm/kayit-detay/kayit-detay.css";

/*
  RAPORLARIN KAYIT DÖKÜMLERİ ORTAK TABLODA (09.12.2026).

  "En büyük satışlar", "En değerli müşteriler", "İmza bekleyen
  sözleşmeler", "Müşteri alacakları" ve "Termini geçmiş işler" artık
  Finans listeleri, CRM ve İşler ile AYNI tablo parçalarını kullanıyor:
  başlıktan sıralama, sütun gizleme/taşıma/genişlik ve varsayılana dönme
  (tercih kullanıcı + kurum + tablo başına, tablo adı rapor_*), satıra
  tıklama, sağ tık ve dişli aynı menü, telefonda tek kart.

  Eskiden her rapor kendi .rpt-table'ını çiziyordu: sütunlar sabit,
  sıralama yoktu ve satırdaki tek eylem başlıktaki bağlantıydı.

  Kaydırdıkça yükleme BİLEREK yok: dökümler zaten sınırlı (ilk 10/20/25
  ya da şu an bekleyenler) ve rapor yazdırılıyor/Excel'e aktarılıyor —
  yarım yüklenmiş bir döküm kâğıtta eksik çıkardı. Sıralama dökümün
  TAMAMINA uygulanıyor; "ilk 20" seçimi raporun ölçütüyle yapılmış
  olarak kalıyor (başka sütuna göre sıralamak listeye yeni kayıt
  almaz, aynı yirmiyi yeniden dizer).

  EKRAN = EXCEL = YAZDIRMA (09.12.2026): üçü de aynı model işlevinden
  (satisVerisi → enBuyuk …) aynı KÜMEYİ alır ve AYNI SIRAYLA çıkar.
  Yazdırma ekranın kendisi; Excel bağlantısı dokum_sirala/dokum_yon'u
  taşır ve rota dökümü buradakiyle aynı işlevden (dokumSirala) geçirir.
  Eskiden Excel bilerek varsayılan sırayla iniyordu; kurum sahibinin
  kararıyla (09.12.2026) dosya artık kullanıcının seçtiği sırayı
  izliyor. Sınırdaki eşitlikler model işlevlerinde kimlikle bozuluyor;
  eskiden satış ve teklifte bozucu yoktu ve iki ayrı istek sınırdaki
  farklı kaydı listeye alabiliyordu.

  Dönem/kategori özet tabloları (aylık tahsilat, hizmet türü kırılımı,
  defterler) ve cari ekstre bu bileşene ALINMADI: dönem sırası, toplam
  satırı ve bakiyenin kronolojik akışı o tabloların anlamı.

  Sıralama adresi rapora özel (dokum_sirala/dokum_yon): pencerede aynı
  anda tek rapor ve tek döküm açık; öteki rapora geçişte taşınmıyor
  (raporAdresi yalnızca dönem ve süzgeçleri taşır), kapatınca düşüyor.
*/

export const DOKUM_DEGISKENLERI = ["dokum_sirala", "dokum_yon"] as const;

export type DokumSatiri = { id: string };

export async function RaporDokumu<T extends DokumSatiri>({
  tablo, girdi, kayitlar, siraAnahtarlari, satir, aciklama, ozet = false,
}: {
  tablo: TabloAnahtari;
  girdi: RaporGirdisi;
  /** Raporun kendi ölçütüyle sıralanmış döküm (varsayılan sıra bu). */
  kayitlar: readonly T[];
  siraAnahtarlari: SiraAnahtarlari<T>;
  satir: (kayit: T, gorunen: Sutun[]) => ReactNode;
  /** Tablonun altyazısı (eski caption): sütunun kararı nasıl değiştirdiği. */
  aciklama?: ReactNode;
  /*
    Ekran özeti (10.12.2026, dokum-ozeti.tsx): sıralamadan SONRA ilk 5 satır
    görünür, kalanı ikinci gövdede ekranda gizli, baskıda açık. Sıralama
    tüm kümeye uygulandığı için "ilk 5" seçili sıranın ilk beşi.
  */
  ozet?: boolean;
}) {
  const katalog = kullaniciKatalogu(tablo, null, () => true);
  const params = girdi.params ?? {};
  const siralama = dokumSiralamasi(tablo, params.dokum_sirala, params.dokum_yon);
  const tercih = girdi.tercihBaglami
    ? await tabloTercihiOku(girdi.tercihBaglami, tablo, katalog)
    : BOS_TERCIH;
  const gorunen = gorunurSutunlar(katalog, tercih);
  /* Varsayılan sıra raporun verdiği sıra; Excel aynı işlevden geçiyor (lib/rapor-dokum-sirasi). */
  const liste = dokumSirala(tablo, kayitlar, siraAnahtarlari, params.dokum_sirala, params.dokum_yon);

  const siralamaAdresi = (anahtar: string) => {
    const p = new URLSearchParams();
    for (const [ad, deger] of Object.entries(params)) if (deger && !(DOKUM_DEGISKENLERI as readonly string[]).includes(ad)) p.set(ad, deger);
    const s = sonrakiSiralama(siralama, anahtar);
    p.set("dokum_sirala", s.sirala);
    p.set("dokum_yon", s.yon);
    return `/panel/finance/raporlar?${p.toString()}`;
  };

  return (
    <div className="talep-tablo fn-ortak-tablo rapor-dokum">
      <table className="crm-data-table" data-tablo={tablo}>
        {aciklama ? <caption className="rapor-dokum-aciklama">{aciklama}</caption> : null}
        <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={siralamaAdresi} />
        <tbody>
          {(ozet ? liste.slice(0, OZET_SATIR) : liste).map((k) => <Fragment key={k.id}>{satir(k, gorunen)}</Fragment>)}
        </tbody>
        {ozet && liste.length > OZET_SATIR ? <tbody className="rapor-ozet-disi">
          {liste.slice(OZET_SATIR).map((k) => <Fragment key={k.id}>{satir(k, gorunen)}</Fragment>)}
        </tbody> : null}
      </table>
      <SatirTiklama />
      <TabloSutunlari tablo={tablo} katalog={katalog} baslangic={tercih} />
    </div>
  );
}

/**
 * Döküm satırı: Finans satırıyla aynı (hücreler kullanıcının sütun
 * sırasıyla, dişli, telefonda tek kart). Kimlik hücresinde
 * `a.crm-row-link` olmalı: satıra tıklama onu açar.
 */
export function DokumSatiri({ id, gorunen, hucreler, ac, baslik, konu, alt, durum, isaretler, cariId, sozlesmeId, isId }: {
  id: string;
  gorunen: Sutun[];
  hucreler: Record<string, ReactNode>;
  ac: { etiket: string; href: string };
  baslik: string;
  konu: string;
  alt?: (string | null | undefined | false)[];
  durum?: { etiket: string; ton: string } | null;
  isaretler?: Parameters<typeof MobilSatir>[0]["isaretler"];
  cariId?: string | null;
  sozlesmeId?: string | null;
  isId?: string | null;
}) {
  return (
    <FinansSatiri
      id={id}
      gorunen={gorunen}
      hucreler={hucreler}
      menu={{
        kayit: { tur: "finans", id, no: baslik, musteri: baslik, konu, detay: ac.href, talepId: "" },
        eylemler: raporSatiriEylemleri({ ac, cariId, sozlesmeId, isId }),
      }}
      mobil={{ href: ac.href, baslik, durum, alt, isaretler, ok: true }}
    />
  );
}
