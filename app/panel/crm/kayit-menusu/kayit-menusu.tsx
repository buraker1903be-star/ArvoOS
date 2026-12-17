"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { cekmeceAcaniBildir, kayittaAc } from "../../components/kayit-gezinme";
import { listeDonusunuKaydet } from "../liste-donusu";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useAcilirKonum } from "@/app/panel/components/acilir-konum";
import { OnayPenceresi, type OnayIstegi } from "@/app/panel/components/onay-penceresi";
import type { KayitEylemi } from "@/lib/crm-kayit-eylemleri";
import { deleteProposal, fastTrackProposalToContract, issueProposalLink } from "../proposal-actions";
import { deleteContract } from "../contract-actions";
import { sozlesmeLinkiOlustur } from "../sozlesme-gonderim-actions";
import { EylemSimgesi, DisliSimgesi } from "./simgeler";
import { kayitIslemOlayi, SOZLESME_GONDER_OLAYI, type KayitOzeti } from "./tipler";
import "./kayit-menusu.css";

/*
  SATIRIN DİŞLİ MENÜSÜ (02.12.2026, onaylı CRM mockup'ı).

  Satıra tıklamak kaydı açıyor (satir-tiklama.tsx); satır sonundaki dişli
  YALNIZCA o kaydın işlem menüsünü açıyor. Dişli bir düğme olduğu için
  satır tıklaması onu kendi işi sayıp karışmıyor.

  Menü tarayıcının üst katmanında (popover) açılıyor: liste kartı kendi
  içinde kaydığı için kartın içine çizilen bir menü alt satırlarda
  kesiliyordu (Genel Bakış'taki Ertele menüsünde yaşandı, takip.css).

  İşlemler üç türlü: gezinme (aç, talebe git), listedeki ORTAK çekmeceyi
  açan işlemler (temsilci, teklif, hatırlatıcı, arşiv… — kayit-islemleri.tsx)
  ve doğrudan sunucu işlemi (müşteriye gönder, sil). Hangisinin
  görüneceğine sayfa karar veriyor (lib/crm-kayit-eylemleri.ts); burada
  yalnızca ne yapılacağı var.
*/
const GEZINME: Record<string, (k: KayitOzeti) => string | null> = {
  ac: (k) => k.detay,
  duzenle: (k) => `${k.detay}?islem=duzenle`,
  talep: (k) => `/panel/crm/requests/${k.talepId}`,
  revizyonlar: (k) => `${k.detay}/revisions`,
  is: (k) => (k.isId ? `/panel/operations/${k.isId}` : null),
  /* Yorum yap: kaydın Yorumlar sekmesi açık gelir, odak yazma alanında (yorum-yaz-alani.tsx). */
  yorum: (k) => `${k.detay}?sekme=yorumlar&yorum=1`,
};

/* "… numaralı teklifi silinecek": iyelik eki, cümle edilgen. */
const TUR_ADI = { talep: "talebi", teklif: "teklifi", sozlesme: "sözleşmesi", is: "işi", finans: "kaydı", docentlik: "kaydı" } as const;

const hicbirSey = () => () => undefined;

