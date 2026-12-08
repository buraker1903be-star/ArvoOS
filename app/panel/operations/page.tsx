import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { redirect } from "next/navigation";
import { formatPersonName } from "@/lib/format-name";
import { musteriMesajGondereni } from "@/lib/musteri-mesaji";
import { formatSubject } from "@/lib/table-format";
import { donemDegisimi, gunlukSeriDilimler } from "@/lib/gunluk-seri";
import { isErisimKipleri } from "@/lib/is-takibi";
import { simdi } from "../os/genel-bakis";
import { relativeTime } from "../crm/last-contact";
import type { KayitOzeti } from "../crm/kayit-menusu/tipler";
import { DugmeBaglanti, DurumEtiketi } from "../components/ui";
import { activeStatuses, dueBadge, surenStatuses, workflowStatusNames } from "./ops-shared";
import { isListesiBaglami, type IsListeParametreleri } from "./isler/is-listesi";
import { IsCekmecesi } from "./isler/is-cekmecesi";
import { IsCekmeceYonlendirici } from "./isler/cekmece-yonlendirici";
import { IsIslemleri } from "./isler/is-islemleri";
import { isPenceresiMi } from "./isler/is-pencereleri";
import { Ok, SorumluAtaDugmesi, TekrarDene, TerminSekmeleri } from "./genel-bakis-istemci";
import "./genel-bakis.css";

/*
  OPERASYON GENEL BAKIŞ (08.12.2026, onaylı mockup).

  Üstte dört özet kartı (Geciken işler, Bu hafta teslim, Sorumlu bekleyen,
  Okunmamış mesajı olan işler), altında iki satır: Termin takibi + Yeni devredilen
  işler, Müşteri mesajları + Tamamlanan aşamalar. Masaüstünde iki sütun,
  telefonda tek sütun.

  KART = AÇTIĞI LİSTE. Her özet kartı İşler listesinin bir süzgecini açıyor
  ve sayısı o listenin toplamı: sayı ve satırlar İşler listesinin kendi
  süzgecinden (is-listesi.tsx → adresSayisi / adresSatirlari, işlev
  operasyon_is_suz, RLS: kullanıcının görebildiği işler — satış
  temsilcisinin takip ettiği işler dahil). Eskiden sayılar ayrı bir özet
  işlevinden geliyordu ve ölçütleri listeninkinden farklıydı: "termin
  yakın" 7 günlük pencereydi, ?termin=bu-hafta pazara kadar süzüyor;
  "planlanan atanmamış" ek sorumluyu görmüyordu, ?sorumlu=atanmamis
  görüyor. Kart bir sayı deyip liste başka sayıda satır açabiliyordu. Özet işlevi (operasyon_genel_bakis_ozeti)
  artık yalnızca 14 günlük grafiğin dilimleri için okunuyor.

  HER KART KENDİ HATASIYLA. Okumalardan biri düşerse yalnızca o kart
  "yüklenemedi · Tekrar dene" der; boş cümlesi ("Geciken iş yok") ancak
  sorgu BAŞARIYLA boş döndüğünde yazılır. Eskiden genel bakışta iş ya da
  mesaj okuması düşünce bütün sayfa hata ekranına gidiyordu.

  Çekmeceler İşler listesinin çekmeceleri: müşteri mesajı önizlemesi
  ?is=<id>&pencere=mesajlar ile o işin mesaj çekmecesini burada açar,
  "Sorumlu ata" ortak atama çekmecesini (yetkisi olana; takipçiye çizilmez).
*/

type IsSatiri = { id: string; title: string; customer_name: string | null; status: string; due_date: string | null; created_at: string; assigned_employee_id: string | null };
type MesajSatiri = {
  id: string; workflow_id: string; sender_name: string | null; body: string; created_at: string;
  operation_workflows: { id: string; title: string; customer_name: string | null } | { id: string; title: string; customer_name: string | null }[] | null;
};
type Okuma<T> = { veri: T; hata: false } | { veri: null; hata: true };

