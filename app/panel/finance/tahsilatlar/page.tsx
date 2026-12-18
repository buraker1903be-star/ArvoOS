import { PanelDrawer } from "../../components/panel-drawer";
import { DugmeBaglanti } from "../../components/ui";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { type AlacakSatiri, type FinansVerisi } from "@/lib/finans/veri";
import { FnKartHatasi, adresKur, tl } from "../fn/ortak";
import { TahsilatFormu } from "../fn/formlar";
import { TahsilatMusterisi } from "../fn/tahsilat-musterisi";
import { MusteriArama, type MusteriKarti } from "../../components/musteri-arama";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { formatPhone } from "@/lib/format-phone";
import { CekmeceAdresi } from "../fn/istemci";
import { TAHSILATLAR } from "../fn/adresler";
import { TahsilatSekmeleri } from "../fn/bolum-sekmeleri";
import { AlacakCekmecesi } from "../fn/alacak-cekmecesi";
import { FinansTablosu, listeAnahtari } from "../fn/liste/finans-tablosu";
import { DONEM_ADI, TAHSILAT_LISTE_DEGISKENLERI, TAHSILAT_SEKMELERI, VADE_ADI, tahsilatListesiBaglami, tahsilatParametreleri, tahsilatSatirlari } from "../fn/liste/tahsilat-listesi";
import { tahsilatlariYukle } from "../fn/liste/liste-actions";
import { FinansDuzeltmeCekmecesi } from "../fn/duzeltme-cekmecesi";
import { duzeltmeIstegi } from "@/lib/finans/duzeltme";

/*
  TAHSİLATLAR (08.12.2026, Finans yenilemesi). Eskiden ayrı bir tahsilat
  ekranı yoktu: alacak taksitleri müşterinin cari penceresinde, tahsilat
  girişi de orada tek kutuydu (hangi taksite gittiği seçilemiyordu).

  Sekmeler: Açık (bekleyen + vadesi geçen; Genel Bakış'ın "Açık alacak"
  kartı burayı açar), Bekleyen, Vadesi geçen, Tahsil edilen. Süzgeçler
  adreste; sayılar ve toplamlar listenin kendi süzgecinden.

  Alacak detayı ?alacak=<sözleşme> ile sağ çekmecede (fn/alacak-cekmecesi.tsx):
  özet, kalemler ve geçmiş sekmeleri; tahsilat ve ek hizmet formları orada.
  İmzalı sözleşmenin planına dokunulmaz: ek hizmet aynı sözleşmeye bağlı
  AYRI alacak kalemi olarak yazılır.

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA (fn/liste/*; tablo
  "finans_alacaklar" ve "finans_tahsilatlar"): ortak süzgeç satırı
  (sekmeler + sayılar, Müşteri ve Vade/Dönem seçicileri, arama), sütun
  tercihleri, sıralama, kaydırdıkça yükleme, dişli ve sağ tık menüsü,
  para birimi başına toplam. Eskiden .fn-tablo + .fn-suzgec formu.
*/
type Sorgu = { sekme?: string; vade?: string; donem?: string; musteri?: string; ara?: string; sirala?: string; yon?: string; alacak?: string; kalem?: string; bolum?: string; islem?: string; yeni?: string; secilen?: string; duzelt?: string; sil?: string };

