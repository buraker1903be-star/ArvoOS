import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { DurumEtiketi, Girdi, SekmeBaglantilari, TarihAlani } from "../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import type { AlacakSatiri, FinansVerisi } from "@/lib/finans/veri";
import { ALACAK_DURUM_ADI, type AlacakDurumu } from "@/lib/finans/alacak";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { IstekAnahtari, adresKur, durumTonu, gunYaz, tl } from "./ortak";
import { durumEtiketTonu } from "./liste/finans-tablosu";
import { TahsilatFormu } from "./formlar";
import { TahsilatMusterisi } from "./tahsilat-musterisi";
import { FormEylemi } from "./form-eylemi";
import { BasaridaDon, CekmeceAdresi } from "./istemci";
import { ekHizmetEkle } from "./actions";
import { TAHSILATLAR } from "./adresler";
import "./fn-musteri.css";
import "./fn-alacak.css";

/*
  ALACAK DETAYI — GENİŞ (09.12.2026, Tahsilatlar → satır). Müşteri
  çekmecesiyle aynı iskelet: ortak sağ çekmecenin geniş varyantı
  (masaüstünde tablolar için), telefonda tam ekran; ortak başlık (ad +
  etiketler + başlık eylemi), ortak sekme ve ortak düğmeler.

  Başlık: müşteri adı, sözleşme kodu ve alacağın durumu birlikte; tek
  birincil işlem "Tahsilat kaydet" başlıkta, yani her sekmeden erişilir.
  Altında özet: Toplam alacak · Tahsil edilen · Kalan · Gecikmiş — dördü
  de AYNI kalem kümesinden (sözleşmenin taksitleri + plana girmemiş tutar
  + ek hizmetler) ve para birimi başına ayrı (kur çevrimi yok). Toplamın
  altında kaynağı yazar (sözleşme + ek hizmet), böylece "9.000 + 1.500 −
  1.200 = 9.300" ilişkisi okunur.

  Sekmeler (?bolum=): Alacak kalemleri (varsayılan; taksit planı ve ek
  hizmetler aynı tabloda iki grup, sütunlar hizalı; listeden bir taksitle
  açılınca ?kalem= o satırı belirginleştirir) ve Geçmiş (sözleşme
  bilgileri + hareketler). Formlar (?islem=tahsilat|ekhizmet) aynı
  çekmecede bir görünüm; alt çubukta Vazgeç ve gönder. Vazgeç önceki
  sekmeye döner, arkadaki liste yerinde kalır.

  Eskiden 520 px'lik dar çekmecede her şey alt alta tek sütundu: kalan
  tutar sözleşme bilgilerinin dibinde tek satırdı, tahsilat formu ve ek
  hizmet formu geçmişin altında, SZL-1049'da tahsilat formuna ulaşmak için
  üç tablo boyu kaydırmak gerekiyordu.
*/
export const ALACAK_OLAYI = "fn-alacak-ac";
export type AlacakSorgusu = { alacak?: string; kalem?: string; bolum?: string; islem?: string };
const TAHSILAT_BASARI = "Tahsilat kaydedildi";
const EKHIZMET_BASARI = "Ek hizmet eklendi";

