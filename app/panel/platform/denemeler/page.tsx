import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { productName, PRODUCTS, type ProductCode } from "@/lib/products";
import { todayInIstanbul, istanbulMidnight } from "@/lib/istanbul-date";
import { simdiAn } from "@/lib/portal-ziyareti";
import { KonsolArac, KonsolOzetDugmesi, ozetAdresi } from "../konsol-liste";
import { IstatistikKarti } from "../../crm/istatistik-karti";
import { TalepAkis } from "../../crm/kayit-detay/kayit-akis";
import { MobilSatir } from "../../crm/table-cells";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { KBos, KKisi, KNot } from "../konsol-ui";
import { konsolAlaniniAc } from "../konsol-alani";
import { sayi, tarihSaat } from "../bicim";
import { denemeDurumu, denemeSatirlari, type DenemeKaydi } from "@/lib/konsol/denemeler";
import "../platform.css";
import "../konsol-ui.css";
import "../konsol-liste.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../hr/hr.css";
import "../finans.css";

export const metadata: Metadata = { title: "Denemeler", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/*
  DENEMELER (30.11.2026, referans paket: Müşteriler → Denemeler).

  Deneme kayıtları üç tabloya dağılmıştı ve hiçbir ekran üçünü birden
  göstermiyordu: çekirdek lisans (organization_licenses), ek ürün
  lisansı (organization_product_licenses) ve bireysel abone
  (product_subscribers). "Hangi müşterinin denemesi yarın bitiyor"
  sorusunu yanıtlamak için Abonelikler'in durum süzgecine, Kurulumlar'a
  ve Bireysel abonelere ayrı ayrı bakmak gerekiyordu; bireysel
  abonelerin denemesi Abonelikler listesinde hiç yok.

  Ekran SALT OKUNUR. Deneme açmak ve süresini değiştirmek müşterinin
  kendi kartında (lisans formu) ve ürün planında (trial_days) kalıyor —
  iki yerden yazılan bir süre, hangisinin geçerli olduğunu kimseye
  söylemez. Buradaki kolon "yapılandırılmış süre"yi ürün planından
  okuyup yazıyor.

  Kapanış ANI kayıttan geliyor (`trial_ends_at`), hesaplanmıyor: ürün
  erişimi o damgaya bakıyor (lib/abonelik-donemi.ts) ve ekranda başka
  bir an yazmak kullanıcıya yanlış gün söylerdi.

  Satırlar sayfalı okunuyor (AGENTS.md satır tavanı); sayım da aynı
  listeden, ayrı bir sorgudan değil.
*/
/*
  "Kapanış anı yok" KENDİ SEKMESİ ve yalnızca kayıt varken çiziliyor.
  Üç sekmeyle (süren / geçmiş / hepsi) sayılar TOPLANMIYORDU: damgası
  olmayan kayıt ilk ikisinin hiçbirine girmediği için "5 + 2 = 8"
  yazıyordu ve sağdaki kartın saydığı kayda gidecek hiçbir bağlantı
  yoktu.
*/
const DURUMLAR = [
  { kod: "suren", ad: "Süren" },
  { kod: "biten", ad: "Süresi geçmiş" },
  { kod: "damgasiz", ad: "Kapanış anı yok" },
  { kod: "hepsi", ad: "Hepsi" },
] as const;
type DurumKodu = (typeof DURUMLAR)[number]["kod"];

export default async function DenemelerSayfasi({ searchParams }: { searchParams: Promise<{ durum?: string; ozet?: string }> }) {
  const { isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "musteriler");
  const { durum: istenen, ozet } = await searchParams;
  const ozetAcik = ozet === "1";
  const secili: DurumKodu = DURUMLAR.some((d) => d.kod === istenen) ? (istenen as DurumKodu) : "suren";

  const admin = createAdminClient();
  if (!admin) {
    return <main className="plt talep cari ekip liste-sayfa">
      <KNot ton="uyari">Sunucu anahtarı tanımlı olmadığı için deneme kayıtları okunamıyor — &quot;deneme yok&quot; demek değil.</KNot>
    </main>;
  }

  const [kurumlar, cekirdek, urunLisanslari, aboneler, planlar] = await Promise.all([
    tumSatirlar<{ id: string; name: string; display_name: string | null; kind: string | null }>("kurumlar", (bas, son) =>
      admin.from("organizations").select("id,name,display_name,kind").order("id").range(bas, son)),
    tumSatirlar<{ organization_id: string; license_status: string | null; trial_ends_at: string | null }>("çekirdek lisanslar", (bas, son) =>
      admin.from("organization_licenses").select("organization_id,license_status,trial_ends_at").eq("license_status", "trialing").order("organization_id").range(bas, son)),
    tumSatirlar<{ organization_id: string; product: string; status: string | null; trial_ends_at: string | null; created_at: string | null }>("ürün lisansları", (bas, son) =>
      admin.from("organization_product_licenses").select("organization_id,product,status,trial_ends_at,created_at").eq("status", "trialing").order("organization_id").order("product").range(bas, son)),
    tumSatirlar<{ id: string; email: string; full_name: string | null; product: string; status: string | null; trial_ends_at: string | null; created_at: string | null; kurum_id: string | null }>("bireysel aboneler", (bas, son) =>
      admin.from("product_subscribers").select("id,email,full_name,product,status,trial_ends_at,created_at,kurum_id").eq("status", "trialing").order("id").range(bas, son)),
    tumSatirlar<{ product: string; trial_days: number | null }>("ürün planları", (bas, son) =>
      admin.from("product_plans").select("product,trial_days").order("product").range(bas, son)),
  ]);

  /* Arvo'nun kendi kurumları (kind = internal) listede yok: kendi
     denemesini takip etmek diye bir şey yok. */
  const kurumAdi = new Map(kurumlar.filter((k) => k.kind !== "internal").map((k) => [k.id, k.display_name || k.name]));
  const denemeGunu = new Map(planlar.map((p) => [p.product, p.trial_days ?? null]));

  /* Şimdiki an bileşen gövdesinde okunmuyor (react-hooks/purity): sunucu
     bileşeni istek başına bir kez çiziliyor ama kural çağrıyı gövdede
     görmek istemiyor; yardımcı lib/portal-ziyareti.ts'te, tek yerde. */
  const simdi = simdiAn();
  const bugun = todayInIstanbul();
  /* Gün sınırı Türkiye saatine göre: UTC'de 21:00'den sonra iki takvim ayrışıyor. */
  const gunSonu = istanbulMidnight(bugun).getTime() + 86_400_000;

  const kayitlar: DenemeKaydi[] = denemeSatirlari({
    cekirdek: cekirdek.map((c) => ({ kurumId: c.organization_id, bitis: c.trial_ends_at })),
    urunler: urunLisanslari.map((l) => ({ kurumId: l.organization_id, urun: l.product, bitis: l.trial_ends_at, baslangic: l.created_at })),
    aboneler: aboneler.filter((a) => !a.kurum_id).map((a) => ({ id: a.id, ad: a.full_name?.trim() || a.email, urun: a.product, bitis: a.trial_ends_at, baslangic: a.created_at })),
    kurumAdi,
  });

  const liste = kayitlar.filter((k) => secili === "hepsi" || denemeDurumu(k.bitis, simdi) === secili);
  const sayim = {
    suren: kayitlar.filter((k) => denemeDurumu(k.bitis, simdi) === "suren").length,
    biten: kayitlar.filter((k) => denemeDurumu(k.bitis, simdi) === "biten").length,
    damgasiz: kayitlar.filter((k) => denemeDurumu(k.bitis, simdi) === "damgasiz").length,
    hepsi: kayitlar.length,
  } satisfies Record<DurumKodu, number>;
  const bugunBitiyor = kayitlar.filter((k) => k.bitis && Date.parse(k.bitis) >= simdi && Date.parse(k.bitis) < gunSonu).length;
  const damgasiz = sayim.damgasiz;
  /* Boş sekme çizilmiyor; seçili olan (doğrudan bağlantı) her zaman çizilir. */
  const sekmeler = DURUMLAR.filter((d) => d.kod !== "damgasiz" || sayim.damgasiz > 0 || secili === "damgasiz");
  const urunSayilari = PRODUCTS
    .map((u) => ({ ad: u.name, adet: kayitlar.filter((k) => k.urun === u.code).length }))
    .filter((s) => s.adet);

  const adres = (kod: DurumKodu) => `/panel/platform/denemeler${kod === "suren" ? "" : `?durum=${kod}`}`;

  return <main className="plt talep cari ekip talepler liste-sayfa">
    <div className="kl-duzen" data-secim="yok" data-ozet={ozetAcik ? "acik" : "kapali"}>
      <section className="kl-liste" aria-label={DURUMLAR.find((d) => d.kod === secili)?.ad ?? "Denemeler"}>
        <header className="talep-bas">
          <div className="talep-bas-metin">
            <small className="panel-kicker"><Link href="/panel/platform/musteriler">MÜŞTERİLER</Link></small>
            <h1>Denemeler</h1>
          </div>
          <div className="talep-bas-eylem">
            <KonsolOzetDugmesi acik={ozetAcik} adres={ozetAdresi(adres(secili), ozetAcik)} />
          </div>
        </header>
        <KonsolArac
          segment={
            <nav className="kl-sekme" aria-label="Deneme durumu">
              {sekmeler.map((d) => (
                <Link key={d.kod} href={adres(d.kod)} className={secili === d.kod ? "is-active" : undefined} aria-current={secili === d.kod ? "page" : undefined}>
                  {d.ad} <small>{sayi(sayim[d.kod])}</small>
                </Link>
              ))}
            </nav>
          }
        />
        <div className="kl-liste-govde">
          {liste.length ? (
            <div className="talep-tablo">
              <table className="crm-data-table">
                <thead><tr><th>Müşteri</th><th>Ürün</th><th className="crm-col-date">Kapanış</th><th>Kalan</th><th>Durum</th><th></th></tr></thead>
                <tbody>
                  {liste.map((k) => {
                    const durum = denemeDurumu(k.bitis, simdi);
                    const rozet = durum === "suren"
                      ? { etiket: "Deneme sürüyor", ton: "info" as const }
                      : durum === "biten"
                      ? { etiket: "Süresi geçti", ton: "warning" as const }
                      : { etiket: "Kapanış anı yok", ton: "warning" as const };
                    /* Kalan gün Türkiye gününe göre: iki taraf aynı sınırı
                       kullanmazsa "bugün biten" bir deneme "yarın" görünür. */
                    const kalan = k.bitis ? Math.ceil((Date.parse(k.bitis) - simdi) / 86_400_000) : null;
                    const kalanYazi = kalan === null ? "—" : kalan > 0 ? `${sayi(kalan)} gün` : kalan === 0 ? "bugün" : `${sayi(-kalan)} gün geçti`;
                    const gun = denemeGunu.get(k.urun);
                    return (
                      <tr key={k.anahtar}>
                        <td data-label="Müşteri"><KKisi ad={k.musteri} alt={k.tur === "bireysel" ? "Bireysel abone" : "Kurumsal"} href={k.baglanti} tur={k.tur} /></td>
                        <td data-label="Ürün">
                          <span className="crm-table-title">{productName(k.urun as ProductCode)}</span>
                          {gun ? <small>{sayi(gun)} günlük deneme</small> : null}
                        </td>
                        <td className="crm-col-date" data-label="Kapanış">{tarihSaat(k.bitis)}</td>
                        <td data-label="Kalan"><span className="crm-table-title">{kalanYazi}</span></td>
                        <td data-label="Durum"><span className="status-pill" data-tone={rozet.ton}>{rozet.etiket}</span></td>
                        <td className="crm-table-actions"><span className="crm-row-chevron" aria-hidden="true">›</span></td>
                        <MobilSatir href={k.baglanti} baslik={k.musteri} durum={rozet}
                          alt={[productName(k.urun as ProductCode), tarihSaat(k.bitis), kalanYazi]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama />
            </div>
          ) : (
            <KBos baslik={secili === "biten" ? "Süresi geçmiş deneme yok" : secili === "damgasiz" ? "Kapanış anı eksik kayıt yok" : "Süren deneme yok"}
              aciklama="Deneme, müşterinin kartındaki lisans formundan ya da bireysel abone kaydından açılıyor. Süresi ürün planındaki deneme günü kadar." />
          )}
        </div>
      </section>

      <aside className="kl-panel" aria-label="Deneme istatistikleri">
        <TalepAkis kimlik="deneme-sag" sinif="ek-sag" etiket="Deneme istatistikleri" sekmeler={["İstatistikler"]}>
          <IstatistikKarti
            kapsam="Arvo'nun kendi kurumları hariç; kapanış anı kayıttan (trial_ends_at)"
            kutular={[
              { ad: "Süren deneme", deger: sayi(sayim.suren), alt: bugunBitiyor ? `${sayi(bugunBitiyor)} tanesi bugün kapanıyor` : "ürün erişimi açık", ton: bugunBitiyor ? "uyari" : undefined },
              { ad: "Süresi geçmiş", deger: sayi(sayim.biten), alt: "ödemeye geçmedi", ton: sayim.biten ? "uyari" : undefined },
              /* Kapanış anı olmayan kayıt bir VERİ EKSİĞİ: erişim kapanma
                 anına bakıyor, damga yoksa deneme hiç bitmiyor. Sıfırsa
                 kutu yazılmıyor — her zaman görünen bir "0" uyarı değeri
                 kaybeder. */
              ...(damgasiz ? [{ ad: "Kapanış anı yok", deger: sayi(damgasiz), alt: "deneme kendiliğinden bitmez", ton: "uyari" as const }] : []),
            ]}
            gruplar={[{ baslik: "Ürüne göre", satirlar: urunSayilari }]}
          />
        </TalepAkis>
      </aside>
    </div>
  </main>;
}
