import Link from "next/link";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { PanelDrawer } from "../../components/panel-drawer";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { Girdi, Secim, DugmeBaglanti } from "../../components/ui";
import {
  acikAlacaklar, alacaklariKur, bekleyenAlacaklar, finansBaglami, finansVerisi, gecikenAlacaklar, kalanToplami,
  tahsilatDonemde, tahsilatlariKur, tahsilatToplami, vadeUyar, type AlacakSatiri, type FinansVerisi, type TahsilatDonemi, type VadeSuzgeci,
} from "@/lib/finans/veri";
import { ALACAK_DURUM_ADI } from "@/lib/finans/alacak";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { FnBaslik, FnDurum, FnKartHatasi, FnSekmeler, IstekAnahtari, adresKur, durumTonu, gunYaz, oku, tl } from "../fn/ortak";
import { TahsilatFormu } from "../fn/formlar";
import { CekmeceAdresi } from "../fn/istemci";
import { ekHizmetEkle } from "../fn/actions";
import { musteriAdresi, TAHSILATLAR, type TahsilatSekmesi } from "../fn/adresler";

/*
  TAHSİLATLAR (08.12.2026, Finans yenilemesi). Eskiden ayrı bir tahsilat
  ekranı yoktu: alacak taksitleri müşterinin cari penceresinde, tahsilat
  girişi de orada tek kutuydu (hangi taksite gittiği seçilemiyordu).

  Sekmeler: Açık (bekleyen + vadesi geçen; Genel Bakış'ın "Açık alacak"
  kartı burayı açar), Bekleyen, Vadesi geçen, Tahsil edilen. Süzgeçler
  adreste; sayılar ve toplamlar listenin kendi süzgecinden.

  Alacak detayı ?alacak=<sözleşme> ile sağ çekmecede: taksit planı, ek
  hizmetler, geçmiş ve kalan; tahsilat ve ek hizmet formları orada.
  İmzalı sözleşmenin planına dokunulmaz: ek hizmet aynı sözleşmeye bağlı
  AYRI alacak kalemi olarak yazılır.
*/
type Sorgu = { sekme?: string; vade?: string; donem?: string; musteri?: string; alacak?: string; yeni?: string; secilen?: string };
const SEKMELER: { kod: TahsilatSekmesi; ad: string }[] = [
  { kod: "acik", ad: "Açık" }, { kod: "bekleyen", ad: "Bekleyen" }, { kod: "vadesi-gecen", ad: "Vadesi geçen" }, { kod: "tahsil-edildi", ad: "Tahsil edilen" },
];
const VADE_ADI: Record<VadeSuzgeci, string> = { tumu: "Tüm vadeler", "bu-hafta": "Bu hafta (pazara kadar)", "bu-ay": "Bu ay", gelecek: "Gelecek aylar" };
const DONEM_ADI: Record<TahsilatDonemi, string> = { tumu: "Tüm zamanlar", "bu-ay": "Bu ay", "gecen-ay": "Geçen ay", "bu-yil": "Bu yıl" };

