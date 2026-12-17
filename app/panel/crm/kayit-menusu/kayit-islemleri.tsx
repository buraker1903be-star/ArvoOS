"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PanelDrawer, usePanelCekmece } from "@/app/panel/components/panel-drawer";
import { Dugme } from "@/app/panel/components/ui";
import { VazgecDugmesi } from "@/app/panel/components/vazgec-dugmesi";
import { formatPersonName } from "@/lib/format-name";
import { archiveOpportunity, assignOpportunity, talebiBirak } from "../actions";
import { resolveProposal } from "../proposal-actions";
import { markContractStatus } from "../contract-actions";
import { ProposalBuilderForm } from "../proposal-builder-form";
import { HatirlaticiFormu } from "../takip/hatirlatici-formu";
import { kayitIslemOlayi, type KayitOzeti, type KayitTuru } from "./tipler";

/* CRM kayıtları; işin çekmeceleri ayrı (operations/isler/is-islemleri.tsx), hatırlatıcısı yok. */
type CrmKayitTuru = Exclude<KayitTuru, "is" | "finans" | "docentlik">;
import "../../components/kayit-formu.css";
import "./kayit-menusu.css";

/*
  LİSTENİN ORTAK İŞLEM ÇEKMECELERİ (02.12.2026).

  Her satıra ayrı çekmece ve form çizmek yerine liste başına HER İŞLEM
  İÇİN BİR çekmece var; satırın dişli menüsü onu kaydın özetiyle açıyor
  (PanelDrawer acmaOlayi). İçerik açılış sırasıyla anahtarlı: bir kaydın
  yarım bıraktığı form ötekine taşınmıyor.

  Formlar detay sayfasındakilerle AYNI sunucu işlemlerini çağırıyor
  (assignOpportunity, createProposal, createContractDirectly,
  archiveOpportunity, talebiBirak, resolveProposal, markContractStatus,
  hatirlaticiEkle); yetki, RLS, bildirim ve etkinlik kaydı orada. Liste
  yerinde yenileniyor: adres değişmediği için arama ve süzgeç kalıyor,
  sağ çekmece kapanınca kaydırma konumu geri yazılıyor (panel-drawer).
*/

export type Temsilci = { id: string; full_name: string; job_title?: string | null };

export function useKayit(): { kayit: KayitOzeti | null; sira: number } {
  const baglam = usePanelCekmece();
  return { kayit: (baglam?.acilis.detay as KayitOzeti | null) ?? null, sira: baglam?.acilis.sira ?? 0 };
}