const ISLER = "/panel/operations/isler";
const SATIR = 5;
/* Mesaj ÖNİZLEME penceresi; kartın sayısı buradan değil listenin süzgecinden. */
const MESAJ_ONIZLEME = 200;
const IS_SUTUNLARI = "id,title,customer_name,status,due_date,created_at,assigned_employee_id";

const listeAdresi = (p: IsListeParametreleri) => {
  const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]);
  return q.size ? `${ISLER}?${q.toString()}` : ISLER;
};

/** Supabase hata fırlatmıyor, `error`a yazıyor; ikisini de karta "okunamadı" olarak çevirir. */
async function oku<T>(sorgu: PromiseLike<{ data?: unknown; count?: number | null; error: { message: string } | null }>, al: (s: { data?: unknown; count?: number | null }) => T, ad: string): Promise<Okuma<T>> {
  try {
    const sonuc = await sorgu;
    if (sonuc.error) { console.error(`[operasyon-genel-bakis] ${ad} okunamadı: ${sonuc.error.message}`); return { veri: null, hata: true }; }
    return { veri: al(sonuc), hata: false };
  } catch (hata) {
    console.error(`[operasyon-genel-bakis] ${ad} okunamadı:`, hata);
    return { veri: null, hata: true };
  }
}
const sayiAl = (s: { count?: number | null }) => Number(s.count ?? 0);
const satirAl = <T,>(s: { data?: unknown }) => (s.data ?? []) as T[];