export default async function TahsilatlarSayfasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const ctx = await finansBaglami();
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  const sekme: TahsilatSekmesi = SEKMELER.some((s) => s.kod === q.sekme) ? (q.sekme as TahsilatSekmesi) : "acik";
  const vade: VadeSuzgeci = q.vade && q.vade in VADE_ADI ? (q.vade as VadeSuzgeci) : "tumu";
  const donem: TahsilatDonemi = q.donem && q.donem in DONEM_ADI ? (q.donem as TahsilatDonemi) : "tumu";
  const musteri = q.musteri ?? "";
  const mevcut: Record<string, string | undefined> = { sekme: sekme === "acik" ? undefined : sekme, vade: vade === "tumu" ? undefined : vade, donem: donem === "tumu" ? undefined : donem, musteri: musteri || undefined };

  const veri = await oku("tahsilat verisi", () => finansVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const alacaklar = v ? alacaklariKur(v) : [];
  const tahsilatlar = v ? tahsilatlariKur(v) : [];
  const bugun = v?.bugun ?? "";
  const musteriUyar = (p: string) => !musteri || p === musteri;
  const kume = (s: TahsilatSekmesi) => (s === "acik" ? acikAlacaklar(alacaklar) : s === "bekleyen" ? bekleyenAlacaklar(alacaklar) : gecikenAlacaklar(alacaklar))
    .filter((a) => musteriUyar(a.partyId) && vadeUyar(a.vade, vade, bugun));
  const tahsilKumesi = tahsilatlar.filter((t) => musteriUyar(t.party_id) && tahsilatDonemde(t, donem, bugun));
  const musteriSecenekleri = v ? v.musteriler.filter((m) => m.party_type !== "supplier").sort((a, b) => a.name.localeCompare(b.name, "tr")) : [];

  return (
    <main className="fn" aria-labelledby="fn-th-baslik">
      <FnBaslik baslik="Tahsilatlar" aciklama="Bekleyen, vadesi geçen ve tahsil edilen alacaklar">
        {cariYonetir ? <DugmeBaglanti href={adresKur(TAHSILATLAR, mevcut, { yeni: "tahsilat" })} tur="birincil">Tahsilat kaydet</DugmeBaglanti> : null}
      </FnBaslik>
      <h2 id="fn-th-baslik" className="fn-gizli">Tahsilat listesi</h2>
      <FnSekmeler etiket="Tahsilat durumu" sekmeler={SEKMELER.map((s) => ({
        ad: s.ad, href: adresKur(TAHSILATLAR, mevcut, { sekme: s.kod === "acik" ? null : s.kod }), secili: s.kod === sekme,
        sayi: v ? (s.kod === "tahsil-edildi" ? tahsilKumesi.length : kume(s.kod).length) : null,
      }))} />
      <form className="fn-suzgec" action={TAHSILATLAR} method="get" aria-label="Süzgeçler">
        {sekme !== "acik" ? <input type="hidden" name="sekme" value={sekme} /> : null}
        <Secim etiket="Müşteri" name="musteri" defaultValue={musteri} otomatikGonder>
          <option value="">Tüm müşteriler</option>
          {musteriSecenekleri.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Secim>
        {sekme === "tahsil-edildi" ? (
          <Secim etiket="Dönem" name="donem" defaultValue={donem} otomatikGonder>
            {Object.entries(DONEM_ADI).map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
          </Secim>
        ) : (
          <Secim etiket="Vade" name="vade" defaultValue={vade} otomatikGonder>
            {Object.entries(VADE_ADI).map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}
          </Secim>
        )}
        <noscript><button type="submit">Uygula</button></noscript>
      </form>

      <section className="fn-kart fn-kart--genis" aria-label="Liste">
        {!v ? <FnKartHatasi ad="Tahsilatlar" /> : sekme === "tahsil-edildi" ? (
          tahsilKumesi.length === 0 ? <p className="fn-bos">Bu süzgeçte tahsilat yok.</p> : (
            <div className="fn-tablo-kap">
              <SatirTiklama />
              <table className="fn-tablo">
                <thead><tr><th>Tarih</th><th>Müşteri</th><th>Kaynak</th><th>Yöntem</th><th>Açıklama</th><th className="fn-sag">Tutar</th></tr></thead>
                <tbody>
                  {tahsilKumesi.map((t) => (
                    <tr key={t.id}>
                      <td data-etiket="Tarih">{gunYaz(t.transaction_date)}</td>
                      <td data-etiket="Müşteri"><Link className="fn-satir-baglanti crm-row-link" href={musteriAdresi(t.party_id, "ekstre")}>{t.musteriAdi}</Link></td>
                      <td data-etiket="Kaynak">{t.contract_id ? <Link className="fn-kaynak" href={adresKur(TAHSILATLAR, mevcut, { alacak: t.contract_id })} scroll={false}>{t.sozlesmeNo ?? "Sözleşme"}</Link> : <span className="fn-not">Cari</span>}</td>
                      <td data-etiket="Yöntem">{odemeYontemiAdi(t.odeme_yontemi)}</td>
                      <td data-etiket="Açıklama">{t.description ?? "—"}</td>
                      <td data-etiket="Tutar" className="fn-sag">{tl(t.amount, t.currency)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={5}>Toplam (TRY)</td><td className="fn-sag">{tl(tahsilatToplami(tahsilKumesi))}</td></tr></tfoot>
              </table>
            </div>
          )
        ) : kume(sekme).length === 0 ? <p className="fn-bos">Bu süzgeçte açık alacak yok.</p> : (
          <div className="fn-tablo-kap">
              <SatirTiklama />
            <table className="fn-tablo">
              <thead><tr><th>Vade</th><th>Müşteri</th><th>Kalem</th><th className="fn-sag">Tutar</th><th className="fn-sag">Tahsil edilen</th><th className="fn-sag">Kalan</th><th>Durum</th></tr></thead>
              <tbody>
                {kume(sekme).map((a) => (
                  <tr key={a.id} data-secili={q.alacak && a.contractId === q.alacak ? "" : undefined}>
                    <td data-etiket="Vade">{gunYaz(a.vade)}</td>
                    <td data-etiket="Müşteri"><Link className="fn-satir-baglanti" href={musteriAdresi(a.partyId, "ekstre")}>{a.musteriAdi}</Link></td>
                    <td data-etiket="Kalem">{a.contractId ? <Link className="fn-kaynak crm-row-link" href={adresKur(TAHSILATLAR, mevcut, { alacak: a.contractId })} scroll={false}>{a.aciklama}</Link> : a.aciklama}</td>
                    <td data-etiket="Tutar" className="fn-sag">{tl(a.tutar, a.paraBirimi)}</td>
                    <td data-etiket="Tahsil edilen" className="fn-sag">{tl(a.odenen, a.paraBirimi)}</td>
                    <td data-etiket="Kalan" className="fn-sag"><b>{tl(a.kalan, a.paraBirimi)}</b></td>
                    <td data-etiket="Durum"><FnDurum ton={durumTonu(a.durum)}>{ALACAK_DURUM_ADI[a.durum]}</FnDurum></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5}>Kalan toplam (TRY)</td><td className="fn-sag">{tl(kalanToplami(kume(sekme)))}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </section>

      {v && q.alacak ? <AlacakCekmecesi v={v} alacaklar={alacaklar} sozlesmeId={q.alacak} cariYonetir={cariYonetir} /> : null}
      {v && cariYonetir && q.yeni === "tahsilat" ? <YeniTahsilatCekmecesi v={v} alacaklar={alacaklar} secilen={q.secilen ?? musteri} mevcut={mevcut} /> : null}
    </main>
  );
}

const ALACAK_OLAYI = "fn-alacak-ac";
function AlacakCekmecesi({ v, alacaklar, sozlesmeId, cariYonetir }: { v: FinansVerisi; alacaklar: AlacakSatiri[]; sozlesmeId: string; cariYonetir: boolean }) {
  const s = v.sozlesmeler.find((x) => x.id === sozlesmeId);
  const musteri = s ? v.musteriler.find((m) => m.id === s.party_id) : null;
  const kalemler = alacaklar.filter((a) => a.contractId === sozlesmeId);
  const taksitler = kalemler.filter((a) => a.tur === "taksit" || a.tur === "plansiz");
  const ekler = kalemler.filter((a) => a.tur === "ek_hizmet");
  const kalan = kalemler.reduce((t, a) => t + a.kalan, 0);
  const birim = s?.currency || "TRY";
  const taksitKimlikleri = new Set(v.taksitler.filter((t) => t.payment_plans?.contract_id === sozlesmeId).map((t) => t.id));
  const gecmis = v.kayitlar.filter((k) => k.contract_id === sozlesmeId || (k.uygulanan_taksit_id && taksitKimlikleri.has(k.uygulanan_taksit_id)))
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at));
  const imzali = s && ["signed", "completed"].includes(s.status);
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={ALACAK_OLAYI} baslangicAcik kompakt basaridaAcikKal title={s ? `Alacak · ${s.contract_no}` : "Alacak detayı"}>
      <CekmeceAdresi olay={ALACAK_OLAYI} degiskenler={["alacak"]} />
      {!s ? <p className="fn-bos">Sözleşme bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece">
          <section className="fn-bolum" aria-label="Sözleşme">
            <dl className="fn-bilgi">
              <dt>Müşteri</dt><dd>{musteri ? <Link className="fn-kaynak" href={musteriAdresi(musteri.id, "ekstre")}>{musteri.name}</Link> : "—"}</dd>
              <dt>Sözleşme</dt><dd><Link className="fn-kaynak" href={`/panel/crm/contracts/${s.id}`}>{s.contract_no} · {s.title}</Link></dd>
              <dt>İmza</dt><dd>{gunYaz(s.signed_at)}</dd>
              <dt>Sözleşme tutarı</dt><dd>{tl(s.amount, birim)}</dd>
              {s.workflow_id ? <><dt>Bağlı iş</dt><dd><Link className="fn-kaynak" href={`/panel/operations/${s.workflow_id}`}>İş detayı</Link></dd></> : null}
            </dl>
            <p className="fn-toplam">Kalan <strong>{tl(kalan, birim)}</strong></p>
          </section>
          <section className="fn-bolum" aria-labelledby="fn-al-plan">
            <h3 id="fn-al-plan">Taksit planı</h3>
            <KalemTablosu satirlar={taksitler} bos="Sözleşmenin ödeme planı yok." />
          </section>
          <section className="fn-bolum" aria-labelledby="fn-al-ek">
            <h3 id="fn-al-ek">Ek hizmetler</h3>
            <KalemTablosu satirlar={ekler} bos="Ek hizmet yok." />
          </section>
          <section className="fn-bolum" aria-labelledby="fn-al-gecmis">
            <h3 id="fn-al-gecmis">Geçmiş</h3>
            {gecmis.length === 0 ? <p className="fn-bos">Bu sözleşmeye bağlı hareket yok.</p> : (
              <table className="fn-mini"><tbody>
                {gecmis.map((k) => (
                  <tr key={k.id}>
                    <td>{gunYaz(k.transaction_date)}</td>
                    <td>{k.entry_type === "credit" ? `Tahsilat · ${odemeYontemiAdi(k.odeme_yontemi)}` : k.source_type === "adjustment" ? "İade" : k.description ?? "Borç"}</td>
                    <td className="fn-sag">{k.entry_type === "credit" ? "−" : "+"}{tl(k.amount, k.currency)}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
            <p className="fn-not">Kaleme bağlanmadan girilen tahsilatlar müşterinin açık kalemlerine vade sırasıyla dağıtılır.</p>
          </section>
          {cariYonetir && imzali && musteri ? (
            <>
              <section className="fn-bolum" aria-labelledby="fn-al-tahsil">
                <h3 id="fn-al-tahsil">Tahsilat kaydet</h3>
                {kalan <= 0 ? <p className="fn-bos">Bu sözleşmede kalan alacak yok.</p> : (
                  <TahsilatFormu partyId={musteri.id} bugun={v.bugun} kalemler={kalemler.filter((a) => a.kalan > 0)} />
                )}
              </section>
              <section className="fn-bolum" aria-labelledby="fn-al-ekh">
                <h3 id="fn-al-ekh">Ek hizmet ekle</h3>
                {birim !== "TRY" ? <p className="fn-not">Sözleşme TRY dışında; ek hizmet eklenemiyor.</p> : (
                  <form action={ekHizmetEkle} className="panel-form kayit-formu">
                    <IstekAnahtari />
                    <input type="hidden" name="contract_id" value={s.id} />
                    <Girdi etiket="Hizmet adı" name="ad" required minLength={2} maxLength={200} />
                    <Girdi etiket="Tutar (₺)" name="tutar" required inputMode="decimal" autoComplete="off" placeholder="0,00" />
                    <Girdi etiket="Vade" name="vade" type="date" required defaultValue={v.bugun} />
                    <p className="fn-not">Ek hizmet imzalı planı değiştirmez; aynı sözleşmeye bağlı ayrı alacak olarak eklenir.</p>
                    <div className="kayit-formu-eylem"><GonderDugmesi>Ek hizmeti ekle</GonderDugmesi></div>
                  </form>
                )}
              </section>
            </>
          ) : null}
        </div>
      )}
    </PanelDrawer>
  );
}

function KalemTablosu({ satirlar, bos }: { satirlar: AlacakSatiri[]; bos: string }) {
  if (satirlar.length === 0) return <p className="fn-bos">{bos}</p>;
  return (
    <table className="fn-mini">
      <thead><tr><th>Kalem</th><th>Vade</th><th className="fn-sag fn-mini-tutar">Tutar</th><th className="fn-sag">Kalan</th><th>Durum</th></tr></thead>
      <tbody>
        {satirlar.map((a) => (
          <tr key={a.id}>
            <td>{a.tur === "taksit" ? `${a.taksitNo}. taksit` : a.tur === "plansiz" ? "Plana girmemiş" : a.aciklama.replace(/^Ek hizmet · /, "")}</td>
            <td>{gunYaz(a.vade)}</td>
            <td className="fn-sag fn-mini-tutar">{tl(a.tutar, a.paraBirimi)}</td>
            {/* Telefonda Tutar sütunu gizlenir, tutar Kalan'ın altında küçük yazılır:
                Eskiden beş sütun 390px çekmeceye sığmıyor, Durum kesiliyordu. */}
            <td className="fn-sag">{tl(a.kalan, a.paraBirimi)}<span className="fn-mini-ek">/ {tl(a.tutar, a.paraBirimi)}</span></td>
            <td><FnDurum ton={durumTonu(a.durum)}>{ALACAK_DURUM_ADI[a.durum]}</FnDurum></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const YENI_OLAYI = "fn-tahsilat-yeni";
function YeniTahsilatCekmecesi({ v, alacaklar, secilen, mevcut }: { v: FinansVerisi; alacaklar: AlacakSatiri[]; secilen: string; mevcut: Record<string, string | undefined> }) {
  const acik = new Map<string, number>();
  for (const a of alacaklar) if (a.kalan > 0 && a.paraBirimi === "TRY") acik.set(a.partyId, (acik.get(a.partyId) ?? 0) + a.kalan);
  const adaylar = v.musteriler.filter((m) => acik.has(m.id)).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const musteri = adaylar.find((m) => m.id === secilen);
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={YENI_OLAYI} baslangicAcik kompakt title="Tahsilat kaydet">
      <CekmeceAdresi olay={YENI_OLAYI} degiskenler={["yeni", "secilen"]} />
      <div className="fn-cekmece">
        <form action={TAHSILATLAR} method="get" className="fn-suzgec" aria-label="Müşteri seçimi">
          {Object.entries(mevcut).map(([k, val]) => (val ? <input key={k} type="hidden" name={k} value={val} /> : null))}
          <input type="hidden" name="yeni" value="tahsilat" />
          <Secim etiket="Müşteri" name="secilen" defaultValue={musteri?.id ?? ""} otomatikGonder required>
            <option value="">Açık bakiyesi olan müşteriyi seçin</option>
            {adaylar.map((m) => <option key={m.id} value={m.id}>{m.name} · {tl(acik.get(m.id) ?? 0)}</option>)}
          </Secim>
          <noscript><button type="submit">Seç</button></noscript>
        </form>
        {adaylar.length === 0 ? <p className="fn-bos">Açık bakiyesi olan müşteri yok.</p> : musteri ? (
          <TahsilatFormu partyId={musteri.id} bugun={v.bugun} kalemler={alacaklar.filter((a) => a.partyId === musteri.id && a.kalan > 0)} />
        ) : null}
      </div>
    </PanelDrawer>
  );
}
