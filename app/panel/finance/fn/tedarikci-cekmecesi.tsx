import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { Dugme, DurumEtiketi, SekmeBaglantilari, TarihAlani } from "../../components/ui";
import { formatPhone } from "@/lib/format-phone";
import { tedarikciDetayi, tedarikciVerisi, type TedarikciDetayi, type TedarikciVerisi } from "@/lib/finans/tedarikci-verisi";
import { finansBaglami } from "@/lib/finans/veri";
import { faturaMaliyeti, tedarikciEkstreleri, tedarikciHareketleri, type TedarikciEkstresi, type TedarikciHareketi } from "@/lib/finans/tedarikci-cari";
import { MALIYET_DURUM_ADI } from "@/lib/finans/maliyet-verisi";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { bakiyeYonu } from "@/lib/finans/ekstre";
import { FnKartHatasi, adresKur, gunYaz, oku, tl } from "./ortak";
import { CekmeceAdresi } from "./istemci";
import { maliyetTonu } from "./maliyet-cekmecesi";
import { KayitBolumu, type KayitSatiri } from "./musteri-cekmecesi";
import { durumEtiketTonu } from "./liste/finans-tablosu";
import { FATURALAR, MALIYETLER, ODEMELER } from "./adresler";
import "./fn-musteri.css";
import "./fn-tedarikci.css";

/*
  TEDARİKÇİ ÇEKMECESİ — GENİŞ (18.12.2026). Müşteri çekmecesiyle
  (musteri-cekmecesi.tsx) aynı düzen ve parçalar: üç sekme — Tedarikçi
  bilgileri · Cari ekstre · Bağlı kayıtlar. Finans → Tedarikçiler'de
  satıra tıklayınca, Giderler ve Ödemeler'de tedarikçi adına tıklayınca
  AYNI bileşen açılır (adres: ?tedarikci=<id>&tsekme=…&bas=…&bit=…).

  Tutarlar Giderler'in maliyet satırlarından (lib/finans/tedarikci-verisi.ts,
  lib/finans/tedarikci-cari.ts): borç maliyetten, ödeme tedarikçi
  ödemesinden; bağlı alış faturası borcun BELGESİ, ikinci kez sayılmaz.
  Kayıt düzeltme ve silme burada yok: her hareket kaynak kaydını açar,
  Düzenle/Sil oradaki kural (finance.kayit.duzelt, kurum sahibi ve
  yönetici — 20261218113733) ile çalışır.
*/
export const TEDARIKCI_OLAYI = "fn-tedarikci-ac";
export type TedarikciSorgusu = { tedarikci?: string; tsekme?: string; bas?: string; bit?: string };

export function TedarikciCekmecesi({ v, q, taban, mevcut }: { v: TedarikciVerisi; q: TedarikciSorgusu; taban: string; mevcut: Record<string, string | undefined> }) {
  const d = q.tedarikci ? tedarikciDetayi(v, q.tedarikci) : null;
  const sekme = q.tsekme === "ekstre" || q.tsekme === "kayitlar" ? q.tsekme : "bilgiler";
  const temel = { ...mevcut, tedarikci: q.tedarikci };
  const sekmeAdresi = (s: string, ek: Record<string, string | null> = {}) => adresKur(taban, temel, { tsekme: s === "bilgiler" ? null : s, ...ek });
  const t = d?.tedarikci;
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={TEDARIKCI_OLAYI} baslangicAcik basaridaAcikKal islemiKoru
      kicker="TEDARİKÇİ" title={t?.name ?? "Tedarikçi"}
      baslikOnu={t ? <span className="fn-mc-avatar" aria-hidden="true">{basHarf(t.name)}</span> : undefined}
      baslikEki={t ? (
        <>
          <DurumEtiketi>{t.party_type === "both" ? "Tedarikçi · Müşteri" : "Tedarikçi"}</DurumEtiketi>
          {!t.is_active || t.arsivlendi_at ? <DurumEtiketi ton="warning">Pasif</DurumEtiketi> : <DurumEtiketi ton="success">Aktif</DurumEtiketi>}
        </>
      ) : undefined}>
      <CekmeceAdresi olay={TEDARIKCI_OLAYI} degiskenler={["tedarikci", "tsekme", "bas", "bit"]} />
      {!d ? <p className="fn-bos">Tedarikçi bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece fn-mc">
          <SekmeBaglantilari etiket="Tedarikçi bölümleri" kaydirmasiz className="fn-mc-sekmeler" sekmeler={[
            { kimlik: "bilgiler", etiket: "Tedarikçi bilgileri", href: sekmeAdresi("bilgiler"), secili: sekme === "bilgiler" },
            { kimlik: "ekstre", etiket: "Cari ekstre", href: sekmeAdresi("ekstre"), secili: sekme === "ekstre" },
            { kimlik: "kayitlar", etiket: "Bağlı kayıtlar", href: sekmeAdresi("kayitlar"), secili: sekme === "kayitlar" },
          ]} />
          {sekme === "ekstre" ? <EkstreBolumu d={d} q={q} bugun={v.bugun} taban={taban} temel={temel} sekmeAdresi={sekmeAdresi} />
            : sekme === "kayitlar" ? <BagliKayitlar d={d} />
              : <Bilgiler d={d} sekmeAdresi={sekmeAdresi} />}
        </div>
      )}
    </PanelDrawer>
  );
}

