import { Fragment, type ReactNode } from "react";
import { TabloBasligi } from "../../../crm/tablo/tablo-basligi";
import { TabloSutunlari } from "../../../crm/tablo/tablo-sutunlari";
import { SonsuzSatirlar, type SonsuzSonuc } from "../../../crm/tablo/sonsuz-satirlar";
import { SatirTiklama } from "../../../crm/satir-tiklama";
import { OdakKaydirmaKoruyucu } from "./odak-kaydirma";
import { KayitMenusu } from "../../../crm/kayit-menusu/kayit-menusu";
import { MobilSatir } from "../../../crm/table-cells";
import { EkHucre } from "../../../crm/tablo/ek-hucreler";
import type { KayitEylemi } from "@/lib/crm-kayit-eylemleri";
import type { KayitOzeti } from "../../../crm/kayit-menusu/tipler";
import type { Siralama, Sutun, TabloAnahtari, Tercih } from "@/lib/tablo-tercihleri";
import { kisaListeMi, type BirimToplami } from "@/lib/finans/liste-motoru";
import { tl, type Ton } from "../ortak";
import "../../../crm/crm.css";
import "../../../crm/crm-liste.css";
import "../../../crm/kayit-detay/kayit-detay.css";
import "./fn-liste.css";

/*
  FİNANS LİSTELERİNİN ORTAK TABLOSU (09.12.2026). Talepler, Teklifler,
  Sözleşmeler ve İşler'in tablo parçaları AYNEN: başlık (sıralama, sütun
  menüsü, sürükleyerek taşıma, genişlik — crm/tablo/*), kaydırdıkça
  yükleme (sonsuz-satirlar.tsx), satıra tıklama ve satıra sağ tık
  (satir-tiklama.tsx), satır sonunda dişli (kayit-menusu) ve telefonda
  tek kart (MobilSatir). Tercih kullanıcı + kurum + tablo başına
  (panel_tablo_tercihleri, tablo adı finans_*).

  Eskiden her Finans ekranı .fn-tablo ile kendi sabit tablosunu çiziyor,
  satırların hepsini birden yüklüyor, alt toplamı yalnızca TRY
  satırlarından alıyordu; sütun gizleme/taşıma, sağ tık menüsü ve
  dişli yoktu.

  Toplam süzgece uyan BÜTÜN kümeden ve para birimi başına
  (lib/finans/liste-motoru.ts → birimToplamlari): yüklenmiş satırlardan
  hesaplanan toplam "ilk elli satırın toplamı" olurdu.

  TOPLAM SATIRI TABLONUN KENDİ ALT SATIRI (tfoot, 09.12.2026). Kayıt adedi
  ve "KDV dahil" solda, her tutar kendi sütununun altında sağa hizalı,
  TRY ve döviz alt alta. Aynı tablonun satırı olduğu için sütun genişliği
  (th) ve sırası (tercih → sunucuda yeniden çizim) değişince birlikte
  hizalanır. Uzun listede hücreler kaydırma alanının dibine yapışık
  (position:sticky HÜCREDE; tfoot'a verilen sticky Chromium'da satırı
  tablo düzeninden çıkarıp sola kaydırıyordu), kısa listede son satırın
  hemen altında. Eskiden toplam kartın altında ayrı bir şeritti: tutarlar
  sütunlarla hizasızdı ve "N kayıt · listenin sonu" satırı aynı sayıyı
  ikinci kez yazıyordu (o satır artık toplamlı listede görünmez).
*/

export type FinansGrubu = { satirlar: [string, ReactNode][]; devam: boolean };

/** Alt toplam: etiket + sütun anahtarı → para birimi başına toplamlar. */
export type FinansToplami = { etiket: string; sutunlar: Record<string, BirimToplami[]> };

