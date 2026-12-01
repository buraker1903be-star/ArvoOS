import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { arvolabConfigured, arvolabKrediDurumu } from "@/lib/arvolab";
import { paketLimitleriOku } from "../paket-limitleri-oku";
import { KREDI_PAKETLERI } from "@/lib/ai-kredi-paketleri";
import { KREDI_KARAKTERI } from "@/lib/urun-kullanimi";
import { KonsolArac, KonsolOzetDugmesi, ozetAdresi } from "../konsol-liste";
import { IstatistikKarti } from "../../crm/istatistik-karti";
import { TalepAkis } from "../../crm/kayit-detay/kayit-akis";
import { MobilSatir } from "../../crm/table-cells";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { KBos, KKisi, KNot } from "../konsol-ui";
import { konsolAlaniniAc } from "../konsol-alani";
import { PAKET_ADI, para, sayi, tarih } from "../bicim";
import { krediSatirlari, type KrediSatiri } from "@/lib/konsol/krediler";
import { sayfaNumarasi } from "@/lib/liste-sayfalama";
import "../platform.css";
import "../konsol-ui.css";
import "../konsol-liste.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../hr/hr.css";
import "../finans.css";

export const metadata: Metadata = { title: "ArvoLab Kredileri", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/*
  ARVOLAB KREDİLERİ (30.11.2026, referans paket: Ürünler → ArvoLab
  Kredileri).

  Kredi üç ayrı yerde duruyordu ve hiçbir ekran üçünü yan yana
  göstermiyordu: paketin aylık hakkı ArvoOS'ta (platform_paket_limitleri
  .ai_credit_limit), satılan ek krediler sipariş kaydında
  (ai_credit_orders) ve GERÇEK bakiye ArvoLab'ın kendi projesinde
  (arvoos_ai_kredi_durumu). "Bu müşterinin kredisi bitmek üzere mi"
  sorusunu yanıtlamak için müşteri kartını açıp köprüye tek tek sormak
  gerekiyordu.

  CANLI BAKİYE YALNIZCA GÖRÜNEN SATIRLAR İÇİN okunuyor. ArvoLab'ın
  fonksiyonu tek kurum alıyor (toplu okuma YOK — teslim notunda eksik
  entegrasyon olarak yazılı); bütün listeyi her açılışta sormak kurum
  sayısı kadar ayrı istek demekti. Bu yüzden liste sayfalı ve sayfa
  boyu bilerek küçük.

  ULAŞILAMAZSA "—", SIFIR DEĞİL. "0 kredi" yazmak, hiç kullanmamış
  kurumla köprüsü kopmuş kurumu aynı gösterir ve ikincisinde müşteri
  ihtiyacı yokken kredi satın alırdı (lib/arvolab.ts ile aynı ilke).

  Ekran salt okunur: kredi yükleme ödemeyle oluyor
  (lib/ai-kredi-yukleme.ts), paketin hakkı Ücret ve Paketler'de.
*/
/* Canlı bakiye satır başına bir köprü isteği; sayfa boyu onun için küçük. */
const SAYFA_BOYU = 25;

export default async function KredilerSayfasi({ searchParams }: { searchParams: Promise<{ sayfa?: string; ozet?: string }> }) {
  const { isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "urunler");
  const { sayfa, ozet } = await searchParams;
  const ozetAcik = ozet === "1";
  const sayfaNo = sayfaNumarasi(sayfa);

  const admin = createAdminClient();
  if (!admin) {
    return <main className="plt talep cari ekip liste-sayfa">
      <KNot ton="uyari">Sunucu anahtarı tanımlı olmadığı için kredi kayıtları okunamıyor — &quot;kredi yok&quot; demek değil.</KNot>
    </main>;
  }

  const [lisanslar, kurumlar, siparisler, limitler] = await Promise.all([
    tumSatirlar<{ organization_id: string; status: string | null }>("ArvoLab lisansları", (bas, son) =>
      admin.from("organization_product_licenses").select("organization_id,status").eq("product", "arvolab").order("organization_id").range(bas, son)),
    tumSatirlar<{ id: string; name: string; display_name: string | null; kind: string | null; plan_code: string | null }>("kurumlar", (bas, son) =>
      admin.from("organizations").select("id,name,display_name,kind,plan_code").order("id").range(bas, son)),
    /* Sipariş okuması bilerek SINIRSIZ: satılan kredinin toplamı tarihsel
       ve pencereyle daraltmak toplamı bozar (AGENTS.md "her sınırsız
       okuma hata değil"). Sipariş sayısı kurum sayısıyla aynı mertebede. */
    tumSatirlar<{ organization_id: string | null; kredi: number; loaded_at: string | null; created_at: string | null }>("kredi siparişleri", (bas, son) =>
      admin.from("ai_credit_orders").select("organization_id,kredi,loaded_at,created_at").order("organization_id").range(bas, son)),
    paketLimitleriOku(admin),
  ]);

  const satirlar: KrediSatiri[] = krediSatirlari({
    lisanslar: lisanslar.map((l) => ({ kurumId: l.organization_id, durum: l.status })),
    kurumlar: kurumlar
      .filter((k) => k.kind !== "internal")
      .map((k) => ({ id: k.id, ad: k.display_name || k.name, paket: k.plan_code })),
    siparisler: siparisler.map((s) => ({ kurumId: s.organization_id, kredi: Number(s.kredi), yuklendi: s.loaded_at, olusturuldu: s.created_at })),
    paketHakki: (paket) => (paket && limitler.limitler[paket] ? limitler.limitler[paket].aiCreditLimit : null),
  });

  const sonSayfa = Math.max(1, Math.ceil(satirlar.length / SAYFA_BOYU));
  /* Aralık dışı sayfa ilk sayfaya düşüyor; bayat bir yer imi çökme değil. */
  const gecerliSayfa = Math.min(sayfaNo, sonSayfa);
  const sayfaSatirlari = satirlar.slice((gecerliSayfa - 1) * SAYFA_BOYU, gecerliSayfa * SAYFA_BOYU);

  /*
    Canlı bakiye: yalnızca bu sayfanın satırları. Köprü kapalıysa hiç
    istek yapılmıyor (arvolabConfigured) — ekran bunu ayrıca yazıyor,
    çünkü "ulaşılamadı" ile "yapılandırılmadı" aynı şey değil.
  */
  const kopruAcik = arvolabConfigured();
  const bakiyeler = kopruAcik
    ? new Map(await Promise.all(sayfaSatirlari.map(async (s) => [s.kurumId, await arvolabKrediDurumu(s.kurumId)] as const)))
    : new Map<string, Awaited<ReturnType<typeof arvolabKrediDurumu>>>();
  const okunamayan = kopruAcik ? sayfaSatirlari.filter((s) => !bakiyeler.get(s.kurumId)).length : sayfaSatirlari.length;

  const bekleyen = satirlar.reduce((t, s) => t + s.bekleyenKredi, 0);
  const satilan = satirlar.reduce((t, s) => t + s.yuklenenKredi, 0);
  const adres = (p: number) => `/panel/platform/krediler${p > 1 ? `?sayfa=${p}` : ""}`;

  return <main className="plt talep cari ekip talepler liste-sayfa">
    <div className="kl-duzen" data-secim="yok" data-ozet={ozetAcik ? "acik" : "kapali"}>
      <section className="kl-liste" aria-label="ArvoLab kredileri">
        <header className="talep-bas">
          <div className="talep-bas-metin">
            <small className="panel-kicker"><Link href="/panel/platform/urunler">ÜRÜNLER</Link></small>
            <h1>ArvoLab Kredileri</h1>
          </div>
          <div className="talep-bas-eylem">
            <KonsolOzetDugmesi acik={ozetAcik} adres={ozetAdresi(adres(gecerliSayfa), ozetAcik)} />
          </div>
        </header>
        <KonsolArac />
        <div className="kl-liste-govde">
          {!kopruAcik ? (
            <KNot ton="uyari">
              ArvoLab köprüsü yapılandırılmamış (ortam değişkenleri eksik): aylık kalan ve ek bakiye okunamıyor.
              Paket hakkı ve satılan krediler ArvoOS kaydından, onlar yerinde.
            </KNot>
          ) : okunamayan ? (
            <KNot ton="uyari">
              Bu sayfadaki {sayi(okunamayan)} kurumun bakiyesi ArvoLab&apos;dan okunamadı; o satırlarda &quot;—&quot; yazıyor.
              &quot;0 kredi&quot; demek değil.
            </KNot>
          ) : null}

          {sayfaSatirlari.length ? (
            <div className="talep-tablo">
              <table className="crm-data-table">
                <thead><tr>
                  <th>Müşteri</th><th>Paket</th>
                  <th className="crm-col-amount">Aylık hak</th>
                  <th className="crm-col-amount">Aylık kalan</th>
                  <th className="crm-col-amount">Ek bakiye</th>
                  <th className="crm-col-amount">Satın alınan</th>
                  <th></th>
                </tr></thead>
                <tbody>
                  {sayfaSatirlari.map((s) => {
                    const canli = bakiyeler.get(s.kurumId) ?? null;
                    const href = `/panel/platform/musteriler/${s.kurumId}?pencere=lisanslar`;
                    const durum = s.bekleyenKredi
                      ? { etiket: `${sayi(s.bekleyenKredi)} kredi yüklenmedi`, ton: "warning" as const }
                      : s.durum === "trialing"
                      ? { etiket: "Deneme", ton: "info" as const }
                      : { etiket: "Açık", ton: "neutral" as const };
                    return (
                      <tr key={s.kurumId}>
                        <td data-label="Müşteri"><KKisi ad={s.ad} alt={s.durum === "trialing" ? "Deneme" : "ArvoLab lisansı"} href={href} /></td>
                        <td data-label="Paket"><span className="crm-table-title">{s.paket ? PAKET_ADI[s.paket] ?? s.paket : "—"}</span></td>
                        <td className="crm-col-amount" data-label="Aylık hak">
                          {s.paketHakki === null ? <span className="crm-table-sub">—</span> : <span className="crm-table-title">{sayi(s.paketHakki)}</span>}
                        </td>
                        <td className="crm-col-amount" data-label="Aylık kalan">
                          {canli?.aylikKalan === null || canli === null ? <span className="crm-table-sub">—</span> : <span className="crm-table-title">{sayi(canli.aylikKalan)}</span>}
                        </td>
                        <td className="crm-col-amount" data-label="Ek bakiye">
                          {canli === null ? <span className="crm-table-sub">—</span> : <span className="crm-table-title">{sayi(canli.ekBakiye)}</span>}
                        </td>
                        <td className="crm-col-amount" data-label="Satın alınan">
                          <span className="crm-table-title">{sayi(s.yuklenenKredi)}</span>
                          {s.sonYukleme ? <small>son {tarih(s.sonYukleme)}</small> : null}
                        </td>
                        <td className="crm-table-actions"><span className="crm-row-chevron" aria-hidden="true">›</span></td>
                        <MobilSatir href={href} baslik={s.ad} durum={durum}
                          alt={[
                            s.paket ? PAKET_ADI[s.paket] ?? s.paket : null,
                            s.paketHakki === null ? null : `aylık hak ${sayi(s.paketHakki)}`,
                            canli ? `kalan ${canli.aylikKalan === null ? "—" : sayi(canli.aylikKalan)} · ek ${sayi(canli.ekBakiye)}` : "bakiye okunamadı",
                          ]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama />
              {sonSayfa > 1 ? (
                <nav className="liste-sayfalar" aria-label="Sayfalar">
                  {gecerliSayfa > 1 ? <Link className="panel-secondary" href={adres(gecerliSayfa - 1)}>← Önceki</Link> : <span />}
                  <small>{gecerliSayfa} / {sonSayfa} · {sayi(satirlar.length)} müşteri</small>
                  {gecerliSayfa < sonSayfa ? <Link className="panel-secondary" href={adres(gecerliSayfa + 1)}>Sonraki →</Link> : <span />}
                </nav>
              ) : null}
            </div>
          ) : (
            <KBos baslik="ArvoLab lisansı olan müşteri yok"
              aciklama="Lisans müşterinin kartındaki Ürünler sekmesinden açılıyor. Kredi hakkı pakete bağlı; ek kredi ödemeyle yükleniyor." />
          )}
        </div>
      </section>

      <aside className="kl-panel" aria-label="Kredi istatistikleri">
        <TalepAkis kimlik="kredi-sag" sinif="ek-sag" etiket="Kredi istatistikleri" sekmeler={["İstatistikler"]}>
          <IstatistikKarti
            kapsam={`1 kredi = ${sayi(KREDI_KARAKTERI)} karakter · canlı bakiye yalnızca görünen sayfa için okunuyor`}
            kutular={[
              { ad: "ArvoLab müşterisi", deger: sayi(satirlar.length), alt: "lisansı olan kurum" },
              { ad: "Satılan ek kredi", deger: sayi(satilan), alt: "ArvoLab'a yüklendi" },
              ...(bekleyen ? [{ ad: "Yüklenmeyen kredi", deger: sayi(bekleyen), alt: "ödemesi alındı, ArvoLab'a geçmedi", ton: "uyari" as const }] : []),
            ]}
            gruplar={[{
              /* Paket fiyatları koddan (lib/ai-kredi-paketleri): üç sayı ve
                 nadiren değişiyor, ekranı buradan okumak katalogla tek
                 kaynak kalmasını sağlıyor.

                 ETİKET YALNIZCA FİYAT. İlk sürüm "₺499,00 · 1.000 kredi
                 ₺998,00" yazıyordu ve rota taraması kırpıldığını ölçtü
                 (76 px yer, 190 px metin): kartın sağ hücresi kısa bir
                 değer için, cümle için değil. 1.000 kredi başına
                 karşılaştırma paketin adında da yok — gerekirse Ücret
                 ve Paketler ekranında. */
              baslik: "Satılan kredi paketleri",
              satirlar: KREDI_PAKETLERI.map((p) => ({ ad: p.ad, adet: p.kredi, etiket: para(p.fiyat) })),
            }]}
          />
          {limitler.hata ? <KNot ton="uyari">Paket limitleri okunamadı ({limitler.hata}); aylık hak koddaki varsayılanlardan yazıldı.</KNot> : null}
        </TalepAkis>
      </aside>
    </div>
  </main>;
}