/*
  Giderler ve Ödemeler'de aynı çekmece: veri burada okunur (tedarikçi
  ekstresinin okuması Giderler'inkinin üstüne yalnızca alış faturalarını
  ekliyor). Yetki Tedarikçiler ekranıyla aynı anahtar: sayfa zaten
  finance.maliyet.yonet ile açılıyor, ama çekmece kendi okumasını
  kendisi korur.
*/
export async function TedarikciCekmecesiYukle({ q, taban, mevcut }: { q: TedarikciSorgusu; taban: string; mevcut: Record<string, string | undefined> }) {
  const ctx = await finansBaglami();
  if (!ctx.isPlatformOwner && !ctx.izin("finance.maliyet.yonet")) return null;
  const v = await oku("tedarikçi verisi", () => tedarikciVerisi(ctx));
  if (v.hata) {
    return (
      <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={TEDARIKCI_OLAYI} baslangicAcik kicker="TEDARİKÇİ" title="Tedarikçi">
        <CekmeceAdresi olay={TEDARIKCI_OLAYI} degiskenler={["tedarikci", "tsekme", "bas", "bit"]} />
        <FnKartHatasi ad="Tedarikçi" />
      </PanelDrawer>
    );
  }
  return <TedarikciCekmecesi v={v.veri} q={q} taban={taban} mevcut={mevcut} />;
}

const basHarf = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");

/* Maliyetin ve ödemesinin kaynak adresi: Giderler satırının detay çekmecesi (ödemeler ve Düzenle/Sil orada). */
export const maliyetAdresi = (kaynak: string) => `${MALIYETLER}?maliyet=${encodeURIComponent(kaynak)}`;
const odemeAdresi = (kaynak: string) => `${ODEMELER}?sekme=odendi&maliyet=${encodeURIComponent(kaynak)}`;
const faturaAdresi = (id: string) => `${FATURALAR}?yon=alis&fatura=${encodeURIComponent(id)}`;

function Bilgiler({ d, sekmeAdresi }: { d: TedarikciDetayi; sekmeAdresi: (s: string, ek?: Record<string, string | null>) => string }) {
  const t = d.tedarikci;
  const { acik, gecikmis, sonOdeme } = t.ozet;
  return (
    <>
      <div className="fn-mc-izgara">
        <section className="fn-bolum fn-mc-kart" aria-labelledby="fn-td-il">
          <h3 id="fn-td-il">İletişim</h3>
          <dl className="fn-bilgi fn-mc-dl">
            <dt>Telefon</dt><dd>{formatPhone(t.phone) || "—"}</dd>
            <dt>E-posta</dt><dd className="fn-mc-eposta">{t.email || "—"}</dd>
          </dl>
        </section>
        <section className="fn-bolum fn-mc-kart" aria-labelledby="fn-td-fb">
          <h3 id="fn-td-fb">Fatura bilgileri</h3>
          <dl className="fn-bilgi fn-mc-dl">
            <dt>Vergi no</dt><dd>{t.tax_number || "—"}</dd>
            <dt>Vergi dairesi</dt><dd>{t.tax_office || "—"}</dd>
            <dt>Adres</dt><dd>{t.address || "—"}</dd>
          </dl>
        </section>
      </div>
      <section className="fn-mc-finans fn-td-finans" aria-label="Borç özeti">
        <div className="fn-mc-finans-kalem">
          <span>Açık borç</span>
          <span className="fn-mc-tutarlar">{acik.length ? acik.map((x) => <strong key={x.birim} data-birim={x.birim}>{tl(x.tutar, x.birim)}</strong>) : <strong>{tl(0)}</strong>}</span>
        </div>
        <div className="fn-mc-finans-kalem" data-ton={gecikmis.length ? "danger" : undefined}>
          <span>Gecikmiş borç</span>
          <span className="fn-mc-tutarlar">{gecikmis.length ? gecikmis.map((x) => <strong key={x.birim} data-birim={x.birim}>{tl(x.tutar, x.birim)}</strong>) : <strong>—</strong>}</span>
        </div>
        <div className="fn-mc-finans-kalem">
          <span>Son ödeme tarihi</span>
          <span className="fn-mc-tutarlar"><strong>{sonOdeme ? gunYaz(sonOdeme) : "—"}</strong></span>
        </div>
      </section>
      <p className="fn-not">
        Borç, bu tedarikçiye bağlı {d.satirlar.length} maliyet kaydından gelir; ödemeler o kayıtlara yazılır.{" "}
        <Link className="fn-kaynak" href={sekmeAdresi("ekstre")}>Cari ekstreyi aç</Link>
      </p>
    </>
  );
}