export default async function TahsilatlarSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const parametreler = tahsilatParametreleri(q);
  const b = await tahsilatListesiBaglami(parametreler);
  const { v, alacaklar, cariYonetir, sekme, vade, donem, musteri, ara, mevcut, siralama, sayilar } = b;
  const ilkGrup = v ? tahsilatSatirlari(b, 0, q.alacak) : { satirlar: [], devam: false };
  const suzgecli = Boolean(musteri || ara || (b.tahsilSekmesi ? donem !== "tumu" : vade !== "tumu"));
  const musteriSecenekleri = [{ deger: "", etiket: "Müşteri: Tümü" }, ...b.musteriSecenekleri.map((m) => ({ deger: m.id, etiket: m.name }))];

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa fn-liste" aria-labelledby="fn-th-baslik">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">FİNANS</small>
          <h1 id="fn-th-baslik">Tahsilatlar</h1>
        </div>
        <div className="talep-bas-eylem">
          {cariYonetir ? <DugmeBaglanti href={adresKur(TAHSILATLAR, mevcut, { yeni: "tahsilat" })} tur="birincil">Tahsilat kaydet</DugmeBaglanti> : null}
        </div>
      </header>
      <TahsilatSekmeleri secili="tahsilatlar" />

      <div className="talep-izgara ekip-izgara liste-tek">
        <section className="panel-card talep-bilgi" aria-label="Tahsilat listesi">
          <ListeSuzgeci
            eylem={TAHSILATLAR}
            sekmeler={TAHSILAT_SEKMELERI.map((s) => ({
              etiket: s.ad, sayi: sayilar[s.kod], aktif: s.kod === sekme,
              /* Alacak sekmeleriyle Tahsil edilen arasında sütunlar farklı: sıralama yeni tabloda kalmaz. */
              href: adresKur(TAHSILATLAR, mevcut, { sekme: s.kod === "acik" ? null : s.kod, ...((s.kod === "tahsil-edildi") !== b.tahsilSekmesi ? { sirala: null, yon: null } : {}) }),
            }))}
            gizli={[
              ...(sekme !== "acik" ? [["sekme", sekme] as [string, string]] : []),
              ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
            ]}
            ekSecimler={[
              { ad: "musteri", etiket: "Müşteri", deger: musteri, secenekler: musteriSecenekleri },
              b.tahsilSekmesi
                ? { ad: "donem", etiket: "Dönem", deger: donem === "tumu" ? "" : donem, secenekler: Object.entries(DONEM_ADI).map(([k, ad]) => ({ deger: k === "tumu" ? "" : k, etiket: ad })) }
                : { ad: "vade", etiket: "Vade", deger: vade === "tumu" ? "" : vade, secenekler: Object.entries(VADE_ADI).map(([k, ad]) => ({ deger: k === "tumu" ? "" : k, etiket: ad })) },
            ]}
            arama={{ ad: "ara", deger: ara, ipucu: b.tahsilSekmesi ? "Müşteri, sözleşme, açıklama" : "Müşteri, kalem, sözleşme", etiket: "Tahsilat ara" }}
          />
          {!v ? <FnKartHatasi ad="Tahsilatlar" /> : ilkGrup.satirlar.length ? (
            <FinansTablosu
              tablo={b.tablo}
              katalog={b.katalog}
              tercih={b.tercih}
              gorunen={b.gorunen}
              siralama={siralama}
              siralamaAdresi={(anahtar) => adresKur(TAHSILATLAR, mevcut, sonrakiSiralama(siralama, anahtar))}
              ilkGrup={ilkGrup}
              yukle={tahsilatlariYukle.bind(null, parametreler)}
              listeAnahtari={listeAnahtari(parametreler, TAHSILAT_LISTE_DEGISKENLERI)}
              birim={b.tahsilSekmesi ? "tahsilat" : "kalem"}
              toplam={b.toplam}
            />
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{suzgecli ? "Eşleşen kayıt yok" : b.tahsilSekmesi ? "Henüz tahsilat yok" : "Açık alacak yok"}</h2>
              <p>{suzgecli ? "Aramayı veya süzgeci değiştirip yeniden deneyin." : b.tahsilSekmesi ? "Kaydedilen tahsilatlar burada listelenir." : "İmzalı sözleşmelerin taksitleri ve ek hizmetler burada görünür."}</p>
              {suzgecli ? <div className="crm-empty-actions"><DugmeBaglanti tur="ikincil" href={adresKur(TAHSILATLAR, { sekme: mevcut.sekme }, {})}>Süzgeci temizle</DugmeBaglanti></div> : null}
            </div>
          )}
        </section>
      </div>

      {v && q.alacak ? <AlacakCekmecesi v={v} alacaklar={alacaklar} q={q} mevcut={mevcut} cariYonetir={cariYonetir} /> : null}
      {b.duzeltir && duzeltmeIstegi(q) ? <FinansDuzeltmeCekmecesi istek={duzeltmeIstegi(q)!} /> : null}
      {v && cariYonetir && q.yeni === "tahsilat" ? <YeniTahsilatCekmecesi v={v} alacaklar={alacaklar} secilen={q.secilen ?? musteri} kalem={q.alacak ? undefined : q.kalem} mevcut={mevcut} /> : null}
    </main>
  );
}