/** Çekmece başlığını kayda göre yazar (aynı çekmece her satır için açılıyor). */
export function useBaslik(kayit: KayitOzeti | null, baslik: (k: KayitOzeti) => { title: string; description?: string }) {
  const baglam = usePanelCekmece();
  const ayarla = baglam?.baslikAyarla;
  const metin = kayit ? baslik(kayit) : null;
  const anahtar = metin ? `${metin.title}|${metin.description ?? ""}` : "";
  useEffect(() => {
    if (!ayarla) return;
    ayarla(metin);
    // metin her çizimde yeni nesne; anahtar değişince yazılır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anahtar, ayarla]);
}

/** Üstteki kayıt kartı: müşteri ve kaynak kayıt (mockup: "Hakan Öztürk · TLP-1048"). */
export function KayitKarti({ kayit, alt }: { kayit: KayitOzeti; alt?: ReactNode }) {
  return (
    <div className="kayit-kart">
      <span className="kayit-kart-avatar" aria-hidden="true">{kayit.musteri.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("")}</span>
      <div className="kayit-kart-metin">
        <strong>{kayit.musteri}<span className="kayit-kart-no"> · {kayit.no}</span></strong>
        <small>{kayit.konu}</small>
        {alt ? <small>{alt}</small> : null}
      </div>
    </div>
  );
}

/* Ortak bileşene taşındı (components/vazgec-dugmesi.tsx); buradaki kullanıcılar için yeniden dışa veriliyor. */
export { VazgecDugmesi };

/* ── Temsilci ata / değiştir ──────────────────────────────────────── */

function TemsilciSecimi({ temsilciler }: { temsilciler: Temsilci[] }) {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, (k) => k.temsilciId
    ? { title: "Temsilciyi değiştir", description: "Talep yeni temsilcinin listesine geçer; yeni temsilci bilgilendirilir." }
    : { title: "Temsilci ata", description: "Talebi yürütecek temsilciyi seçin; seçilen kişi bilgilendirilir." });
  if (!kayit) return null;
  return <TemsilciFormu key={sira} kayit={kayit} temsilciler={temsilciler} />;
}

function TemsilciFormu({ kayit, temsilciler }: { kayit: KayitOzeti; temsilciler: Temsilci[] }) {
  const [arama, setArama] = useState("");
  const [secili, setSecili] = useState(kayit.temsilciId ?? "");
  const gorunen = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr-TR");
    return q ? temsilciler.filter((t) => `${t.full_name} ${t.job_title ?? ""}`.toLocaleLowerCase("tr-TR").includes(q)) : temsilciler;
  }, [arama, temsilciler]);
  const degisti = Boolean(secili) && secili !== kayit.temsilciId;
  return (
    <form className="panel-form kayit-formu temsilci-formu" action={assignOpportunity}>
      <input type="hidden" name="opportunity_id" value={kayit.id} />
      <div className="wide">
        <KayitKarti kayit={kayit} alt={<>Mevcut temsilci: <b>{kayit.temsilciAdi ? formatPersonName(kayit.temsilciAdi) : "Atanmamış"}</b></>} />
      </div>
      <label className="wide os5-alan">
        <span className="os5-etiket">Temsilci ara</span>
        <input className="os5-girdi" type="search" value={arama} onChange={(o) => setArama(o.target.value)} placeholder="Ad ya da unvan" autoComplete="off" aria-controls="temsilci-listesi" />
      </label>
      <fieldset className="wide temsilci-liste" id="temsilci-listesi">
        <legend className="os5-etiket">Atanabilir aktif temsilciler</legend>
        {gorunen.length ? gorunen.map((t) => (
          <label key={t.id} className="temsilci-satir" data-secili={secili === t.id || undefined}>
            <input type="radio" name="assigned_employee_id" value={t.id} checked={secili === t.id} onChange={() => setSecili(t.id)} required />
            <span className="temsilci-avatar" aria-hidden="true">{t.full_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("")}</span>
            <span className="temsilci-ad"><b>{formatPersonName(t.full_name)}</b>{t.job_title ? <small>{t.job_title}</small> : null}</span>
            {t.id === kayit.temsilciId ? <span className="temsilci-mevcut">Mevcut</span> : null}
          </label>
        )) : <p className="temsilci-bos">{temsilciler.length ? "Aramaya uyan temsilci yok." : "Talep alabilen aktif temsilci yok. Personel kartında “satış talebi alabilir” açılmalı."}</p>}
      </fieldset>
      {/* Hatırlatıcının sorumlusu atamayla DEĞİŞMİYOR: kimin takip edeceği ayrı bir karar, sessizce taşınmaz. */}
      <p className="wide kayit-formu-not">Talebe bağlı açık hatırlatıcılar mevcut sorumlusunda kalır.</p>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <Dugme type="submit" disabled={!degisti}>{kayit.temsilciId ? "Temsilciyi değiştir" : "Temsilciyi ata"}</Dugme>
      </div>
    </form>
  );
}

/* ── Teklif / direkt sözleşme ─────────────────────────────────────── */