const GUN = /^\d{4}-\d{2}-\d{2}$/;

function EkstreBolumu({ d, q, bugun, taban, temel, sekmeAdresi }: { d: TedarikciDetayi; q: TedarikciSorgusu; bugun: string; taban: string; temel: Record<string, string | undefined>; sekmeAdresi: (s: string, ek?: Record<string, string | null>) => string }) {
  const bit = q.bit && GUN.test(q.bit) ? q.bit : bugun;
  const bas = q.bas && GUN.test(q.bas) && q.bas <= bit ? q.bas : `${bit.slice(0, 4)}-01-01`;
  const ekstreler = tedarikciEkstreleri(tedarikciHareketleri(d.maliyetler, [...d.bagliFaturalar, ...d.tekBasinaFaturalar]), bas, bit);
  return (
    <section className="fn-bolum" aria-label="Cari ekstre">
      <form className="fn-suzgec fn-mc-aralik" action={taban} method="get" aria-label="Ekstre tarih aralığı">
        {Object.entries(temel).map(([k, val]) => (val && !["tsekme", "bas", "bit"].includes(k) ? <input key={k} type="hidden" name={k} value={val} /> : null))}
        <input type="hidden" name="tsekme" value="ekstre" />
        <TarihAlani etiket="Başlangıç" name="bas" defaultValue={bas} max={bit} />
        <TarihAlani etiket="Bitiş" name="bit" defaultValue={bit} />
        <Dugme type="submit" tur="ikincil">Uygula</Dugme>
      </form>
      {ekstreler.length === 0 ? <p className="fn-bos">Bu tedarikçiye bağlı maliyet ya da ödeme yok.</p> : null}
      {ekstreler.map((e) => <BirimEkstresi key={e.birim} e={e} cokBirim={ekstreler.length > 1} />)}
      {d.tekBasinaFaturalar.length ? (
        <p className="fn-not" data-tek-basina="">
          <b>{d.tekBasinaFaturalar.length} alış faturası</b> hiçbir maliyete bağlı değil; kendi tutarıyla borç yazıldı. Ödeme bir maliyete yazıldığı için bu faturalar ödenmemiş görünür. Bunlar gider açılmadan önce kaydedilmiş ya da giderleri silinmiş; ödeme yazmak için faturayı açıp “Gidere bağla” ile bir gidere bağlayın ya da faturadan yeni gider oluşturun.{" "}
          <Link className="fn-kaynak" href={sekmeAdresi("kayitlar")}>Bağlı kayıtlar’da gör</Link>
        </p>
      ) : null}
      <p className="fn-not">Borç tedarikçiye bağlı maliyetlerden ve hiçbir maliyete bağlı olmayan alış faturalarından, ödeme maliyetlere yazılan ödemelerden gelir. Maliyete bağlı alış faturası aynı borcun belgesidir, ikinci kez sayılmaz. Para birimleri ayrı ekstrededir; kur çevrimi yapılmaz.</p>
    </section>
  );
}

const YON_ADI: Record<string, string> = { "borçlu": "Borçlu", "alacaklı": "Fazla ödeme", "kapalı": "Kapalı" };

