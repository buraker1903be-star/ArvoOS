import Link from "next/link";
import { redirect } from "next/navigation";
import { PanelDrawer } from "../components/panel-drawer";
import { Girdi, Secim, MetinAlani, DugmeBaglanti } from "../components/ui";
import { FormEylemi } from "./fn/form-eylemi";
import { ListeSuzgeci } from "../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { FnKartHatasi, IstekAnahtari, adresKur } from "./fn/ortak";
import { CekmeceAdresi } from "./fn/istemci";
import { musteriAra, musteriKaydet } from "./fn/actions";
import "./fn/fn-musteri.css";
import { MusteriArama } from "../components/musteri-arama";
import { MUSTERILER } from "./fn/adresler";
import { FinansTablosu } from "./fn/liste/finans-tablosu";
import { MusteriCekmecesi } from "./fn/musteri-cekmecesi";
import { FinansDuzeltmeCekmecesi } from "./fn/duzeltme-cekmecesi";
import { duzeltmeIstegi } from "@/lib/finans/duzeltme";
import { MUSTERI_LISTE_DEGISKENLERI, musteriListesiBaglami, musteriParametreleri, musteriSatirlari } from "./fn/liste/musteri-listesi";
import { musterileriYukle } from "./fn/liste/liste-actions";

/*
  FİNANS → MÜŞTERİLER (08.12.2026, Finans yenilemesi). CRM ile AYNI kayıt
  (account_parties): CRM'de açılan müşteri burada, burada açılan CRM'de
  görünür; ikinci bir müşteri tablosu yok. Eskiden bu sayfa hem müşteri
  listesi hem iş maliyetleri görünümüydü (?gorunum=maliyet); maliyetler
  kendi sayfasına (/panel/finance/maliyetler) taşındı, eski adres oraya
  yönlenir.

  Açık bakiye Tahsilatlar ve Genel Bakış ile aynı dağıtımdan
  (lib/finans/veri.ts → alacaklariKur); bakiyesi sıfır müşteri de
  kaydedilir. Geçmişi olan müşteri silinmez, arşivlenir (Aktif/Arşiv).
  Detay ?musteri=<id>&sekme=bilgiler|ekstre|kayitlar ile geniş sağ
  çekmecede (fn/musteri-cekmecesi.tsx).

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA (fn/liste/*):
  liste kartı + ortak süzgeç satırı (sekmeler, sayılar, Tip seçicisi,
  arama), sütun gösterme/gizleme, taşıma, genişlik ve sıralama (tercih
  kullanıcı + kurum başına, "finans_musteriler"), kaydırdıkça yükleme,
  satıra tıklama sağ çekmeceyi açar, dişli ve sağ tık aynı işlem menüsü,
  telefonda tek kart. Eskiden kendi .fn-tablo'su vardı: bütün satırlar
  tek seferde, sütunlar sabit, toplam yalnızca TRY.
*/
type Sorgu = { ara?: string; tip?: string; durum?: string; sirala?: string; yon?: string; musteri?: string; sekme?: string; bas?: string; bit?: string; islem?: string; adim?: string; yeni?: string; bul?: string; gorunum?: string; maliyet?: string; duzelt?: string; sil?: string };

export default async function MusterilerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  // Eski "İş Maliyetleri" görünümü kendi sayfasında; paylaşılmış bağlantılar çalışsın.
  if (q.gorunum === "maliyet") redirect(q.maliyet ? `/panel/finance/maliyetler?maliyet=${encodeURIComponent(q.maliyet)}` : "/panel/finance/maliyetler");
  const parametreler = musteriParametreleri(q);
  const b = await musteriListesiBaglami(parametreler);
  const { ctx, v, ozetler, cariYonetir, ara, tip, durum, mevcut, siralama } = b;
  const ilkGrup = v ? musteriSatirlari(b, 0, q.musteri) : { satirlar: [], devam: false };
  const listeAnahtari = MUSTERI_LISTE_DEGISKENLERI.map((ad) => `${ad}=${parametreler[ad] ?? ""}`).join("&");
  const suzgecli = Boolean(ara || tip);

  return (
    <main className="talep cari ekip talepler teklifler liste-sayfa fn-liste" aria-labelledby="fn-mu-baslik">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">FİNANS</small>
          <h1 id="fn-mu-baslik">Müşteriler</h1>
        </div>
        <div className="talep-bas-eylem">
          {cariYonetir ? <DugmeBaglanti href={adresKur(MUSTERILER, mevcut, { yeni: "musteri" })} tur="birincil">Yeni müşteri</DugmeBaglanti> : null}
        </div>
      </header>

      <div className="talep-izgara ekip-izgara liste-tek">
        <section className="panel-card talep-bilgi" aria-label="Müşteri listesi">
          <ListeSuzgeci
            eylem={MUSTERILER}
            sekmeler={[
              { etiket: "Aktif", sayi: b.aktifSayi, href: adresKur(MUSTERILER, mevcut, { durum: null }), aktif: durum === "aktif" },
              { etiket: "Arşiv", sayi: b.arsivSayi, href: adresKur(MUSTERILER, mevcut, { durum: "arsiv" }), aktif: durum === "arsiv" },
            ]}
            gizli={[
              ...(durum === "arsiv" ? [["durum", "arsiv"] as [string, string]] : []),
              ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
            ]}
            temsilci={{ ad: "tip", etiket: "Tip", deger: tip, secenekler: [{ deger: "", etiket: "Tip: Tümü" }, { deger: "bireysel", etiket: "Bireysel" }, { deger: "kurumsal", etiket: "Kurumsal" }] }}
            arama={{ ad: "ara", deger: ara, ipucu: "Ad, unvan, telefon, e-posta", etiket: "Müşteri ara" }}
          />
          {!v ? <FnKartHatasi ad="Müşteriler" /> : ilkGrup.satirlar.length ? (
            <FinansTablosu
              tablo="finans_musteriler"
              katalog={b.katalog}
              tercih={b.tercih}
              gorunen={b.gorunen}
              siralama={siralama}
              siralamaAdresi={(anahtar) => adresKur(MUSTERILER, mevcut, sonrakiSiralama(siralama, anahtar))}
              ilkGrup={ilkGrup}
              yukle={musterileriYukle.bind(null, parametreler)}
              listeAnahtari={listeAnahtari}
              birim="müşteri"
              toplam={b.toplam}
            />
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{suzgecli ? "Eşleşen müşteri yok" : durum === "arsiv" ? "Arşivde müşteri yok" : "Henüz müşteri yok"}</h2>
              <p>{suzgecli ? "Aramayı veya süzgeci değiştirip yeniden deneyin." : durum === "arsiv" ? "Arşivlenen müşteriler burada görünür." : "CRM'de açılan müşteriler de burada listelenir."}</p>
              {suzgecli ? <div className="crm-empty-actions"><DugmeBaglanti tur="ikincil" href={adresKur(MUSTERILER, { durum: mevcut.durum }, {})}>Süzgeci temizle</DugmeBaglanti></div> : null}
            </div>
          )}
        </section>
      </div>

      {b.duzeltir && duzeltmeIstegi(q) ? <FinansDuzeltmeCekmecesi istek={duzeltmeIstegi(q)!} /> : null}
      {v && q.musteri ? <MusteriCekmecesi v={v} ozet={ozetler.find((m) => m.id === q.musteri) ?? null} q={q} mevcut={mevcut} cariYonetir={cariYonetir} ctx={ctx} /> : null}
      {v && cariYonetir && q.yeni === "musteri" ? <YeniMusteriCekmecesi bul={(q.bul ?? "").trim().slice(0, 80)} adim={q.adim} mevcut={mevcut} /> : null}
    </main>
  );
}

