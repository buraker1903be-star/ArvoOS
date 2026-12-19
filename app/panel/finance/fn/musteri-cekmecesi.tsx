import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { Dugme, DugmeBaglanti, DurumEtiketi, SekmeBaglantilari, TarihAlani } from "../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { formatPhone } from "@/lib/format-phone";
import { formatPersonName } from "@/lib/format-name";
import { waMeAdresi } from "@/lib/wa-me";
import { alacaklariKur, musteriOzetleri, type FinansVerisi, finansBaglami } from "@/lib/finans/veri";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { bakiyeYonu, cariHareketleri, ekstreKur } from "@/lib/finans/ekstre";
import { formatHistoryDate } from "../../crm/customer-history-query";
import { MusteriBilgiFormu, musteriIletisimiOku, type Cari, type MusteriIletisimi } from "../../musteri/musteri-iletisim";
import { FnKartHatasi, adresKur, duzeltmeAdresi, gunYaz, oku, tl } from "./ortak";
import { CekmeceAdresi } from "./istemci";
import { musteriArsiv } from "./actions";
import { MUSTERILER, tahsilatAdresi } from "./adresler";
import "./fn-musteri.css";

/*
  FİNANS MÜŞTERİ ÇEKMECESİ — GENİŞ (09.12.2026, Finans son düzenlemeleri).
  Masaüstünde ortak sağ çekmecenin geniş varyantı, telefonda tam ekran.
  Üç sekme: Müşteri bilgileri · Cari ekstre · Bağlı kayıtlar.

  Eskiden 520 px'lik dar çekmeceydi ve ayrıntının yarısı "Müşteri sayfası"
  düğmesinin açtığı ayrı sayfadaydı (iletişim düğmeleri, satış
  temsilcisi, mesajlar, bilgileri düzenle). O sayfanın Finans adresi
  (/panel/finance/musteri/[id]) artık bu çekmeceyi açıyor
  (next.config.ts). İletişim verisi ve "Bilgileri düzenle" formu CRM
  müşteri sayfasıyla ORTAK (musteri/musteri-iletisim.tsx); düzenleme ve
  mesajlar çekmecenin içinde ?islem=duzenle|mesajlar ile açılıyor —
  çekmecenin üstüne ikinci bir pencere açmak odak tuzağını ve katmanı
  (çekmece 1010, pencere 1000) bozuyordu.
*/
export const MUSTERI_OLAYI = "fn-musteri-ac";
type Ozet = ReturnType<typeof musteriOzetleri>[number];
type Ctx = Awaited<ReturnType<typeof finansBaglami>>;
export type CekmeceSorgusu = { musteri?: string; sekme?: string; bas?: string; bit?: string; islem?: string };

