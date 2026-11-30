"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { OnayPenceresi, type OnayIstegi } from "../../components/onay-penceresi";
import { KDugme } from "../../components/konsol-kontrol";
import { csvMetni } from "@/lib/csv";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { topluHatirlatma } from "./toplu-actions";
import "./toplu-islem.css";

/*
  MÜŞTERİ LİSTESİNİN TOPLU İŞLEM ÇUBUĞU (29.10.2026).

  Satırlardaki seçim kutuları tablonun içinde, sunucuda çiziliyor; bu
  çubuk onları `form="mu-toplu"` özniteliğiyle kendi formuna bağlıyor —
  tabloyu istemci bileşenine çevirmeden. Seçim sayısı belge düzeyindeki
  change olayından okunuyor (form özniteliğiyle bağlanan kutunun olayı
  forma değil kendi atasına kabarıyor).

  İki iş:
   - Hatırlatma e-postası: seçilenlere, onay penceresinden sonra
     (toplu-actions.ts; alıcıyı ve ürünleri sunucu okuyor).
   - CSV: seçilenler, seçim yoksa listede GÖRÜNEN bütün satırlar (süzgeç
     ve arama uygulanmış hâli). Dosya tarayıcıda kuruluyor: veri zaten
     sayfada, ikinci bir okuma uç noktası açmaya gerek yok.
*/
export type CsvSatiri = {
  secim: string; tur: string; ad: string; eposta: string | null; telefon: string | null; urunler: string;
  paket: string | null; kullanici: string | null; durum: string;
  /*
    TUTAR ARTIK METİN ve birimi yazılı (28.11.2026). Tek bir sayı TRY
    ile USD'yi birden taşıyamıyor; dışa aktarımda hangi para olduğu da
    hiç yazmıyordu. "₺4.500,00 · 119,00 USD" gibi geliyor.
  */
  aylik: string | null; yenileme: string | null; olusma: string | null;
};

