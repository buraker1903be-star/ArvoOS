import Link from "next/link";
import { SekmeBaglantilari } from "@/app/panel/components/ui/sekme-baglantilari";
import type { CSSProperties, ReactNode } from "react";
import type { Site } from "./veri";
import { sayiYaz } from "./veri";
import { PanelDrawer } from "../components/panel-drawer";
import { Kart } from "../components/ui/kart";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "./analitik.css";

/*
  Analitik ekranlarının ortak parçaları. Dağılım kartı panelin başlıklı
  kartı (components/ui/kart.tsx: .panel-card + 16 px başlık + sağda
  eylem), satırları bağlantı DEĞİL: "Instagram 42" tıklanacak bir kayıt
  değil, bir pay. Payı satırın arkasındaki soluk dolgu gösteriyor.

  PANEL STANDARDI (17.12.2026). Eskiden kart genel bakış şablonunun
  dash-card kabuğundaydı, "Tümü" kendi hap düğmesiyle (an-tumu, 999px)
  ORTADA açılan bir pencereydi. Şimdi düğme panelin sık ikincil düğmesi,
  ayrıntı panelin SAĞ çekmecesinde (Mesajlar ve kayıt çekmeceleri gibi).
*/
/*
  TEK EKRAN KURALI (22.10.2026, kurum sahibi): panel sayfası aşağı kaymaz.
  Kart en fazla `sinir` satır gösterir; fazlası ve ilgili listeler
  başlıktaki "Tümü" düğmesiyle sağ çekmecede.
*/
type Satir = { ad: ReactNode; anahtar: string; adet: number; ek?: ReactNode };

export function DagilimKarti({ baslik, alt, bos, satirlar, toplam, ekSutun, sinir, ayrinti, sinif }: {
  baslik: string;
  alt: string;
  bos: string;
  satirlar: Satir[];
  /** Pay hesabının paydası (genelde ziyaretçi). */
  toplam: number;
  /** Sağdaki ikinci sayının başlığı (ör. "Form"). */
  ekSutun?: string;
  /** Kartta gösterilecek en fazla satır. */
  sinir?: number;
  /** "Tümü" çekmecesinin içeriği (DagilimBolumu'ler); verilmezse ve satır sınırı aşılıyorsa tam liste. */
  ayrinti?: ReactNode;
  sinif?: string;
}) {
  const gorunen = sinir ? satirlar.slice(0, sinir) : satirlar;
  const pencere = ayrinti ?? (sinir && satirlar.length > sinir
    ? <DagilimBolumu baslik={baslik} alt={alt} bos={bos} satirlar={satirlar} toplam={toplam} ekSutun={ekSutun} />
    : null);
  const id = `an-kart-${baslik.toLocaleLowerCase("tr-TR").replace(/[^a-z0-9ğüşıöç]+/g, "-")}`;
  return (
    <Kart id={id} className={["an-dagilim", sinif].filter(Boolean).join(" ")}
      baslik={<>{baslik}<small className="an-kart-alt">{alt}</small></>}
      eylem={pencere ? (
        <PanelDrawer yerlesim="sag" genis triggerLabel={satirlar.length > gorunen.length ? `Tümü (${satirlar.length})` : "Ayrıntı"}
          triggerClassName={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} title={baslik} description={alt}>
          <div className="an-pencere">{pencere}</div>
        </PanelDrawer>
      ) : undefined}>
      <DagilimListesi bos={bos} satirlar={gorunen} toplam={toplam} ekSutun={ekSutun} />
    </Kart>
  );
}

/* Çekmece içindeki bölüm: kartsız başlık + tam liste. */
export function DagilimBolumu({ baslik, alt, bos, satirlar, toplam, ekSutun }: { baslik: string; alt: string; bos: string; satirlar: Satir[]; toplam: number; ekSutun?: string }) {
  return (
    <section className="an-bolum">
      <header><h3>{baslik}</h3><p>{alt}</p></header>
      <DagilimListesi bos={bos} satirlar={satirlar} toplam={toplam} ekSutun={ekSutun} />
    </section>
  );
}

function DagilimListesi({ bos, satirlar, toplam, ekSutun }: { bos: string; satirlar: Satir[]; toplam: number; ekSutun?: string }) {
  if (!satirlar.length) return <p className="an-bos">{bos}</p>;
  return (
    <ul className="an-satirlar">
      {ekSutun ? <li className="an-satir an-satir-baslik" aria-hidden="true"><span /><small>{ekSutun}</small><small>Ziyaret</small></li> : null}
      {satirlar.map((satir) => (
        <li className="an-satir" key={satir.anahtar} style={{ "--pay": toplam ? Math.min(1, Math.max(0.02, satir.adet / toplam)) : 0 } as CSSProperties}>
          <span className="an-satir-ad">{satir.ad}</span>
          {ekSutun ? <small className="an-satir-ek">{satir.ek ?? "—"}</small> : null}
          <b>{sayiYaz(satir.adet)}</b>
        </li>
      ))}
    </ul>
  );
}

