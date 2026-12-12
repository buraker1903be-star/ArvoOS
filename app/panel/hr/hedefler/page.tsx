import Link from "next/link";
import type { ReactNode } from "react";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { TabloBasligi } from "../../crm/tablo/tablo-basligi";
import { siralamaCoz, sonrakiSiralama, type Sutun } from "@/lib/tablo-tercihleri";
import { DurumEtiketi, SekmeBaglantilari } from "../../components/ui";
import { MobilSatir } from "../../crm/table-cells";
import type { Metadata } from "next";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
/* Tutar Finans gösterimiyle (₺1.234,00): profil ve Prim Hesaplama da böyle yazıyor; eskiden burada kuruşsuz rapor biçimi vardı ve aynı rakam üç ekranda iki biçimde görünüyordu (11.12.2026). */
import { tl as money, gunYaz } from "@/app/panel/finance/fn/ortak";
import { paraBirimiCoz, paraYaz } from "@/lib/para";
import { ayinSonGunu } from "@/lib/rapor-donemi";
import { hedefGerceklesmesi, kapsamDisiSozlesmeler, type HedefSozlesmesi } from "@/lib/hedef-gerceklesmesi";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { ayEtiketi, aySecenekleri, gerceklesme } from "@/lib/personel-hedefi";
import { hedefKaldir, hedefleriOncekiAydanKopyala } from "../actions";
import { PanelDrawer } from "../../components/panel-drawer";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { TUR_ADI, type PrimTur } from "@/lib/prim-motoru";
import { HrIcon } from "../hr-icons";
import { HedefFormu, SatirHedefFormu, TopluHedefFormu, type HedefKisi, type MevcutHedefler } from "./hedef-formlari";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../crm/tablo/tablo-sutunlari.css";
import "../../finance/fn/finans.css";
import "./hedefler.css";

export const metadata: Metadata = { title: "Hedefler" };

/*
  AYLIK SATIŞ HEDEFLERİ (29.10.2026).

  Personel Performansı raporu "hedef verisi yok" diyordu ve hedefi
  girecek hiçbir yer yoktu (docs/RAPORLAMA-ASAMA-1.md §2.1). Hedef kişi ×
  ay başına bir satır (hr_personel_hedefleri); model yalnızca satış
  tutarı (₺) tutuyor.

  12.12.2026 — ONAYLI HEDEFLER TASARIMI:
  - Başlığın altında seçili ay ve özet cümlesi, altında dört özet kartı
    (Hedefi olan, Toplam hedef, Hedefe sayılan satış, Hedefi olmayan).
  - Dönem, ekip ve personel araması TEK süzgeç satırında; "Hedefi olan" /
    "Hedefi olmayan" aynı tablo alanında iki görünüm (?gorunum=hedefsiz).
    Eskiden ekran yalnızca hedef kayıtlarını listeliyordu; hedefi olmayan
    kişiyi görmek için ⋯ menüsündeki toplu formu açmak gerekiyordu.
  - Hedefi olmayan kişinin satırından doğrudan hedef girilir.
  - "Yeni hedef" ve "Toplu hedef girişi" aynı sağ çekmece; aynı kişi ve
    ay için hedef varsa tutarı görünür, düğme "Hedefi güncelle" olur.
  - Toplu girişte YALNIZCA değişen satırlar kaydedilir, boş kutu mevcut
    hedefi korur. Eskiden boş kutu hedefi siliyordu; kaldırmak artık
    açık bir işlem ("Hedefi kaldır").
  - Bağlı prim kuralları, temsilcisi doğrulanamayan ve dövizli
    sözleşmeler tablonun altındaki "Hesaplama kapsamı" bölümünde, sayıyla
    birlikte LİSTE olarak.

  TUTAR KUTUSU `type="number"` DEĞİL (AGENTS.md "Para kuruş cinsinden
  tamsayıdır"). GEÇMİŞ AY KAPATILMIYOR: ilk kurulumda geçmiş aylar da
  doldurulur ve ekran hangi ayı ölçtüğünü yazıyor.
*/

type Personel = { id: string; full_name: string; job_title: string | null; department_id: string | null; employment_status: string };
type KapsamSozlesmesi = HedefSozlesmesi & { id: string; contract_no: string | null; title: string | null; crm_opportunities: { customer_name: string | null } | { customer_name: string | null }[] | null };
type Arama = { ay?: string; ekip?: string; ara?: string; gorunum?: string; sirala?: string; yon?: string };