export function FinansTablosu({
  tablo, katalog, tercih, gorunen, siralama, siralamaAdresi, ilkGrup, yukle, listeAnahtari, birim, toplam,
}: {
  tablo: TabloAnahtari;
  katalog: Sutun[];
  tercih: Tercih;
  gorunen: Sutun[];
  siralama: Siralama | null;
  siralamaAdresi: (anahtar: string) => string;
  ilkGrup: FinansGrubu;
  yukle: (baslangic: number) => Promise<SonsuzSonuc>;
  /** Süzgeç/arama/sıralama değişince liste ilk gruptan başlar (çekmece değişkenleri anahtara girmez). */
  listeAnahtari: string;
  birim: string;
  /** Alt toplam: etiket + sütun anahtarı → para birimi başına toplamlar. */
  toplam?: { etiket: string; sutunlar: Record<string, BirimToplami[]> } | null;
}) {
  const kisa = kisaListeMi(ilkGrup);
  return (
    <div className="talep-tablo fn-ortak-tablo" data-kisa={kisa ? "" : undefined} data-toplamli={toplam ? "" : undefined}>
      <table className="crm-data-table" data-tablo={tablo}>
        <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={siralamaAdresi} />
        <tbody>
          {ilkGrup.satirlar.map(([id, satir]) => <Fragment key={id}>{satir}</Fragment>)}
          <SonsuzSatirlar key={listeAnahtari} yukle={yukle} baslangicIdleri={ilkGrup.satirlar.map(([id]) => id)} devam={ilkGrup.devam} sutunSayisi={gorunen.length + 2} birim={birim} />
        </tbody>
        {toplam ? <ToplamSatiri gorunen={gorunen} toplam={toplam} /> : null}
      </table>
      <SatirTiklama />
      <OdakKaydirmaKoruyucu />
      <TabloSutunlari tablo={tablo} katalog={katalog} baslangic={tercih} />
    </div>
  );
}

/** Para birimi başına tutarlar alt alta; TRY başta (birimToplamlari sırası). */
export function BirimliTutar({ toplamlar }: { toplamlar: BirimToplami[] }) {
  if (!toplamlar.length) return <>{tl(0)}</>;
  return <>{toplamlar.map((t, i) => <span key={t.birim} className="fn-birimli" data-birim={t.birim}>{i ? <br /> : null}{tl(t.tutar, t.birim)}</span>)}</>;
}

function ToplamSatiri({ gorunen, toplam }: { gorunen: Sutun[]; toplam: FinansToplami }) {
  /* Yalnızca GÖRÜNEN tutar sütunlarının toplamı, tablodaki sırasıyla: kullanıcının gizlediği sütunun toplamı da kalkar.
     Etiket hücresi ilk tutar sütununa kadar olan sütunları kaplar. */
  const ilkTutar = gorunen.findIndex((s) => toplam.sutunlar[s.anahtar]);
  const etiketGenisligi = Math.max(1, ilkTutar);
  const tutar = (s: Sutun) => (toplam.sutunlar[s.anahtar].length ? toplam.sutunlar[s.anahtar] : [{ birim: "TRY", tutar: 0 }])
    .map((x) => <span key={x.birim} className="fn-birimli" data-birim={x.birim}>{tl(x.tutar, x.birim)}</span>);
  return (
    <tfoot className="fn-toplam-satiri" aria-label="Süzgece uyan kayıtların toplamı">
      <tr>
        <td colSpan={etiketGenisligi} className="fn-toplam-etiket">
          <b>{toplam.etiket}</b>
          {ilkTutar === 0 ? <span className="fn-toplam-tutar" data-label={gorunen[0].ad}>{tutar(gorunen[0])}</span> : null}
        </td>
        {gorunen.slice(etiketGenisligi).map((s) => toplam.sutunlar[s.anahtar]
          ? <td key={s.anahtar} className="crm-col-amount fn-toplam-tutar" data-sutun={s.anahtar} data-label={s.ad}>{tutar(s)}</td>
          : <td key={s.anahtar} data-bos="" />)}
        <td className="crm-table-actions" data-bos="" />
        <td className="mobil-satir" data-bos="" />
      </tr>
    </tfoot>
  );
}

