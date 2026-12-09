import Link from "next/link";
import { redirect } from "next/navigation";
import { PanelDrawer } from "../components/panel-drawer";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { Dugme, DurumEtiketi, Girdi, Secim, MetinAlani, DugmeBaglanti, SekmeBaglantilari, TarihAlani } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { FormEylemi } from "./fn/form-eylemi";
import { ListeSuzgeci } from "../crm/liste-suzgeci";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { telefonAnahtari } from "@/lib/liste-arama";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { alacaklariKur, finansBaglami, musteriOzetleri, type FinansVerisi } from "@/lib/finans/veri";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { bakiyeYonu, cariHareketleri, ekstreKur } from "@/lib/finans/ekstre";
import { FnKartHatasi, IstekAnahtari, adresKur, gunYaz, oku, tl } from "./fn/ortak";
import { CekmeceAdresi } from "./fn/istemci";
import { musteriArsiv, musteriKaydet } from "./fn/actions";
import { MUSTERILER, musteriAdresi, tahsilatAdresi } from "./fn/adresler";
import { FinansTablosu } from "./fn/liste/finans-tablosu";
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
  Detay ?musteri=<id>&sekme=bilgiler|ekstre|kayitlar ile sağ çekmecede.

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA (fn/liste/*):
  liste kartı + ortak süzgeç satırı (sekmeler, sayılar, Tip seçicisi,
  arama), sütun gösterme/gizleme, taşıma, genişlik ve sıralama (tercih
  kullanıcı + kurum başına, "finans_musteriler"), kaydırdıkça yükleme,
  satıra tıklama sağ çekmeceyi açar, dişli ve sağ tık aynı işlem menüsü,
  telefonda tek kart. Eskiden kendi .fn-tablo'su vardı: bütün satırlar
  tek seferde, sütunlar sabit, toplam yalnızca TRY.
*/
type Sorgu = { ara?: string; tip?: string; durum?: string; sirala?: string; yon?: string; musteri?: string; sekme?: string; bas?: string; bit?: string; yeni?: string; bul?: string; gorunum?: string; maliyet?: string };
const normal = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();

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

      {v && q.musteri ? <MusteriCekmecesi v={v} ozet={ozetler.find((m) => m.id === q.musteri) ?? null} q={q} mevcut={mevcut} cariYonetir={cariYonetir} ctx={ctx} /> : null}
      {v && cariYonetir && q.yeni === "musteri" ? <YeniMusteriCekmecesi ozetler={ozetler} bul={(q.bul ?? "").trim().slice(0, 80)} mevcut={mevcut} /> : null}
    </main>
  );
}

const MUSTERI_OLAYI = "fn-musteri-ac";
type Ozet = ReturnType<typeof musteriOzetleri>[number];
async function MusteriCekmecesi({ v, ozet, q, mevcut, cariYonetir, ctx }: { v: FinansVerisi; ozet: Ozet | null; q: Sorgu; mevcut: Record<string, string | undefined>; cariYonetir: boolean; ctx: Awaited<ReturnType<typeof finansBaglami>> }) {
  const sekme = q.sekme === "ekstre" || q.sekme === "kayitlar" ? q.sekme : "bilgiler";
  const temel = { ...mevcut, musteri: ozet?.id };
  const sekmeAdresi = (s: string, ek: Record<string, string | null> = {}) => adresKur(MUSTERILER, temel, { sekme: s === "bilgiler" ? null : s, ...ek });
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={MUSTERI_OLAYI} baslangicAcik kompakt basaridaAcikKal title={ozet?.name ?? "Müşteri"}>
      <CekmeceAdresi olay={MUSTERI_OLAYI} degiskenler={["musteri", "sekme", "bas", "bit"]} />
      {!ozet ? <p className="fn-bos">Müşteri bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece">
          {/* Ortak sekme (os5-sekme). Eskiden fn-cekmece-sekmeler: CRM sekmelerinden farklı yükseklik ve çizgi. */}
          <SekmeBaglantilari etiket="Müşteri bölümleri" kaydirmasiz sekmeler={[
            { kimlik: "bilgiler", etiket: "Müşteri bilgileri", href: sekmeAdresi("bilgiler"), secili: sekme === "bilgiler" },
            { kimlik: "ekstre", etiket: "Cari ekstre", href: sekmeAdresi("ekstre"), secili: sekme === "ekstre" },
            { kimlik: "kayitlar", etiket: "Bağlı kayıtlar", href: sekmeAdresi("kayitlar"), secili: sekme === "kayitlar" },
          ]} />
          {sekme === "bilgiler" ? <Bilgiler ozet={ozet} cariYonetir={cariYonetir} />
            : sekme === "ekstre" ? <EkstreBolumu v={v} ozet={ozet} q={q} temel={temel} />
              : <BagliKayitlar v={v} ozet={ozet} ctx={ctx} />}
        </div>
      )}
    </PanelDrawer>
  );
}