const FORM = "mu-toplu";
const kutular = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form=${FORM}][name=secim]`)];

export function TopluIslem({ satirlar, finansAcik = true }: {
  satirlar: CsvSatiri[];
  /**
   * Finans yetkisi yoksa "Aylık" SÜTUNU DOSYADAN ÇIKIYOR (30.11.2026).
   *
   * Sunucu zaten değeri boş gönderiyor; sütunu da düşürmek gerekiyor,
   * çünkü boş bir "Aylık (KDV dahil)" sütunu "bu müşterinin ücreti
   * yok" diye okunur. Dışa aktarım, yetkinin unutulduğu klasik
   * yüzeydir: ekranda kapatılan alan dosyada açık kalır.
   */
  finansAcik?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [secili, setSecili] = useState<string[]>([]);
  const [onay, setOnay] = useState<OnayIstegi | null>(null);
  const [calisiyor, basla] = useTransition();
  const router = useRouter();
  /* Seçili kurumlara duyuru (02.11.2026): duyuru ekranı seçimle açılıyor;
     bireysel aboneler panel kullanmadığı için duyuruya giremiyor. */
  const seciliKurumlar = secili.filter((s) => s.startsWith("kurum:")).map((s) => s.slice(6));

  const oku = useCallback(() => setSecili(kutular().filter((k) => k.checked).map((k) => k.value)), []);
  useEffect(() => {
    const dinle = (olay: Event) => { if ((olay.target as HTMLInputElement | null)?.getAttribute?.("form") === FORM) oku(); };
    document.addEventListener("change", dinle);
    return () => document.removeEventListener("change", dinle);
  }, [oku]);

  const hepsi = satirlar.length > 0 && secili.length === satirlar.length;
  const tumunuSec = () => { for (const k of kutular()) k.checked = !hepsi; oku(); };
  const temizle = () => { for (const k of kutular()) k.checked = false; oku(); };

  const indir = () => {
    const kume = new Set(secili);
    const liste = secili.length ? satirlar.filter((s) => kume.has(s.secim)) : satirlar;
    const metin = csvMetni(
      /* Başlıkta "TL" YAZMIYOR (28.11.2026): birim artık hücrenin
         içinde ve satır satır değişebiliyor — sabit "TL" başlığı USD
         satırın olduğu bir dosyada yalan olurdu. */
      ["Tür", "Ad", "E-posta", "Telefon", "Ürünler", "Paket", "Kullanıcı", "Durum", ...(finansAcik ? ["Aylık (KDV dahil)"] : []), "Yenileme", "Kayıt"],
      liste.map((s) => [s.tur, s.ad, s.eposta, s.telefon, s.urunler, s.paket, s.kullanici, s.durum, ...(finansAcik ? [s.aylik] : []), s.yenileme?.slice(0, 10) ?? null, s.olusma?.slice(0, 10) ?? null]),
    );
    const adres = URL.createObjectURL(new Blob([metin], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: adres, download: `musteriler-${todayInIstanbul()}.csv` });
    a.click();
    URL.revokeObjectURL(adres);
  };

  return (
    <div className="mu-toplu" role="toolbar" aria-label="Toplu işlem">
      <form id={FORM} ref={form} action={topluHatirlatma} hidden />
      <label className="mu-toplu-hepsi">
        <input type="checkbox" checked={hepsi} onChange={tumunuSec} aria-label="Listedeki bütün müşterileri seç" />
        <span>{secili.length ? `${secili.length} seçili` : "Seç"}</span>
      </label>
      {/* "Seçimi kaldır" BAĞLANTI GÖRÜNÜMLÜ: satır içinde bir geri alma, düğme ağırlığında değil (ArvoLab `.os5-dugme--sessiz`). */}
      {secili.length ? <KDugme tur="sessiz" boyut="sik" className="mu-toplu-temizle" onClick={temizle}>Seçimi kaldır</KDugme> : null}
      <span className="mu-toplu-bosluk" />
      {/*
        CSV SEÇİMSİZ DE ÇALIŞIYOR (mevcut davranış korundu): seçim
        yoksa listede GÖRÜNEN satırları indiriyor. Bu yüzden her zaman
        burada.
      */}
      {/*
        CSV indir İKİNCİL (29.11.2026, ortak kontrol): dışa aktarma ne
        birincil eylem ne yıkıcı. Kaynak: ArvoLab `.os5-dugme--ikincil`
        (zeminsiz, 1 px kenarlık). Eskiden `panel-secondary` idi — 34 px
        boy, 12 px yazı; yanındaki 40 px arama kutusuyla aynı satırda iki
        ayrı ölçü vardı.
      */}
      <KDugme tur="ikincil" onClick={indir} title={secili.length ? "Seçilenleri CSV olarak indir" : "Listede görünen bütün müşterileri CSV olarak indir"}>
        CSV indir{secili.length ? ` (${secili.length})` : ""}
      </KDugme>
      {/*
        SEÇİME BAĞLI EYLEMLER SEÇİMLE BELİRİYOR (27.11.2026 ara
        kontrolü). Eskiden ikisi de sürekli duruyor ama sönük ve
        tıklanamazdı: ekranın en görünür iki düğmesi, hiç seçim
        yapmamış kullanıcı için anlamsızdı. "Duyuru" seçimde kurum
        varken etkin — bireysel aboneye panel duyurusu gitmiyor.
      */}
      {secili.length ? (
        <KDugme tur="ikincil" disabled={!seciliKurumlar.length}
          title={!seciliKurumlar.length ? "Duyuru yalnızca kurumlara gider; seçimde kurum yok" : "Seçili kurumlara panel duyurusu"}
          onClick={() => router.push(`/panel/platform/duyuru?kurumlar=${seciliKurumlar.join(",")}`)}>
          Duyuru gönder ({seciliKurumlar.length})
        </KDugme>
      ) : null}
      {/* Toplu hatırlatma seçimin BİRİNCİL eylemi; gönderim sırasında yazı yerinde kalıyor (düğme zıplamasın). */}
      {secili.length ? <KDugme disabled={calisiyor} yukleniyor={calisiyor}
        onClick={() => setOnay({
          ust: "Toplu işlem",
          baslik: `${secili.length} müşteriye hatırlatma e-postası gönderilsin mi?`,
          metin: "Her müşteriye açık aboneliklerinin dönem sonu ve tutarı tek e-postada gider: kurumlarda Kurum Sahiplerine, bireyselde aboneye. Açık aboneliği olmayanlar ve Arvo/grup kayıtları atlanır.",
          onayEtiketi: "Gönder",
        })}>
        {calisiyor ? "Gönderiliyor…" : `Hatırlatma e-postası (${secili.length})`}
      </KDugme> : null}
      <OnayPenceresi istek={onay} calisiyor={calisiyor} onIptal={() => { if (!calisiyor) setOnay(null); }}
        onOnay={() => basla(async () => {
          const veri = new FormData();
          for (const s of secili) veri.append("secim", s);
          await topluHatirlatma(veri);
          setOnay(null);
          temizle();
        })} />
    </div>
  );
}