/**
 * Bir Finans satırı: hücreler görünen sütunların SIRASIYLA (kullanıcı
 * sırası), satır sonunda dişli, telefonda tek kart. Satıra tıklama
 * `a.crm-row-link`i açar (hücrelerden birinde olmalı).
 */
export function FinansSatiri({ id, gorunen, hucreler, menu, sunucuIslemleri, mobil, secili, ek }: {
  id: string;
  gorunen: Sutun[];
  hucreler: Record<string, ReactNode>;
  menu: { kayit: KayitOzeti; eylemler: KayitEylemi[] };
  sunucuIslemleri?: Record<string, (veri: FormData) => Promise<unknown>>;
  mobil: Parameters<typeof MobilSatir>[0];
  secili?: boolean;
  /** Dişlinin solunda hücre içi düğme (ör. PDF). Satır tıklaması bunlara karışmıyor. */
  ek?: ReactNode;
}) {
  return (
    <tr data-fn-satir={id} data-secili={secili ? "" : undefined}>
      {gorunen.map((s) => <Fragment key={s.anahtar}>{hucreler[s.anahtar] ?? <EkHucre etiket={s.ad} bos>—</EkHucre>}</Fragment>)}
      <td className="crm-table-actions">
        <span className="fn-satir-eylem">
          {ek}
          <KayitMenusu {...menu} sunucuIslemleri={sunucuIslemleri} />
        </span>
      </td>
      <MobilSatir yerinde {...mobil} />
    </tr>
  );
}

/** Sağa hizalı tutar hücresi; ikinci satır (ör. gecikmiş) küçük yazılır. */
export function TutarHucresi({ etiket, children, alt, guclu }: { etiket: string; children: ReactNode; alt?: ReactNode; guclu?: boolean }) {
  return <td data-label={etiket} className="crm-col-amount">{guclu ? <b>{children}</b> : children}{alt ? <small className="fn-hucre-alt">{alt}</small> : null}</td>;
}

/** Düz metin hücresi; boşsa tire (eklenebilir sütunlardaki gibi soluk). */
export function MetinHucresi({ etiket, children, alt }: { etiket: string; children: ReactNode; alt?: ReactNode }) {
  const bos = children === null || children === undefined || children === "";
  return <td data-label={etiket} data-bos={bos ? "" : undefined}>{bos ? "—" : children}{alt ? <small className="fn-hucre-alt">{alt}</small> : null}</td>;
}

/** Finans tonu → ortak durum etiketinin tonu (DurumEtiketi, CRM ve İşler ile aynı renkler). */
export const durumEtiketTonu = (t: Ton | undefined) => (t === "tehlike" ? "danger" : t === "uyari" ? "warning" : t === "basari" ? "success" : t === "bilgi" ? "info" : "neutral");
/** Aynı ton, telefon kartının işaret rengi (MobilSatir). */
export const mobilTon = (t: Ton | undefined) => (t === "tehlike" ? "tehlike" : t === "uyari" ? "uyari" : t === "basari" ? "basari" : "bilgi") as "tehlike" | "uyari" | "basari" | "bilgi";

/** Ortak liste parametre ayrıştırıcısı: yalnızca bilinen adlar, tek değer, kırpılmış. */
export function listeParametreleri<A extends string>(ham: Record<string, string | string[] | undefined>, adlar: readonly A[]): Partial<Record<A, string>> {
  const sonuc: Partial<Record<A, string>> = {};
  for (const ad of adlar) {
    const d = ham[ad];
    const tek = Array.isArray(d) ? d[0] : d;
    if (typeof tek === "string" && tek.trim()) sonuc[ad] = tek.trim().slice(0, 80);
  }
  return sonuc;
}
/** Listenin anahtarı: süzgeç/arama/sıralama değişince kaydırdıkça yükleme ilk gruptan başlar. */
export const listeAnahtari = (p: Record<string, string | undefined>, adlar: readonly string[]) => adlar.map((ad) => `${ad}=${p[ad] ?? ""}`).join("&");
