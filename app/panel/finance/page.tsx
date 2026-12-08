import Link from "next/link";
import { SatirTiklama } from "../crm/satir-tiklama";
import { redirect } from "next/navigation";
import { PanelDrawer } from "../components/panel-drawer";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { Girdi, Secim, MetinAlani, DugmeBaglanti } from "../components/ui";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { telefonAnahtari } from "@/lib/liste-arama";
import { alacaklariKur, finansBaglami, finansVerisi, musteriOzetleri, type FinansVerisi } from "@/lib/finans/veri";
import { bakiyeYonu, cariHareketleri, ekstreKur } from "@/lib/finans/ekstre";
import { FnBaslik, FnDurum, FnKartHatasi, FnSekmeler, IstekAnahtari, Simge, adresKur, gunYaz, oku, tl } from "./fn/ortak";
import { CekmeceAdresi } from "./fn/istemci";
import { musteriArsiv, musteriKaydet } from "./fn/actions";
import { MUSTERILER, musteriAdresi, tahsilatAdresi } from "./fn/adresler";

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
*/
type Sorgu = { ara?: string; tip?: string; durum?: string; musteri?: string; sekme?: string; bas?: string; bit?: string; yeni?: string; bul?: string; gorunum?: string; maliyet?: string };
const normal = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();

