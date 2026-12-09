import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { DurumEtiketi, Girdi, DugmeBaglanti, TarihAlani } from "../../components/ui";
import { FormEylemi } from "../fn/form-eylemi";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { type AlacakSatiri, type FinansVerisi } from "@/lib/finans/veri";
import { ALACAK_DURUM_ADI } from "@/lib/finans/alacak";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { FnKartHatasi, IstekAnahtari, adresKur, durumTonu, gunYaz, tl } from "../fn/ortak";
import { TahsilatFormu } from "../fn/formlar";
import { MusteriArama, type MusteriKarti } from "../../components/musteri-arama";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { formatPhone } from "@/lib/format-phone";
import { CekmeceAdresi } from "../fn/istemci";
import { ekHizmetEkle } from "../fn/actions";
import { musteriAdresi, TAHSILATLAR } from "../fn/adresler";
import { TahsilatSekmeleri } from "../fn/bolum-sekmeleri";
import { FinansTablosu, durumEtiketTonu, listeAnahtari } from "../fn/liste/finans-tablosu";
import { DONEM_ADI, TAHSILAT_LISTE_DEGISKENLERI, TAHSILAT_SEKMELERI, VADE_ADI, tahsilatListesiBaglami, tahsilatParametreleri, tahsilatSatirlari } from "../fn/liste/tahsilat-listesi";
import { tahsilatlariYukle } from "../fn/liste/liste-actions";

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

  09.12.2026: liste CRM ve İşler'in ORTAK TABLOSUNDA (fn/liste/*; tablo
  "finans_alacaklar" ve "finans_tahsilatlar"): ortak süzgeç satırı
  (sekmeler + sayılar, Müşteri ve Vade/Dönem seçicileri, arama), sütun
  tercihleri, sıralama, kaydırdıkça yükleme, dişli ve sağ tık menüsü,
  para birimi başına toplam. Eskiden .fn-tablo + .fn-suzgec formu.
*/
type Sorgu = { sekme?: string; vade?: string; donem?: string; musteri?: string; ara?: string; sirala?: string; yon?: string; alacak?: string; yeni?: string; secilen?: string };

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
                    <TarihAlani etiket="Vade" name="vade" required defaultValue={v.bugun} />
                    <p className="fn-not">Ek hizmet imzalı planı değiştirmez; aynı sözleşmeye bağlı ayrı alacak olarak eklenir.</p>
                    <FormEylemi vazgec={false}>Ek hizmeti ekle</FormEylemi>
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
            <td><DurumEtiketi ton={durumEtiketTonu(durumTonu(a.durum))}>{ALACAK_DURUM_ADI[a.durum]}</DurumEtiketi></td>
          </tr>
        ))}
      </tbody>
    </table>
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
*/
function YeniTahsilatCekmecesi({ v, alacaklar, secilen, mevcut }: { v: FinansVerisi; alacaklar: AlacakSatiri[]; secilen: string; mevcut: Record<string, string | undefined> }) {
  const acik = alacaklar.filter((a) => a.kalan > 0);
  const bakiyeler = new Map<string, ReturnType<typeof birimToplamlari>>();
  for (const id of new Set(acik.map((a) => a.partyId))) bakiyeler.set(id, birimToplamlari(acik.filter((a) => a.partyId === id), (a) => a.paraBirimi, (a) => a.kalan));
  const adaylar = v.musteriler.filter((m) => bakiyeler.has(m.id)).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const kart = (m: (typeof adaylar)[number]): MusteriKarti => ({ id: m.id, ad: m.name, telefon: m.phone ? formatPhone(m.phone) : null, eposta: m.email, ek: (bakiyeler.get(m.id) ?? []).map((x) => tl(x.tutar, x.birim)) });
  const musteri = adaylar.find((m) => m.id === secilen);
  const temel = adresKur(TAHSILATLAR, mevcut, { yeni: "tahsilat", secilen: null });
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" acmaOlayi={YENI_OLAYI} baslangicAcik kompakt title="Tahsilat kaydet">
      <CekmeceAdresi olay={YENI_OLAYI} degiskenler={["yeni", "secilen"]} />
      <div className="fn-cekmece">
        {musteri ? (
          <>
            <section className="musteri-sorgu musteri-arama" aria-label="Seçili müşteri">
              <div className="os5-alan">
                <span className="os5-etiket">Müşteri<span className="os5-zorunlu" aria-hidden="true">*</span></span>
                <div className="musteri-kart is-secili">
                  <span className="musteri-avatar" aria-hidden="true">{musteri.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("")}</span>
                  <span className="musteri-kart-govde"><b>{musteri.name}</b><small>{kart(musteri).telefon ? <span>{kart(musteri).telefon}</span> : null}{musteri.email ? <span>{musteri.email}</span> : null}</small></span>
                  <span className="musteri-arama-ek">{kart(musteri).ek?.map((x) => <b key={x}>{x}</b>)}</span>
                  <Link className="fn-kaynak" href={temel}>Değiştir</Link>
                </div>
              </div>
            </section>
            <TahsilatFormu partyId={musteri.id} bugun={v.bugun} kalemler={acik.filter((a) => a.partyId === musteri.id)} vazgec />
          </>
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