const YENI_OLAYI = "fn-tahsilat-yeni";
/*
  TAHSİLAT KAYDET (09.12.2026): müşteri CRM'in ortak aramalı seçicisiyle
  (components/musteri-arama.tsx, "Müşteri sorgula" görünümü) seçilir.
  Kartlarda açık bakiyeli müşteriler, bakiye para birimi bazında (TRY ve
  döviz ayrı, toplanmaz). Seçilince aynı çekmecede o müşterinin açık
  kalemleri ve ortak tahsilat formu (fn/formlar.tsx) açılır; yalnızca
  döviz kalemi olan müşteride formun bilgilendirmesi görünür, sunucudaki
  para birimi kontrolü (tahsilatKaydet) geçerli. Eskiden uzun bir yerel
  <select> vardı ve yalnızca TRY bakiyeli müşteriler, yalnızca TRY
  bakiyesiyle listeleniyordu.

  Aynı gün, ikinci düzen: çekmece Alacak detayıyla aynı GENİŞ sağ
  çekmece; form, müşteri kartı ve alt çubuk alacak detayındaki tahsilat
  görünümüyle ortak (TahsilatFormu + TahsilatMusterisi). Satır menüsünden
  açılınca (?secilen=<müşteri>&kalem=<kalem>) müşteri ve o satırın kalemi
  hazır gelir; üst düğmede (?yeni=tahsilat) önce müşteri seçilir.
  Eskiden 520 px'lik dar çekmecede alanlar alt alta diziliyor, müşteri
  kartı elle yazılmış bir kopyaydı ve satır menüsü kalemi taşımıyordu
  (form her zaman müşterinin ilk açık kalemiyle açılıyordu).
*/
function YeniTahsilatCekmecesi({ v, alacaklar, secilen, kalem, mevcut }: { v: FinansVerisi; alacaklar: AlacakSatiri[]; secilen: string; kalem?: string; mevcut: Record<string, string | undefined> }) {
  const acik = alacaklar.filter((a) => a.kalan > 0);
  const bakiyeler = new Map<string, ReturnType<typeof birimToplamlari>>();
  for (const id of new Set(acik.map((a) => a.partyId))) bakiyeler.set(id, birimToplamlari(acik.filter((a) => a.partyId === id), (a) => a.paraBirimi, (a) => a.kalan));
  const adaylar = v.musteriler.filter((m) => bakiyeler.has(m.id)).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const kart = (m: (typeof adaylar)[number]): MusteriKarti => ({ id: m.id, ad: m.name, telefon: m.phone ? formatPhone(m.phone) : null, eposta: m.email, ek: (bakiyeler.get(m.id) ?? []).map((x) => tl(x.tutar, x.birim)) });
  const musteri = adaylar.find((m) => m.id === secilen);
  const temel = adresKur(TAHSILATLAR, mevcut, { yeni: "tahsilat", secilen: null, kalem: null });
  const kalemleri = musteri ? acik.filter((a) => a.partyId === musteri.id) : [];
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={YENI_OLAYI} baslangicAcik
      kicker="TAHSİLATLAR" title="Tahsilat kaydet">
      <CekmeceAdresi olay={YENI_OLAYI} degiskenler={["yeni", "secilen", "kalem"]} />
      <div className="fn-cekmece fn-al">
        {musteri ? (
          <section className="fn-bolum fn-al-form" aria-label="Tahsilat kaydet">
            <TahsilatFormu partyId={musteri.id} bugun={v.bugun} kalemler={kalemleri} secili={kalem ?? null} vazgec
              musteri={<TahsilatMusterisi musteri={musteri} alacaklar={alacaklar} degistirAdresi={temel} />} />
          </section>
        ) : (
          <MusteriArama
            etiket="Müşteri"
            zorunlu
            ipucu="Ad, telefon veya e-posta ile ara"
            kartlar={adaylar.map(kart)}
            secAdresi={`${temel}&secilen={id}`}
          />
        )}
      </div>
    </PanelDrawer>
  );
}
