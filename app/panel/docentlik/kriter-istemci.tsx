"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AcilirMenu } from "../components/acilir-menu";
import { usePanelCekmece } from "../components/cekmece-baglami";
import { CekmeceFormEylemi } from "../components/cekmece-form-eylemi";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { VazgecDugmesi } from "../components/vazgec-dugmesi";
import { DosyaSecici, DugmeBaglanti, DurumEtiketi, Girdi, MetinAlani, OnayKutusu, type DosyaSecimi } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { kriterKurallariOku } from "./kriter-actions";
import { uakAdresiOnerisi, UAK_PDF_SINIRI } from "@/lib/docentlik/uak-belge";
import "../components/acilir-menu.css";

/*
  Kriter setleri sekmesinin tarayıcı parçaları (14.12.2026). Çekmeceler
  sunucuda çiziliyor (tetikleyicisiz PanelDrawer + acmaOlayi); burada
  yalnızca onları açan olayı yayan iki düğme var.
*/

/*
  Setin detay çekmecesini açar (satır tıklaması da bunu `.satir-ac`
  üzerinden tetikler: crm/satir-tiklama.tsx).

  ADRESLE AÇILIR (16.12.2026, performans turu 2): ?set=<kimlik>. Sunucu
  yalnızca o setin çekmecesini çiziyor. Eskiden her setin çekmecesi
  (bütün kuralları, kaynak alıntıları, uzman formları ve JSON düzenleme
  kutuları) kapalıyken de sayfaya gömülüydü: önizlemede 4 sette sekmenin
  yükü 610 KB, açılışı 1,2 sn idi. Aynı set kapanıp hemen yeniden
  istenirse çekmece ağaçta kapalı duruyor olabilir (baslangicAcik ilk
  çizimde okunur): ona açma olayı da gönderilir; dinleyen yoksa bir şey
  olmaz (operasyon/isler/cekmece-yonlendirici.tsx ile aynı kalıp).
*/
export function SetAcDugmesi({ olay, children, etiket }: { olay: string; children: React.ReactNode; etiket: string }) {
  const router = useRouter();
  const id = olay.slice(olay.indexOf(":") + 1);
  const ac = () => {
    const url = new URL(window.location.href);
    url.searchParams.set("set", id);
    router.push(`${url.pathname}?${url.searchParams.toString()}`, { scroll: false });
    window.dispatchEvent(new CustomEvent(olay));
  };
  /* data-set: kabul betiği satırı kimlikle bulup GERÇEK tıklamayla açıyor (eskiden olayı elle gönderiyordu, ?set= akışını sınamıyordu). */
  return (
    <button type="button" className="satir-ac dct-set-ac" aria-label={etiket} data-set={id} onClick={ac}>
      {children}
    </button>
  );
}

/* Set çekmecesi kapanınca ?set düşer: adres hemen (geri tuşu ve kopyalanan adres kapanmış çekmeceyi açmasın), ağaç ardından. */
export function SetCekmeceYonlendirici() {
  const router = useRouter();
  useEffect(() => {
    const kapandi = (olay: Event) => {
      const ad = (olay as CustomEvent<{ olay: string | null }>).detail?.olay ?? "";
      if (!ad.startsWith("dct-set-ac:")) return;
      const url = new URL(window.location.href);
      if (!url.searchParams.has("set")) return;
      url.searchParams.delete("set");
      const q = url.searchParams.toString();
      const hedef = q ? `${url.pathname}?${q}` : url.pathname;
      window.history.replaceState(window.history.state, "", hedef);
      router.replace(hedef, { scroll: false });
    };
    /* Dişli menüsünün "Ayrıntıyı aç"ı (17.12.2026): satır tıklamasıyla aynı yol, ?set= + açma olayı. */
    const istek = (olay: Event) => {
      const id = String((olay as CustomEvent<string>).detail ?? "");
      if (!id) return;
      const url = new URL(window.location.href);
      url.searchParams.set("set", id);
      router.push(`${url.pathname}?${url.searchParams.toString()}`, { scroll: false });
      window.dispatchEvent(new CustomEvent(`dct-set-ac:${id}`));
    };
    window.addEventListener("panel-drawer-kapandi", kapandi);
    window.addEventListener("dct-set-istek", istek);
    return () => { window.removeEventListener("panel-drawer-kapandi", kapandi); window.removeEventListener("dct-set-istek", istek); };
  }, [router]);
  return null;
}