function BirimEkstresi({ e, cokBirim }: { e: TedarikciEkstresi; cokBirim: boolean }) {
  const b = e.birim;
  const kimlik = `fn-td-ekstre-${b}`;
  return (
    <section className="fn-td-ekstre" aria-labelledby={cokBirim ? kimlik : undefined} aria-label={cokBirim ? undefined : `Cari ekstre (${b})`} data-birim={b}>
      {cokBirim ? <h3 id={kimlik} className="fn-td-birim">{b} hareketleri</h3> : null}
      <div className="fn-ekstre-ozet fn-mc-ozet">
        <div><span>Açılış</span><strong>{tl(e.acilis, b)}</strong></div>
        <div><span>Dönem borç</span><strong>{tl(e.donemBorc, b)}</strong></div>
        <div><span>Dönem ödeme</span><strong>{tl(e.donemAlacak, b)}</strong></div>
        <div>
          <span className="fn-mc-ozet-bas">Kapanış<DurumEtiketi ton={e.kapanis > 0 ? "warning" : e.kapanis < 0 ? "info" : "neutral"}>{YON_ADI[bakiyeYonu(e.kapanis)]}</DurumEtiketi></span>
          <strong>{tl(Math.abs(e.kapanis), b)}</strong>
        </div>
      </div>
      <table className="fn-mini fn-mc-ekstre">
        <colgroup><col className="fn-mc-k-tarih" /><col /><col className="fn-mc-k-tutar" /><col className="fn-mc-k-tutar" /><col className="fn-mc-k-tutar" /></colgroup>
        <thead><tr><th className="fn-mini-tarih">Tarih</th><th>Açıklama</th><th className="fn-sag">Borç</th><th className="fn-sag">Ödeme</th><th className="fn-sag">Bakiye</th></tr></thead>
        <tbody>
          <tr><td className="fn-mini-tarih">{gunYaz(e.bas)}</td><td>Açılış bakiyesi<span className="fn-mini-ek">{gunYaz(e.bas)}</span></td><td /><td /><td className="fn-sag">{tl(e.acilis, b)}</td></tr>
          {e.satirlar.map((h) => (
            <tr key={h.id} data-tur={h.tur}>
              <td className="fn-mini-tarih">{gunYaz(h.tarih)}</td>
              <td><HareketAciklamasi h={h} /><span className="fn-mini-ek">{gunYaz(h.tarih)}</span></td>
              <td className="fn-sag">{h.borc ? tl(h.borc, b) : ""}</td>
              <td className="fn-sag">{h.alacak ? tl(h.alacak, b) : ""}</td>
              <td className="fn-sag">{tl(h.bakiye, b)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td className="fn-mini-tarih">{gunYaz(e.bit)}</td><td><b>Kapanış bakiyesi</b><span className="fn-mini-ek">{gunYaz(e.bit)}</span></td><td className="fn-sag">{tl(e.donemBorc, b)}</td><td className="fn-sag">{tl(e.donemAlacak, b)}</td><td className="fn-sag"><b>{tl(e.kapanis, b)}</b></td></tr>
        </tfoot>
      </table>
    </section>
  );
}

/* Her hareket kaynağını açar: borç → gider, ödeme → ödeme (maliyet detayındaki ödeme geçmişi), belge → alış faturası. */
function HareketAciklamasi({ h }: { h: TedarikciHareketi }) {
  /* Tek başına faturanın maliyeti yok: satır faturanın kendisini açar. */
  const adres = h.tur === "odeme" ? odemeAdresi(h.maliyet) : h.tur === "fatura" ? faturaAdresi(h.faturalar[0].id) : maliyetAdresi(h.maliyet);
  /* Açıklaması zaten fatura numarasını taşıyan satırda (faturadan açılan gider) belge numarası ikinci kez yazılmaz; bağlantı açıklamada kalır. */
  const belgeler = h.tur === "fatura" ? [] : h.faturalar;
  return (
    <>
      <Link className="fn-kaynak" href={adres}>{h.aciklama}</Link>
      {h.tur === "odeme" && h.odemeYontemi ? <small className="fn-td-alt">{odemeYontemiAdi(h.odemeYontemi)}</small> : null}
      {belgeler.length && !(belgeler.length === 1 && h.aciklama.includes(belgeler[0].no) && belgeler[0].toplam === h.borc) ? (
        <small className="fn-td-alt">
          Alış faturası:{" "}
          {belgeler.map((f, i) => <span key={f.id}>{i ? ", " : null}<Link className="fn-kaynak" href={faturaAdresi(f.id)}>{f.no}</Link>{f.toplam !== h.borc ? ` (belge ${tl(f.toplam, f.paraBirimi)})` : null}</span>)}
        </small>
      ) : null}
    </>
  );
}

function BagliKayitlar({ d }: { d: TedarikciDetayi }) {
  const maliyetSatirlari: KayitSatiri[] = d.satirlar.map((s) => ({
    anahtar: s.kaynak, kod: s.sozlesme?.contract_no ?? (s.kapsam === "genel" ? "Genel gider" : "İş maliyeti"), ad: s.aciklama,
    alt: [s.kategori, s.vade ? gunYaz(s.vade) : null, s.kalan > 0 && s.odenen > 0 ? `Kalan ${tl(s.kalan, s.paraBirimi)}` : null].filter(Boolean).join(" · ") || null,
    durum: MALIYET_DURUM_ADI[s.durum], ton: durumEtiketTonu(maliyetTonu(s.durum)), tutar: tl(s.toplam, s.paraBirimi), href: maliyetAdresi(s.kaynak),
  }));
  const odemeler = d.satirlar.flatMap((s) => s.odemeler.map((o) => ({ o, s }))).sort((a, b) => b.o.odeme_tarihi.localeCompare(a.o.odeme_tarihi));
  const odemeSatirlari: KayitSatiri[] = odemeler.map(({ o, s }) => ({
    anahtar: o.id, kod: gunYaz(o.odeme_tarihi), ad: s.aciklama, alt: odemeYontemiAdi(o.odeme_yontemi), durum: null, tutar: tl(Number(o.tutar), s.paraBirimi), href: odemeAdresi(s.kaynak),
  }));
  const maliyetAdi = new Map(d.satirlar.map((s) => [s.kaynak, s.aciklama]));
  const faturaSatirlari: KayitSatiri[] = d.faturalar.map((f) => {
    const m = faturaMaliyeti(f);
    const bagli = m && maliyetAdi.has(m);
    const tekBasina = d.tekBasinaFaturalar.includes(f);
    return {
      anahtar: f.id, kod: f.fatura_no, ad: `Alış faturası · ${gunYaz(f.belge_tarihi)}`,
      alt: bagli ? `Maliyet: ${maliyetAdi.get(m!)}` : tekBasina ? `Maliyete bağlı değil · kendi tutarıyla borç${f.vade_tarihi ? ` · vade ${gunYaz(f.vade_tarihi)}` : ""}` : "Başka bir maliyete bağlı · borcu o maliyette",
      durum: bagli ? "Maliyete bağlı" : tekBasina ? "Tek başına borç" : "Başka maliyette", ton: bagli ? "success" : "warning", tutar: tl(Number(f.toplam), f.para_birimi), href: faturaAdresi(f.id),
      ikincil: bagli ? { etiket: "Maliyeti aç", href: maliyetAdresi(m!) } : null,
    };
  });
  return (
    <div className="fn-mc-kayitlar">
      <KayitBolumu kimlik="fn-td-m" baslik="Maliyetler" bos="Bu tedarikçiye bağlı maliyet yok." satirlar={maliyetSatirlari} />
      <KayitBolumu kimlik="fn-td-o" baslik="Ödemeler" bos="Bu tedarikçiye ödeme yapılmamış." satirlar={odemeSatirlari} />
      <KayitBolumu kimlik="fn-td-f" baslik="Alış faturaları" bos="Alış faturası yok." satirlar={faturaSatirlari} />
      {d.eslesmeler.length ? (
        <section className="fn-bolum" aria-labelledby="fn-td-e">
          <h3 id="fn-td-e">Adı eşleşen eski kayıtlar <span className="fn-mc-sayi">{d.eslesmeler.reduce((t, e) => t + e.kayitlar.length, 0)}</span></h3>
          <p className="fn-not">Bu kayıtlar tedarikçinin adını yalnızca metin olarak taşıyor ve otomatik bağlanmadı; bakiyeye girmez. Bağlama ayrı onayla yapılır.</p>
          <ul className="fn-td-eslesme">
            {d.eslesmeler.map((e) => (
              <li key={e.anahtar}>
                <DurumEtiketi ton={e.sonuc === "guvenilir" ? "success" : "warning"}>{e.sonuc === "guvenilir" ? "Ad birebir aynı" : "Belirsiz"}</DurumEtiketi>
                <span>“{e.ad}” · {e.kayitlar.length} kayıt</span>
                {e.kayitlar.slice(0, 3).map((k) => <Link key={k} className="fn-kaynak" href={maliyetAdresi(k)}>Aç</Link>)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