export async function MusteriCekmecesi({ v, ozet, q, mevcut, cariYonetir, ctx }: { v: FinansVerisi; ozet: Ozet | null; q: CekmeceSorgusu; mevcut: Record<string, string | undefined>; cariYonetir: boolean; ctx: Ctx }) {
  const sekme = q.sekme === "ekstre" || q.sekme === "kayitlar" ? q.sekme : "bilgiler";
  const islem = sekme === "bilgiler" && (q.islem === "duzenle" || q.islem === "mesajlar") ? q.islem : null;
  const temel = { ...mevcut, musteri: ozet?.id };
  const sekmeAdresi = (s: string, ek: Record<string, string | null> = {}) => adresKur(MUSTERILER, temel, { sekme: s === "bilgiler" ? null : s, islem: null, ...ek });
  const cari: Cari | null = ozet ? { id: ozet.id, name: ozet.name, phone: ozet.phone, email: ozet.email, tax_number: ozet.tax_number, tax_office: ozet.tax_office, address: ozet.address } : null;
  /* İletişim verisi her sekmede okunur: başlıktaki "Bilgileri düzenle" yetkisi (en son talep + CRM/cari
     yetkisi) ona bağlı. Eskiden ekstre sekmesinde okunmuyordu ve başlıktaki eylem o sekmede kayboluyordu. */
  const iletisim = cari ? await oku("müşteri iletişimi", () => musteriIletisimiOku(ctx, cari)) : null;
  const baslik = islem === "duzenle" ? "Müşteri bilgilerini düzenle" : islem === "mesajlar" ? "Müşteri mesajları" : ozet?.name ?? "Müşteri";
  const duzenler = !!iletisim?.veri && (iletisim.veri.talepDuzenler || iletisim.veri.cariDuzenler);
  /* TEK BAŞLIK (09.12.2026): avatar, ad, müşteri tipi ve durum çekmecenin
     kendi başlığında; "Bilgileri düzenle" başlığın ikincil eylemi. Eskiden
     ad hem başlıkta hem gövdedeki kimlik kartında yazıyordu, düzenle ve
     "Cari ekstre" (sekmenin kopyası) gövdedeki düğme sırasındaydı. Alt
     görünümde (düzenle, mesajlar) başlık görünümün adı, müşteri üst etikette. */
  const kayitBasligi = ozet && !islem;
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={MUSTERI_OLAYI} baslangicAcik basaridaAcikKal islemiKoru
      kicker={islem && ozet ? `MÜŞTERİ · ${ozet.name}` : "MÜŞTERİ"} title={baslik}
      baslikOnu={kayitBasligi ? <span className="fn-mc-avatar" aria-hidden="true">{basHarf(ozet.name)}</span> : undefined}
      baslikEki={kayitBasligi ? (
        <>
          <DurumEtiketi>{ozet.musteri_tipi === "kurumsal" ? "Kurumsal" : "Bireysel"}</DurumEtiketi>
          {ozet.arsivlendi_at ? <DurumEtiketi ton="warning">Arşivde</DurumEtiketi> : <DurumEtiketi ton="success">Aktif</DurumEtiketi>}
        </>
      ) : undefined}
      baslikEylemi={kayitBasligi && duzenler ? <DugmeBaglanti tur="ikincil" href={sekmeAdresi("bilgiler", { islem: "duzenle" })}>Bilgileri düzenle</DugmeBaglanti> : undefined}>
      <CekmeceAdresi olay={MUSTERI_OLAYI} degiskenler={["musteri", "sekme", "bas", "bit", "islem"]} />
      {!ozet || !cari ? <p className="fn-bos">Müşteri bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece fn-mc">
          {islem ? (
            <p className="fn-mc-geri"><Link className="fn-kaynak" href={sekmeAdresi("bilgiler")}>‹ Müşteri bilgilerine dön</Link></p>
          ) : (
            /* Ortak sekme (os5-sekme), başlığın hemen altında. */
            <SekmeBaglantilari etiket="Müşteri bölümleri" kaydirmasiz className="fn-mc-sekmeler" sekmeler={[
              { kimlik: "bilgiler", etiket: "Müşteri bilgileri", href: sekmeAdresi("bilgiler"), secili: sekme === "bilgiler" },
              { kimlik: "ekstre", etiket: "Cari ekstre", href: sekmeAdresi("ekstre"), secili: sekme === "ekstre" },
              { kimlik: "kayitlar", etiket: "Bağlı kayıtlar", href: sekmeAdresi("kayitlar"), secili: sekme === "kayitlar" },
            ]} />
          )}
          {sekme === "ekstre" ? <EkstreBolumu v={v} ozet={ozet} q={q} temel={temel} duzeltir={ctx.izin("finance.kayit.duzelt")} />
            : !iletisim || iletisim.hata ? <FnKartHatasi ad="Müşteri bilgileri" />
              : sekme === "kayitlar" ? <BagliKayitlar v={v} ozet={ozet} ctx={ctx} iletisim={iletisim.veri} />
                : islem === "duzenle" ? <DuzenleBolumu cari={cari} iletisim={iletisim.veri} />
                  : islem === "mesajlar" ? <MesajlarBolumu iletisim={iletisim.veri} />
                    : <Bilgiler v={v} ozet={ozet} cariYonetir={cariYonetir} iletisim={iletisim.veri} sekmeAdresi={sekmeAdresi} />}
        </div>
      )}
    </PanelDrawer>
  );
}

const basHarf = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");

