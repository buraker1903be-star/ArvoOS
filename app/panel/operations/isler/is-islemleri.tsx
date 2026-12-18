"use client";

import { useMemo, useState } from "react";
import { Dugme, Girdi, MetinAlani, OnayKutusu } from "@/app/panel/components/ui";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { DurumSecici } from "@/app/panel/components/durum-secici";
import { formatPersonName } from "@/lib/format-name";
import { statusTone } from "@/lib/status-tone";
import { BEKLEYEN_TARAFLAR, BEKLEYEN_TARAF_ADLARI, BEKLEYEN_TARAF_TONLARI, bekleyenTarafMi } from "@/lib/bekleyen-taraf";
import { archiveWorkflow, setWorkflowAssignees, updateWorkflowDetails } from "../actions";
import { Cekmece, KayitKarti, VazgecDugmesi, useBaslik, useKayit } from "../../crm/kayit-menusu/kayit-islemleri";
import type { KayitOzeti } from "../../crm/kayit-menusu/tipler";
import "../../components/kayit-formu.css";
import "../../crm/kayit-menusu/kayit-menusu.css";
import "./isler.css";

/*
  İŞLER LİSTESİNİN ORTAK ÇEKMECELERİ (03.12.2026, onaylı İşler mockup'ı;
  08.12.2026'da yenilendi).

  CRM listelerindeki kalıp (crm/kayit-menusu/kayit-islemleri.tsx): liste
  başına HER İŞLEM İÇİN BİR çekmece; satırın dişli menüsü ya da sağ tık
  onu işin özetiyle açıyor.
    İşi düzenle      → updateWorkflowDetails: tek form, tek Kaydet.
                       Eskiden iki ayrı form vardı (termin ve durum, her
                       biri kendi düğmesiyle; durum yerel <select>).
    Sorumlu ata      → setWorkflowAssignees: çoklu seçim, asıl + ek
                       sorumlular tek işlemde (lib/is-sorumlulari).
                       Eskiden tek seçimle yalnızca asıl sorumlu
                       değişiyordu; ek sorumlular iş detayındaydı.
    İşi arşivle      → archiveWorkflow: onay çekmecesi (08.12.2026). Masaüstünde
                       satırın sağındaki ikon düğmesi doğrudan gönderir; dar
                       ekranda o düğme gizli ve işlem dişli menüsünden buraya
                       geliyor. Ödeme durumu bilgi olarak yazılır; arşivi
                       engellemez (sunucunun kuralı: tamamlanan iş, yönetici
                       ya da sorumlu).
  "Aşamayı güncelle" artık burada değil: iş detayının Görevler
  çekmecesini İşler sayfasında açıyor (is-cekmecesi.tsx). Eskiden burada
  aşama adlarının radyo listesi vardı (moveWorkflowToStage).

  Liste yerinde yenileniyor: adres değişmediği için arama, süzgeç ve
  yüklenmiş satırlar kalıyor.
*/

export type Personel = { id: string; full_name: string; job_title?: string | null };

const DURUMLAR = [
  { deger: "planned", etiket: "Planlandı" },
  { deger: "in_progress", etiket: "Devam ediyor" },
  { deger: "blocked", etiket: "Beklemede" },
  { deger: "completed", etiket: "Tamamlandı" },
  { deger: "cancelled", etiket: "İptal" },
].map((d) => ({ ...d, ton: statusTone(d.deger) }));
/* ops-shared priorityNames / priorityTones ile aynı (o dosya sunucu tarafında da kullanılıyor; burada istemci kopyası değil, aynı dört değer). */
const ONCELIKLER = [
  { deger: "low", etiket: "Düşük", ton: "info" },
  { deger: "normal", etiket: "Normal", ton: "neutral" },
  { deger: "high", etiket: "Yüksek", ton: "warning" },
  { deger: "urgent", etiket: "Acil", ton: "danger" },
];

/* İş detayındaki "Top kimde?" seçicisiyle aynı seçenekler ve tonlar (lib/bekleyen-taraf). */
const BEKLEYENLER = BEKLEYEN_TARAFLAR.map((taraf) => ({ deger: taraf, etiket: BEKLEYEN_TARAF_ADLARI[taraf], ton: BEKLEYEN_TARAF_TONLARI[taraf] }));

const basHarfler = (ad: string) => ad.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");

/* ── İşi düzenle: kompakt form, tek Kaydet ────────────────────────── */

function Duzenle() {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => ({ title: "İşi düzenle", description: "Görevler, dosyalar ve yazışmalar iş detayında." }));
  if (!kayit) return null;
  return <DuzenleFormu key={sira} kayit={kayit} />;
}