export default async function OperationsOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const tek = (ad: string) => { const d = params[ad]; return Array.isArray(d) ? d[0] : d; };
  // Eski bağlantılar (/panel/operations?arama=…&durum=…) işler tablosuna gider
  const legacy = new URLSearchParams();
  if (tek("arama")) legacy.set("arama", tek("arama")!);
  if (tek("durum")) legacy.set("durum", tek("durum")!);
  if (legacy.size) redirect(`${ISLER}?${legacy.toString()}`);
  const acikIs = tek("is");
  const acikPencere = tek("pencere");

  const b = await isListesiBaglami({}, { devirKumesi: true });
  const { context, employees, employeeMap, bugun, adresSayisi, adresSatirlari, devirOkumaHatasi } = b;
  const { supabase, membership, izin } = context;
  const orgId = membership.organization_id;

  const KARTLAR = {
    geciken: { termin: "geciken" },
    hafta: { termin: "bu-hafta" },
    sorumsuz: { sorumlu: "atanmamis" },
    mesaj: { mesaj: "yeni" },
    /* Yalnızca Operasyona devir kaydı olan planlanan işler (İşler ?kaynak=devir). */
    yeni: { durum: "planned", kaynak: "devir" },
    yaklasan: { termin: "7-gun" },
  } satisfies Record<string, IsListeParametreleri>;

  const [geciken, hafta, sorumsuz, mesajli, gecikenSatir, yaklasanSatir, yeniAtanmamis, yeniSon, mesajlar, ozet] = await Promise.all([
    oku(adresSayisi(KARTLAR.geciken), sayiAl, "Geciken işler"),
    oku(adresSayisi(KARTLAR.hafta), sayiAl, "Bu hafta teslim"),
    oku(adresSayisi(KARTLAR.sorumsuz), sayiAl, "Sorumlu bekleyen"),
    oku(adresSayisi(KARTLAR.mesaj), sayiAl, "Okunmamış mesaj"),
    // En çok geciken üstte.
    oku(adresSatirlari(KARTLAR.geciken, IS_SUTUNLARI).order("due_date", { ascending: true }).order("id").limit(SATIR), satirAl<IsSatiri>, "Geciken işler listesi"),
    /* Yaklaşan: bugünden 7 gün sonrasına, gecikmişler HARİÇ (onlar ilk sekmede). "Tümünü gör" aynı süzgeci açar (?termin=7-gun). */
    oku(adresSatirlari(KARTLAR.yaklasan, IS_SUTUNLARI).order("due_date", { ascending: true }).order("id").limit(SATIR), satirAl<IsSatiri>, "Yaklaşan işler listesi"),
    /* Yeni devredilen: yalnızca Operasyona devir kaydı olan planlanan işler
       (İşler ?durum=planned&kaynak=devir); sorumlu bekleyenler üstte. Eskiden
       (3ba65185) bütün planlanan işler geliyordu: elle açılan iş de "devredilen"
       görünüyordu. PostgREST "atanmış mı"ya göre sıralayamıyor; iki sorgu,
       sonra birleştirme. */
    oku(adresSatirlari({ ...KARTLAR.yeni, sorumlu: "atanmamis" }, IS_SUTUNLARI).order("created_at", { ascending: false }).limit(SATIR), satirAl<IsSatiri>, "Yeni devredilen işler"),
    oku(adresSatirlari(KARTLAR.yeni, IS_SUTUNLARI).order("created_at", { ascending: false }).limit(SATIR), satirAl<IsSatiri>, "Yeni devredilen işler"),
    /* Müşteri mesajları: kartın açtığı listeyle aynı küme — aktif işlerin
       okunmamış müşteri mesajları. !inner: işi RLS'te görünmeyen mesaj gelmez. */
    oku(supabase.from("customer_file_messages")
      .select("id,workflow_id,sender_name,body,created_at,operation_workflows!inner(id,title,customer_name,status)")
      .eq("organization_id", orgId).eq("sender_type", "customer").is("read_at", null)
      .in("operation_workflows.status", [...activeStatuses])
      .order("created_at", { ascending: false }).limit(MESAJ_ONIZLEME), satirAl<MesajSatiri>, "Müşteri mesajları"),
    oku(supabase.rpc("operasyon_genel_bakis_ozeti", { p_organization_id: orgId, p_aktif: [...activeStatuses], p_suren: [...surenStatuses] }),
      (s) => ((s.data ?? {}) as { seri?: { gun: string; adet: number }[] }).seri ?? [], "Tamamlanan aşamalar"),
  ]);

  const kisi = (id: string | null) => (id ? formatPersonName(employeeMap.get(id) ?? "Pasif personel") : null);

  /* Yeni devredilen işler: atanmamışlar önde, tekrarsız, en fazla SATIR. */
  if (devirOkumaHatasi) console.error(`[operasyon-genel-bakis] Yeni devredilen işler okunamadı: ${devirOkumaHatasi}`);
  const yeniHata = Boolean(devirOkumaHatasi) || yeniAtanmamis.hata || yeniSon.hata;
  const yeniIsler = yeniHata ? [] : [...new Map([...yeniAtanmamis.veri!, ...yeniSon.veri!].map((w) => [w.id, w])).values()].slice(0, SATIR);
  /* Ek sorumlular: "Atanmamış" yalnızca asıl ve ek sorumlu yoksa (listenin ?sorumlu=atanmamis kuralı); atama çekmecesi de mevcut ekibi bilmeli. */
  const yeniIdler = yeniIsler.map((w) => w.id);
  const [ekler, kipler] = await Promise.all([
    yeniIdler.length ? oku(supabase.from("operation_workflow_assignees").select("workflow_id,employee_id").in("workflow_id", yeniIdler), satirAl<{ workflow_id: string; employee_id: string }>, "Ek sorumlular") : Promise.resolve({ veri: [], hata: false } as Okuma<{ workflow_id: string; employee_id: string }[]>),
    /* Atama yetkisi rolden (operations.gorev.ata), iş başına kip RPC'den: takipçiye düğme çizilmez. */
    izin("operations.gorev.ata") && yeniIdler.length ? isErisimKipleri(supabase, yeniIdler).catch(() => new Map()) : Promise.resolve(new Map()),
  ]);
  const ekHaritasi = new Map<string, string[]>();
  for (const e of ekler.veri ?? []) ekHaritasi.set(e.workflow_id, [...(ekHaritasi.get(e.workflow_id) ?? []), e.employee_id]);
  const canAssign = izin("operations.gorev.ata");

  /* Mesajlar: iş başına tek satır (en son mesaj + o işteki okunmamış sayısı). */
  const konular = new Map<string, { son: MesajSatiri; adet: number }>();
  for (const m of mesajlar.veri ?? []) {
    const k = konular.get(m.workflow_id);
    if (k) k.adet += 1; else konular.set(m.workflow_id, { son: m, adet: 1 });
  }
  const konuListesi = [...konular.values()].slice(0, 4);

  const seri = ozet.hata ? null : gunlukSeriDilimler(ozet.veri!, simdi());
  const degisim = seri ? donemDegisimi(seri, { adet: "aşama", gun: seri.days.length }) : null;

  const terminListesi = (sonuc: Okuma<IsSatiri[]>, bos: string, ad: string) => sonuc.hata ? <KartHatasi ad={ad} /> : !sonuc.veri.length ? <p className="ogb-bos">{bos}</p> : (
    <div className="ogb-tablo" role="table" aria-label={ad}>
      <div className="ogb-tablo-bas" role="row"><span role="columnheader">İş</span><span role="columnheader">Sorumlu</span><span role="columnheader">Termin</span></div>
      {sonuc.veri.map((w) => {
        const rozet = dueBadge(w.due_date, bugun, w.status);
        return (
          <Link key={w.id} href={`/panel/operations/${w.id}`} className="ogb-tablo-satir" role="row">
            <span role="cell" className="ogb-is"><b title={w.title}>{formatSubject(w.title)}</b><small>{w.customer_name || "Kurum içi iş"}</small></span>
            <span role="cell" className="ogb-kisi">{kisi(w.assigned_employee_id) ?? "Atanmamış"}</span>
            <span role="cell"><DurumEtiketi ton={rozet.tone}>{rozet.label}</DurumEtiketi></span>
          </Link>
        );
      })}
    </div>
  );

  return (
    <main className="ogb">
      <header className="ogb-baslik">
        <h1>Operasyon Genel Bakış</h1>
        <DugmeBaglanti tur="ikincil" href={ISLER}><SimgeDis /> İşleri aç</DugmeBaglanti>
      </header>

      <section className="ogb-ozet" aria-label="Özet">
        <OzetKarti ad="Geciken işler" simge="saat" sonuc={geciken} href={listeAdresi(KARTLAR.geciken)} ton="tehlike" />
        <OzetKarti ad="Bu hafta teslim" simge="takvim" sonuc={hafta} href={listeAdresi(KARTLAR.hafta)} />
        <OzetKarti ad="Sorumlu bekleyen" simge="kisi" sonuc={sorumsuz} href={listeAdresi(KARTLAR.sorumsuz)} />
        <OzetKarti ad="Okunmamış mesajı olan işler" simge="zarf" sonuc={mesajli} href={listeAdresi(KARTLAR.mesaj)} />
      </section>

      <div className="ogb-izgara">
        <section className="ogb-kart" aria-labelledby="ogb-termin-baslik">
          <TerminSekmeleri sekmeler={[
            { kimlik: "geciken", etiket: "Geciken", href: listeAdresi({ ...KARTLAR.geciken, sirala: "teslim", yon: "artan" }), icerik: terminListesi(gecikenSatir, "Geciken iş yok.", "Geciken işler") },
            { kimlik: "yaklasan", etiket: "Yaklaşan", href: listeAdresi({ ...KARTLAR.yaklasan, sirala: "teslim", yon: "artan" }), icerik: terminListesi(yaklasanSatir, "Önümüzdeki 7 gün içinde teslimi olan iş yok.", "Yaklaşan işler") },
          ]} />
        </section>

        <section className="ogb-kart" aria-labelledby="ogb-yeni-baslik">
          <header className="ogb-kart-bas">
            <h2 id="ogb-yeni-baslik">Yeni devredilen işler</h2>
            <Link className="ogb-tumu" href={listeAdresi(KARTLAR.yeni)}>Tümünü gör <Ok /></Link>
          </header>
          {yeniHata ? <KartHatasi ad="Yeni devredilen işler" /> : !yeniIsler.length ? <p className="ogb-bos">Operasyona devredilmiş, başlamamış iş yok.</p> : (
            <div className="ogb-tablo ogb-tablo--yeni" role="table" aria-label="Yeni devredilen işler">
              <div className="ogb-tablo-bas" role="row"><span role="columnheader">İş / Organizasyon</span><span role="columnheader">Sorumlu</span><span role="columnheader"><span className="ogb-gizli">İşlem</span></span></div>
              {yeniIsler.map((w) => {
                const ekIdler = ekHaritasi.get(w.id) ?? [];
                const ekip = [...(w.assigned_employee_id ? [w.assigned_employee_id] : []), ...ekIdler.filter((id) => id !== w.assigned_employee_id)];
                const ad = kisi(w.assigned_employee_id) ?? (ekIdler[0] ? kisi(ekIdler[0]) : null);
                const atayabilir = canAssign && kipler.get(w.id) === "tam" && !ekip.length;
                const kayit: KayitOzeti = {
                  tur: "is", id: w.id, no: formatSubject(w.title), musteri: formatPersonName(w.customer_name) || "Kurum içi iş",
                  konu: workflowStatusNames[w.status] ?? w.status, detay: `/panel/operations/${w.id}`, talepId: "",
                  temsilciId: w.assigned_employee_id, isId: w.id, ekipIdleri: ekip,
                };
                return (
                  <div key={w.id} className="ogb-tablo-satir" role="row">
                    <span role="cell" className="ogb-is"><Link href={`/panel/operations/${w.id}`}><b title={w.title}>{formatSubject(w.title)}</b></Link><small>{w.customer_name || "Kurum içi iş"}</small></span>
                    <span role="cell" className="ogb-kisi" data-bos={ad ? undefined : ""}><i aria-hidden="true" />{ad ?? "Atanmamış"}</span>
                    <span role="cell" className="ogb-eylem">{atayabilir ? <SorumluAtaDugmesi kayit={kayit} /> : null}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="ogb-kart ogb-kart--mesaj" aria-labelledby="ogb-mesaj-baslik">
          <header className="ogb-kart-bas">
            <h2 id="ogb-mesaj-baslik">Müşteri mesajları</h2>
            <Link className="ogb-tumu" href={listeAdresi(KARTLAR.mesaj)}>Tümünü gör <Ok /></Link>
          </header>
          {mesajlar.hata ? <KartHatasi ad="Müşteri mesajları" /> : !konuListesi.length ? <p className="ogb-bos">Okunmamış müşteri mesajı yok.</p> : (
            <ul className="ogb-mesajlar">
              {konuListesi.map(({ son, adet }) => {
                const is = Array.isArray(son.operation_workflows) ? son.operation_workflows[0] : son.operation_workflows;
                return (
                  <li key={son.workflow_id}>
                    <Link href={`/panel/operations?is=${son.workflow_id}&pencere=mesajlar`} scroll={false} className="ogb-mesaj">
                      <i aria-hidden="true" />
                      <span className="ogb-mesaj-govde">
                        <span className="ogb-mesaj-ust"><b>{formatPersonName(musteriMesajGondereni(is?.customer_name, son.sender_name))}</b><small>{relativeTime(son.created_at)}</small></span>
                        <span className="ogb-mesaj-metin">{son.body}</span>
                        <small className="ogb-mesaj-is">{is ? formatSubject(is.title) : "İş"}{adet > 1 ? ` · ${adet} okunmamış` : ""}</small>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="ogb-kart-alt">
            <DugmeBaglanti tur="ikincil" href={listeAdresi(KARTLAR.mesaj)}><SimgeDis /> Mesajları aç</DugmeBaglanti>
          </div>
        </section>

        <section className="ogb-kart ogb-kart--grafik" aria-labelledby="ogb-grafik-baslik">
          <header className="ogb-kart-bas ogb-kart-bas--grafik">
            <div>
              <h2 id="ogb-grafik-baslik">Tamamlanan aşamalar</h2>
              <p>Son 14 gün{seri ? ` · ${seri.aralik}` : ""}</p>
            </div>
            {seri && degisim ? (
              <div className="ogb-grafik-toplam">
                <strong>{seri.total}</strong>
                <small data-ton={degisim.ton}>{degisim.metin}</small>
              </div>
            ) : null}
          </header>
          {!seri ? <KartHatasi ad="Tamamlanan aşamalar" /> : seri.total === 0 ? <p className="ogb-bos">Son 14 günde tamamlanan aşama yok.</p> : (
            <div className="ogb-cubuklar" role="img" aria-label={`Son 14 günde tamamlanan aşama: toplam ${seri.total}`}>
              {seri.days.map((gun) => (
                <div key={gun.key} className="ogb-cubuk" data-bugun={gun.isToday || undefined} title={`${gun.title}: ${gun.count} aşama`}>
                  <span className="ogb-cubuk-iz">
                    {/* Yalnızca en yüksek günün değeri yazılı (mockup); her günün sayısı ipucunda. */}
                    {gun.count && gun.count === seri.max ? <span className="ogb-cubuk-deger">{gun.count}</span> : null}
                    <span className="ogb-cubuk-dolgu" style={{ "--h": `${gun.count ? Math.max(4, ((gun.count / seri.max) * 100) * 0.86) : 0}%` } as CSSProperties} />
                  </span>
                  <small>{gun.day}</small>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {canAssign ? <IsIslemleri duzenleyebilir={false} atayabilir personeller={employees} /> : null}
      <IsCekmeceYonlendirici />
      {acikIs && isPenceresiMi(acikPencere) ? <IsCekmecesi key={`${acikIs}:${acikPencere}`} isId={acikIs} pencere={acikPencere} /> : null}
    </main>
  );
}

function OzetKarti({ ad, simge, sonuc, href, ton }: { ad: string; simge: SimgeAdi; sonuc: Okuma<number>; href: string; ton?: "tehlike" }) {
  if (sonuc.hata) {
    return (
      <div className="ogb-sayi" data-hata="">
        <span className="ogb-sayi-simge"><Simge ad={simge} /></span>
        <span className="ogb-sayi-metin"><span>{ad}</span><strong>—</strong></span>
        <span className="ogb-sayi-hata"><small role="status">Yüklenemedi</small><TekrarDene etiket={ad} /></span>
      </div>
    );
  }
  return (
    <Link href={href} className="ogb-sayi" data-ton={ton && sonuc.veri > 0 ? ton : undefined} aria-label={`${ad}: ${sonuc.veri}`}>
      <span className="ogb-sayi-simge"><Simge ad={simge} /></span>
      <span className="ogb-sayi-metin"><span>{ad}</span><strong>{sonuc.veri}</strong></span>
    </Link>
  );
}

function KartHatasi({ ad }: { ad: string }) {
  return (
    <div className="ogb-hata" role="status">
      <p><b>{ad} yüklenemedi.</b> Bağlantı ya da sunucu kaynaklı olabilir; sorun sürerse destek kaydı açın.</p>
      <TekrarDene etiket={ad} />
    </div>
  );
}

type SimgeAdi = "saat" | "takvim" | "kisi" | "zarf";
function Simge({ ad }: { ad: SimgeAdi }): ReactNode {
  const yol = {
    saat: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    takvim: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
    kisi: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
    zarf: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></>,
  }[ad];
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{yol}</svg>;
}

const SimgeDis = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
);
