import Link from "next/link";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { TabloBasligi } from "../../crm/tablo/tablo-basligi";
import { siralamaCoz, sonrakiSiralama, type Sutun } from "@/lib/tablo-tercihleri";
import { DurumEtiketi } from "../../components/ui";
import { MobilSatir } from "../../crm/table-cells";
import type { Metadata } from "next";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
/* Tutar Finans gösterimiyle (₺1.234,00): profil ve Prim Hesaplama da böyle yazıyor; eskiden burada kuruşsuz rapor biçimi vardı ve aynı rakam üç ekranda iki biçimde görünüyordu (11.12.2026). */
import { tl as money } from "@/app/panel/finance/fn/ortak";
import { ayinSonGunu } from "@/lib/rapor-donemi";
import { hedefGerceklesmesi, type HedefSozlesmesi } from "@/lib/hedef-gerceklesmesi";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { ayEtiketi, aySecenekleri, gerceklesme, type HedefKaydi } from "@/lib/personel-hedefi";
import { liraYazisi } from "@/lib/turkish-amount";
import { hedefleriKaydet, hedefleriOncekiAydanKopyala, hedefTanimla } from "../actions";
import { PanelDrawer } from "../../components/panel-drawer";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { Girdi, Secim } from "../../components/ui";
import { TUR_ADI, type PrimTur } from "@/lib/prim-motoru";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../crm/tablo/tablo-sutunlari.css";
import "./hedefler.css";

export const metadata: Metadata = { title: "Hedefler" };

/*
  AYLIK SATIŞ HEDEFLERİ (29.10.2026).

  Personel Performansı raporu "hedef verisi yok" diyordu ve hedefi
  girecek hiçbir yer yoktu — program eksiği söylüyor, kapatmanın
  yolunu vermiyordu (docs/RAPORLAMA-ASAMA-1.md §2.1).

  DÜZEN PANELİN KENDİ DÜZENİ: başlık (talep-bas) + özet şeridi
  (kayit-serit) + panel-card içinde liste, personel listesiyle aynı.
  İlk sürüm kendi sınıflarını yazıyordu ve ekranda kartsız, düğmesi
  düz yazı görünen bir tablo çıktı: kullanılan sınıfların bir kısmı
  bu depoda HİÇ yoktu (.kayit-kart, .projects-primary-button — başka
  bir depodan taşınmış). `npm run check:css` tanımlı olup rotaya
  girmeyen sınıfı arıyor, HİÇ TANIMLANMAMIŞ olanı değil; o yüzden
  denetim sessiz kaldı.

  TEK EKRANDA BÜTÜN KADRO. Hedef kişi başına ayrı pencerede
  sorulsaydı on kişilik ekip için on pencere açılırdı; hedef ay
  başında toplu konan bir şey. Ay seçici adreste (?ay=2026-11):
  sorgular sunucuda kalıyor, geri tuşu çalışıyor, bağlantı
  paylaşılabiliyor.

  TUTAR KUTUSU `type="number"` DEĞİL (AGENTS.md "Para kuruş cinsinden
  tamsayıdır"): sayı kutusu "1.500" yazımını geçersiz sayıp kutuyu
  boşaltıyor, kullanıcı doğru yazdığı hâlde uyarı alıyordu. Metin
  kutusu + inputMode="decimal", okuması `kurusOku`.

  GEÇMİŞ AY KAPATILMIYOR: ilk kurulumda geçmiş aylar da doldurulur ve
  rapor zaten hangi ayı ölçtüğünü yazıyor.

  10.12.2026 (İK sadeleştirme): tek kişiye hedef "Hedef tanımla" sağ
  çekmecesiyle de konuyor; hedef primi kuralları (Ücret ve Hakediş →
  Prim Kuralları) bu kayıtlara bağlanabiliyor ve bağlı kurallar burada
  listeleniyor — hedefi değiştiren, hangi primin buna baktığını görsün.

  10.12.2026 (İK mockup'ı): ekran HEDEF KAYITLARININ listesi oldu —
  Hedef, Sorumlu, Dönem, Gerçekleşme (değer + yüzde çubuğu), Durum ve
  satır menüsü; üstte ortak süzgeç satırı (Dönem, Ekip, Sorumlu).
  "Yeni hedef" ve satırdaki "Düzenle" panelin sağ çekmecesi
  (hedefTanimla, mevcut model: kişi + ay + tutar). Eskiden ana ekran
  bütün kadronun satır içi tutar kutularıydı; o toplu giriş kaldırılmadı,
  ⋯ menüsündeki "Toplu hedef girişi" çekmecesinde aynı formla duruyor
  (boş kutu hedefi kaldırır kuralı dahil), önceki aydan kopyalama da
  aynı menüde. Özet şeridinin sayıları başlığın altındaki tek satıra
  indi. Hedef modeli yalnızca satış tutarı (₺) tutuyor: mockup'taki
  "hedef adı/ölçüt" alanları modele eklenmedi, satır "Aylık satış
  hedefi" diye yazıyor.
*/