/*
  Teknik işlemler menüsü (yalnızca crm.docentlik.kriter). JSON ile set ve
  alanı/dönemi elle seçilen eski PDF yolu personel akışı değil, yedek
  yollar: ana eylem "ÜAK PDF'i yükle". Eskiden JSON düğmesi ana eylemle
  yan yanaydı; 15.12.2026'dan beri elle PDF yolu da buraya taşındı.
*/
export function DigerIslemler({ islemler }: { islemler: { olay: string; etiket: string }[] }) {
  return (
    <AcilirMenu etiket="Teknik işlemler" tetik={<span>Teknik ⋯</span>} tetikSinif="panel-secondary dct-diger">
      {(kapat) => islemler.map((x) => (
        <button key={x.olay} type="button" role="menuitem" className="os-menu-item" onClick={() => { kapat(); window.dispatchEvent(new CustomEvent(x.olay)); }}>
          {x.etiket}
        </button>
      ))}
    </AcilirMenu>
  );
}

/*
  ÜAK PDF'İ YÜKLE FORMU (15.12.2026). Personel bir ya da birden fazla ÜAK
  PDF'i seçer; her dosya için ÜAK adresi ayrı satırda istenir, çünkü
  kurallar bu adrese ve sayfa numarasına bağlanır. Dosya adı ÜAK'ın
  /documents/documents/<onaltılık>.pdf kalıbındaysa adres önerilir
  (değiştirilebilir); değilse boş kalır, uydurma adres üretilmez. Adres
  kutuları dosya sırasıyla gönderilir: sunucu i. dosyayı i. adresle eşler.

  Dosya alanı ortak DosyaSecici: seçilen dosyaların adı, toplam boyutu ve
  sınır hatası gönderimden ÖNCE görünür; "Yükle ve taslağı çıkar" yalnızca
  geçerli seçimde açılır. Eskiden yerel dosya kutusuydu ve 5 MB'ı aşan
  ya da PDF olmayan seçim ancak yüklemeden sonra sunucu hatasıyla
  öğreniliyordu; düğme her zaman açıktı.
*/
export function PdfYukleFormu({ eylem }: { eylem: (formData: FormData) => Promise<void> }) {
  const [secim, setSecim] = useState<DosyaSecimi | null>(null);
  const gecerli = Boolean(secim?.gecerli);
  return (
    <form action={eylem} className="panel-form kayit-formu cekmece-formu dct-cekmece-formu">
      <fieldset className="talep-bolum" data-bolum="pdf">
        <legend className="kayit-formu-bolum">ÜAK belgeleri</legend>
        <div className="dct-pdf-dosyalar">
          <DosyaSecici etiket="ÜAK PDF'leri" name="pdf" accept="application/pdf,.pdf" multiple required
            kural={{ tur: "pdf", enCokAdet: UAK_PDF_SINIRI.adet, toplamSinir: UAK_PDF_SINIRI.toplam }} onSecim={setSecim}
            aciklama={`Bir ya da birden fazla temel alan tablosu (en çok ${UAK_PDF_SINIRI.adet}). Temel alan, tablo numarası ve dönem PDF'in kendi metninden okunur.`} />
          {secim && !secim.hata ? secim.dosyalar.map((d, i) => (
            <Girdi key={`${i}-${d.ad}`} etiket={`${d.ad} · ÜAK adresi`} name="pdf_url" type="url" required maxLength={500}
              defaultValue={uakAdresiOnerisi(d.ad)} placeholder="https://www.uak.gov.tr/documents/documents/…pdf" />
          )) : null}
        </div>
        <p className="dct-not" data-ton="bilgi">Aynı temel alan ve tablonun yeni dönem PDF&apos;i önceki sete bağlanır ve farkı inceleme sayfasında gösterilir. Aynı PDF yeniden yüklenirse yeni taslak açılmaz. Taranmış (resim) PDF okunamaz.</p>
      </fieldset>
      <div className="panel-form-actions kayit-formu-eylem talep-eylem">
        {!gecerli ? <p>{secim?.hata ? "Seçimi düzeltin." : "Önce PDF seçin."}</p> : null}
        <VazgecDugmesi />
        <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="ArvoAI okuyor…" kapali={!gecerli}>Yükle ve taslağı çıkar</GonderDugmesi>
      </div>
    </form>
  );
}