function BelgeOlustur({ mod, temsilciler }: { mod: "proposal" | "contract"; temsilciler: Temsilci[] }) {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, (k) => ({
    title: mod === "contract" ? "Direkt sözleşme oluştur" : "Teklif oluştur",
    description: mod === "contract"
      ? `${k.musteri} için tutarı ve ödeme planını belirleyin; müşteri onayı beklenmeden sözleşme oluşturulur.`
      : `${k.musteri} için tutarı, ödeme planını ve tahmini teslim tarihini belirleyin.`,
  }));
  if (!kayit) return null;
  return (
    <ProposalBuilderForm
      key={sira}
      opportunityId={kayit.id}
      title={kayit.konu}
      scope={kayit.kapsam ?? ""}
      representatives={temsilciler}
      needsRepresentative={!kayit.temsilciId}
      mode={mod}
      ust={<KayitKarti kayit={kayit} alt="Kaynak talep" />}
      vazgec
    />
  );
}

/* ── Hatırlatıcı ─────────────────────────────────────────────────── */

function Hatirlatici({ tur, varsayilanTarih }: { tur: CrmKayitTuru; varsayilanTarih: string }) {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, (k) => ({ title: "Hatırlatıcı ekle", description: `${k.musteri} · ${k.no} için bir takip zamanı belirleyin. Bugün ve gecikenler Genel Bakış'ta görünür.` }));
  if (!kayit) return null;
  return <HatirlaticiFormu key={sira} tur={tur} kayitId={kayit.id} varsayilanBaslik={`Takip: ${kayit.musteri}`.slice(0, 160)} varsayilanTarih={varsayilanTarih} />;
}

/* ── Kapatan işlemler ────────────────────────────────────────────── */

function SebepFormu({ kayit, action, alan, sebepAdi, etiket, ipucu, dugme, varsayilan, kaynakListe = false }: {
  kayit: KayitOzeti; action: (veri: FormData) => Promise<unknown>; alan: string; sebepAdi: string; etiket: string; ipucu: string; dugme: string; varsayilan?: string | null; kaynakListe?: boolean;
}) {
  return (
    <form className="panel-form kayit-formu" action={async (veri) => { await action(veri); }}>
      <input type="hidden" name={alan} value={kayit.id} />
      {kaynakListe ? <input type="hidden" name="kaynak" value="liste" /> : null}
      <div className="wide"><KayitKarti kayit={kayit} /></div>
      <label className="wide"><span>{etiket}<b className="req" aria-hidden="true">*</b></span>
        <textarea name={sebepAdi} required minLength={3} maxLength={500} rows={3} placeholder={ipucu} defaultValue={varsayilan ?? undefined} />
      </label>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <button className="panel-danger" type="submit">{dugme}</button>
      </div>
    </form>
  );
}

function Arsivle() {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => ({ title: "Talebi arşivle", description: "Kayıt silinmez: aşaması “Arşivlendi” olur, sebebi talebin üstünde ve kayıt geçmişinde kalır." }));
  if (!kayit) return null;
  return <SebepFormu key={sira} kayit={kayit} action={archiveOpportunity} alan="opportunity_id" sebepAdi="archive_reason" etiket="Arşiv sebebi" ipucu="Örn. Müşteri bütçe nedeniyle vazgeçti." dugme="Talebi arşivle" varsayilan={kayit.birakmaSebebi} kaynakListe />;
}

function Birak() {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => ({ title: "Talebi listenden kaldır", description: "Talep silinmez; yöneticinin listesinde yazdığın sebeple görünür. Yönetici arşivler ya da başka birine atar." }));
  if (!kayit) return null;
  return <SebepFormu key={sira} kayit={kayit} action={talebiBirak} alan="opportunity_id" sebepAdi="birakma_sebebi" etiket="Neden kaldırıyorsun?" ipucu="Örn. Fiyatı yüksek buldu, başka bir yerle anlaştı." dugme="Listemden kaldır" />;
}