const YENI_OLAYI = "fn-musteri-yeni";
/*
  YENİ MÜŞTERİ (09.12.2026): önce ortak müşteri araması (CRM "Müşteri
  sorgula" görünümü, components/musteri-arama.tsx); eşleşme seçilirse
  mevcut kaydın çekmecesi açılır, "Yeni kayıt oluştur" kompakt formu açar
  (?adim=form). Adres ve fatura bilgileri formda tek bölüm. Eskiden arama
  ayrı bir "Ara" formuydu (gönder → sayfa yenilenir) ve yedi alan alt
  alta tek sütundu.
*/
function YeniMusteriCekmecesi({ bul, adim, mevcut }: { bul: string; adim: string | undefined; mevcut: Record<string, string | undefined> }) {
  const form = adim === "form";
  const temel = adresKur(MUSTERILER, mevcut, { yeni: "musteri" });
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={YENI_OLAYI} baslangicAcik kompakt kicker="MÜŞTERİ" title={form ? "Yeni müşteri kaydı" : "Yeni müşteri"}>
      <CekmeceAdresi olay={YENI_OLAYI} degiskenler={["yeni", "bul", "adim"]} />
      <div className="fn-cekmece">
        {!form ? (
          <MusteriArama
            etiket="Önce mevcut müşteriyi arayın"
            ipucu="Ad, telefon veya e-posta ile ara"
            bosBaslik="Ad, telefon ya da e-posta yazın"
            bosMetin="CRM ve Finans aynı müşteri kaydını kullanır; kayıtlı müşteriyi seçerseniz kaydı açılır."
            ara={musteriAra}
            ilkMetin={bul}
            secAdresi={`${MUSTERILER}?musteri={id}`}
            secEtiketi="Kaydı aç"
            yeniAdresi={`${temel}&adim=form&bul={metin}`}
            yeniEtiketi="Yeni kayıt oluştur"
          />
        ) : (
          <>
            <p className="fn-mc-geri"><Link className="fn-kaynak" href={bul ? `${temel}&bul=${encodeURIComponent(bul)}` : temel}>‹ Aramaya dön</Link></p>
            <form action={musteriKaydet} className="panel-form kayit-formu fn-ym-form">
              <IstekAnahtari />
              <Girdi etiket="Ad soyad / unvan" name="ad" required minLength={2} maxLength={180} defaultValue={bul && !/\d/.test(bul) && !bul.includes("@") ? bul : ""} />
              <Secim etiket="Müşteri tipi" name="musteri_tipi" required defaultValue="bireysel">
                <option value="bireysel">Bireysel</option><option value="kurumsal">Kurumsal</option>
              </Secim>
              <Girdi etiket="Telefon" name="telefon" type="tel" maxLength={40} defaultValue={/\d{3}/.test(bul) && !bul.includes("@") ? bul : ""} />
              <Girdi etiket="E-posta" name="eposta" type="email" maxLength={200} defaultValue={bul.includes("@") ? bul : ""} />
              <p className="wide kayit-formu-bolum">Adres ve fatura bilgileri</p>
              <MetinAlani etiket="Adres" name="adres" rows={2} maxLength={500} />
              <Girdi etiket="Vergi no / TCKN" name="vergi_no" maxLength={20} />
              <Girdi etiket="Vergi dairesi" name="vergi_dairesi" maxLength={120} />
              <p className="wide fn-not">Müşteri açık bakiyesi olmadan kaydedilir; CRM’de de aynı kayıt görünür.</p>
              <FormEylemi>Müşteriyi kaydet</FormEylemi>
            </form>
          </>
        )}
      </div>
    </PanelDrawer>
  );
}