function Bilgiler({ ozet, cariYonetir }: { ozet: Ozet; cariYonetir: boolean }) {
  return (
    <>
      <section className="fn-bolum" aria-label="Bilgiler">
        <dl className="fn-bilgi">
          <dt>Tip</dt><dd>{ozet.musteri_tipi === "kurumsal" ? "Kurumsal" : "Bireysel"}</dd>
          <dt>Telefon</dt><dd>{ozet.phone ?? "—"}</dd>
          <dt>E-posta</dt><dd>{ozet.email ?? "—"}</dd>
          <dt>Adres</dt><dd>{ozet.address ?? "—"}</dd>
          <dt>Vergi no / dairesi</dt><dd>{ozet.tax_number || ozet.tax_office ? `${ozet.tax_number ?? "—"} · ${ozet.tax_office ?? "—"}` : "—"}</dd>
          <dt>Kayıt</dt><dd>{gunYaz(todayInIstanbul(new Date(ozet.created_at)))}</dd>
          <dt>Durum</dt><dd>{ozet.arsivlendi_at ? <DurumEtiketi>Arşivde</DurumEtiketi> : <DurumEtiketi ton="success">Aktif</DurumEtiketi>}</dd>
        </dl>
        <p className="fn-toplam">Açık bakiye <strong>{tl(ozet.acikBakiye)}</strong>{ozet.geciken > 0 ? <> · <DurumEtiketi ton="danger">{tl(ozet.geciken)} gecikmiş</DurumEtiketi></> : null}</p>
      </section>
      <div className="panel-form-actions kayit-formu-eylem fn-cekmece-islem">
        <DugmeBaglanti href={`/panel/finance/musteri/${ozet.id}`} tur="ikincil">Müşteri sayfası</DugmeBaglanti>
        {cariYonetir && ozet.acikBakiye > 0 ? <DugmeBaglanti href={tahsilatAdresi({ musteri: ozet.id }) + `&yeni=tahsilat&secilen=${ozet.id}`} tur="ikincil">Tahsilat kaydet</DugmeBaglanti> : null}
        {cariYonetir ? (
          ozet.arsivlendi_at ? (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="geri" /><GonderDugmesi className={dugmeSinifi({ tur: "ikincil" })}>Arşivden çıkar</GonderDugmesi></form>
          ) : ozet.acikBakiye > 0 ? (
            <p className="fn-not">Açık bakiyesi olan müşteri arşivlenemez.</p>
          ) : (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="arsivle" /><GonderDugmesi className={dugmeSinifi({ tur: "ikincil" })}>Arşivle</GonderDugmesi></form>
          )
        ) : null}
      </div>
      {cariYonetir && !ozet.arsivlendi_at ? <p className="fn-not">{ozet.gecmisiVar ? "Geçmişi olan müşteri silinmez; arşivlenince listeden kalkar, kayıtları korunur." : "Arşivlenen müşteri Arşiv sekmesinden geri alınabilir."}</p> : null}
    </>
  );
}