/*
  KURALI DÜZELT (15.12.2026). Satırdaki "Düzelt" düğmesi kuralın verisiyle
  ortak sağ çekmeceyi açar (kural listesi başına TEK çekmece: 88 kurallı
  sette 88 form çizilmesin). Eskiden düzeltme formu Doğrulama hücresinde
  bir <details> içinde açılıyordu: satır formu sığdırmak için 400 px'e
  uzuyor, tablo kayıyor, dar sütundaki kutular okunmuyordu.
*/
export type KuralDuzeltVerisi = {
  yer: string;
  etiket: string;
  /** Kuralın şimdiki puanı / koşulu, tablodaki yazısıyla. */
  kural: string;
  alanEtiket: string | null;
  alanDeger: string;
  bent: string;
  sayfa: number | null;
  alinti: string;
  url: string | null;
  belirsiz: string | null;
  celiski: string | null;
  durum: string;
  aciklama: string | null;
};

/** PDF'i olmayan kural: alıntı ve sayfa denetlenemez, düzeltmeden önce belge yüklenmeli. */
const pdfYok = (v: KuralDuzeltVerisi) => !v.url || v.durum === "belge_yok" || v.durum === "kaynak_yok";

export function KuralDuzeltIcerigi({ setId, eylem, yuklemeAdresi }: { setId: string; eylem: (formData: FormData) => Promise<void>; yuklemeAdresi: string }) {
  const cekmece = usePanelCekmece();
  const v = (cekmece?.acilis.detay ?? null) as KuralDuzeltVerisi | null;
  const baslikAyarla = cekmece?.baslikAyarla;
  useEffect(() => {
    if (v) baslikAyarla?.({ title: `Kuralı düzelt · ${v.etiket}`, description: "Değişiklik yalnızca bu kuralın incelemesini sıfırlar; gerekçe kayda girer." });
  }, [v, baslikAyarla]);
  if (!v) return null;
  const yok = pdfYok(v);
  return (
    <form key={cekmece?.acilis.sira} action={eylem} className="panel-form kayit-formu cekmece-formu dct-cekmece-formu">
      <input type="hidden" name="set_id" value={setId} /><input type="hidden" name="yer" value={v.yer} />
      <section className="dct-duzelt-mevcut" aria-label="Mevcut kural">
        <h3 className="kayit-formu-bolum">Mevcut kural</h3>
        <dl>
          <div><dt>Kural</dt><dd>{v.etiket}</dd></div>
          <div><dt>Puan / koşul</dt><dd>{v.kural || "—"}</dd></div>
          <div><dt>ÜAK bendi</dt><dd>{v.bent || "Bent yazılmamış"}</dd></div>
          <div><dt>PDF sayfası</dt><dd>{v.url && v.sayfa ? <a href={`${v.url}#page=${v.sayfa}`} target="_blank" rel="noreferrer">PDF&apos;te s. {v.sayfa}&apos;i aç ↗</a> : v.sayfa ? `s. ${v.sayfa} (bağlantı yok)` : "Sayfa yok"}</dd></div>
          <div className="dct-duzelt-genis"><dt>Kaynak alıntısı</dt><dd>{v.alinti ? <q className="dct-alinti">{v.alinti}</q> : "Alıntı yok"}</dd></div>
          <div className="dct-duzelt-genis"><dt>Kaynak denetimi</dt><dd>
            <DurumEtiketi ton={v.durum === "tamam" ? "success" : "danger"}>{v.durum === "tamam" ? "PDF'te bulundu" : "Doğrulanamadı"}</DurumEtiketi>
            {v.aciklama ? <small>{v.aciklama}</small> : null}
            {v.belirsiz ? <small className="dct-belirsiz">Belirsiz: {v.belirsiz}</small> : null}
            {v.celiski ? <small className="dct-belirsiz" data-tur="celiski">Çelişkili: {v.celiski}</small> : null}
          </dd></div>
        </dl>
        {yok ? (
          <div className="dct-not dct-duzelt-pdf-yok" data-ton="bekliyor" role="note">
            <p><b>Kaynak PDF yüklenmedi.</b> {v.url ? <>Bu kuralın bağlandığı belge (<a href={v.url} target="_blank" rel="noreferrer">ÜAK bağlantısı</a>) sisteme yüklenmemiş</> : "Bu kuralın ÜAK bağlantısı yok"}; sayfa ve alıntı denetlenemez. Önce ilgili ÜAK PDF&apos;ini yükleyin, sonra düzeltin.</p>
            <DugmeBaglanti href={yuklemeAdresi} tur="ikincil" boyut="sik">ÜAK PDF&apos;ini yükle</DugmeBaglanti>
          </div>
        ) : null}
      </section>
      <fieldset className="talep-bolum" data-bolum="duzeltme">
        <legend className="kayit-formu-bolum">Düzeltme</legend>
        {v.alanEtiket ? <Girdi etiket={v.alanEtiket} name="deger" inputMode="decimal" defaultValue={v.alanDeger} maxLength={12} /> : null}
        <Girdi etiket="ÜAK bendi" name="bent" defaultValue={v.bent} maxLength={80} />
        <Girdi etiket="PDF sayfası" name="sayfa" inputMode="numeric" defaultValue={v.sayfa == null ? "" : String(v.sayfa)} maxLength={3} />
        <MetinAlani etiket="Kaynak alıntısı (PDF'ten birebir)" name="alinti" rows={4} maxLength={600} defaultValue={v.alinti} />
        {v.belirsiz || v.celiski ? <label className="dct-onay"><OnayKutusu name="isaret_kaldir" /> <span>Belirsiz / çelişkili işaretini kaldır (belgede doğruladım)</span></label> : null}
        <MetinAlani etiket="Gerekçe (belgede ne yazıyor?)" name="notu" rows={3} maxLength={500} required />
      </fieldset>
      <CekmeceFormEylemi>Düzeltmeyi kaydet</CekmeceFormEylemi>
    </form>
  );
}