export default async function MusterilerSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  // Eski "İş Maliyetleri" görünümü kendi sayfasında; paylaşılmış bağlantılar çalışsın.
  if (q.gorunum === "maliyet") redirect(q.maliyet ? `/panel/finance/maliyetler?maliyet=${encodeURIComponent(q.maliyet)}` : "/panel/finance/maliyetler");
  const ctx = await finansBaglami();
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  const ara = (q.ara ?? "").trim().slice(0, 80);
  const tip = q.tip === "bireysel" || q.tip === "kurumsal" ? q.tip : "";
  const durum = q.durum === "arsiv" ? "arsiv" : "aktif";
  const mevcut: Record<string, string | undefined> = { ara: ara || undefined, tip: tip || undefined, durum: durum === "arsiv" ? "arsiv" : undefined };

  const veri = await oku("müşteri verisi", () => finansVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const alacaklar = v ? alacaklariKur(v) : [];
  const ozetler = v ? musteriOzetleri(v, alacaklar) : [];
  const araN = normal(ara);
  const araTel = telefonAnahtari(ara);
  const uyar = (m: (typeof ozetler)[number]) =>
    (!tip || m.musteri_tipi === tip) &&
    (!araN || normal(m.name).includes(araN) || (m.email ?? "").toLowerCase().includes(araN) || (araTel && m.phone && (telefonAnahtari(m.phone) ?? "").includes(araTel)));
  const aktifler = ozetler.filter((m) => !m.arsivlendi_at && uyar(m));
  const arsiv = ozetler.filter((m) => m.arsivlendi_at && uyar(m));
  const liste = durum === "arsiv" ? arsiv : aktifler;
  const toplam = liste.reduce((t, m) => t + m.acikBakiye, 0);

  return (
    <main className="fn" aria-labelledby="fn-mu-baslik">
      <FnBaslik baslik="Müşteriler" aciklama="CRM ile ortak müşteri kaydı, açık bakiye ve cari ekstre">
        {cariYonetir ? <DugmeBaglanti href={adresKur(MUSTERILER, mevcut, { yeni: "musteri" })} tur="birincil">Yeni müşteri</DugmeBaglanti> : null}
      </FnBaslik>
      <h2 id="fn-mu-baslik" className="fn-gizli">Müşteri listesi</h2>
      <FnSekmeler etiket="Müşteri durumu" sekmeler={[
        { ad: "Aktif", href: adresKur(MUSTERILER, mevcut, { durum: null }), secili: durum === "aktif", sayi: v ? aktifler.length : null },
        { ad: "Arşiv", href: adresKur(MUSTERILER, mevcut, { durum: "arsiv" }), secili: durum === "arsiv", sayi: v ? arsiv.length : null },
      ]} />
      <form className="fn-suzgec" action={MUSTERILER} method="get" role="search" aria-label="Müşteri ara">
        {durum === "arsiv" ? <input type="hidden" name="durum" value="arsiv" /> : null}
        <Girdi etiket="Ara" name="ara" type="search" defaultValue={ara} placeholder="Ad, unvan, telefon, e-posta" />
        <Secim etiket="Tip" name="tip" defaultValue={tip} otomatikGonder>
          <option value="">Tümü</option><option value="bireysel">Bireysel</option><option value="kurumsal">Kurumsal</option>
        </Secim>
        <button type="submit" className="os5-dugme os5-dugme--ikincil">Ara</button>
      </form>

      <section className="fn-kart fn-kart--genis" aria-label="Liste">
        {!v ? <FnKartHatasi ad="Müşteriler" /> : liste.length === 0 ? <p className="fn-bos">{ara || tip ? "Aramaya uyan müşteri yok." : durum === "arsiv" ? "Arşivde müşteri yok." : "Henüz müşteri yok."}</p> : (
          <div className="fn-tablo-kap">
              <SatirTiklama />
            <table className="fn-tablo">
              <thead><tr><th>Ad / unvan</th><th>Tip</th><th>İletişim</th><th className="fn-sag">Açık bakiye</th><th>Son hareket</th></tr></thead>
              <tbody>
                {liste.map((m) => (
                  <tr key={m.id} data-secili={q.musteri === m.id ? "" : undefined}>
                    <td data-etiket="Ad / unvan"><Link className="fn-satir-baglanti crm-row-link" href={adresKur(MUSTERILER, mevcut, { musteri: m.id })} scroll={false}>{m.name}</Link></td>
                    <td data-etiket="Tip"><span className="fn-not"><Simge ad={m.musteri_tipi === "kurumsal" ? "kurum" : "kisi"} boyut={14} /> {m.musteri_tipi === "kurumsal" ? "Kurumsal" : "Bireysel"}</span></td>
                    <td data-etiket="İletişim">{m.phone || m.email ? <>{m.phone ?? ""}{m.phone && m.email ? <br /> : null}<span className="fn-not">{m.email ?? ""}</span></> : "—"}</td>
                    <td data-etiket="Açık bakiye" className="fn-sag">{m.acikBakiye > 0 ? <b>{tl(m.acikBakiye)}</b> : tl(0)}{m.geciken > 0 ? <><br /><FnDurum ton="tehlike">{tl(m.geciken)} gecikmiş</FnDurum></> : null}</td>
                    <td data-etiket="Son hareket">{m.sonHareket ? gunYaz(m.sonHareket) : "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={3}>Açık bakiye toplamı (TRY)</td><td className="fn-sag">{tl(toplam)}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </section>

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
          <nav className="fn-cekmece-sekmeler" aria-label="Müşteri bölümleri">
            <Link href={sekmeAdresi("bilgiler")} aria-current={sekme === "bilgiler" ? "page" : undefined} scroll={false}>Müşteri bilgileri</Link>
            <Link href={sekmeAdresi("ekstre")} aria-current={sekme === "ekstre" ? "page" : undefined} scroll={false}>Cari ekstre</Link>
            <Link href={sekmeAdresi("kayitlar")} aria-current={sekme === "kayitlar" ? "page" : undefined} scroll={false}>Bağlı kayıtlar</Link>
          </nav>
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
          <dt>Durum</dt><dd>{ozet.arsivlendi_at ? <FnDurum>Arşivde</FnDurum> : <FnDurum ton="basari">Aktif</FnDurum>}</dd>
        </dl>
        <p className="fn-toplam">Açık bakiye <strong>{tl(ozet.acikBakiye)}</strong>{ozet.geciken > 0 ? <> · <FnDurum ton="tehlike">{tl(ozet.geciken)} gecikmiş</FnDurum></> : null}</p>
      </section>
      <div className="fn-cekmece-eylem">
        <DugmeBaglanti href={`/panel/finance/musteri/${ozet.id}`} tur="ikincil">Müşteri sayfası</DugmeBaglanti>
        {cariYonetir && ozet.acikBakiye > 0 ? <DugmeBaglanti href={tahsilatAdresi({ musteri: ozet.id }) + `&yeni=tahsilat&secilen=${ozet.id}`} tur="ikincil">Tahsilat kaydet</DugmeBaglanti> : null}
        {cariYonetir ? (
          ozet.arsivlendi_at ? (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="geri" /><GonderDugmesi className="os5-dugme os5-dugme--ikincil">Arşivden çıkar</GonderDugmesi></form>
          ) : ozet.acikBakiye > 0 ? (
            <p className="fn-not">Açık bakiyesi olan müşteri arşivlenemez.</p>
          ) : (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="arsivle" /><GonderDugmesi className="os5-dugme os5-dugme--ikincil">Arşivle</GonderDugmesi></form>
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
  const kaynakAdresi = (h: (typeof e.satirlar)[number]) =>
    h.kaynak.contractId ? tahsilatAdresi({ sekme: "acik", alacak: h.kaynak.contractId }) : null;
  return (
    <section className="fn-bolum" aria-label="Cari ekstre">
      <form className="fn-suzgec" action={MUSTERILER} method="get" aria-label="Ekstre tarih aralığı">
        {Object.entries(temel).map(([k, val]) => (val ? <input key={k} type="hidden" name={k} value={val} /> : null))}
        <input type="hidden" name="sekme" value="ekstre" />
        <Girdi etiket="Başlangıç" name="bas" type="date" defaultValue={bas} max={bit} />
        <Girdi etiket="Bitiş" name="bit" type="date" defaultValue={bit} />
        <button type="submit" className="os5-dugme os5-dugme--ikincil">Uygula</button>
      </form>
      <div className="fn-ekstre-ozet">
        <div><span>Açılış</span><strong>{tl(e.acilis)}</strong></div>
        <div><span>Dönem borç</span><strong>{tl(e.donemBorc)}</strong></div>
        <div><span>Dönem alacak</span><strong>{tl(e.donemAlacak)}</strong></div>
        <div><span>Kapanış</span><strong>{tl(Math.abs(e.kapanis))} {bakiyeYonu(e.kapanis)}</strong></div>
      </div>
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
            <button type="submit" className="os5-dugme os5-dugme--ikincil">Ara</button>
          </form>
          {n.length >= 2 ? (eslesen.length === 0 ? <p className="fn-bos">Eşleşen müşteri yok; aşağıdan yeni kayıt açabilirsiniz.</p> : (
            <table className="fn-mini"><tbody>
              {eslesen.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}{m.arsivlendi_at ? <> <FnDurum>Arşivde</FnDurum></> : null}<br /><span className="fn-not">{m.phone ?? m.email ?? ""}</span></td>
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
            <div className="kayit-formu-eylem"><GonderDugmesi>Müşteriyi kaydet</GonderDugmesi></div>
          </form>
        </section>
      </div>
    </PanelDrawer>
  );
}