function EkstreBolumu({ v, ozet, q, temel }: { v: FinansVerisi; ozet: Ozet; q: Sorgu; temel: Record<string, string | undefined> }) {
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
  const kaynakAdresi = (h: (typeof e.satirlar)[number]) =>
    h.kaynak.contractId ? tahsilatAdresi({ sekme: "acik", alacak: h.kaynak.contractId }) : null;
  return (
    <section className="fn-bolum" aria-label="Cari ekstre">
      <form className="fn-suzgec" action={MUSTERILER} method="get" aria-label="Ekstre tarih aralığı">
        {Object.entries(temel).map(([k, val]) => (val ? <input key={k} type="hidden" name={k} value={val} /> : null))}
        <input type="hidden" name="sekme" value="ekstre" />
        <TarihAlani etiket="Başlangıç" name="bas" defaultValue={bas} max={bit} />
        <TarihAlani etiket="Bitiş" name="bit" defaultValue={bit} />
        <Dugme type="submit" tur="ikincil">Uygula</Dugme>
      </form>
      <div className="fn-ekstre-ozet">
        <div><span>Açılış</span><strong>{tl(e.acilis)}</strong></div>
        <div><span>Dönem borç</span><strong>{tl(e.donemBorc)}</strong></div>
        <div><span>Dönem alacak</span><strong>{tl(e.donemAlacak)}</strong></div>
        <div><span>Kapanış</span><strong>{tl(Math.abs(e.kapanis))} {bakiyeYonu(e.kapanis)}</strong></div>
      </div>
      {dovizAcik.length ? (
        <p className="fn-not" data-doviz="">
          Ekstre yalnızca TRY hareketlerini gösterir (kur çevrimi yok). Bu müşterinin ayrıca{" "}
          <b>{dovizAcik.map((x) => tl(x.tutar, x.birim)).join(" + ")}</b> açık alacağı var:{" "}
          <Link href={tahsilatAdresi({ sekme: "acik", musteri: ozet.id })}>Tahsilatlar’da gör</Link>.
        </p>
      ) : null}
      <table className="fn-mini">
        <thead><tr><th className="fn-mini-tarih">Tarih</th><th>Açıklama</th><th className="fn-sag">Borç</th><th className="fn-sag">Alacak</th><th className="fn-sag">Bakiye</th></tr></thead>
        <tbody>
          <tr><td className="fn-mini-tarih">{gunYaz(bas)}</td><td>Açılış bakiyesi<span className="fn-mini-ek">{gunYaz(bas)}</span></td><td /><td /><td className="fn-sag">{tl(e.acilis)}</td></tr>
          {e.satirlar.map((h) => {
            const adres = kaynakAdresi(h);
            return (
              <tr key={h.id}>
                {/* Telefonda tarih sütunu gizlenir, tarih açıklamanın altına iner:
                    Eskiden beş sütun 390px çekmeceye sığmıyor, Bakiye kesiliyordu. */}
                <td className="fn-mini-tarih">{gunYaz(h.tarih)}</td>
                <td>{adres ? <Link className="fn-kaynak" href={adres}>{h.aciklama}</Link> : h.aciklama}<span className="fn-mini-ek">{gunYaz(h.tarih)}</span></td>
                <td className="fn-sag">{h.borc ? tl(h.borc) : ""}</td>
                <td className="fn-sag">{h.alacak ? tl(h.alacak) : ""}</td>
                <td className="fn-sag">{tl(h.bakiye)}</td>
              </tr>
            );
          })}
          <tr><td className="fn-mini-tarih">{gunYaz(bit)}</td><td><b>Kapanış bakiyesi</b><span className="fn-mini-ek">{gunYaz(bit)}</span></td><td className="fn-sag">{tl(e.donemBorc)}</td><td className="fn-sag">{tl(e.donemAlacak)}</td><td className="fn-sag"><b>{tl(e.kapanis)}</b></td></tr>
        </tbody>
      </table>
      <p className="fn-not">İmzalı sözleşmesi olan müşteride borç sözleşme tutarı + ek hizmetlerdir; faturalar bakiyeyi ikinci kez artırmaz. Eksi bakiye müşterinin alacaklı olduğunu gösterir.</p>
    </section>
  );
}