/*
  "Yeni sürüm" çekmecesinin JSON alanı (17.12.2026, performans turu 4):
  kurallar sayfayla gelmez, çekmece İLK açıldığında sunucudan okunur
  (kriter-actions.ts → kriterKurallariOku, aynı yetki). İçerik çekmece
  kapalıyken de çizili kaldığı için açılışı bağlamın sayacından anlıyoruz;
  bir kez okunan metin ve kullanıcının düzenlemesi kapatıp açınca kalır.
  Okunana kadar alan boş ve kilitli: "required" boş gönderimi durdurur.
*/
export function KurallarJsonAlani({ setId, aciklama }: { setId: string; aciklama: string }) {
  const acilis = usePanelCekmece()?.acilis.sira ?? 0;
  // Sonuç hangi denemeye ait: deneme artınca eski hata "yükleniyor"a döner (durum türetilir, effect içinde eşzamanlı set yok).
  const [deneme, setDeneme] = useState(0);
  const [sonuc, setSonuc] = useState<{ deneme: number; metin: string; hata: boolean } | null>(null);
  const istendi = acilis > 0;
  const guncel = sonuc && sonuc.deneme === deneme ? sonuc : null;
  const okundu = sonuc && !sonuc.hata ? sonuc : null;
  useEffect(() => {
    if (!istendi || okundu) return;
    let iptal = false;
    kriterKurallariOku(setId).then(
      (r) => { if (!iptal) setSonuc("kurallar" in r ? { deneme, metin: r.kurallar, hata: false } : { deneme, metin: r.hata, hata: true }); },
      () => { if (!iptal) setSonuc({ deneme, metin: "Kurallar okunamadı. Bağlantınızı denetleyip yeniden deneyin.", hata: true }); },
    );
    return () => { iptal = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnızca ilk açılış ve "Tekrar dene" okur; okunan metin kalır
  }, [istendi, deneme, setId]);
  if (okundu) {
    return <MetinAlani etiket="Kurallar (JSON)" name="kurallar" required rows={16} spellCheck={false} defaultValue={okundu.metin} aciklama={aciklama} />;
  }
  const hata = guncel?.hata ? guncel.metin : null;
  return (
    <>
      <MetinAlani etiket="Kurallar (JSON)" name="kurallar" required rows={16} spellCheck={false} disabled defaultValue=""
        aciklama={hata ?? "Kurallar yükleniyor…"} />
      {hata ? <button type="button" className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} onClick={() => setDeneme((d) => d + 1)}>Tekrar dene</button> : null}
    </>
  );
}