/** Kadroda çalışan herkes listede: kimin satış yaptığına kurum karar verir, program bir unvan listesi uydurmaz. */
const CALISAN = ["active", "on_leave"];

const basHarf = (ad: string) =>
  ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";
const kucuk = (s: string) => s.toLocaleLowerCase("tr-TR");
/* İmza bir AN; gün Türkiye saatiyle (gunYaz ilk on karakteri alıyor, UTC damgada gece 00:00–03:00 önceki güne düşerdi). */
const imzaGunu = (an: string | null) => (an ? gunYaz(todayInIstanbul(new Date(an))) : "—");
const yuzdeYaz = (y: number) => `%${y.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`;

function OzetKarti({ ad, deger, alt, simge, ton }: { ad: string; deger: ReactNode; alt?: ReactNode; simge: string; ton?: "basari" | "bilgi" }) {
  return (
    <div className="fn-sayi" data-ton={ton}>
      <span className="fn-sayi-simge"><HrIcon name={simge} size={18} /></span>
      <span className="fn-sayi-metin"><span>{ad}</span><strong>{deger}</strong>{alt ? <small>{alt}</small> : null}</span>
    </div>
  );
}

/** Boş görünüm tablonun TEK satırı; telefonda da aynı cümle. */
function BosSatir({ sutun, children }: { sutun: number; children: ReactNode }) {
  return <tr className="hedef-bos-satir"><td colSpan={sutun}>{children}</td></tr>;
}