/*
  MÜŞTERİ BİLGİLERİ (09.12.2026): İletişim ve Fatura bilgileri aynı hizada
  iki sütun (telefonda alt alta); Ara · WhatsApp · E-posta · Mesajlar
  İletişim bölümünün içinde. Finans özeti: açık bakiye ve gecikmiş tutar
  ayrı etiketlerle, para birimi bazında (kur çevrimi yok); yanında tek
  birincil eylem Tahsilat kaydet. Arşiv işlemi ve uyarısı en altta yan
  yana. Eskiden gecikmiş tutar bakiyenin yanında kırmızı bir etiketti,
  Tahsilat kaydet ile Arşivle yapışkan alt çubukta, uyarı da çubuğun öbür
  ucundaydı.
*/
function Bilgiler({ v, ozet, cariYonetir, iletisim, sekmeAdresi }: { v: FinansVerisi; ozet: Ozet; cariYonetir: boolean; iletisim: MusteriIletisimi; sekmeAdresi: (s: string, ek?: Record<string, string | null>) => string }) {
  const { telefon, eposta, musteri } = iletisim;
  const yeniMesaj = iletisim.mesajlar.filter((m) => m.sender_type === "customer" && !m.read_at).length;
  const ikincil = dugmeSinifi({ tur: "ikincil", boyut: "sik" });
  const alacaklar = alacaklariKur(v).filter((a) => a.partyId === ozet.id && a.kalan > 0);
  const acik = birimToplamlari(alacaklar, (a) => a.paraBirimi, (a) => a.kalan);
  const gecikmis = birimToplamlari(alacaklar.filter((a) => a.durum === "vadesi_gecen"), (a) => a.paraBirimi, (a) => a.kalan);
  const iletisimVar = telefon || eposta || iletisim.crmVar;
  const arsivlenemez = !ozet.arsivlendi_at && (ozet.acikBakiye > 0 || ozet.dovizBakiye.length > 0);
  return (
    <>
      <div className="fn-mc-izgara">
        <section className="fn-bolum fn-mc-kart" aria-labelledby="fn-mc-il">
          <h3 id="fn-mc-il">İletişim</h3>
          <dl className="fn-bilgi fn-mc-dl">
            <dt>Telefon</dt><dd>{formatPhone(telefon) || "—"}</dd>
            <dt>E-posta</dt><dd className="fn-mc-eposta">{eposta || "—"}</dd>
            {iletisim.crmVar ? <><dt>Satış temsilcisi</dt><dd>{iletisim.sonSatis ?? "—"}</dd></> : null}
          </dl>
          {/* İşlemler CRM müşteri sayfasıyla aynı: tel:, wa.me, mailto, takip ekranı mesajları. */}
          {iletisimVar ? (
            <div className="fn-mc-eylemler" role="group" aria-label="İletişim işlemleri">
              {telefon ? <a className={ikincil} href={`tel:${telefon}`}>Ara</a> : null}
              {telefon ? <a className={ikincil} href={waMeAdresi(telefon, `Merhaba ${musteri},`)} target="_blank" rel="noreferrer">WhatsApp</a> : null}
              {eposta ? <a className={ikincil} href={`mailto:${eposta}`}>E-posta</a> : null}
              {iletisim.crmVar ? <DugmeBaglanti tur="ikincil" boyut="sik" href={sekmeAdresi("bilgiler", { islem: "mesajlar" })}>Mesajlar{yeniMesaj ? <span className="fn-mc-rozet" aria-label={`${yeniMesaj} yeni`}>{yeniMesaj}</span> : null}</DugmeBaglanti> : null}
            </div>
          ) : null}
        </section>
        <section className="fn-bolum fn-mc-kart" aria-labelledby="fn-mc-fb">
          <h3 id="fn-mc-fb">Fatura bilgileri</h3>
          <dl className="fn-bilgi fn-mc-dl">
            <dt>Vergi no</dt><dd>{ozet.tax_number || "—"}</dd>
            <dt>Vergi dairesi</dt><dd>{ozet.tax_office || "—"}</dd>
            <dt>Adres</dt><dd>{ozet.address || "—"}</dd>
          </dl>
        </section>
      </div>
      <section className="fn-mc-finans" aria-label="Finans özeti" data-birimler={acik.map((x) => x.birim).join(" ")}>
        <div className="fn-mc-finans-kalem">
          <span>Açık bakiye</span>
          <span className="fn-mc-tutarlar">{acik.length ? acik.map((x) => <strong key={x.birim} data-birim={x.birim}>{tl(x.tutar, x.birim)}</strong>) : <strong>{tl(0)}</strong>}</span>
        </div>
        <div className="fn-mc-finans-kalem" data-ton={gecikmis.length ? "danger" : undefined}>
          <span>Gecikmiş</span>
          <span className="fn-mc-tutarlar">{gecikmis.length ? gecikmis.map((x) => <strong key={x.birim} data-birim={x.birim}>{tl(x.tutar, x.birim)}</strong>) : <strong>—</strong>}</span>
        </div>
        {/* Tahsilat ortak formla (Tahsilatlar çekmecesi, müşteri seçili açılır): her giriş aynı form ve aynı kayıt işlemi. */}
        {cariYonetir && !ozet.arsivlendi_at && ozet.acikBakiye > 0 ? (
          <DugmeBaglanti className="fn-mc-finans-eylem" href={tahsilatAdresi({ musteri: ozet.id }) + `&yeni=tahsilat&secilen=${ozet.id}`} tur="birincil">Tahsilat kaydet</DugmeBaglanti>
        ) : null}
      </section>
      {cariYonetir ? (
        <div className="fn-mc-arsiv">
          {ozet.arsivlendi_at ? (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="geri" /><GonderDugmesi className={ikincil}>Arşivden çıkar</GonderDugmesi></form>
          ) : arsivlenemez ? (
            <Dugme tur="ikincil" boyut="sik" disabled aria-describedby="fn-mc-arsiv-not">Arşivle</Dugme>
          ) : (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="arsivle" /><GonderDugmesi className={ikincil}>Arşivle</GonderDugmesi></form>
          )}
          <p className="fn-not" id="fn-mc-arsiv-not">{ozet.arsivlendi_at ? "Arşivden çıkan müşteri Aktif listesine döner." : arsivlenemez ? "Açık bakiyesi olan müşteri arşivlenemez." : ozet.gecmisiVar ? "Geçmişi olan müşteri silinmez; arşivlenince listeden kalkar, kayıtları korunur." : "Arşivlenen müşteri Arşiv sekmesinden geri alınabilir."}</p>
        </div>
      ) : null}
    </>
  );
}