export function AlacakCekmecesi({ v, alacaklar, q, mevcut, cariYonetir }: { v: FinansVerisi; alacaklar: AlacakSatiri[]; q: AlacakSorgusu; mevcut: Record<string, string | undefined>; cariYonetir: boolean }) {
  const sozlesmeId = q.alacak ?? "";
  const s = v.sozlesmeler.find((x) => x.id === sozlesmeId);
  const musteri = s ? v.musteriler.find((m) => m.id === s.party_id) : null;
  const kalemler = alacaklar.filter((a) => a.contractId === sozlesmeId);
  const taksitler = kalemler.filter((a) => a.tur === "taksit" || a.tur === "plansiz");
  const ekler = kalemler.filter((a) => a.tur === "ek_hizmet");
  const acikKalemler = kalemler.filter((a) => a.kalan > 0);
  const birim = s?.currency || "TRY";
  const imzali = !!s && ["signed", "completed"].includes(s.status);
  /* Tahsilat TRY olarak yazılıyor (formlar.tsx): yalnızca döviz kalemi açıksa
     birincil düğme gösterilmez, kalemler sekmesinde döviz notu yazar. Eskiden
     not detayın içindeki form yerindeydi; düğme forma götürüp orada "kaydedilmiyor"
     demesin. */
  const tryAcik = acikKalemler.some((a) => a.paraBirimi === "TRY");
  const dovizBirimleri = [...new Set(acikKalemler.filter((a) => a.paraBirimi !== "TRY").map((a) => a.paraBirimi))];
  const tahsilEder = cariYonetir && imzali && !!musteri && tryAcik;
  const ekEkler = cariYonetir && imzali && !!musteri;
  const bolum = q.bolum === "gecmis" ? "gecmis" : "kalemler";
  const islem = q.islem === "tahsilat" && tahsilEder ? "tahsilat" : q.islem === "ekhizmet" && ekEkler ? "ekhizmet" : null;
  const secili = q.kalem && kalemler.some((a) => a.id === q.kalem) ? q.kalem : null;

  const temel = { ...mevcut, alacak: sozlesmeId, kalem: secili ?? undefined };
  const adres = (ek: Record<string, string | null>) => adresKur(TAHSILATLAR, temel, { bolum: bolum === "gecmis" ? "gecmis" : null, islem: null, ...ek });
  const geri = adres({});

  const taksitKimlikleri = new Set(v.taksitler.filter((t) => t.payment_plans?.contract_id === sozlesmeId).map((t) => t.id));
  const gecmis = v.kayitlar.filter((k) => k.contract_id === sozlesmeId || (k.uygulanan_taksit_id && taksitKimlikleri.has(k.uygulanan_taksit_id)))
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at));

  /* Alacağın tek durumu: kalemlerin en kötüsü (gecikmiş > kısmi > bekleyen); hepsi kapalıysa tahsil edildi. */
  const genelDurum: AlacakDurumu = kalemler.some((a) => a.durum === "vadesi_gecen") ? "vadesi_gecen"
    : acikKalemler.length === 0 ? "tahsil_edildi" : kalemler.some((a) => a.odenen > 0) ? "kismi" : "bekleyen";

  const baslikEylemi = tahsilEder && !islem
    ? <Link className={dugmeSinifi({})} href={adres({ islem: "tahsilat" })} scroll={false}>Tahsilat kaydet</Link>
    : undefined;

  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={ALACAK_OLAYI} baslangicAcik basaridaAcikKal islemiKoru
      kicker={islem === "tahsilat" ? "ALACAK · TAHSİLAT KAYDET" : islem === "ekhizmet" ? "ALACAK · EK HİZMET EKLE" : "ALACAK"}
      title={musteri?.name ?? (s ? `Alacak · ${s.contract_no}` : "Alacak detayı")}
      baslikEki={s ? (
        /* Kod ve durum kendi satırında: başlık eylemi yokken (form görünümü) ortak başlığın aralığı yok, ikisi bitişiyordu. */
        <span className="fn-al-baslik-eki">
          <span className="fn-al-kod">{s.contract_no}</span>
          <DurumEtiketi ton={durumEtiketTonu(durumTonu(genelDurum))}>{ALACAK_DURUM_ADI[genelDurum]}</DurumEtiketi>
        </span>
      ) : undefined}
      baslikEylemi={baslikEylemi}>
      <CekmeceAdresi olay={ALACAK_OLAYI} degiskenler={["alacak", "kalem", "bolum", "islem"]} />
      {!s ? <p className="fn-bos">Sözleşme bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece fn-al">
          <AlacakOzeti kalemler={kalemler} birim={birim} />
          {islem === "tahsilat" && musteri ? (
            <section className="fn-bolum fn-al-form" aria-label="Tahsilat kaydet">
              <BasaridaDon hedef={geri} metin={TAHSILAT_BASARI} />
              {/* Form ve müşteri kartı Tahsilatlar'ın üst düğmesindekiyle aynı (fn/tahsilat-musterisi.tsx, formlar.tsx). */}
              <TahsilatFormu partyId={musteri.id} bugun={v.bugun} kalemler={acikKalemler} secili={secili} vazgecAdresi={geri}
                musteri={<TahsilatMusterisi musteri={musteri} alacaklar={alacaklar} />} />
            </section>
          ) : islem === "ekhizmet" ? (
            <section className="fn-bolum fn-al-form" aria-labelledby="fn-al-ef">
              <BasaridaDon hedef={geri} metin={EKHIZMET_BASARI} />
              <h3 id="fn-al-ef">Ek hizmet ekle</h3>
              {birim !== "TRY" ? (
                <>
                  <p className="fn-not">Sözleşme TRY dışında; ek hizmet eklenemiyor.</p>
                  <p><Link className={dugmeSinifi({ tur: "ikincil" })} href={geri} scroll={false} replace>Geri dön</Link></p>
                </>
              ) : (
                <form action={ekHizmetEkle} className="panel-form kayit-formu">
                  <IstekAnahtari />
                  <input type="hidden" name="contract_id" value={s.id} />
                  <Girdi etiket="Hizmet adı" name="ad" required minLength={2} maxLength={200} />
                  <Girdi etiket="Tutar (₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
                  <TarihAlani etiket="Vade" name="vade" required defaultValue={v.bugun} />
                  <p className="fn-not wide">Ek hizmet imzalı planı değiştirmez; aynı sözleşmeye bağlı ayrı alacak olarak eklenir.</p>
                  <FormEylemi vazgecAdresi={geri}>Ek hizmeti ekle</FormEylemi>
                </form>
              )}
            </section>
          ) : (
            <>
              <SekmeBaglantilari etiket="Alacak bölümleri" kaydirmasiz className="fn-al-sekmeler" sekmeler={[
                { kimlik: "kalemler", etiket: "Alacak kalemleri", sayi: kalemler.length, href: adres({ bolum: null }), secili: bolum === "kalemler" },
                { kimlik: "gecmis", etiket: "Geçmiş", sayi: gecmis.length, href: adres({ bolum: "gecmis" }), secili: bolum === "gecmis" },
              ]} />
              {bolum === "kalemler" ? (
                <section className="fn-bolum" aria-label="Alacak kalemleri">
                  <table className="fn-mini fn-al-kalemler">
                    <colgroup><col /><col className="fn-al-k-vade" /><col className="fn-al-k-tutar fn-mini-tutar" /><col className="fn-al-k-tutar fn-mini-tutar" /><col className="fn-al-k-tutar" /><col className="fn-al-k-durum" /></colgroup>
                    <thead><tr><th>Kalem</th><th>Vade</th><th className="fn-sag fn-mini-tutar">Tutar</th><th className="fn-sag fn-mini-tutar">Tahsil edilen</th><th className="fn-sag">Kalan</th><th>Durum</th></tr></thead>
                    <KalemGrubu baslik="Taksit planı" satirlar={taksitler} bos="Sözleşmenin ödeme planı yok." secili={secili} />
                    <KalemGrubu baslik="Ek hizmetler" satirlar={ekler} bos="Ek hizmet yok." secili={secili} />
                  </table>
                  {cariYonetir && imzali && !tryAcik && dovizBirimleri.length ? (
                    <p className="fn-not" data-doviz="">Açık kalemler TRY dışında ({dovizBirimleri.join(", ")}); döviz tahsilatı bu ekrandan kaydedilmiyor.</p>
                  ) : null}
                  {ekEkler ? (
                    <p className="fn-al-ek-eylem"><Link className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={adres({ islem: "ekhizmet" })} scroll={false}>Ek hizmet ekle</Link></p>
                  ) : null}
                </section>
              ) : (
                <>
                  <section className="fn-bolum fn-al-sozlesme" aria-labelledby="fn-al-sb">
                    <h3 id="fn-al-sb">Sözleşme bilgileri</h3>
                    <dl>
                      <div><dt>Sözleşme</dt><dd><Link className="fn-kaynak" href={`/panel/crm/contracts/${s.id}`}>{s.contract_no} · {s.title}</Link></dd></div>
                      <div><dt>İmza tarihi</dt><dd>{gunYaz(s.signed_at)}</dd></div>
                      <div><dt>Sözleşme tutarı</dt><dd>{tl(s.amount, birim)}</dd></div>
                      <div><dt>Bağlı iş</dt><dd>{s.workflow_id ? <Link className="fn-kaynak" href={`/panel/operations/${s.workflow_id}`}>İş detayını aç</Link> : "—"}</dd></div>
                    </dl>
                  </section>
                  <section className="fn-bolum" aria-label="Geçmiş">
                    {gecmis.length === 0 ? <p className="fn-bos">Bu sözleşmeye bağlı hareket yok.</p> : (
                      <table className="fn-mini fn-al-gecmis">
                        <colgroup><col className="fn-al-k-vade" /><col /><col className="fn-al-k-tutar" /></colgroup>
                        <thead><tr><th>Tarih</th><th>İşlem</th><th className="fn-sag">Tutar</th></tr></thead>
                        <tbody>
                          {gecmis.map((k) => (
                            <tr key={k.id}>
                              <td>{gunYaz(k.transaction_date)}</td>
                              <td>{k.entry_type === "credit" ? `Tahsilat · ${odemeYontemiAdi(k.odeme_yontemi)}` : k.source_type === "adjustment" ? "İade" : k.description ?? "Borç"}</td>
                              <td className="fn-sag" data-yon={k.entry_type === "credit" ? "alacak" : "borc"}>{k.entry_type === "credit" ? "−" : "+"}{tl(k.amount, k.currency)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    <p className="fn-not">Kaleme bağlanmadan girilen tahsilatlar müşterinin açık kalemlerine vade sırasıyla dağıtılır.</p>
                  </section>
                </>
              )}
            </>
          )}
        </div>
      )}
    </PanelDrawer>
  );
}

/* Dört tutar aynı kalem kümesinden; para birimi başına ayrı satır. */
/* Boş toplam sözleşmenin biriminde yazılır: USD sözleşmede "Tahsil edilen ₺0,00" yazmasın. */
function AlacakOzeti({ kalemler, birim }: { kalemler: AlacakSatiri[]; birim: string }) {
  const topla = (l: AlacakSatiri[], f: (a: AlacakSatiri) => number) => birimToplamlari(l, (a) => a.paraBirimi, f);
  const toplam = topla(kalemler, (a) => a.tutar);
  const tahsil = topla(kalemler, (a) => a.odenen);
  const kalan = topla(kalemler, (a) => a.kalan);
  const gecikmis = topla(kalemler.filter((a) => a.durum === "vadesi_gecen"), (a) => a.kalan);
  const sozlesme = topla(kalemler.filter((a) => a.tur !== "ek_hizmet"), (a) => a.tutar);
  const ek = topla(kalemler.filter((a) => a.tur === "ek_hizmet"), (a) => a.tutar);
  const yaz = (l: ReturnType<typeof topla>, bos = tl(0, birim)) => (l.length ? l.map((x) => <strong key={x.birim} data-birim={x.birim}>{tl(x.tutar, x.birim)}</strong>) : <strong>{bos}</strong>);
  return (
    <section className="fn-al-ozet" aria-label="Alacak özeti">
      <div className="fn-al-ozet-kutu" data-kalem="toplam">
        <span>Toplam alacak</span>
        <span className="fn-mc-tutarlar">{yaz(toplam)}</span>
        {ek.length ? <small>Sözleşme {sozlesme.map((x) => tl(x.tutar, x.birim)).join(" + ")} + ek hizmet {ek.map((x) => tl(x.tutar, x.birim)).join(" + ")}</small> : <small>Sözleşme tutarı</small>}
      </div>
      <div className="fn-al-ozet-kutu" data-kalem="tahsil"><span>Tahsil edilen</span><span className="fn-mc-tutarlar">{yaz(tahsil)}</span></div>
      <div className="fn-al-ozet-kutu" data-kalem="kalan"><span>Kalan</span><span className="fn-mc-tutarlar">{yaz(kalan)}</span></div>
      <div className="fn-al-ozet-kutu" data-kalem="gecikmis" data-ton={gecikmis.length ? "danger" : undefined}><span>Gecikmiş</span><span className="fn-mc-tutarlar">{yaz(gecikmis, "—")}</span></div>
    </section>
  );
}

function KalemGrubu({ baslik, satirlar, bos, secili }: { baslik: string; satirlar: AlacakSatiri[]; bos: string; secili: string | null }) {
  return (
    <tbody className="fn-al-grup">
      <tr className="fn-al-grup-bas"><th colSpan={6} scope="colgroup">{baslik} <span className="fn-mc-sayi">{satirlar.length}</span></th></tr>
      {satirlar.length === 0 ? <tr><td colSpan={6} className="fn-bos">{bos}</td></tr> : satirlar.map((a) => (
        <tr key={a.id} data-kalem-id={a.id} data-secili={a.id === secili ? "" : undefined} aria-current={a.id === secili ? "true" : undefined}>
          <td>{a.tur === "taksit" ? `${a.taksitNo}. taksit` : a.tur === "plansiz" ? "Plana girmemiş" : a.aciklama.replace(/^Ek hizmet · /, "")}</td>
          <td>{gunYaz(a.vade)}</td>
          <td className="fn-sag fn-mini-tutar">{tl(a.tutar, a.paraBirimi)}</td>
          <td className="fn-sag fn-mini-tutar">{a.odenen ? tl(a.odenen, a.paraBirimi) : "—"}</td>
          {/* Telefonda Tutar ve Tahsil edilen gizlenir; tutar Kalan'ın altında küçük yazılır. */}
          <td className="fn-sag"><b>{tl(a.kalan, a.paraBirimi)}</b><span className="fn-mini-ek">/ {tl(a.tutar, a.paraBirimi)}</span></td>
          <td><DurumEtiketi ton={durumEtiketTonu(durumTonu(a.durum))}>{ALACAK_DURUM_ADI[a.durum]}</DurumEtiketi></td>
        </tr>
      ))}
    </tbody>
  );
}