export default async function HedeflerSayfasi({ searchParams }: { searchParams: Promise<Arama> }) {
  const { ay: istenenAy, ekip: istenenEkip = "", ara: istenenArama = "", gorunum: istenenGorunum, sirala, yon } = await searchParams;
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  const yonetir = izin("hr.hedef.yonet");
  const org = membership.organization_id;

  const bugun = todayInIstanbul();
  /* Üç ay geri, altı ay ileri: hedef gelecek aya konur, geçmiş ay yalnızca ilk kurulumda ya da düzeltme için gerekiyor. */
  const secenekler = aySecenekleri(bugun, 3, 6);
  const buAy = secenekler.find((a) => a.slice(0, 7) === bugun.slice(0, 7))!;
  /* Adresten gelen ay listede yoksa içinde bulunulan aya düşülüyor: elle yazılmış bir tarih için boş ekran, hedeflerin silindiği izlenimi verirdi. */
  const ay = istenenAy && secenekler.includes(istenenAy) ? istenenAy : buAy;
  const oncekiAy = secenekler[Math.max(0, secenekler.indexOf(ay) - 1)];
  const gorunum: "hedefli" | "hedefsiz" = istenenGorunum === "hedefsiz" ? "hedefsiz" : "hedefli";
  const arama = istenenArama.trim().slice(0, 80);

  /* Kurallar yalnızca görme yetkisi olana (Prim Kuralları sekmesiyle aynı). */
  const kuralGorur = izin("hr.prim.gor") || izin("hr.prim.kural.yonet");
  const ayDonemi = { startKey: ay, endKey: ayinSonGunu(Number(ay.slice(0, 4)), Number(ay.slice(5, 7))), key: "ay" };
  const genisBas = new Date(Date.parse(`${ayDonemi.startKey}T00:00:00Z`) - 86_400_000).toISOString();

  const [{ data: pVeri, error: pHata }, { data: hVeri, error: hHata }, { data: dVeri, error: dHata }, { data: kVeri, error: kHata }] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name,job_title,department_id,employment_status").eq("organization_id", org).order("full_name"),
    /* Ay listesindeki BÜTÜN aylar: çekmece, seçilen kişi ve dönem için kayıtlı hedefi sunucuya gitmeden gösteriyor. Kadro × 10 ay, küçük. */
    supabase.from("hr_personel_hedefleri").select("id,employee_id,donem,tutar").eq("organization_id", org).in("donem", secenekler),
    supabase.from("hr_departments").select("id,name").eq("organization_id", org),
    kuralGorur
      ? supabase.from("hr_prim_kurallari").select("id,ad,tur,hedef_esigi,hedef_idleri,gecerli_bas,gecerli_bit").eq("organization_id", org).in("tur", ["satis_hedef", "operasyon_hedef"]).order("oncelik")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (pHata) throw new Error("Personel okunamadı: " + pHata.message);
  if (hHata) throw new Error("Hedefler okunamadı: " + hHata.message);
  if (dHata) throw new Error("Ekipler okunamadı: " + dHata.message);
  if (kHata) throw new Error("Hedef primi kuralları okunamadı: " + kHata.message);

  /*
    GERÇEKLEŞEN, SATIŞ HEDEF PRİMİYLE AYNI KURALDAN (lib/hedef-gerceklesmesi,
    11.12.2026): imza tarihi bu ay olan imzalı TL sözleşmeler, İMZA ANINDAKİ
    temsilciye. Sorgu imza tarihiyle süzülüyor; ay sınırı Türkiye saatiyle
    işlevin içinde, sorgu bir gün geniş tutuluyor. Sözleşme no / başlık /
    müşteri yalnızca Hesaplama kapsamı listesi için.
  */
  const sozlesmeler = await tumSatirlar<KapsamSozlesmesi>("sözleşmeler", (bas, son) =>
    supabase.from("crm_contracts")
      .select("id,contract_no,title,amount,currency,status,signed_at,imza_temsilcisi_id,crm_opportunities(customer_name)")
      .eq("organization_id", org)
      .in("status", ["signed", "completed"])
      .gte("signed_at", genisBas)
      .lte("signed_at", `${ayDonemi.endKey}T23:59:59.999Z`)
      .order("id")
      .range(bas, son));
  const olcum = hedefGerceklesmesi(sozlesmeler, ayDonemi);
  const kapsamDisi = kapsamDisiSozlesmeler(sozlesmeler, ayDonemi);

  const tumPersonel = (pVeri ?? []) as Personel[];
  const personel = tumPersonel.filter((p) => CALISAN.includes(p.employment_status));
  const kisiAdi = new Map(tumPersonel.map((p) => [p.id, p.full_name]));
  const depListe = ((dVeri ?? []) as { id: string; name: string }[]).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const departman = new Map(depListe.map((d) => [d.id, d.name]));
  const tumHedefler = (hVeri ?? []) as { id: string; employee_id: string; donem: string; tutar: number }[];
  const ayHedefleri = tumHedefler.filter((h) => h.donem === ay);
  const hedef = new Map(ayHedefleri.map((h) => [h.employee_id, h]));
  const mevcut: MevcutHedefler = Object.fromEntries(tumHedefler.map((h) => [`${h.employee_id}|${h.donem}`, Number(h.tutar)]));
  const oncekiSayi = tumHedefler.filter((h) => h.donem === oncekiAy && oncekiAy !== ay).length;
  const ayIdleri = new Set(ayHedefleri.map((h) => h.id));
  const hedefKurallari = ((kVeri ?? []) as { id: string; ad: string; tur: PrimTur; hedef_esigi: number; hedef_idleri: string[]; gecerli_bas: string; gecerli_bit: string | null }[])
    .filter((k) => k.gecerli_bas <= ayDonemi.endKey && (!k.gecerli_bit || k.gecerli_bit >= ay));
  /* Hedefin kimliğine bağlı kurallar: "Hedefi kaldır" bunu söyler, sunucu da kaldırmayı reddeder (actions.ts → hedefKaldir). */
  const bagliKurallar = (hedefId: string) => hedefKurallari.filter((k) => k.hedef_idleri.includes(hedefId)).map((k) => k.ad);

  const ekip = depListe.some((d) => d.id === istenenEkip) ? istenenEkip : "";
  const gerceklesen = (id: string) => olcum.kisi.get(id) ?? { adet: 0, tutar: 0 };

  /* Özet kartları ve başlık cümlesi seçili AYIN tamamı (süzgeçten bağımsız): kartın sayısı ile alttaki sekme sayısı ayrı şeyler söylüyor. */
  const konan = personel.filter((p) => hedef.has(p.id));
  const hedefsizSayi = personel.length - konan.length;
  const toplam = konan.reduce((t, p) => t + Number(hedef.get(p.id)!.tutar), 0);
  /* Gerçekleşen toplamı yalnızca HEDEFİ OLANLARDAN: hedefi konmamış kişinin satışını paya katmak "hedefin %140'ı" gibi bir sayı üretirdi. */
  const gerceklesenToplam = konan.reduce((t, p) => t + gerceklesen(p.id).tutar, 0);
  const toplamYuzde = gerceklesme(gerceklesenToplam, toplam);
  const gecmisAy = ay < buAy;

  /* Süzgeç (ekip + arama) iki görünüme birden uygulanır; sekme sayıları süzülmüş kümeden. */
  const suzulen = personel.filter((p) => (!ekip || p.department_id === ekip) && (!arama || kucuk(p.full_name).includes(kucuk(arama))));
  const hedefliler = suzulen.filter((p) => hedef.has(p.id));
  const hedefsizler = suzulen.filter((p) => !hedef.has(p.id));
  const ekipAdi = (p: Personel) => (p.department_id && departman.get(p.department_id)) || p.job_title?.trim() || "—";

  type Durum = "tamam" | "suruyor" | "kacti" | "baslamadi";
  const DURUM: Record<Durum, [string, string]> = { tamam: ["Hedefe ulaştı", "success"], suruyor: ["Devam ediyor", "info"], baslamadi: ["Başlamadı", "neutral"], kacti: ["Ulaşılamadı", "danger"] };
  const satirlar = hedefliler.map((p) => {
    const h = hedef.get(p.id)!;
    const g = gerceklesen(p.id);
    const yuzde = gerceklesme(g.tutar, Number(h.tutar)) ?? (g.tutar > 0 ? 100 : 0);
    const durum: Durum = Number(h.tutar) <= g.tutar ? "tamam" : gecmisAy ? "kacti" : ay > buAy ? "baslamadi" : "suruyor";
    return { p, h, tutar: Number(h.tutar), gerceklesen: g.tutar, adet: g.adet, yuzde, durum };
  });
  const sutunlar: Sutun[] = [
    { anahtar: "personel", ad: "Personel", sira: { kolon: "personel", tur: "metin" } },
    { anahtar: "hedef", ad: "Hedef", sira: { kolon: "hedef", tur: "sayi" } },
    { anahtar: "gerceklesen", ad: "Gerçekleşen", sira: { kolon: "gerceklesen", tur: "sayi" } },
    { anahtar: "ilerleme", ad: "İlerleme", sira: { kolon: "ilerleme", tur: "sayi" } },
    { anahtar: "durum", ad: "Durum", sira: { kolon: "durum", tur: "metin" } },
  ];
  const siralama = gorunum === "hedefli" ? siralamaCoz(sutunlar, sirala, yon) : null;
  satirlar.sort((a, b) => {
    const ad = a.p.full_name.localeCompare(b.p.full_name, "tr");
    if (!siralama) return ad;
    const k = siralama.kolon === "hedef" ? a.tutar - b.tutar
      : siralama.kolon === "gerceklesen" ? a.gerceklesen - b.gerceklesen
      : siralama.kolon === "ilerleme" ? a.yuzde - b.yuzde
      : siralama.kolon === "durum" ? DURUM[a.durum][0].localeCompare(DURUM[b.durum][0], "tr")
      : ad;
    return (siralama.artan ? k : -k) || ad;
  });

  const adres = (ek: { gorunum?: string; sirala?: string | null; yon?: string } = {}) => {
    const u = new URLSearchParams();
    if (ay !== buAy) u.set("ay", ay);
    if (ekip) u.set("ekip", ekip);
    if (arama) u.set("ara", arama);
    const g = ek.gorunum ?? gorunum;
    if (g === "hedefsiz") u.set("gorunum", "hedefsiz");
    const sr = ek.sirala === null ? undefined : ek.sirala ?? siralama?.anahtar;
    if (sr && g === "hedefli") { u.set("sirala", sr); u.set("yon", ek.yon ?? (siralama?.artan === false ? "azalan" : "artan")); }
    const q = u.toString();
    return q ? `/panel/hr/hedefler?${q}` : "/panel/hr/hedefler";
  };
  const suzgecli = Boolean(ekip || arama || ay !== buAy);

  const kisiler: HedefKisi[] = personel.map((p) => ({ id: p.id, ad: p.full_name, ekip: p.department_id }));
  const aylar = secenekler.map((s) => ({ deger: s, etiket: ayEtiketi(s) + (s === buAy ? " (bu ay)" : "") }));
  const ekipler = depListe.map((d) => ({ id: d.id, ad: d.name }));

  const kapsamParcalari = [
    kapsamDisi.dogrulanamayan.length ? `${kapsamDisi.dogrulanamayan.length} doğrulanamayan sözleşme` : null,
    kapsamDisi.dovizli.length ? `${kapsamDisi.dovizli.length} dövizli sözleşme` : null,
    hedefKurallari.length ? `${hedefKurallari.length} bağlı prim kuralı` : null,
  ].filter(Boolean);
  const sozlesmeAdi = (c: KapsamSozlesmesi) => {
    const f = Array.isArray(c.crm_opportunities) ? c.crm_opportunities[0] : c.crm_opportunities;
    return f?.customer_name || c.title || c.contract_no || "Sözleşme";
  };

  /* liste-sayfa (görünür alana sabit kart) DEĞİL: kadro kısa bir liste, sabit yükseklikli kart altta boşluk bırakıyor ve Hesaplama kapsamı açılınca tablo satırını kırpıyordu (12.12.2026 ölçümü). */
  return <main className="talep cari ekip talepler teklifler hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Hedefler</h1>
        <p className="ek-alt">
          {ayEtiketi(ay)}{ay === buAy ? " (bu ay)" : ""} · {konan.length} kişiye hedef · toplam {toplam ? money(toplam) : "—"} · gerçekleşen {gerceklesenToplam ? money(gerceklesenToplam) : "—"}{toplamYuzde !== null ? ` (${yuzdeYaz(toplamYuzde)})` : ""}{hedefsizSayi ? ` · ${hedefsizSayi} kişi hedefsiz` : ""}
        </p>
      </div>
      <div className="talep-bas-eylem">
        {yonetir && personel.length ? (
          <PanelDrawer triggerLabel="Toplu hedef girişi" triggerClassName="panel-secondary" yerlesim="sag" genis kicker="SATIŞ HEDEFİ" title="Toplu hedef girişi"
            description="Seçili dönem ve ekip için birden fazla personelin hedefini toplu olarak güncelleyin. Yalnızca değişen satırlar kaydedilir.">
            <TopluHedefFormu personel={kisiler} ekipler={ekipler} aylar={aylar} mevcut={mevcut} ay={ay} ekip={ekip} />
          </PanelDrawer>
        ) : null}
        {yonetir && personel.length ? (
          <PanelDrawer triggerLabel="Yeni hedef" yerlesim="sag" kicker="SATIŞ HEDEFİ" title="Yeni hedef" description="Sorumlu, dönem ve hedef değer. Hedef primi kuralları bu kayda bağlanabilir.">
            <HedefFormu personel={kisiler} aylar={aylar} mevcut={mevcut} ay={ay} />
          </PanelDrawer>
        ) : null}
        <details className="os-menu talep-menu">
          <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
          <div className="os-menu-list" role="menu">
            {/*
              KOPYALAMA AYRI BİR FORM: aynı formun içindeki ikinci düğme, Enter'a basan kullanıcının
              yazdığı rakamların üstüne geçen ayı kopyalardı. Yalnızca bu ayda BOŞ olan satırlar doldurulur.
            */}
            {yonetir && oncekiSayi > 0 && hedefsizSayi > 0 ? (
              <form action={hedefleriOncekiAydanKopyala}>
                <input type="hidden" name="ay" value={ay} />
                <input type="hidden" name="kaynak" value={oncekiAy} />
                <button className="os-menu-item" type="submit" role="menuitem" title={`${ayEtiketi(oncekiAy)} ayında ${oncekiSayi} kişiye hedef konmuştu`}>{ayEtiketi(oncekiAy)} hedeflerini kopyala</button>
              </form>
            ) : null}
            <Link className="os-menu-item" href="/panel/finance/raporlar?rapor=personel" role="menuitem">Personel raporu</Link>
          </div>
        </details>
      </div>
    </header>

    <section className="fn-ozet hedef-ozet" aria-label={`${ayEtiketi(ay)} hedef özeti`}>
      {/* Her kartın alt satırı var: biri alt satırlı, öteki satırsız olunca değerler farklı yükseklikte duruyordu. */}
      <OzetKarti simge="target" ad="Hedefi olan" deger={konan.length} alt={`${personel.length} kişilik kadro`} ton="bilgi" />
      <OzetKarti simge="layers" ad="Toplam hedef" deger={toplam ? money(toplam) : "—"} alt={ayEtiketi(ay)} />
      <OzetKarti simge="spark" ad="Hedefe sayılan satış" ton={toplamYuzde !== null && toplamYuzde >= 100 ? "basari" : undefined}
        deger={gerceklesenToplam ? money(gerceklesenToplam) : "—"}
        /* Yüzde alt satırda: değerin yanında kuruşlu tutarla birlikte kart genişliğine sığmıyor, kırılınca dört kartın hizası bozuluyordu. */
        alt={toplamYuzde !== null ? `Gerçekleşme ${yuzdeYaz(toplamYuzde)}` : "Hedef konmamış"} />
      <OzetKarti simge="users" ad="Hedefi olmayan" deger={hedefsizSayi} alt={hedefsizSayi ? (yonetir ? "Satırından hedef girilebilir" : "Hedef konmamış") : "Herkesin hedefi var"} />
    </section>

    <section className="panel-card talep-bilgi hedef-kart" aria-label={`${ayEtiketi(ay)} hedefleri`}>
      <ListeSuzgeci
        eylem="/panel/hr/hedefler"
        sekmeler={[]}
        gizli={[...(gorunum === "hedefsiz" ? [["gorunum", "hedefsiz"] as [string, string]] : []), ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : [])]}
        ekSecimler={[
          { ad: "ay", etiket: "Dönem", deger: ay, secenekler: aylar.map((a) => ({ deger: a.deger, etiket: a.etiket })) },
          { ad: "ekip", etiket: "Ekip", deger: ekip, secenekler: [{ deger: "", etiket: "Tüm ekipler" }, ...depListe.map((d) => ({ deger: d.id, etiket: d.name }))] },
        ]}
        arama={{ ad: "ara", deger: arama, ipucu: "Personel ara", etiket: "Personel ara" }}
        temizle={suzgecli ? (gorunum === "hedefsiz" ? "/panel/hr/hedefler?gorunum=hedefsiz" : "/panel/hr/hedefler") : null}
      />

      <SekmeBaglantilari etiket="Hedef görünümü" className="hedef-gorunum" kaydirmasiz sekmeler={[
        { kimlik: "hedefli", etiket: "Hedefi olan", sayi: hedefliler.length, href: adres({ gorunum: "hedefli" }), secili: gorunum === "hedefli" },
        { kimlik: "hedefsiz", etiket: "Hedefi olmayan", sayi: hedefsizler.length, href: adres({ gorunum: "hedefsiz", sirala: null }), secili: gorunum === "hedefsiz" },
      ]} />

      <div className="talep-tablo">
        {gorunum === "hedefli" ? (
          <table className="crm-data-table hedefler-tablo">
            <TabloBasligi sutunlar={sutunlar} siralama={siralama} siralamaAdresi={(k) => adres(sonrakiSiralama(siralama, k))} />
            <tbody>
              {satirlar.length ? satirlar.map((r) => {
                const kurallar = bagliKurallar(r.h.id);
                return (
                  <tr key={r.p.id}>
                    <td data-label="Personel">
                      <span className="crm-rep hedefler-kisi">
                        <i aria-hidden="true">{basHarf(r.p.full_name)}</i>
                        <span><Link href={`/panel/hr/${r.p.id}`}>{r.p.full_name}</Link><small>{ekipAdi(r.p)}</small></span>
                      </span>
                    </td>
                    <td data-label="Hedef" className="hedef-tutar">{money(r.tutar)}</td>
                    <td data-label="Gerçekleşen" className="hedef-tutar"><span>{money(r.gerceklesen)}<small className="hedef-adet">{r.adet ? `${r.adet} sözleşme` : "Sözleşme yok"}</small></span></td>
                    <td data-label="İlerleme">
                      <span className="hedefler-gerceklesme">
                        <span className="hedefler-cubuk" aria-hidden="true"><i data-durum={r.durum} style={{ width: `${Math.min(100, Math.max(0, r.yuzde))}%` }} /></span>
                        <b>{yuzdeYaz(r.yuzde)}</b>
                      </span>
                    </td>
                    <td data-label="Durum"><DurumEtiketi ton={DURUM[r.durum][1]}>{DURUM[r.durum][0]}</DurumEtiketi></td>
                    <td className="crm-table-actions">
                      <details className="os-menu talep-menu">
                        <summary className="panel-secondary" aria-label={`${r.p.full_name} hedefi için işlemler`}><HrIcon name="more" size={16} /></summary>
                        <div className="os-menu-list" role="menu">
                          {yonetir ? (
                            <PanelDrawer triggerLabel="Hedefi güncelle" triggerClassName="os-menu-item" yerlesim="sag" kicker="SATIŞ HEDEFİ" title="Hedefi güncelle" description={`${r.p.full_name} · ${ayEtiketi(ay)}`}>
                              <HedefFormu personel={kisiler} aylar={aylar} mevcut={mevcut} ay={ay} kisi={r.p.id} sabit />
                            </PanelDrawer>
                          ) : null}
                          <Link className="os-menu-item" href={`/panel/hr/${r.p.id}?sekme=ucret&donem=${ay.slice(0, 7)}`} role="menuitem">Prim dökümünü aç</Link>
                          <Link className="os-menu-item" href={`/panel/hr/${r.p.id}`} role="menuitem">Personeli aç</Link>
                          {yonetir ? (
                            <PanelDrawer triggerLabel="Hedefi kaldır" triggerClassName="os-menu-item os-menu-item-tehlike" yerlesim="sag" kicker="SATIŞ HEDEFİ" title="Hedefi kaldır" description={`${r.p.full_name} · ${ayEtiketi(ay)}`}>
                              <form action={hedefKaldir} className="panel-form kayit-formu">
                                <input type="hidden" name="employee_id" value={r.p.id} />
                                <input type="hidden" name="ay" value={ay} />
                                <p className="hedef-kaldir-metin wide">
                                  {r.p.full_name} için {ayEtiketi(ay)} hedefi (<b>{money(r.tutar)}</b>) kaldırılacak. Kişi “Hedefi olmayan” görünümüne geçer; gerçekleşen satış ({money(r.gerceklesen)}) değişmez.
                                </p>
                                {kurallar.length ? (
                                  <p className="hedef-kaldir-uyari wide" role="alert">Bu hedef {kurallar.map((k) => `“${k}”`).join(", ")} prim kuralına bağlı; kaldırılamaz. Önce Ücret ve Hakediş → <Link href="/panel/hr/ucret?sekme=prim-kurallari">Prim Kuralları</Link>’ndan kuralı bu hedeften ayırın.</p>
                                ) : null}
                                <CekmeceFormEylemi bekleyen="Kaldırılıyor…">Hedefi kaldır</CekmeceFormEylemi>
                              </form>
                            </PanelDrawer>
                          ) : null}
                        </div>
                      </details>
                    </td>
                    {/* Telefonda ortak liste kartı (Personel ve CRM listeleriyle aynı). */}
                    <MobilSatir href={`/panel/hr/${r.p.id}`} baslik={r.p.full_name}
                      durum={{ etiket: DURUM[r.durum][0], ton: DURUM[r.durum][1] }}
                      alt={[ekipAdi(r.p), `${money(r.gerceklesen)} / ${money(r.tutar)} · ${yuzdeYaz(r.yuzde)}`]}
                      isaretler={[r.adet ? { metin: `${r.adet} sözleşme`, ton: "sessiz" } : null]} />
                  </tr>
                );
              }) : (
                <BosSatir sutun={6}>
                  {personel.length === 0 ? <>Kadroda çalışan personel yok. Hedef koymadan önce <Link href="/panel/hr">personel kaydı</Link> açın.</>
                    : ayHedefleri.length === 0 ? <>{ayEtiketi(ay)} için hedef konmamış.{yonetir ? <> <Link href={adres({ gorunum: "hedefsiz", sirala: null })}>Hedefi olmayan</Link> görünümünden satıra hedef girin ya da “Toplu hedef girişi”ni kullanın.</> : " Hedefleri Kurum Sahibi ve Yönetici koyar."}</>
                    : "Süzgece uyan hedef yok."}
                </BosSatir>
              )}
            </tbody>
          </table>
        ) : (
          <table className="crm-data-table hedefsiz-tablo">
            <thead><tr>
              <th scope="col">Personel</th>
              <th scope="col">Ekip</th>
              <th scope="col">Gerçekleşen</th>
              {yonetir ? <th scope="col">Hedef gir</th> : null}
            </tr></thead>
            <tbody>
              {hedefsizler.length ? hedefsizler.map((p) => {
                const g = gerceklesen(p.id);
                return (
                  <tr key={p.id}>
                    <td data-label="Personel">
                      <span className="crm-rep hedefler-kisi">
                        <i aria-hidden="true">{basHarf(p.full_name)}</i>
                        <span><Link href={`/panel/hr/${p.id}`}>{p.full_name}</Link><small>{p.job_title?.trim() || "—"}</small></span>
                      </span>
                    </td>
                    <td data-label="Ekip">{(p.department_id && departman.get(p.department_id)) || "—"}</td>
                    <td data-label="Gerçekleşen" className="hedef-tutar"><span>{money(g.tutar)}<small className="hedef-adet">{g.adet ? `${g.adet} sözleşme` : "Sözleşme yok"}</small></span></td>
                    {yonetir ? <td data-label="Hedef gir" className="hedef-gir"><SatirHedefFormu kisi={p.id} ad={p.full_name} ay={ay} ayEtiketi={ayEtiketi(ay)} /></td> : null}
                  </tr>
                );
              }) : (
                <BosSatir sutun={yonetir ? 4 : 3}>{personel.length === 0 ? "Kadroda çalışan personel yok." : hedefsizSayi === 0 ? `${ayEtiketi(ay)} için herkesin hedefi var.` : "Süzgece uyan personel yok."}</BosSatir>
              )}
            </tbody>
          </table>
        )}
      </div>

      <details className="hedef-kapsam">
        <summary>
          <span className="hedef-kapsam-ok" aria-hidden="true" />
          <b>Hesaplama kapsamı:</b> {kapsamParcalari.length ? kapsamParcalari.join(", ") + "." : "bu ay imzalanan bütün TL sözleşmeler hedefe sayıldı."}
        </summary>
        <div className="hedef-kapsam-govde">
          <p className="hedef-kapsam-olcut">Ölçüt: {ayEtiketi(ay)} içinde imzalanan TL sözleşmeler, imza anındaki satış temsilcisine yazılır. Personel profili ve satış hedef primi aynı rakama bakar.</p>

          {kuralGorur ? (
            <div className="hedef-kapsam-bolum">
              <h3>Bağlı prim kuralları</h3>
              {hedefKurallari.length ? (
                <ul>
                  {hedefKurallari.map((k) => {
                    const bagli = k.hedef_idleri.filter((id) => ayIdleri.has(id)).length;
                    return <li key={k.id}><Link href="/panel/hr/ucret?sekme=prim-kurallari">{k.ad}</Link> — {TUR_ADI[k.tur]}, eşik %{Number(k.hedef_esigi).toLocaleString("tr-TR")}, {k.hedef_idleri.length ? `${bagli} hedefe bağlı` : "kişinin aylık hedefi"}</li>;
                  })}
                </ul>
              ) : <p>{ayEtiketi(ay)} ayında geçerli hedef primi kuralı yok.</p>}
            </div>
          ) : null}

          <div className="hedef-kapsam-bolum">
            <h3>Temsilcisi doğrulanamayan sözleşmeler</h3>
            {kapsamDisi.dogrulanamayan.length ? <>
              <p>İmza anındaki temsilcisi kayıtlı değil; hiçbir hedefe yazılmadı ({money(olcum.dogrulanamayan.tutar)}). <Link href={`/panel/hr/ucret?sekme=prim-hesaplama&donem=${ay.slice(0, 7)}`}>Prim Hesaplama’da dayanakla doğrula</Link>.</p>
              <ul className="hedef-kapsam-liste">
                {kapsamDisi.dogrulanamayan.map((c) => <li key={c.id}><Link href={`/panel/crm/contracts/${c.id}`}>{sozlesmeAdi(c)}</Link><span>{c.contract_no ?? ""}</span><span>İmza {imzaGunu(c.signed_at)}</span><b>{money(Number(c.amount))}</b></li>)}
              </ul>
            </> : <p>Yok.</p>}
          </div>

          <div className="hedef-kapsam-bolum">
            <h3>Dövizli sözleşmeler</h3>
            {kapsamDisi.dovizli.length ? <>
              <p>Hedef TL tutardır; dövizli sözleşme hedefe sayılmadı.</p>
              <ul className="hedef-kapsam-liste">
                {kapsamDisi.dovizli.map((c) => <li key={c.id}><Link href={`/panel/crm/contracts/${c.id}`}>{sozlesmeAdi(c)}</Link><span>{(c.imza_temsilcisi_id && kisiAdi.get(c.imza_temsilcisi_id)) || "Temsilci kayıtlı değil"}</span><span>İmza {imzaGunu(c.signed_at)}</span><b>{paraYaz({ altBirim: Number(c.amount), paraBirimi: paraBirimiCoz(c.currency) ?? "TRY" })}</b></li>)}
              </ul>
            </> : <p>Yok.</p>}
          </div>
        </div>
      </details>
    </section>
  </main>;
}