async function BagliKayitlar({ v, ozet, ctx }: { v: FinansVerisi; ozet: Ozet; ctx: Awaited<ReturnType<typeof finansBaglami>> }) {
  const sozlesmeler = v.sozlesmeler.filter((s) => s.party_id === ozet.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const faturalar = await oku("müşteri faturaları", async () => {
    const { data, error } = await ctx.supabase.from("finans_faturalari").select("id,fatura_no,belge_tarihi,toplam,para_birimi,contract_id")
      .eq("organization_id", ctx.membership.organization_id).eq("party_id", ozet.id).eq("yon", "satis").order("belge_tarihi", { ascending: false }).limit(50);
    if (error) throw error;
    return data ?? [];
  });
  const DURUM: Record<string, string> = { draft: "Taslak", sent: "Gönderildi", signed: "İmzalı", completed: "Tamamlandı", cancelled: "İptal", rejected: "Reddedildi" };
  return (
    <>
      <section className="fn-bolum" aria-labelledby="fn-bk-s">
        <h3 id="fn-bk-s">Sözleşmeler</h3>
        {sozlesmeler.length === 0 ? <p className="fn-bos">Sözleşme yok.</p> : (
          <table className="fn-mini"><tbody>
            {sozlesmeler.map((s) => (
              <tr key={s.id}>
                <td><Link className="fn-kaynak" href={`/panel/crm/contracts/${s.id}`}>{s.contract_no}</Link></td>
                <td>{s.title}<br /><span className="fn-not">{DURUM[s.status] ?? s.status}</span></td>
                <td className="fn-sag">{tl(s.amount, s.currency)}</td>
                <td>{["signed", "completed"].includes(s.status) ? <Link className="fn-kaynak" href={tahsilatAdresi({ sekme: "acik", alacak: s.id })}>Alacak</Link> : null}{s.workflow_id ? <> · <Link className="fn-kaynak" href={`/panel/operations/${s.workflow_id}`}>İş</Link></> : null}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>
      <section className="fn-bolum" aria-labelledby="fn-bk-f">
        <h3 id="fn-bk-f">Satış faturaları</h3>
        {faturalar.hata ? <FnKartHatasi ad="Faturalar" /> : faturalar.veri.length === 0 ? <p className="fn-bos">Fatura yok.</p> : (
          <table className="fn-mini"><tbody>
            {faturalar.veri.map((f) => (
              <tr key={f.id}>
                <td><Link className="fn-kaynak" href={`/panel/finance/faturalar?fatura=${f.id}`}>{f.fatura_no}</Link></td>
                <td>{gunYaz(f.belge_tarihi)}</td>
                <td className="fn-sag">{tl(Number(f.toplam), f.para_birimi)}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>
    </>
  );
}

const YENI_OLAYI = "fn-musteri-yeni";
function YeniMusteriCekmecesi({ ozetler, bul, mevcut }: { ozetler: Ozet[]; bul: string; mevcut: Record<string, string | undefined> }) {
  const n = normal(bul);
  const tel = telefonAnahtari(bul);
  const eslesen = n.length >= 2 ? ozetler.filter((m) => normal(m.name).includes(n) || (tel && m.phone && (telefonAnahtari(m.phone) ?? "").includes(tel)) || (m.email ?? "").toLowerCase().includes(n)).slice(0, 8) : [];
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={YENI_OLAYI} baslangicAcik kompakt title="Yeni müşteri">
      <CekmeceAdresi olay={YENI_OLAYI} degiskenler={["yeni", "bul"]} />
      <div className="fn-cekmece">
        <section className="fn-bolum" aria-labelledby="fn-ym-ara">
          <h3 id="fn-ym-ara">Önce mevcut müşteriyi arayın</h3>
          <form className="fn-suzgec" action={MUSTERILER} method="get" role="search">
            {Object.entries(mevcut).map(([k, val]) => (val ? <input key={k} type="hidden" name={k} value={val} /> : null))}
            <input type="hidden" name="yeni" value="musteri" />
            <Girdi etiket="Ad, telefon veya e-posta" name="bul" type="search" defaultValue={bul} minLength={2} />
            <Dugme type="submit" tur="ikincil">Ara</Dugme>
          </form>
          {n.length >= 2 ? (eslesen.length === 0 ? <p className="fn-bos">Eşleşen müşteri yok; aşağıdan yeni kayıt açabilirsiniz.</p> : (
            <table className="fn-mini"><tbody>
              {eslesen.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}{m.arsivlendi_at ? <> <DurumEtiketi>Arşivde</DurumEtiketi></> : null}<br /><span className="fn-not">{m.phone ?? m.email ?? ""}</span></td>
                  <td className="fn-sag">{tl(m.acikBakiye)}</td>
                  <td><Link className="fn-kaynak" href={musteriAdresi(m.id)}>Seç</Link></td>
                </tr>
              ))}
            </tbody></table>
          )) : null}
        </section>
        <section className="fn-bolum" aria-labelledby="fn-ym-yeni">
          <h3 id="fn-ym-yeni">Yeni kayıt</h3>
          <form action={musteriKaydet} className="panel-form kayit-formu">
            <IstekAnahtari />
            <Girdi etiket="Ad soyad / unvan" name="ad" required minLength={2} maxLength={180} defaultValue={bul && !/\d/.test(bul) && !bul.includes("@") ? bul : ""} />
            <Secim etiket="Müşteri tipi" name="musteri_tipi" required defaultValue="bireysel">
              <option value="bireysel">Bireysel</option><option value="kurumsal">Kurumsal</option>
            </Secim>
            <Girdi etiket="Telefon" name="telefon" type="tel" maxLength={40} defaultValue={/\d{3}/.test(bul) ? bul : ""} />
            <Girdi etiket="E-posta" name="eposta" type="email" maxLength={200} defaultValue={bul.includes("@") ? bul : ""} />
            <MetinAlani etiket="Adres" name="adres" rows={2} maxLength={500} />
            <Girdi etiket="Vergi no / TCKN" name="vergi_no" maxLength={20} />
            <Girdi etiket="Vergi dairesi" name="vergi_dairesi" maxLength={120} />
            <p className="fn-not">Müşteri açık bakiyesi olmadan kaydedilir; CRM’de de aynı kayıt görünür.</p>
            <FormEylemi>Müşteriyi kaydet</FormEylemi>
          </form>
        </section>
      </div>
    </PanelDrawer>
  );
}