type Personel = { id: string; full_name: string; job_title: string | null; department_id: string | null; employment_status: string };

/** Kadroda çalışan herkes listede: kimin satış yaptığına kurum karar
    verir, program bir unvan listesi uydurmaz. */
const CALISAN = ["active", "on_leave"];

const basHarf = (ad: string) =>
  ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";

export default async function HedeflerSayfasi({ searchParams }: { searchParams: Promise<{ ay?: string; ekip?: string; sorumlu?: string; sirala?: string; yon?: string }> }) {
  const { ay: istenenAy, ekip: istenenEkip = "", sorumlu: istenenSorumlu = "", sirala, yon } = await searchParams;
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  const yonetir = izin("hr.hedef.yonet");
  const org = membership.organization_id;

  const bugun = todayInIstanbul();
  /* Üç ay geri, altı ay ileri: hedef gelecek aya konur, geçmiş ay
     yalnızca ilk kurulumda ya da düzeltme için gerekiyor. On üç ay
     şeridi ekranı boydan boya kaplıyordu. */
  const secenekler = aySecenekleri(bugun, 3, 6);
  const buAy = secenekler.find((a) => a.slice(0, 7) === bugun.slice(0, 7))!;
  /* Adresten gelen ay listede yoksa içinde bulunulan aya düşülüyor:
     elle yazılmış bir tarih için boş ekran göstermek, kullanıcıya
     hedeflerin silindiğini düşündürürdü. */
  const ay = istenenAy && secenekler.includes(istenenAy) ? istenenAy : buAy;
  const oncekiAy = secenekler[Math.max(0, secenekler.indexOf(ay) - 1)];

  const [{ data: pVeri, error: pHata }, { data: hVeri, error: hHata }, { data: dVeri }, { data: oVeri }] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name,job_title,department_id,employment_status").eq("organization_id", org).order("full_name"),
    supabase.from("hr_personel_hedefleri").select("id,employee_id,donem,tutar").eq("organization_id", org).eq("donem", ay),
    supabase.from("hr_departments").select("id,name").eq("organization_id", org),
    /* Önceki ay yalnızca "kopyala" teklifini göstermek için okunuyor:
       hedefi olmayan bir aydan kopyalama teklif etmek, basınca hiçbir
       şey yapmayan bir düğme olurdu. */
    ay === oncekiAy
      ? Promise.resolve({ data: [] as HedefKaydi[] })
      : supabase.from("hr_personel_hedefleri").select("employee_id,donem,tutar").eq("organization_id", org).eq("donem", oncekiAy),
  ]);
  if (pHata) throw new Error("Personel okunamadı: " + pHata.message);
  if (hHata) throw new Error("Hedefler okunamadı: " + hHata.message);
  /* Hedefe bağlı prim kuralları: kuralları görme yetkisi olana (Prim Kuralları sekmesiyle aynı). */
  const kuralGorur = izin("hr.prim.gor") || izin("hr.prim.kural.yonet");
  const { data: kVeri, error: kHata } = kuralGorur
    ? await supabase.from("hr_prim_kurallari").select("id,ad,tur,hedef_esigi,hedef_idleri,gecerli_bas,gecerli_bit").eq("organization_id", org).in("tur", ["satis_hedef", "operasyon_hedef"]).order("oncelik")
    : { data: [], error: null };
  if (kHata) throw new Error("Hedef primi kuralları okunamadı: " + kHata.message);
  const ayIdleri = new Set(((hVeri ?? []) as { id?: string }[]).map((h) => h.id).filter(Boolean));
  const hedefKurallari = ((kVeri ?? []) as { id: string; ad: string; tur: PrimTur; hedef_esigi: number; hedef_idleri: string[]; gecerli_bas: string; gecerli_bit: string | null }[])
    .filter((k) => k.gecerli_bas <= ayinSonGunu(Number(ay.slice(0, 4)), Number(ay.slice(5, 7))) && (!k.gecerli_bit || k.gecerli_bit >= ay));

  /*
    GERÇEKLEŞEN, SATIŞ HEDEF PRİMİYLE AYNI KURALDAN (lib/hedef-gerceklesmesi,
    11.12.2026): imza tarihi bu ay olan imzalı TL sözleşmeler, İMZA ANINDAKİ
    temsilciye. Eskiden talebin bugünkü sorumlusuna bağlanıyordu
    (sozlesmeleriBagla); imzadan sonra devredilen talepte bu ekran bir
    rakam, prim önizlemesi başka bir rakam gösteriyordu.

    Sorgu imza tarihiyle süzülüyor (created_at'e düşmek yok,
    lib/imza-olcutu); ay sınırı Türkiye saatiyle işlevin içinde, sorgu
    bir gün geniş tutuluyor.
  */
  const ayDonemi = { startKey: ay, endKey: ayinSonGunu(Number(ay.slice(0, 4)), Number(ay.slice(5, 7))), key: "ay" };
  const genisBas = new Date(Date.parse(`${ayDonemi.startKey}T00:00:00Z`) - 86_400_000).toISOString();
  const sozlesmeler = await tumSatirlar<HedefSozlesmesi & { id: string }>("sözleşmeler", (bas, son) =>
    supabase.from("crm_contracts")
      .select("id,amount,currency,status,signed_at,imza_temsilcisi_id")
      .eq("organization_id", org)
      .in("status", ["signed", "completed"])
      .gte("signed_at", genisBas)
      .lte("signed_at", `${ayDonemi.endKey}T23:59:59.999Z`)
      .order("id")
      .range(bas, son));
  const gerceklesme_ = hedefGerceklesmesi(sozlesmeler, ayDonemi);
  const gerceklesenHarita = gerceklesme_.kisi;

  const personel = ((pVeri ?? []) as Personel[]).filter((p) => CALISAN.includes(p.employment_status));
  const hedefler = (hVeri ?? []) as HedefKaydi[];
  const hedef = new Map(hedefler.map((h) => [h.employee_id, h.tutar]));
  const departman = new Map(((dVeri ?? []) as { id: string; name: string }[]).map((d) => [d.id, d.name]));
  const toplam = hedefler.reduce((t, h) => t + h.tutar, 0);
  const konan = personel.filter((p) => hedef.has(p.id)).length;
  const hedefsiz = personel.length - konan;
  const oncekiSayi = ((oVeri ?? []) as HedefKaydi[]).length;
  /* Gerçekleşen toplamı yalnızca HEDEFİ OLANLARDAN: hedefi konmamış
     kişinin satışını paya katmak "hedefin %140'ı" gibi bir sayı
     üretirdi (raporla aynı kural). */
  const gerceklesenToplam = personel.reduce((t, p) => t + (hedef.has(p.id) ? gerceklesenHarita.get(p.id)?.tutar ?? 0 : 0), 0);
  const kalanToplam = personel.reduce((t, p) => {
    const h = hedef.get(p.id);
    return h === undefined ? t : t + Math.max(0, h - (gerceklesenHarita.get(p.id)?.tutar ?? 0));
  }, 0);
  const gecmisAy = ay < buAy;
  const depListe = ((dVeri ?? []) as { id: string; name: string }[]).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const ekip = depListe.some((d) => d.id === istenenEkip) ? istenenEkip : "";
  const sorumlu = personel.some((p) => p.id === istenenSorumlu) ? istenenSorumlu : "";
  const kisi = new Map(personel.map((p) => [p.id, p]));

  /* Hedef kaydı satırları: seçili ayın hedefleri, kadroda çalışanlardan; ekip ve sorumlu süzgeci bellekte (kayıt sayısı kadro kadar). */
  type Satir = { id: string; p: Personel; tutar: number; gerceklesen: number; adet: number; yuzde: number; durum: "tamam" | "suruyor" | "kacti" };
  const satirlar: Satir[] = hedefler.flatMap((h) => {
    const p = kisi.get(h.employee_id);
    if (!p || (ekip && p.department_id !== ekip) || (sorumlu && p.id !== sorumlu)) return [];
    const g = gerceklesenHarita.get(p.id);
    const gerceklesen = g?.tutar ?? 0;
    const yuzde = gerceklesme(gerceklesen, h.tutar) ?? (gerceklesen > 0 ? 100 : 0);
    const durum = h.tutar <= gerceklesen ? "tamam" : gecmisAy ? "kacti" : "suruyor";
    return [{ id: (h as HedefKaydi & { id?: string }).id ?? p.id, p, tutar: h.tutar, gerceklesen, adet: g?.adet ?? 0, yuzde, durum }];
  });
  const DURUM: Record<Satir["durum"], [string, string]> = { tamam: ["Gerçekleşti", "success"], suruyor: [ay > buAy ? "Başlamadı" : "Devam ediyor", "info"], kacti: ["Gerçekleşmedi", "danger"] };
  const sutunlar: Sutun[] = [
    { anahtar: "hedef", ad: "Hedef" },
    { anahtar: "sorumlu", ad: "Sorumlu", sira: { kolon: "sorumlu", tur: "metin" } },
    { anahtar: "donem", ad: "Dönem" },
    { anahtar: "gerceklesme", ad: "Gerçekleşme", sira: { kolon: "yuzde", tur: "sayi" } },
    { anahtar: "durum", ad: "Durum", sira: { kolon: "durum", tur: "metin" } },
  ];
  const siralama = siralamaCoz(sutunlar, sirala, yon);
  satirlar.sort((a, b) => {
    if (!siralama) return a.p.full_name.localeCompare(b.p.full_name, "tr");
    const k = siralama.kolon === "yuzde" ? a.yuzde - b.yuzde : siralama.kolon === "durum" ? DURUM[a.durum][0].localeCompare(DURUM[b.durum][0], "tr") : a.p.full_name.localeCompare(b.p.full_name, "tr");
    return (siralama.artan ? k : -k) || a.p.full_name.localeCompare(b.p.full_name, "tr");
  });
  const adres = (ek: { sirala?: string; yon?: string } = {}) => {
    const u = new URLSearchParams();
    if (ay !== buAy) u.set("ay", ay);
    if (ekip) u.set("ekip", ekip);
    if (sorumlu) u.set("sorumlu", sorumlu);
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { u.set("sirala", sr); u.set("yon", ek.yon ?? (siralama?.artan === false ? "azalan" : "artan")); }
    const q = u.toString();
    return q ? `/panel/hr/hedefler?${q}` : "/panel/hr/hedefler";
  };
  const suzgecli = Boolean(ekip || sorumlu || ay !== buAy);

  /* Hedef formu: yeni kayıt ve satırdaki "Düzenle" aynı form (hedefTanimla upsert eder: kişi + ay başına bir hedef). */
  const hedefFormu = (varsayilan?: { kisi: Personel; tutar: number }) => (
    <form action={hedefTanimla} className="panel-form kayit-formu">
      {varsayilan ? <>
        <input type="hidden" name="employee_id" value={varsayilan.kisi.id} />
        <Girdi etiket="Sorumlu" name="sorumlu_adi" defaultValue={varsayilan.kisi.full_name} readOnly />
      </> : (
        <Secim etiket="Sorumlu" name="employee_id" required defaultValue={sorumlu}>
          <option value="" disabled>Seçin</option>
          {personel.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </Secim>
      )}
      <Secim etiket="Dönem" name="ay" required defaultValue={ay}>
        {secenekler.map((s) => <option key={s} value={s}>{ayEtiketi(s)}</option>)}
      </Secim>
      <Girdi etiket="Hedef değer (₺)" name="tutar" type="text" inputMode="decimal" autoComplete="off" required placeholder="250.000,00" defaultValue={varsayilan ? liraYazisi(varsayilan.tutar) : undefined} />
      <p className="hedefler-olcut wide">Ölçüt: dönem içinde imzalanan TL sözleşme tutarı, imza anındaki satış temsilcisine yazılır. Personel profili ve satış hedef primi aynı rakama bakar. Kişi ve dönem başına bir hedef; varsa üzerine yazılır.</p>
      <CekmeceFormEylemi>Hedefi kaydet</CekmeceFormEylemi>
    </form>
  );

  return <main className="talep cari ekip talepler teklifler liste-sayfa hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Hedefler</h1>
        <p className="ek-alt">
          {ayEtiketi(ay)} · {konan} kişiye hedef · toplam {toplam ? money(toplam) : "—"} · gerçekleşen {gerceklesenToplam ? money(gerceklesenToplam) : "—"}{toplam ? ` (%${(gerceklesme(gerceklesenToplam, toplam) ?? 0).toLocaleString("tr-TR")})` : ""}{toplam && kalanToplam ? ` · kalan ${money(kalanToplam)}` : ""}{hedefsiz ? ` · ${hedefsiz} kişi hedefsiz` : ""}
        </p>
      </div>
      <div className="talep-bas-eylem">
        {yonetir ? <PanelDrawer triggerLabel="Yeni hedef" yerlesim="sag" kicker="SATIŞ HEDEFİ" title="Yeni hedef" description="Sorumlu, dönem ve hedef değer. Hedef primi kuralları bu kayda bağlanabilir.">{hedefFormu()}</PanelDrawer> : null}
        <details className="os-menu talep-menu">
          <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
          <div className="os-menu-list" role="menu">
            {yonetir && personel.length ? (
              <PanelDrawer triggerLabel="Toplu hedef girişi" triggerClassName="os-menu-item" yerlesim="sag" kicker="SATIŞ HEDEFİ" title={`${ayEtiketi(ay)} hedefleri`} description="Bütün kadro tek formda. Tutarı boş bırakmak hedefi kaldırır; sıfır hedef için 0 yazın. Binlik ayırıcı nokta, kuruş virgül: 30.000,00">
                {/* Eski ana ekranın formu: kadronun TAMAMI gönderiliyor, çünkü işlem formda olmayan kişinin hedefini "boşaltıldı" sayıp siliyor. */}
                <form action={hedefleriKaydet} className="panel-form kayit-formu">
                  <input type="hidden" name="ay" value={ay} />
                  {personel.map((p) => {
                    const t = hedef.get(p.id) ?? null;
                    return <Girdi key={p.id} etiket={p.full_name} name={`hedef_${p.id}`} type="text" inputMode="decimal" autoComplete="off" maxLength={18} defaultValue={t === null ? "" : liraYazisi(t)} placeholder="Hedef yok" />;
                  })}
                  <CekmeceFormEylemi>Hedefleri kaydet</CekmeceFormEylemi>
                </form>
              </PanelDrawer>
            ) : null}
            {/*
              KOPYALAMA AYRI BİR FORM: aynı formun içindeki ikinci düğme,
              Enter'a basan kullanıcının yazdığı rakamların üstüne geçen
              ayı kopyalardı. Yalnızca bu ayda BOŞ olan satırlar doldurulur.
            */}
            {yonetir && oncekiSayi > 0 && hedefsiz > 0 ? (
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

    {hedefKurallari.length ? (
      <p className="hedefler-prim" aria-label="Hedefe bağlı prim kuralları">
        <b>Bağlı prim kuralları ({ayEtiketi(ay)}):</b>{" "}
        {hedefKurallari.map((k, i) => {
          const bagli = k.hedef_idleri.filter((id) => ayIdleri.has(id)).length;
          return <span key={k.id}>{i ? " · " : ""}<Link href="/panel/hr/ucret?sekme=prim-kurallari">{k.ad}</Link> — {TUR_ADI[k.tur]}, eşik %{Number(k.hedef_esigi).toLocaleString("tr-TR")}, {k.hedef_idleri.length ? `${bagli} hedefe bağlı` : "kişinin aylık hedefi"}</span>;
        })}
      </p>
    ) : null}

    {gerceklesme_.dogrulanamayan.adet || gerceklesme_.dovizli ? (
      <p className="hedefler-prim" role="note">
        {gerceklesme_.dogrulanamayan.adet ? <>Bu ay imzalanan {gerceklesme_.dogrulanamayan.adet} sözleşmenin ({money(gerceklesme_.dogrulanamayan.tutar)}) imza anındaki temsilcisi doğrulanamadı; hiçbir hedefe yazılmadı. <Link href="/panel/hr/ucret?sekme=prim-hesaplama">Prim hesaplamada dayanakla doğrula</Link>.</> : null}
        {gerceklesme_.dogrulanamayan.adet && gerceklesme_.dovizli ? " " : null}
        {gerceklesme_.dovizli ? <>{gerceklesme_.dovizli} dövizli sözleşme TL hedefe sayılmadı.</> : null}
      </p>
    ) : null}

    <section className="panel-card talep-bilgi" aria-label={`${ayEtiketi(ay)} hedefleri`}>
      <ListeSuzgeci
        eylem="/panel/hr/hedefler"
        sekmeler={[]}
        gizli={siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] : []}
        ekSecimler={[
          { ad: "ay", etiket: "Dönem", deger: ay, secenekler: secenekler.map((s) => ({ deger: s, etiket: ayEtiketi(s) + (s === buAy ? " (bu ay)" : "") })) },
          { ad: "ekip", etiket: "Ekip", deger: ekip, secenekler: [{ deger: "", etiket: "Tüm ekipler" }, ...depListe.map((d) => ({ deger: d.id, etiket: d.name }))] },
          { ad: "sorumlu", etiket: "Sorumlu", deger: sorumlu, secenekler: [{ deger: "", etiket: "Tüm sorumlular" }, ...personel.map((p) => ({ deger: p.id, etiket: p.full_name }))] },
        ]}
        temizle={suzgecli ? "/panel/hr/hedefler" : null}
      />

      {satirlar.length ? (
        <div className="talep-tablo">
          <table className="crm-data-table hedefler-tablo">
            <TabloBasligi sutunlar={sutunlar} siralama={siralama} siralamaAdresi={(k) => adres(sonrakiSiralama(siralama, k))} />
            <tbody>
              {satirlar.map((r) => (
                <tr key={r.id}>
                  <td data-label="Hedef"><span className="crm-table-title">Aylık satış hedefi</span><span className="crm-table-sub">{r.adet ? `${r.adet} sözleşme` : "Henüz sözleşme yok"}</span></td>
                  <td data-label="Sorumlu">
                    <span className="crm-rep hedefler-kisi">
                      <i aria-hidden="true">{basHarf(r.p.full_name)}</i>
                      <span><Link href={`/panel/hr/${r.p.id}`}>{r.p.full_name}</Link><small>{(r.p.department_id && departman.get(r.p.department_id)) || r.p.job_title?.trim() || "—"}</small></span>
                    </span>
                  </td>
                  <td data-label="Dönem">{ayEtiketi(ay)}</td>
                  <td data-label="Gerçekleşme">
                    <span className="hedefler-gerceklesme">
                      <span className="hedefler-deger">{money(r.gerceklesen)} <small>/ {money(r.tutar)}</small></span>
                      <span className="hedefler-cubuk" aria-hidden="true"><i data-durum={r.durum} style={{ width: `${Math.min(100, Math.max(0, r.yuzde))}%` }} /></span>
                      <b>%{r.yuzde.toLocaleString("tr-TR")}</b>
                    </span>
                  </td>
                  <td data-label="Durum"><DurumEtiketi ton={DURUM[r.durum][1]}>{DURUM[r.durum][0]}</DurumEtiketi></td>
                  <td className="crm-table-actions">
                    {yonetir ? (
                      <details className="os-menu talep-menu">
                        <summary className="panel-secondary" aria-label={`${r.p.full_name} hedefi için işlemler`}>⋯</summary>
                        <div className="os-menu-list" role="menu">
                          <PanelDrawer triggerLabel="Düzenle" triggerClassName="os-menu-item" yerlesim="sag" kicker="SATIŞ HEDEFİ" title="Hedefi düzenle" description={`${r.p.full_name} · ${ayEtiketi(ay)}`}>{hedefFormu({ kisi: r.p, tutar: r.tutar })}</PanelDrawer>
                          <Link className="os-menu-item" href={`/panel/hr/${r.p.id}`} role="menuitem">Personeli aç</Link>
                        </div>
                      </details>
                    ) : null}
                  </td>
                  {/* Telefonda ortak liste kartı (Personel ve CRM listeleriyle aynı); eskiden hücreler satır içine dizilip durum etiketi başa düşüyordu. */}
                  <MobilSatir href={`/panel/hr/${r.p.id}`} baslik={`${r.p.full_name} · Aylık satış hedefi`}
                    durum={{ etiket: DURUM[r.durum][0], ton: DURUM[r.durum][1] }}
                    alt={[ayEtiketi(ay), `${money(r.gerceklesen)} / ${money(r.tutar)} · %${r.yuzde.toLocaleString("tr-TR")}`]}
                    isaretler={[r.adet ? { metin: `${r.adet} sözleşme`, ton: "sessiz" } : null]} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="crm-empty-state talep-bos-kutu ek-bos">
          <h2>{personel.length === 0 ? "Kadroda çalışan personel yok" : hedefler.length ? "Eşleşen hedef yok" : `${ayEtiketi(ay)} için hedef konmamış`}</h2>
          <p>{personel.length === 0 ? <>Hedef koymadan önce <Link href="/panel/hr">personel kaydı</Link> açın.</> : hedefler.length ? "Ekip veya sorumlu süzgecini değiştirin." : yonetir ? "“Yeni hedef” ile tek kişiye ya da ⋯ → “Toplu hedef girişi” ile bütün kadroya hedef koyun." : "Hedefleri Kurum Sahibi ve Yönetici koyar."}</p>
          {suzgecli && hedefler.length ? <div className="crm-empty-actions"><Link className="panel-secondary" href="/panel/hr/hedefler">Süzgeci temizle</Link></div> : null}
        </div>
      )}
    </section>
  </main>;
}