function DuzenleBolumu({ cari, iletisim }: { cari: Cari; iletisim: MusteriIletisimi }) {
  if (!iletisim.talepDuzenler && !iletisim.cariDuzenler) return <p className="fn-bos">Bu müşterinin bilgilerini düzenleme yetkiniz yok.</p>;
  return (
    <section className="fn-bolum fn-mc-form" aria-label="Müşteri bilgilerini düzenle">
      <p className="fn-not">İletişim bilgileri CRM ile Finans arasında ortak; tek yerden değişir.</p>
      <MusteriBilgiFormu talepDuzenler={iletisim.talepDuzenler} cariDuzenler={iletisim.cariDuzenler} enSonTalep={iletisim.enSonTalep} cari={cari} hamAd={iletisim.hamAd} telefon={iletisim.telefon} eposta={iletisim.eposta} kunye={iletisim.kunye} />
    </section>
  );
}

function MesajlarBolumu({ iletisim }: { iletisim: MusteriIletisimi }) {
  const { mesajlar, musteri } = iletisim;
  return (
    <section className="fn-bolum" aria-label="Müşteri mesajları">
      <p className="fn-not">Müşterinin takip ekranından yazdıkları; yanıt için ilgili iş ya da sözleşmeyi açın.</p>
      {mesajlar.length === 0 ? <p className="fn-bos">Müşteri takip ekranından mesaj yazmamış.</p> : (
        <ul className="fn-mc-mesajlar">
          {mesajlar.map((m) => {
            const href = m.workflow_id ? `/panel/operations/${m.workflow_id}?pencere=mesajlar` : m.contract_id ? `/panel/crm/contracts/${m.contract_id}` : null;
            const icerik = (
              <>
                <b>{m.sender_type === "customer" ? musteri : formatPersonName(m.sender_name)}{m.sender_type === "customer" && !m.read_at ? <DurumEtiketi ton="info">yeni</DurumEtiketi> : null}</b>
                <span>{m.body || "Bu mesaj silindi"}</span>
                <small>{formatHistoryDate(m.created_at)}</small>
              </>
            );
            return <li key={m.id}>{href ? <Link href={href}>{icerik}</Link> : <div>{icerik}</div>}</li>;
          })}
        </ul>
      )}
    </section>
  );
}