/*
  ÖZET ŞERİDİ (17.12.2026). Genel bakışın dört ana sayısı tek kartta,
  dört eşit sütun (CRM listelerinin istatistik şeridiyle aynı dil:
  soluk etiket, büyük sayı, altında küçük bağlam). Eskiden beş ayrı
  kenarlıklı kutuydu; "ziyaret başına sayfa" ve "tek sayfada çıkan"
  ayrı kutular yerine ilgili sayının bağlam satırında.
  Değişim önceki AYNI UZUNLUKTAKİ dönemle; önceki dönem boşsa yüzde
  yazılmıyor (sıfırdan büyümenin yüzdesi yok).
*/
/** alt: bağlam satırları; birden çoksa her biri kendi satırında (tek satıra sıkışıp "…" ile kesilmesin). */
export type OzetKutusu = { etiket: string; deger: string; degisimYuzde?: number | null; alt?: string[]; ton?: "success" };
export function OzetSeridi({ etiket, kutular }: { etiket: string; kutular: OzetKutusu[] }) {
  return (
    <section className="panel-card an-ozet" aria-label={etiket}>
      <dl>
        {kutular.map((k) => (
          <div key={k.etiket}>
            <dt>{k.etiket}</dt>
            <dd className="an-ozet-deger" data-tone={k.ton}>{k.deger}</dd>
            {k.degisimYuzde !== undefined ? (
              <dd className="an-ozet-alt" data-yon={k.degisimYuzde ? (k.degisimYuzde > 0 ? "artis" : "dusus") : undefined}>
                {k.degisimYuzde === null ? "önceki dönemde veri yok"
                  : `${k.degisimYuzde > 0 ? "▲" : k.degisimYuzde < 0 ? "▼" : "•"} %${Math.abs(k.degisimYuzde)} önceki döneme göre`}
              </dd>
            ) : null}
            {k.alt?.map((a) => <dd key={a} className="an-ozet-alt">{a}</dd>)}
          </div>
        ))}
      </dl>
    </section>
  );
}

/* Tarih aralığı: panelin sekme bağlantıları; site seçimi korunur. Genel bakışta başlık satırının sağında. */
export function AralikSekmeleri({ yol, site, gun, gunler }: { yol: string; site?: string; gun: number; gunler: number[] }) {
  const adres = (g: number) => {
    const p = new URLSearchParams();
    if (site) p.set("site", site);
    p.set("gun", String(g));
    return `${yol}?${p}`;
  };
  return <SekmeBaglantilari etiket="Tarih aralığı" kaydirmasiz sekmeler={gunler.map((g) => ({ kimlik: String(g), etiket: `${g} gün`, href: adres(g), secili: g === gun }))} />;
}

/* Site ve aralık seçimi: hap bağlantılar; sorgu değişkeni korunur. */
export function SeciciSeridi({ siteler, secili, yol, gun, gunler }: {
  siteler: Site[];
  secili: Site;
  yol: string;
  gun?: number;
  gunler?: number[];
}) {
  const adres = (site: string, g?: number) => {
    const p = new URLSearchParams();
    if (siteler.length > 1) p.set("site", site);
    if (g) p.set("gun", String(g));
    const q = p.toString();
    return q ? `${yol}?${q}` : yol;
  };
  return (
    <nav className="an-secici" aria-label="Site ve tarih aralığı">
      {siteler.length > 1 ? (
        /* Panelin ortak sekme bileşeni (10.12.2026); eskiden an-hap hapları. */
        <SekmeBaglantilari etiket="Site" sekmeler={siteler.map((site) => ({ kimlik: site.id, etiket: site.ad, href: adres(site.id, gun), secili: site.id === secili.id }))} />
      ) : <span className="an-site-adi">{secili.ad} <small>{secili.alan_adi}</small></span>}
      {gunler && gun ? (
        <SekmeBaglantilari etiket="Tarih aralığı" sekmeler={gunler.map((g) => ({ kimlik: String(g), etiket: `Son ${g} gün`, href: adres(secili.id, g), secili: g === gun }))} />
      ) : null}
    </nav>
  );
}

/* Kurulum henüz doğrulanmadıysa ya da site yoksa sayfanın yerine geçen kutu. */
export function KurulumUyarisi({ baslik, metin, yonetebilir }: { baslik: string; metin: string; yonetebilir: boolean }) {
  return (
    <section className="an-kurulum-uyari">
      <h2>{baslik}</h2>
      <p>{metin}</p>
      {yonetebilir
        ? <Link className="panel-primary" href="/panel/settings/analitik-kurulumu">Analitik Kurulumu’na git</Link>
        : <p className="an-not">Kurulumu kurum sahibi ya da yönetici yapabilir.</p>}
    </section>
  );
}

/*
  ÜST ŞERİT KUTUSU. Genel bakış ve canlı ekran aynı kutuyu kullanıyor.
  Değişim önceki AYNI UZUNLUKTAKİ dönemle; önceki dönem boşsa yüzde
  yazılmıyor (sıfırdan büyümenin yüzdesi yok).
*/
export function SeritKutusu({ deger, etiket, alt, degisimYuzde, ton, canli }: {
  deger: string;
  etiket: string;
  alt?: string;
  degisimYuzde?: number | null;
  ton?: "success";
  canli?: boolean;
}) {
  return (
    <div className={canli ? "an-serit-kutu is-canli" : "an-serit-kutu"} data-tone={ton}>
      {canli ? <span className="an-nabiz" aria-hidden="true" /> : null}
      <small className="an-serit-etiket">{etiket}</small>
      <strong>{deger}</strong>
      {degisimYuzde !== undefined ? (
        degisimYuzde === null
          ? <small className="an-serit-alt">önceki dönemde veri yok</small>
          : <small className="an-serit-alt" data-yon={degisimYuzde > 0 ? "artis" : degisimYuzde < 0 ? "dusus" : undefined}>
              {degisimYuzde > 0 ? "▲" : degisimYuzde < 0 ? "▼" : "•"} %{Math.abs(degisimYuzde)} önceki döneme göre
            </small>
      ) : alt ? <small className="an-serit-alt">{alt}</small> : null}
    </div>
  );
}