export function KayitMenusu({ kayit, eylemler: tumEylemler, detayda = false, sunucuIslemleri }: {
  kayit: KayitOzeti; eylemler: KayitEylemi[]; detayda?: boolean;
  /*
    Finans satırları (09.12.2026): eylem anahtarı → sunucu işlemi (ör.
    arsivle → musteriArsiv). Alanlar eylemin `alanlar`ından, varsa önce
    `onay` sorulur. Yetki yine sunucu işleminde (runPanelAction +
    baglam("finance.cari.yonet")); menü yalnızca yetkisiz kullanıcıya
    işlemi göstermiyor.
  */
  sunucuIslemleri?: Record<string, (veri: FormData) => Promise<unknown>>;
}) {
  /*
    DETAY SAYFASINDA aynı menü (02.12.2026): işlemler ve yetki kuralları
    listedekiyle aynı kaynaktan (lib/crm-kayit-eylemleri.ts). Yalnızca
    "…ı aç" düşüyor (zaten kayıttayız) ve "Düzenle" adres değiştirmek
    yerine sayfadaki düzenleme çekmecesini olayla açıyor — aynı sayfaya
    ?islem=duzenle ile gitmek, kurulmuş çekmeceyi yeniden açmıyordu.
  */
  const eylemler = detayda ? tumEylemler.filter((x) => x.anahtar !== "ac") : tumEylemler;
  const [acik, setAcik] = useState(false);
  const [onay, setOnay] = useState<OnayIstegi | null>(null);
  /* Onay bekleyen Finans sunucu işlemi (silme dışındaki onaylı işlem). */
  const [bekleyen, setBekleyen] = useState<KayitEylemi | null>(null);
  const [calisiyor, baslat] = useTransition();
  const dugme = useRef<HTMLButtonElement>(null);
  const liste = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const router = useRouter();
  /*
    Satıra sağ tık (satir-tiklama.tsx) menüyü İMLECİN yanında açar: konum
    hesabı düğme yerine o noktaya bakar. Dişliyle açılınca nokta yok.
  */
  /* Çapa sabit bir nesne; noktayı ÇAĞRI anında okur (render sırasında ref'e yazılmaz). */
  const nokta = useRef<{ x: number; y: number } | null>(null);
  const capa = useRef({
    getBoundingClientRect: () => (nokta.current ? new DOMRect(nokta.current.x, nokta.current.y, 0, 0) : dugme.current?.getBoundingClientRect() ?? new DOMRect()),
  });
  const setNokta = (deger: { x: number; y: number } | null) => { nokta.current = deger; };
  useAcilirKonum(acik, capa as unknown as React.RefObject<HTMLElement | null>, liste);
  useEffect(() => {
    const oge = dugme.current;
    if (!oge) return;
    const ac = (olay: Event) => {
      const d = (olay as CustomEvent<{ x: number; y: number }>).detail;
      setNokta(d ?? null);
      setAcik(true);
    };
    oge.addEventListener("kayit-menusu-ac", ac);
    return () => oge.removeEventListener("kayit-menusu-ac", ac);
  }, []);
  /*
    Menü ve onay penceresi panelin köküne çiziliyor (PanelDrawer gibi):
    hücrenin içinde kaldıklarında telefon listesinin "eylem hücresindeki
    her öğe inline-flex" kuralı (mobil-satir.css) kapalı menüyü de
    görünür yapıyordu. Tema değişkenleri .panel-root'ta.
  */
  const istemcide = useSyncExternalStore(hicbirSey, () => true, () => false);
  const kok = istemcide ? (document.querySelector(".panel-root") ?? document.body) : null;

  /* Açılınca ilk öğeye odak; dışarı tıklama ve kaydırma dışı Esc kapatır. */
  useEffect(() => {
    if (!acik) return;
    liste.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();
    const disari = (olay: PointerEvent) => {
      const hedef = olay.target as Node;
      if (!liste.current?.contains(hedef) && !dugme.current?.contains(hedef)) setAcik(false);
    };
    document.addEventListener("pointerdown", disari);
    return () => document.removeEventListener("pointerdown", disari);
  }, [acik]);

  const kapat = (odakla = true) => {
    setAcik(false);
    if (odakla) dugme.current?.focus();
  };

  const tusla = (olay: React.KeyboardEvent<HTMLDivElement>) => {
    const ogeler = [...(liste.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']") ?? [])];
    const simdiki = ogeler.indexOf(document.activeElement as HTMLButtonElement);
    const git = (sira: number) => ogeler[(sira + ogeler.length) % ogeler.length]?.focus();
    if (olay.key === "ArrowDown") { olay.preventDefault(); git(simdiki + 1); }
    else if (olay.key === "ArrowUp") { olay.preventDefault(); git(simdiki - 1); }
    else if (olay.key === "Home") { olay.preventDefault(); git(0); }
    else if (olay.key === "End") { olay.preventDefault(); git(ogeler.length - 1); }
    else if (olay.key === "Escape") { olay.preventDefault(); olay.stopPropagation(); kapat(); }
    else if (olay.key === "Tab") kapat(false);
  };

  const sunucuya = (islem: (veri: FormData) => Promise<unknown>, alanlar: Record<string, string>) => {
    const veri = new FormData();
    for (const [ad, deger] of Object.entries(alanlar)) veri.set(ad, deger);
    baslat(async () => { await islem(veri); router.refresh(); });
  };

  const sec = (eylem: KayitEylemi) => {
    /* Detayda "Düzenle" ve "Yorum yap" sayfadaki çekmece/sekmeyi olayla açıyor; adres değiştirmek kurulmuş bileşeni yeniden açmıyordu. */
    if (detayda && eylem.anahtar === "yorum") {
      kapat(false);
      window.dispatchEvent(new CustomEvent("crm:sekme-ac", { detail: "yorumlar" }));
      window.dispatchEvent(new CustomEvent("crm:yorum-odak"));
      return;
    }
    /* İşte "Düzenle" listedeki düzenleme çekmecesini açar (termin + durum, operations/isler/is-islemleri.tsx); iş detayında ayrı bir düzenleme ekranı yok. */
    /* Adres taşıyan işlem (Finans): aynı sayfadaki çekmece kaydırmayı bozmadan açılır (satir-tiklama.tsx ile aynı kural). */
    if (eylem.href && eylem.yeniSekme) { kapat(); window.open(eylem.href, "_blank", "noopener"); return; }
    /* Olay taşıyan işlem (Doçentlik): sayfadaki çekmece olayla açılır; menü kapanıp odak dişliye döndükten sonra, çekmece kapanınca odak yine oraya gelsin. */
    if (eylem.olay) { const ad = eylem.olay; kapat(); cekmeceAcaniBildir(dugme.current); requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(ad, { detail: eylem.olayDetay }))); return; }
    /* Detayı aç (listelerde): kaydın tam sayfası, satır tıklamasıyla aynı yer; listeye dönüş kaydedilir (liste-donusu.ts). */
    if (eylem.anahtar === "ac" && eylem.tamSayfa && kayit.detay) { kapat(false); listeDonusunuKaydet(kayit.detay); router.push(kayit.detay); return; }
    /* "Tam sayfada aç" (sözleşme çekmecesi): kayıt açılışını atlar; yoksa aynı kaydı yine çekmecede açardı. */
    if (eylem.href && eylem.tamSayfa) { kapat(false); router.push(eylem.href); return; }
    if (eylem.href) {
      kapat(false);
      const ayniSayfa = new URL(eylem.href, window.location.href).pathname === window.location.pathname;
      /* Kayıt (Sözleşmeyi aç, Cari ekstre…) bulunulan sayfada çekmecede; odak kapanınca dişliye. */
      if (!kayittaAc(router, eylem.href, dugme.current)) {
        /* Aynı sayfanın çekmecesi (Tahsilat kaydet): menü kapanıyor, odak çekmece kapanınca dişliye. */
        if (ayniSayfa) cekmeceAcaniBildir(dugme.current);
        router.push(eylem.href, ayniSayfa ? { scroll: false } : undefined);
      }
      return;
    }
    const sunucuIslemi = sunucuIslemleri?.[eylem.anahtar];
    if (sunucuIslemi) {
      kapat();
      if (eylem.onay) {
        setBekleyen(eylem);
        setOnay({ ust: `${kayit.musteri} · ${kayit.no}`, baslik: eylem.onay.baslik, metin: eylem.onay.metin, onayEtiketi: eylem.etiket, tehlike: eylem.ton === "tehlike" });
      } else sunucuya(sunucuIslemi, eylem.alanlar ?? {});
      return;
    }
    const adres = (detayda || kayit.tur === "is" || kayit.tur === "finans") && eylem.anahtar === "duzenle" ? null : kayit.tur === "finans" ? null : GEZINME[eylem.anahtar]?.(kayit);
    if (adres) { kapat(false); if (!kayittaAc(router, adres, dugme.current)) router.push(adres); return; }
    /*
      SÖZLEŞME: LİNK VE GÖNDERİM AYRI (02.12.2026, lib/sozlesme-gonderim.ts).
      "Sözleşme linki oluştur" yalnızca bağlantıyı üretir, satır yerinde
      kalır. "Müşteriye gönder" detaydaki gönderim kontrollerini açar:
      detayda olayla, listede detaya `?islem=gonder` ile. Kontroller tek
      yerde (contracts/[id]/gonderim-kontrolleri.tsx); listenin ayrı bir
      gönderim yolu yok, yani liste, detay ve satır menüsü aynı sorulara
      bağlı.
    */
    if (kayit.tur === "sozlesme" && eylem.anahtar === "baglanti") {
      kapat();
      sunucuya(sozlesmeLinkiOlustur, { contract_id: kayit.id });
      return;
    }
    if (kayit.tur === "sozlesme" && eylem.anahtar === "gonder") {
      if (detayda) {
        kapat();
        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(SOZLESME_GONDER_OLAYI)));
      } else {
        kapat(false);
        if (!kayittaAc(router, `${kayit.detay}?islem=gonder`, dugme.current)) router.push(`${kayit.detay}?islem=gonder`);
      }
      return;
    }
    if (eylem.anahtar === "gonder") {
      kapat();
      /* Detayda gönderim detaya döner (sunucu redirect_to yalnızca o kaydın yolunu kabul ediyor); listede liste paylaşım kartını gösterir. */
      if (kayit.tur === "teklif") sunucuya(issueProposalLink, { proposal_id: kayit.id, ...(detayda ? { redirect_to: kayit.detay } : {}) });
      return;
    }
    if (eylem.anahtar === "donustur") { kapat(); sunucuya(fastTrackProposalToContract, { proposal_id: kayit.id }); return; }
    if (eylem.anahtar === "sil") {
      kapat();
      /* Onayda müşterinin adı ve kayıt numarası: yanlış satırın dişlisine basıldıysa burada görülsün. */
      setOnay({
        ust: `${kayit.musteri} · ${kayit.no}`,
        baslik: eylem.etiket,
        metin: `${kayit.musteri} müşterisinin ${kayit.no} numaralı ${TUR_ADI[kayit.tur]} kalıcı olarak silinecek. Bu işlem geri alınamaz ve kayıt raporlardan da düşer.`,
        onayEtiketi: eylem.etiket,
        tehlike: true,
      });
      return;
    }
    /* Ortak çekmece: önce menü kapanıp odak dişliye dönüyor, çekmece kapanınca odak oraya geri gelsin. */
    kapat();
    requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(kayitIslemOlayi(eylem.anahtar), { detail: kayit })));
  };

  const silmeyiOnayla = () => {
    const finansIslemi = bekleyen ? sunucuIslemleri?.[bekleyen.anahtar] : undefined;
    if (bekleyen && finansIslemi) {
      const veri = new FormData();
      for (const [ad, deger] of Object.entries(bekleyen.alanlar ?? {})) veri.set(ad, deger);
      baslat(async () => { await finansIslemi(veri); setOnay(null); setBekleyen(null); router.refresh(); });
      return;
    }
    const islem = kayit.tur === "teklif" ? deleteProposal : deleteContract;
    const alan = kayit.tur === "teklif" ? "proposal_id" : "contract_id";
    const veri = new FormData();
    veri.set(alan, kayit.id);
    /* Listede silinen satır yerinde kaybolur (kaynak=liste); detayda silinen kayıt yeniden okunamaz, sunucu listeye yönlendirir. */
    if (!detayda) veri.set("kaynak", "liste");
    baslat(async () => { await islem(veri); setOnay(null); router.refresh(); });
  };

  const normal = eylemler.filter((x) => x.ton !== "tehlike");
  const tehlikeli = eylemler.filter((x) => x.ton === "tehlike");
  const oge = (x: KayitEylemi) => (
    <button key={x.anahtar} type="button" role="menuitem" className="kayit-menu-oge" data-ton={x.ton === "tehlike" ? "tehlike" : undefined} data-eylem={x.anahtar} onClick={() => sec(x)}>
      <EylemSimgesi anahtar={x.anahtar} />
      <span>{x.etiket}</span>
    </button>
  );

  return (
    <>
      <button
        ref={dugme}
        type="button"
        className="kayit-disli"
        aria-label={`${kayit.musteri} · ${kayit.no} işlemleri`}
        aria-haspopup="menu"
        aria-expanded={acik}
        aria-controls={menuId}
        disabled={calisiyor}
        onClick={() => { setNokta(null); setAcik((x) => !x); }}
      >
        <DisliSimgesi />
      </button>
      {kok ? createPortal(<>
      <div ref={liste} id={menuId} popover="manual" role="menu" aria-label={`${kayit.no} işlemleri`} className="kayit-menu" hidden={!acik} onKeyDown={tusla}>
        {normal.map(oge)}
        {tehlikeli.length ? <hr className="kayit-menu-ayirici" /> : null}
        {tehlikeli.map(oge)}
      </div>
      {onay ? <OnayPenceresi istek={onay} calisiyor={calisiyor} onIptal={() => { setOnay(null); setBekleyen(null); /* Pencere kapanınca tarayıcı odağı açılıştaki (artık olmayan) menü öğesine döndürmeye çalışıp gövdeye düşürüyordu; dişliye bir kare sonra. */ requestAnimationFrame(() => dugme.current?.focus()); }} onOnay={silmeyiOnayla} /> : null}
      </>, kok) : null}
    </>
  );
}