function EkstreBolumu({ v, ozet, q, temel, duzeltir }: { v: FinansVerisi; ozet: Ozet; q: CekmeceSorgusu; temel: Record<string, string | undefined>; duzeltir: boolean }) {
  const GUN = /^\d{4}-\d{2}-\d{2}$/;
  const bit = q.bit && GUN.test(q.bit) ? q.bit : v.bugun;
  const bas = q.bas && GUN.test(q.bas) && q.bas <= bit ? q.bas : `${bit.slice(0, 4)}-01-01`;
  // TRY dışı sözleşme/hareket ekstreye karışmaz (dönüşüm kuralı yok).
  const sozlesmeler = v.sozlesmeler.filter((s) => s.party_id === ozet.id && (s.currency || "TRY") === "TRY")
    .map((s) => ({ ...s, tarih: s.signed_at ? todayInIstanbul(new Date(s.signed_at)) : todayInIstanbul(new Date(s.created_at)) }));
  const kayitlar = v.kayitlar.filter((k) => k.party_id === ozet.id && (k.currency || "TRY") === "TRY");
  const e = ekstreKur(cariHareketleri({ sozlesmeler, kayitlar }), bas, bit);
  /* TRY DIŞI AÇIK ALACAK EKSTREDE SÖYLENİR (09.12.2026). Ekstre kur
     çevrimi olmadığı için yalnızca TRY; eskiden yalnızca USD alacağı olan
     müşteride "Kapanış ₺0,00 kapalı" yazıyor, açık 1.500 USD hiçbir yerde
     görünmüyordu. Döviz kalanı Tahsilatlar listesinin toplamıyla aynı
     işlevden (birimToplamlari). */
  const dovizAcik = birimToplamlari(alacaklariKur(v).filter((a) => a.partyId === ozet.id && a.paraBirimi !== "TRY" && a.kalan > 0), (a) => a.paraBirimi, (a) => a.kalan);
  /* Ekstre özet tablo: düzeltme kaynak kayıtta (18.12.2026). Müşteri iadesinin
     kendi listesi yok; düzeltme yetkisi olana iade satırı Düzenle çekmecesini açar. */
  const kaynakAdresi = (h: (typeof e.satirlar)[number]) =>
    h.kaynak.contractId ? tahsilatAdresi({ sekme: "acik", alacak: h.kaynak.contractId })
      : duzeltir && h.kaynak.tur === "iade" ? duzeltmeAdresi(MUSTERILER, {}, "iade", h.kaynak.id)("duzelt") : null;
  return (
    <section className="fn-bolum" aria-label="Cari ekstre">
      {/* Başlangıç, bitiş ve Uygula masaüstünde tek satır (fn-mc-aralik); telefonda alt alta. */}
      <form className="fn-suzgec fn-mc-aralik" action={MUSTERILER} method="get" aria-label="Ekstre tarih aralığı">
        {Object.entries(temel).map(([k, val]) => (val && k !== "sekme" && k !== "islem" ? <input key={k} type="hidden" name={k} value={val} /> : null))}
        <input type="hidden" name="sekme" value="ekstre" />
        <TarihAlani etiket="Başlangıç" name="bas" defaultValue={bas} max={bit} />
        <TarihAlani etiket="Bitiş" name="bit" defaultValue={bit} />
        <Dugme type="submit" tur="ikincil">Uygula</Dugme>
      </form>
      {/* Dört özet kutusu aynı ölçüde; kapanış tutarı tek satır, yönü ayrı etiket.
          Eskiden "₺9.300,00 borçlu" kutuya sığmayıp iki satıra iniyor, o kutu ötekilerden uzun kalıyordu. */}
      <div className="fn-ekstre-ozet fn-mc-ozet">
        <div><span>Açılış</span><strong>{tl(e.acilis)}</strong></div>
        <div><span>Dönem borç</span><strong>{tl(e.donemBorc)}</strong></div>
        <div><span>Dönem alacak</span><strong>{tl(e.donemAlacak)}</strong></div>
        <div>
          <span className="fn-mc-ozet-bas">Kapanış<DurumEtiketi ton={e.kapanis > 0 ? "warning" : e.kapanis < 0 ? "info" : "neutral"}>{YON_ADI[bakiyeYonu(e.kapanis)]}</DurumEtiketi></span>
          <strong>{tl(Math.abs(e.kapanis))}</strong>
        </div>
      </div>
      {dovizAcik.length ? (
        <p className="fn-not" data-doviz="">
          Ekstre yalnızca TRY hareketlerini gösterir (kur çevrimi yok). Bu müşterinin ayrıca{" "}
          <b>{dovizAcik.map((x) => tl(x.tutar, x.birim)).join(" + ")}</b> açık alacağı var:{" "}
          <Link href={tahsilatAdresi({ sekme: "acik", musteri: ozet.id })}>Tahsilatlar’da gör</Link>.
        </p>
      ) : null}
      {/* Sabit sütun düzeni: tarih ve üç tutar sütunu dar ve sağa hizalı,
          kalan genişlik açıklamanın. Eskiden sütunlar içeriğe göre
          paylaşılıyor, uzun açıklama 520 px çekmecede üç satıra bölünüyordu. */}
      <table className="fn-mini fn-mc-ekstre">
        <colgroup><col className="fn-mc-k-tarih" /><col /><col className="fn-mc-k-tutar" /><col className="fn-mc-k-tutar" /><col className="fn-mc-k-tutar" /></colgroup>
        <thead><tr><th className="fn-mini-tarih">Tarih</th><th>Açıklama</th><th className="fn-sag">Borç</th><th className="fn-sag">Alacak</th><th className="fn-sag">Bakiye</th></tr></thead>
        <tbody>
          <tr><td className="fn-mini-tarih">{gunYaz(bas)}</td><td>Açılış bakiyesi<span className="fn-mini-ek">{gunYaz(bas)}</span></td><td /><td /><td className="fn-sag">{tl(e.acilis)}</td></tr>
          {e.satirlar.map((h) => {
            const adres = kaynakAdresi(h);
            return (
              <tr key={h.id}>
                {/* Telefonda tarih sütunu gizlenir, tarih açıklamanın altına iner. */}
                <td className="fn-mini-tarih">{gunYaz(h.tarih)}</td>
                <td>{adres ? <Link className="fn-kaynak" href={adres}>{h.aciklama}</Link> : h.aciklama}<span className="fn-mini-ek">{gunYaz(h.tarih)}</span></td>
                <td className="fn-sag">{h.borc ? tl(h.borc) : ""}</td>
                <td className="fn-sag">{h.alacak ? tl(h.alacak) : ""}</td>
                <td className="fn-sag">{tl(h.bakiye)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr><td className="fn-mini-tarih">{gunYaz(bit)}</td><td><b>Kapanış bakiyesi</b><span className="fn-mini-ek">{gunYaz(bit)}</span></td><td className="fn-sag">{tl(e.donemBorc)}</td><td className="fn-sag">{tl(e.donemAlacak)}</td><td className="fn-sag"><b>{tl(e.kapanis)}</b></td></tr>
        </tfoot>
      </table>
      <p className="fn-not">İmzalı sözleşmesi olan müşteride borç sözleşme tutarı + ek hizmetlerdir; faturalar bakiyeyi ikinci kez artırmaz. Eksi bakiye müşterinin alacaklı olduğunu gösterir.</p>
    </section>
  );
}

const YON_ADI: Record<string, string> = { "borçlu": "Borçlu", "alacaklı": "Alacaklı", "kapalı": "Kapalı" };
const SOZLESME_DURUMU: Record<string, string> = { draft: "Taslak", sent: "Gönderildi", signed: "İmzalı", completed: "Tamamlandı", cancelled: "İptal", rejected: "Reddedildi" };

/* İş numarası iş başlığında ("Makale dil düzenleme · İŞ-1004"); kod sütununa alınır, addan çıkarılır. */
const isKodu = (k?: { title: string; detail: string | null } | undefined) => k?.title.match(/İŞ-\d+/)?.[0] ?? k?.detail?.match(/İŞ-\d+/)?.[0] ?? null;
const kodsuzAd = (ad: string) => ad.replace(/\s*·\s*İŞ-\d+\s*$/, "");

async function BagliKayitlar({ v, ozet, ctx, iletisim }: { v: FinansVerisi; ozet: Ozet; ctx: Ctx; iletisim: MusteriIletisimi }) {
  /* Yetki: teklif ve sözleşme bağlantısı CRM modülüyle, iş bağlantısı
     Operasyon modülüyle; CRM geçmişindeki her kaydın canOpen'ı RLS ile
     aynı kural (customer-history-query). Sözleşme listesi carinin kendi
     sözleşmeleri (finans verisi), teklif ve iş başlıkları CRM geçmişinden. */
  const crmVar = iletisim.crmVar;
  const opVar = ctx.modules.some((m) => m.code === "operations");
  const teklifler = iletisim.kayitlar.filter((k) => k.kind === "proposal");
  const gecmisIsler = new Map(iletisim.kayitlar.filter((k) => k.kind === "job").map((k) => [k.key.slice(4), k]));
  const sozlesmeler = v.sozlesmeler.filter((s) => s.party_id === ozet.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const isler = [
    ...sozlesmeler.filter((s) => s.workflow_id).map((s) => ({ id: s.workflow_id!, baslik: gecmisIsler.get(s.workflow_id!)?.title ?? s.title, durum: gecmisIsler.get(s.workflow_id!)?.statusLabel ?? null, ton: gecmisIsler.get(s.workflow_id!)?.tone, sozlesme: s.contract_no, kod: isKodu(gecmisIsler.get(s.workflow_id!)), acilir: gecmisIsler.get(s.workflow_id!)?.canOpen ?? true })),
  ];
  for (const [id, k] of gecmisIsler) if (!isler.some((i) => i.id === id)) isler.push({ id, baslik: k.title, durum: k.statusLabel, ton: k.tone, sozlesme: "", kod: isKodu(k), acilir: k.canOpen });
  const faturalar = await oku("müşteri faturaları", async () => {
    const { data, error } = await ctx.supabase.from("finans_faturalari").select("id,fatura_no,belge_tarihi,toplam,para_birimi,contract_id")
      .eq("organization_id", ctx.membership.organization_id).eq("party_id", ozet.id).eq("yon", "satis").order("belge_tarihi", { ascending: false }).limit(50);
    if (error) throw error;
    return data ?? [];
  });
  const sozlesmeTonu = (d: string) => (d === "signed" || d === "completed" ? "success" : d === "cancelled" || d === "rejected" ? "danger" : "neutral");
  const teklifSatirlari: KayitSatiri[] = teklifler.map((t) => ({ anahtar: t.key, kod: t.detail?.split(" · ").at(-1) || "Teklif", ad: t.title, durum: t.statusLabel, ton: t.tone, tutar: t.tutarKurus ? tl(t.tutarKurus, t.tutarBirimi ?? "TRY") : null, href: t.canOpen ? t.href : null }));
  const sozlesmeSatirlari: KayitSatiri[] = sozlesmeler.map((s) => ({
    anahtar: s.id, kod: s.contract_no, ad: s.title, durum: SOZLESME_DURUMU[s.status] ?? s.status, ton: sozlesmeTonu(s.status), tutar: tl(s.amount, s.currency),
    href: crmVar ? `/panel/crm/contracts/${s.id}` : null,
    // Alacak ayrı hedef (Tahsilatlar'daki açık kalemi): açık adıyla ikincil eylem.
    ikincil: ["signed", "completed"].includes(s.status) ? { etiket: "Alacağı gör", href: tahsilatAdresi({ sekme: "acik", alacak: s.id }) } : null,
  }));
  const isSatirlari: KayitSatiri[] = isler.map((i) => ({ anahtar: i.id, kod: i.kod ?? "İş", ad: kodsuzAd(i.baslik), alt: i.sozlesme || null, durum: i.durum, ton: i.ton, tutar: null, href: opVar && i.acilir ? `/panel/operations/${i.id}` : null }));
  return (
    <div className="fn-mc-kayitlar">
      {crmVar ? <KayitBolumu kimlik="fn-bk-t" baslik="Teklifler" bos="Teklif yok." satirlar={teklifSatirlari} /> : null}
      <KayitBolumu kimlik="fn-bk-s" baslik="Sözleşmeler" bos="Sözleşme yok." satirlar={sozlesmeSatirlari} />
      {opVar || isler.length ? <KayitBolumu kimlik="fn-bk-i" baslik="İşler" bos="İş yok." satirlar={isSatirlari} /> : null}
      {faturalar.hata ? (
        <section className="fn-bolum" aria-labelledby="fn-bk-f"><h3 id="fn-bk-f">Satış faturaları</h3><FnKartHatasi ad="Faturalar" /></section>
      ) : (
        <KayitBolumu kimlik="fn-bk-f" baslik="Satış faturaları" bos="Fatura yok." satirlar={faturalar.veri.map((f) => ({
          anahtar: f.id, kod: f.fatura_no, ad: `Satış faturası · ${gunYaz(f.belge_tarihi)}`, alt: v.sozlesmeler.find((s) => s.id === f.contract_id)?.contract_no ?? null,
          durum: null, tutar: tl(Number(f.toplam), f.para_birimi), href: `/panel/finance/faturalar?fatura=${f.id}`,
        }))} />
      )}
    </div>
  );
}

/*
  ORTAK KAYIT SATIRI (09.12.2026): her bölümde kod → kayıt adı → durum →
  tutar → açma eylemi; sütun ölçüleri .fn-mc-kayitlar'daki tek ızgara
  şablonundan, bölümler arasında hizalı. Satırın tamamı kaydın mevcut
  detayını açar (ad bağlantısı satırı kaplar); ikincil eylem (sözleşmede
  Alacağı gör) bağlantının üstünde ayrı hedeftir. Eskiden dört bölüm dört
  ayrı tabloydu: sütunlar içeriğe göre kayıyor, iş satırında kod yerine
  "İşi aç", faturada durum yerine tarih duruyordu.
*/
export type KayitSatiri = { anahtar: string; kod: string; ad: string; alt?: string | null; durum: string | null; ton?: string; tutar: string | null; href: string | null; ikincil?: { etiket: string; href: string } | null };

export function KayitBolumu({ kimlik, baslik, bos, satirlar }: { kimlik: string; baslik: string; bos: string; satirlar: KayitSatiri[] }) {
  return (
    <section className="fn-bolum" aria-labelledby={kimlik}>
      <h3 id={kimlik}>{baslik} <span className="fn-mc-sayi">{satirlar.length}</span></h3>
      {satirlar.length === 0 ? <p className="fn-bos">{bos}</p> : (
        <ul className="fn-mc-satirlar">
          {satirlar.map((r) => (
            <li key={r.anahtar} className="fn-mc-satir" data-acilir={r.href ? "" : undefined}>
              <span className="fn-mc-s-kod">{r.kod}</span>
              <span className="fn-mc-s-ad">
                {r.href ? <Link className="fn-mc-s-baglanti" href={r.href}>{r.ad}</Link> : <span>{r.ad}</span>}
                {r.alt ? <small>{r.alt}</small> : null}
              </span>
              <span className="fn-mc-s-durum">{r.durum ? <DurumEtiketi ton={r.ton}>{r.durum}</DurumEtiketi> : null}</span>
              <span className="fn-mc-s-tutar">{r.tutar ?? ""}</span>
              <span className="fn-mc-s-eylem">
                {r.ikincil ? <Link className="fn-kaynak fn-mc-s-ikincil" href={r.ikincil.href}>{r.ikincil.etiket}</Link> : null}
                {r.href ? <span className="fn-mc-s-ac" aria-hidden="true">Aç ›</span> : <span className="fn-mc-s-kapali" title="Bu kaydı açma yetkiniz yok">—</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