function DuzenleFormu({ kayit }: { kayit: KayitOzeti }) {
  const [baslangic, setBaslangic] = useState(kayit.baslangic ?? "");
  return (
    <form className="panel-form kayit-formu is-duzenle" action={updateWorkflowDetails}>
      <input type="hidden" name="workflow_id" value={kayit.id} />
      <div className="wide"><KayitKarti kayit={kayit} /></div>
      <div className="wide"><Girdi etiket="İş başlığı" name="title" defaultValue={kayit.baslik ?? kayit.no} required minLength={2} maxLength={180} /></div>
      {kayit.sozlesmeli ? null : (
        <div className="wide"><Girdi etiket="Müşteri" name="customer_name" defaultValue={kayit.musteriHam ?? ""} maxLength={180} placeholder="Kurum içi iş" /></div>
      )}
      <div className="os5-alan">
        <span className="os5-etiket">Durum</span>
        <DurumSecici bicim="kontrol" gonder={false} name="status" deger={kayit.durum ?? "planned"} secenekler={DURUMLAR} etiket="Durum" />
      </div>
      <div className="os5-alan">
        <span className="os5-etiket">Öncelik</span>
        <DurumSecici bicim="kontrol" gonder={false} name="priority" deger={kayit.oncelik ?? "normal"} secenekler={ONCELIKLER} etiket="Öncelik" />
      </div>
      {/* Top kimde? (08.12.2026): iş detayındaki ortak seçici; değer formun tek Kaydet'iyle gider. Süre metni yok (iş detayında da yok). */}
      <div className="os5-alan">
        <span className="os5-etiket">Top kimde?</span>
        <DurumSecici bicim="kontrol" gonder={false} name="waiting_party" deger={bekleyenTarafMi(kayit.bekleyen) ? kayit.bekleyen : "us"} secenekler={BEKLEYENLER} etiket="Top kimde?" />
      </div>
      <div className="os5-alan is-duzenle-bosluk" aria-hidden="true" />
      <label className="os5-alan">
        <span className="os5-etiket">Başlangıç</span>
        <TarihSecici className="tsc-kucuk" name="start_date" value={baslangic} onChange={setBaslangic} aria-label="Başlangıç tarihi" />
      </label>
      <label className="os5-alan">
        <span className="os5-etiket">Termin tarihi</span>
        <TarihSecici className="tsc-kucuk" name="due_date" defaultValue={kayit.termin ?? ""} min={baslangic || undefined} aria-label="Termin tarihi" />
      </label>
      <div className="wide"><MetinAlani etiket="Açıklama" name="description" defaultValue={kayit.aciklama ?? ""} maxLength={4000} rows={3} /></div>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <Dugme type="submit">Kaydet</Dugme>
      </div>
    </form>
  );
}

/* ── Sorumlu ata / değiştir: çoklu seçim ──────────────────────────── */

function Sorumlu({ personeller }: { personeller: Personel[] }) {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, (k) => (k.ekipIdleri?.length
    ? { title: "Sorumluları değiştir", description: "Birden fazla kişi seçebilirsiniz; seçimi boş bırakmak işi atanmamış yapar." }
    : { title: "Sorumlu ata", description: "İşi yürütecek kişileri seçin." }));
  if (!kayit) return null;
  return <SorumluFormu key={sira} kayit={kayit} personeller={personeller} />;
}