function SecimliKapat({ tur }: { tur: "teklif" | "sozlesme" }) {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => tur === "teklif"
    ? { title: "Teklifi kapat", description: "Kaydın neden kapatıldığını seçin. Bu bilgi raporlarda kullanılıyor." }
    : { title: "Sözleşmeyi kapat", description: "Sözleşmenin neden kapatıldığını seçin. Bu bilgi raporlarda kullanılıyor." });
  if (!kayit) return null;
  const teklif = tur === "teklif";
  return (
    <form key={sira} className="panel-form kayit-formu" action={async (veri) => { await (teklif ? resolveProposal : markContractStatus)(veri); }}>
      <input type="hidden" name={teklif ? "proposal_id" : "contract_id"} value={kayit.id} />
      <div className="wide"><KayitKarti kayit={kayit} /></div>
      <label className="wide"><span>Kapanış sebebi<b className="req" aria-hidden="true">*</b></span>
        {teklif ? (
          <select name="resolution" defaultValue="rejected" required>
            <option value="rejected">Reddedildi</option>
            <option value="expired">Süresi Doldu</option>
            <option value="invalid">Hatalı Kayıt</option>
          </select>
        ) : (
          <select name="status" defaultValue="rejected" required>
            <option value="rejected">Müşteri reddetti</option>
            <option value="cancelled">İptal edildi</option>
          </select>
        )}
      </label>
      <p className="wide kayit-formu-not">Kayıt silinmez; {teklif ? "teklif" : "sözleşme"} kapananlar arasında kalır.</p>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <button className="panel-danger" type="submit">{teklif ? "Teklifi kapat" : "Sözleşmeyi kapat"}</button>
      </div>
    </form>
  );
}

/* ── Liste başına tek kurulum ─────────────────────────────────────── */

export function Cekmece({ eylem, children }: { eylem: string; children: ReactNode }) {
  return <PanelDrawer tetikleyicisiz triggerLabel="" title="" yerlesim="sag" acmaOlayi={kayitIslemOlayi(eylem)}>{children}</PanelDrawer>;
}

/*
  Çekmecesi olan bütün işlemler (08.12.2026). Kaydırdıkça yüklemede
  sonradan gelen satırlar ilk grupta olmayan bir işlem taşıyabiliyor
  (ör. elli birinci talep arşivlenebilir); listeler çekmeceleri bu
  listeyle kuruyor. Eskiden sayfadaki satırların işlemleri toplanıyordu.
  Menü yine yetkiye göre gösteriyor, son söz sunucuda.
*/
export const TUM_KAYIT_EYLEMLERI = ["hatirlatici", "ata", "teklif", "sozlesme", "birak", "arsivle", "kapat"];

/**
 * Listenin dişli menüsünün açtığı çekmeceler. Yalnızca verilen
 * işlemlerin çekmecesi kurulur.
 */
export function KayitIslemleri({ tur, temsilciler = [], varsayilanTarih, eylemler }: {
  tur: CrmKayitTuru;
  temsilciler?: Temsilci[];
  /** Hatırlatıcının varsayılan günü (yarın, Türkiye günü; sayfa hesaplar). */
  varsayilanTarih: string;
  /** Bu sayfadaki satırlarda görünen işlem anahtarları. */
  eylemler: string[];
}) {
  const var_ = (a: string) => eylemler.includes(a);
  return (
    <>
      {var_("hatirlatici") ? <Cekmece eylem="hatirlatici"><Hatirlatici tur={tur} varsayilanTarih={varsayilanTarih} /></Cekmece> : null}
      {tur === "talep" && var_("ata") ? <Cekmece eylem="ata"><TemsilciSecimi temsilciler={temsilciler} /></Cekmece> : null}
      {tur === "talep" && var_("teklif") ? <Cekmece eylem="teklif"><BelgeOlustur mod="proposal" temsilciler={temsilciler} /></Cekmece> : null}
      {tur === "talep" && var_("sozlesme") ? <Cekmece eylem="sozlesme"><BelgeOlustur mod="contract" temsilciler={temsilciler} /></Cekmece> : null}
      {tur === "talep" && var_("birak") ? <Cekmece eylem="birak"><Birak /></Cekmece> : null}
      {tur === "talep" && var_("arsivle") ? <Cekmece eylem="arsivle"><Arsivle /></Cekmece> : null}
      {(tur === "teklif" || tur === "sozlesme") && var_("kapat") ? <Cekmece eylem="kapat"><SecimliKapat tur={tur} /></Cekmece> : null}
    </>
  );
}