function SorumluFormu({ kayit, personeller }: { kayit: KayitOzeti; personeller: Personel[] }) {
  const ilk = useMemo(() => kayit.ekipIdleri ?? (kayit.temsilciId ? [kayit.temsilciId] : []), [kayit]);
  const [secili, setSecili] = useState<string[]>(ilk);
  const [arama, setArama] = useState("");
  const adlar = useMemo(() => new Map(personeller.map((p) => [p.id, formatPersonName(p.full_name)])), [personeller]);
  /* Arama yalnızca GÖRÜNENİ süzer; seçim ayrı durumda tutulduğu için gizlenen seçili kişi seçili kalır ve gönderilir. */
  const gorunen = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr-TR");
    return q ? personeller.filter((p) => `${p.full_name} ${p.job_title ?? ""}`.toLocaleLowerCase("tr-TR").includes(q)) : personeller;
  }, [arama, personeller]);
  const degisti = secili.length !== ilk.length || secili.some((id) => !ilk.includes(id));
  const degistir = (id: string, acik: boolean) => setSecili((onceki) => (acik ? [...onceki.filter((x) => x !== id), id] : onceki.filter((x) => x !== id)));
  /* Asıl sorumlu (ilk) kaldırılmadıkça asıl kalır; sunucu aynı kuralı uygular (lib/is-sorumlulari). */
  const asil = kayit.temsilciId && secili.includes(kayit.temsilciId) ? kayit.temsilciId : secili[0] ?? null;
  return (
    <form className="panel-form kayit-formu is-sorumlu-formu" action={setWorkflowAssignees}>
      <input type="hidden" name="workflow_id" value={kayit.id} />
      {/* Asıl başta gider: sunucu "mevcut asıl yoksa ilk seçilen" kuralını bu sırayla uygular. */}
      {asil ? <input type="hidden" name="sorumlu" value={asil} /> : null}
      {secili.filter((id) => id !== asil).map((id) => <input key={id} type="hidden" name="sorumlu" value={id} />)}
      <KayitKarti kayit={kayit} />
      <div className="is-sorumlu-ozet">
        <span aria-live="polite">Seçili: <b>{secili.length ? secili.map((id) => (adlar.get(id) ?? "Pasif personel") + (id === asil && secili.length > 1 ? " (asıl)" : "")).join(", ") : "Atanmamış"}</b></span>
        {secili.length ? <Dugme tur="sessiz" boyut="sik" onClick={() => setSecili([])}>Seçimi temizle</Dugme> : null}
      </div>
      <Girdi etiket="Kişi ara" etiketGizli type="search" value={arama} onChange={(o) => setArama(o.target.value)} placeholder="Ad ya da unvan ara" autoComplete="off" aria-controls="is-sorumlu-listesi" />
      {/* Uzun personel listesi kendi içinde kayar; başlık, arama ve alt işlem alanı yerinde kalır. */}
      <div className="is-sorumlu-liste" id="is-sorumlu-listesi" role="group" aria-label="Aktif personel">
        {gorunen.length ? gorunen.map((p) => {
          const isaretli = secili.includes(p.id);
          const not = p.id === kayit.temsilciId ? "Asıl sorumlu" : ilk.includes(p.id) ? "Mevcut" : null;
          return (
            <label key={p.id} className="is-sorumlu-satir" data-secili={isaretli || undefined}>
              <span className="is-sorumlu-avatar" aria-hidden="true">{basHarfler(p.full_name)}</span>
              <span className="is-sorumlu-ad">
                <b>{formatPersonName(p.full_name)}</b>
                {p.job_title || not ? <small>{[p.job_title, not].filter(Boolean).join(" · ")}</small> : null}
              </span>
              <OnayKutusu checked={isaretli} onChange={(o) => degistir(p.id, o.target.checked)} />
            </label>
          );
        }) : <p className="is-sorumlu-bos">{personeller.length ? "Aramaya uyan kişi yok." : "Aktif personel yok."}</p>}
      </div>
      <div className="panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <Dugme type="submit" disabled={!degisti}>Kaydet</Dugme>
      </div>
    </form>
  );
}

/* ── İşi arşivle: onay (dar ekranda dişli menüsünden) ─────────────── */

function Arsivle() {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => ({ title: "İşi arşivle", description: "Arşivlenen iş aktif listeden çıkar; Arşiv sayfasından geri alınabilir." }));
  if (!kayit) return null;
  return (
    <form key={sira} className="panel-form kayit-formu" action={archiveWorkflow}>
      <input type="hidden" name="workflow_id" value={kayit.id} />
      <div className="wide">
        <KayitKarti kayit={kayit} alt={<span>{kayit.odemeKapandi ? "Ödemesi kapandı, arşive gönderilebilir." : "Ödemesi henüz kapanmadı; yine de arşivlenebilir."}</span>} />
      </div>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <Dugme type="submit">Arşivle</Dugme>
      </div>
    </form>
  );
}

/**
 * İşler listesinin dişli menüsünün açtığı çekmeceler. Kaydırdıkça
 * yüklenen satırlar ilk grupta olmayan işlemler taşıyabilir: çekmeceler
 * yetkiye göre bir kez kurulur, ilk grubun içeriğine göre değil.
 */
export function IsIslemleri({ duzenleyebilir, atayabilir, personeller }: { duzenleyebilir: boolean; atayabilir: boolean; personeller: Personel[] }) {
  return (
    <>
      {duzenleyebilir ? <Cekmece eylem="duzenle"><Duzenle /></Cekmece> : null}
      {atayabilir ? <Cekmece eylem="sorumlu"><Sorumlu personeller={personeller} /></Cekmece> : null}
      {duzenleyebilir ? <Cekmece eylem="arsivle"><Arsivle /></Cekmece> : null}
    </>
  );
}
