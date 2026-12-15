"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { respondToProposalFromTracking, type ProposalDecisionState, type TakipState } from "../../takip/actions";
import { PortalSohbeti } from "./portal-sohbet";
import { PortalSorular } from "./portal-sorular";
import { PortalAraSurum } from "./portal-ara-surum";
import { formatDateTime } from "./status-view";
import type { GirisMarkasi } from "@/lib/takip-markasi";
import {
  clampPercent, currentPhaseLabel, describeStatus, IconChat, IconCheck, IconChevron, IconClock, IconLock,
  PHASES, phaseProgress, type StatusInfo,
} from "./status-view";
import { PanelDrawer } from "@/app/panel/components/panel-drawer";
import { BelgeSatiri } from "@/app/panel/components/ui/belge-satiri";
import { DurumEtiketi } from "@/app/panel/components/ui/durum-etiketi";
import { IlerlemeCubugu } from "@/app/panel/components/ui/ilerleme-cubugu";
import { Kart } from "@/app/panel/components/ui/kart";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { acikSorular, type MusteriSorusu } from "@/lib/musteri-sorulari";
import { BEKLENEN_EYLEMI, beklenenSatirlari, ilerlemeSayaci, planPenceresi, siradakiAdim, sizdenBeklenenler, sonrakiOdeme, type Beklenen } from "@/lib/portal-ozeti";

/*
  PORTAL DOSYA DETAYI — TEK SAYFA (15.12.2026, kurumun onayladığı mockup).
  Menü ve sekme yok. Üstte kompakt başlık (kurum markası, dosya adı,
  sözleşme no, durum, Yeni sorgu); altında "Sizden beklenen" şeridi (yalnızca
  müşteriden bir şey bekleniyorsa); dört kart masaüstünde iki, telefonda tek
  sütun: İş planı, Ödeme özeti, Paylaşımlar ve belgeler, Mesajlar. Kart kısa
  özet gösterir, ayrıntı sağ çekmecede (portal-cekmece.tsx; telefonda tam
  ekran). ArvoLab ara sürümü "Paylaşımlar ve belgeler" kartında "İncele ve
  yorum yaz" ile kendi çekmecesinde açılır.
  Eskiden (14.12.2026) solda kalıcı menü (Genel Bakış, İş Planı, Dosyalar,
  Ödemeler, Mesajlar, Ara Sürüm) ve her biri ayrı ekrandı; müşteri ödeme
  planına bakmak için genel bakıştan çıkıyordu.
  Veri /takip ile aynı okumadan (takip/actions takipSonucuOku). Kod adres
  çubuğunda tutulmaz; sayfa yenilenince giriş ekranı açılır.

  PANELİN BİLEŞENLERİYLE (15.12.2026, ikinci tur). Kart, düğme, durum
  etiketi, ilerleme çubuğu, belge satırı ve sağ çekmece panelin kendileri
  (components/ui, panel-drawer); kök .panel-root.os-root.os-yanli, tema
  değişkenleri, yazı, köşe ve etkileşim durumları paneldeki gibi
  (portal-giris.tsx panel CSS yığınını yüklüyor). İçerik panelin yatay
  boşluğuyla tam genişlik (.panel-content). Mesajlar çekmecesi iş
  detayındaki müşteri sohbetinin görünüşüyle (portal-sohbet.tsx).
  Eskiden portalın kendi kartı, düğmesi, çekmecesi (<dialog>) ve --trk-*
  paleti vardı; içerik 1240 px'te ortalanıyordu.
*/
type Row = NonNullable<TakipState["result"]>;
type Cekmece = "beklenen" | "plan" | "odeme" | "belgeler" | "mesajlar" | "ara";
/* Her çekmece PanelDrawer'ın açma olayıyla açılıyor (tetikleyicisiz): kartlardaki birden çok düğme aynı çekmeceyi açıyor. */
const olayAdi = (c: Cekmece) => `prt-cekmece-${c}`;
const cekmeceAc = (c: Cekmece) => window.dispatchEvent(new CustomEvent(olayAdi(c)));
/* Portalın durum tonları panelin etiket tonlarına (lib/status-tone). */
const TON: Record<StatusInfo["tone"], string> = { done: "success", live: "info", planned: "neutral", waiting: "warning", cancelled: "danger" };

type IkonP = { size?: number };
const ik = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false });
const IkonArti = ({ size = 18 }: IkonP) => <svg {...ik(size)} strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg>;
const IkonYorum = ({ size = 18 }: IkonP) => <svg {...ik(size)}><path d="M5.5 5h13A1.5 1.5 0 0 1 20 6.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17h0A1.5 1.5 0 0 1 4 15.5v-9A1.5 1.5 0 0 1 5.5 5Z" /><path d="M8 9.5h8M8 12.5h5" /></svg>;



// İş planı tarihleri "YYYY-AA-GG"; öğlen saatiyle okunur ki saat dilimi günü kaydırmasın.
const planGunu = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const para = (cents: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(cents / 100);
const bugun = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
const guncellemeGunu = (value: string) => new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" }).format(new Date(value));
const kararBos: ProposalDecisionState = { error: null, success: null, documents: null };
const DURUM_ETIKETI = { done: "Tamamlandı", current: "Devam ediyor", upcoming: "Sıradaki" } as const;

export function PortalDosya({ marka, row, onCikis }: { marka: GirisMarkasi; row: Row; onCikis: () => void }) {
  /* Açık çekmece: sohbet açılınca en alta insin (PanelDrawer açılış/kapanış haberleri). */
  const [cekmece, setCekmece] = useState<Cekmece | null>(null);
  const [sorular, setSorular] = useState<MusteriSorusu[] | null>(row.sorular ?? null);
  const [karar, kararAction, kararBekliyor] = useActionState(respondToProposalFromTracking, kararBos);
  const baslikRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => { baslikRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const hangisi = (olay: Event) => {
      const ad = (olay as CustomEvent<{ olay: string | null }>).detail?.olay ?? "";
      return ad.startsWith("prt-cekmece-") ? (ad.slice("prt-cekmece-".length) as Cekmece) : null;
    };
    const acildi = (olay: Event) => { const c = hangisi(olay); if (c) setCekmece(c); };
    const kapandi = (olay: Event) => { const c = hangisi(olay); if (c) setCekmece((simdiki) => (simdiki === c ? null : simdiki)); };
    window.addEventListener("panel-drawer-acildi", acildi);
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => { window.removeEventListener("panel-drawer-acildi", acildi); window.removeEventListener("panel-drawer-kapandi", kapandi); };
  }, []);

  const status = describeStatus(row.workflow_status, row.contract_status);
  const links = row.documentLinks;
  const plan = row.workPlan;
  const docs = karar.documents ?? row.documents;
  const teklif = docs?.proposal ?? null;
  const iptal = docs?.contract?.status === "cancelled" || status.tone === "cancelled";
  const imzaBekliyor = !row.workflow_status && ["draft", "sent"].includes(row.contract_status);
  const imzaAdresi = row.contract_status === "sent" && !iptal && links?.contract_share_token ? `/sozlesme/${links.contract_share_token}#imza` : null;
  /* Sözleşme imzalandıysa ya da iş açıldıysa teklif onayı artık sorulmaz. Eskiden teklifi "gönderildi"de
     kalmış, işi yürüyen bir dosyada (önizlemede SZL-1053) şerit "Teklifinizi onaylayın" diyor ve
     bekleyen soruların önüne geçiyordu. */
  const teklifOnayiAcik = Boolean(teklif?.canAccept) && !karar.success && !row.workflow_status && docs?.contract?.signed !== true;
  const acik = sorular ? acikSorular(sorular) : [];
  const beklenenler = sizdenBeklenenler({
    bekleyenSoru: acik.filter((s) => s.durum === "bekliyor").length,
    belliDegilSoru: acik.filter((s) => s.durum === "belli_degil").length,
    imzaBekliyor: Boolean(imzaAdresi),
    teklifOnayBekliyor: teklifOnayiAcik,
    ekProtokolBekliyor: Boolean(plan?.pendingAddendum),
    paylasimBekliyor: Boolean(row.araSurum && !row.araSurum.yorumlar.length),
  });
  const genel = phaseProgress(row.progress_percentage, status.tone);
  /* "Şu an": iş açılmadan önce sözleşmenin durumu ("İmzalandı"); genel beş
     aşamanın hesabı ilerlemesi 0 olan imzalı dosyayı "Planlama" diye
     yazıyordu, sıradaki adım da "İş planınız hazırlanıyor" deyince iki
     kutu aynı şeyi söylüyordu. Kurum görev tanımlarını açtıysa şu an
     yapılan görev yazılır (tasarımdaki "Tez taslağı hazırlanıyor"). */
  const suAn = imzaBekliyor || !row.workflow_status
    ? status.label
    : row.asamalar?.guncelGorev ?? currentPhaseLabel(row.progress_percentage, status, row.asamalar);
  const siradaki = siradakiAdim({
    tamamlandi: status.tone === "done",
    iptal,
    imzaBekliyor,
    isVar: Boolean(row.workflow_status),
    asamalar: row.asamalar?.asamalar ?? null,
    genelSiradaki: genel.current >= 0 ? (PHASES[genel.current + 1] ?? null) : null,
  });
  /* Kurum aşamaları açık değilse genel beş aşama, aynı hesapla (PhaseTimeline ile tek doğru). */
  const asamaListesi = row.asamalar?.asamalar.length
    ? row.asamalar.asamalar
    : PHASES.map((ad, i) => ({ ad, durum: (i === genel.current ? "current" : i < genel.reached ? "done" : "upcoming") as "done" | "current" | "upcoming" }));
  const pencere = row.workflow_status && !iptal ? planPenceresi(asamaListesi) : [];
  const sayac = ilerlemeSayaci(row.asamalar);
  const yuzde = clampPercent(row.progress_percentage);
  const sonraki = sonrakiOdeme(plan?.payments ?? []);
  const belgeler = [
    ...(links?.proposal_share_token ? [{ href: `/teklif/${links.proposal_share_token}`, ad: "Teklif belgesi", alt: links.proposal_no }] : []),
    ...(links?.contract_share_token ? [{ href: `/sozlesme/${links.contract_share_token}`, ad: "Sözleşme belgesi", alt: links.contract_no }] : []),
  ];
  const paylasimSayisi = belgeler.length + (row.araSurum ? 1 : 0);
  const odenenTaksit = plan?.payments.filter((p) => p.status === "paid").length ?? 0;
  const sonMesajlar = row.messages.slice(-2).reverse();
  /* Şeridin her satırı kendi işini açar: sorular/teklif çekmecede, imza ve ek protokol belgenin kendisinde, paylaşım ara sürümde. */
  const beklenenEylem = (b: Beklenen) => {
    if (b.tur === "imza" && imzaAdresi) return <a className={dugmeSinifi({ boyut: "sik" })} href={imzaAdresi} target="_blank" rel="noreferrer">{BEKLENEN_EYLEMI.imza}</a>;
    if (b.tur === "ek_protokol" && links?.contract_share_token) return <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={`/sozlesme/${links.contract_share_token}#ek-protokoller`} target="_blank" rel="noreferrer">{BEKLENEN_EYLEMI.ek_protokol}</a>;
    if (b.tur === "paylasim") return <button type="button" className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} onClick={() => cekmeceAc("ara")}>{BEKLENEN_EYLEMI.paylasim}</button>;
    return <button type="button" className={dugmeSinifi({ boyut: "sik" })} onClick={() => cekmeceAc("beklenen")}>{BEKLENEN_EYLEMI[b.tur]}</button>;
  };
  /* Kart başlığının sağındaki "Ayrıntı" düğmesi: iş detayındaki kartları açan düğmenin aynısı (.opd-kart5-ac). */
  const ac = (c: Cekmece, etiket: ReactNode) => (
    <button type="button" className="panel-secondary opd-kart5-ac" onClick={() => cekmeceAc(c)} aria-haspopup="dialog">{etiket}<IconChevron size={14} /></button>
  );

  const belgeSatirlari = (
    <ul className="belge-satirlari">
      {row.araSurum ? (
        <BelgeSatiri
          tur="arvolab" vurgu simge="AL"
          ad="Çalışma metni · Ara sürüm"
          alt={<>ArvoLab · {guncellemeGunu(row.araSurum.paylasildi)} paylaşıldı{row.araSurum.yorumlar.length ? ` · ${row.araSurum.yorumlar.length} yorumunuz` : ""}</>}
          eylem={<button type="button" className={dugmeSinifi({ boyut: "sik" })} onClick={() => cekmeceAc("ara")} aria-haspopup="dialog"><IkonYorum size={16} />İncele ve yorum yaz</button>}
        />
      ) : null}
      {belgeler.map((b) => (
        <BelgeSatiri
          key={b.href} simge="PDF" ad={b.ad} alt={b.alt ?? undefined}
          eylem={<a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={b.href} target="_blank" rel="noreferrer">Görüntüle<span className="prt-gizli"> (yeni sekmede açılır)</span></a>}
        />
      ))}
    </ul>
  );

  const asamaListesiGorunumu = (liste: typeof pencere) => (
    <ol className="prt-asamalar" aria-label="Aşamalar">
      {liste.map((a, i) => (
        <li key={`${a.ad}-${i}`} data-durum={a.durum} aria-current={a.durum === "current" ? "step" : undefined}>
          <span className="prt-asama-nokta" aria-hidden="true">{a.durum === "done" ? <IconCheck size={12} /> : null}</span>
          <span className="prt-asama-ad">{a.ad}</span>
          <DurumEtiketi ton={a.durum === "done" ? "success" : a.durum === "current" ? "info" : "neutral"}>{DURUM_ETIKETI[a.durum]}</DurumEtiketi>
        </li>
      ))}
    </ol>
  );
  const ilerleme = (
    <IlerlemeCubugu yuzde={yuzde} etiket="Genel ilerleme">
      {sayac ? <><b>{sayac.tamamlanan} / {sayac.toplam}</b> {sayac.birim} tamamlandı</> : "Genel ilerleme"}
    </IlerlemeCubugu>
  );
  const planIkili = (
    <dl className="prt-plan-ikili">
      <div><dt>Şu an</dt><dd>{suAn}</dd></div>
      <div><dt>Sıradaki adım</dt><dd>{siradaki}</dd></div>
    </dl>
  );
  const sonrakiOdemeMetni = sonraki.tur === "tarih" ? `${planGunu(sonraki.gun)} · ${para(sonraki.tutar)}`
    : sonraki.tur === "tetik" ? `${sonraki.metin} · ${para(sonraki.tutar)}`
    : sonraki.tur === "tamam" || (row.total_amount > 0 && row.remaining_amount <= 0) ? "Ödeme tamamlandı"
    : "Taksit takvimi yok";
  const mesajBasligi = imzaBekliyor ? "Ekibimize sorun" : "Operasyon ekibine sorun";

  return (
    <div className="prt-tek">
      <header className="prt-ust">
        <PortalMarkasiAlani marka={marka} />
        <span className="prt-ust-ayrac" aria-hidden="true" />
        <div className="prt-ust-dosya">
          <h1 ref={baslikRef} tabIndex={-1}>{row.contract_title}</h1>
          <p className="prt-ust-meta">
            <span className="prt-ust-no">{row.contract_no}</span>
            <DurumEtiketi ton={TON[status.tone]}>{status.label}</DurumEtiketi>
            <span>Güncelleme {guncellemeGunu(row.last_update)}</span>
          </p>
        </div>
        <button type="button" className={dugmeSinifi({ tur: "ikincil", boyut: "sik", ek: "prt-ust-yeni" })} onClick={onCikis}><IkonArti size={16} />Yeni sorgu</button>
      </header>

      <main className="panel-content prt-govde">
        {beklenenler.length ? (
          <section className="prt-bekl" aria-labelledby="prt-bekl-baslik">
            <h2 id="prt-bekl-baslik"><IconClock size={18} />Sizden beklenen</h2>
            <ul>
              {beklenenSatirlari(beklenenler).map((b) => (
                <li key={`${b.tur}-${b.baslik}`} data-tur={b.tur}><span>{b.baslik}</span>{beklenenEylem(b)}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {karar.success ? <p className="prt-basari" role="status">{karar.success}</p> : null}

        <div className="prt-izgara">
          <Kart id="prt-plan-baslik" baslik="İş planı" className="prt-kart" eylem={ac("plan", "Ayrıntı")}>
            {planIkili}
            {imzaBekliyor || !row.workflow_status ? <p className="prt-not">{status.note}</p> : (
              <>
                {ilerleme}
                {pencere.length ? asamaListesiGorunumu(pencere) : null}
              </>
            )}
          </Kart>

          <Kart id="prt-odeme-baslik" baslik="Ödeme özeti" className="prt-kart" eylem={ac("odeme", "Ödeme planı")}>
            <div className="prt-bakiye">
              <strong>{para(row.remaining_amount)}</strong>
              <span>Kalan bakiye · toplam {para(row.total_amount)}</span>
            </div>
            <dl className="prt-satirlar">
              <div>
                <dt>Sonraki ödeme</dt>
                <dd>
                  {sonrakiOdemeMetni}
                  {sonraki.tur === "tarih" && sonraki.gun < bugun() ? <b className="prt-odeme-gecikme"> · Vadesi geçti</b> : null}
                </dd>
              </div>
              <div><dt>Ödenen</dt><dd>{para(row.paid_amount)}{odenenTaksit ? ` · ${odenenTaksit} taksit` : ""}</dd></div>
            </dl>
          </Kart>

          <Kart id="prt-paylasim-baslik" baslik="Paylaşımlar ve belgeler" className="prt-kart" eylem={paylasimSayisi ? ac("belgeler", `Tümü (${paylasimSayisi})`) : null}>
            {paylasimSayisi ? belgeSatirlari : <p className="prt-bos">Henüz paylaşılan bir şey yok.</p>}
          </Kart>

          <Kart
            id="prt-mesaj-baslik" className="prt-kart"
            baslik={<>Mesajlar{row.messages.length ? <span className="prt-sayi"> · {row.messages.length}</span> : null}</>}
            eylem={row.messages.length ? ac("mesajlar", "Tümü") : null}
          >
            {sonMesajlar.length ? (
              <ul className="prt-mesajlar">
                {sonMesajlar.map((mm, i) => (
                  <li key={`${mm.created_at}-${i}`}>
                    <small>{mm.sender_type === "customer" ? "Siz" : mm.sender_name} · {formatDateTime(mm.created_at)}</small>
                    <p>{mm.deleted ? "Bu mesaj silindi" : mm.body}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="prt-bos">{imzaBekliyor ? "Sorunuz varsa ekibimize buradan yazın." : "Dosyanızla ilgilenen ekibe buradan yazın; yanıt bu ekranda görünür."}</p>}
            <button type="button" className={dugmeSinifi({ tur: "ikincil", ek: "prt-kart-dugme" })} onClick={() => cekmeceAc("mesajlar")} aria-haspopup="dialog"><IconChat size={18} />Mesaj yaz</button>
          </Kart>
        </div>

        <p className="prt-guvenlik"><IconLock size={14} /><span>Bu bilgiler yalnızca size özel takip koduyla görüntülenir. Kodunuzu kimseyle paylaşmayın.</span></p>
      </main>

      <PanelDrawer triggerLabel="Sizden beklenen" tetikleyicisiz acmaOlayi={olayAdi("beklenen")} yerlesim="sag" basaridaAcikKal kicker="SİZDEN BEKLENEN" title="Yanıtınızı bekleyenler" description="Sorulara verdiğiniz cevaplar ve onaylarınız doğrudan ekibinize iletilir.">
        <div className="prt-beklenen">
          {teklifOnayiAcik && teklif ? (
            <form action={kararAction} className="prt-beklenen-oge">
              <input type="hidden" name="tracking_code" value={row.tracking_code} />
              <div><b>Teklifinizi onaylayın</b><span>{teklif.no ? `${teklif.no} numaralı teklif` : "Teklif"} onayınızı bekliyor.</span></div>
              {links?.proposal_share_token ? <a className={dugmeSinifi({ tur: "ikincil" })} href={`/teklif/${links.proposal_share_token}`} target="_blank" rel="noreferrer">Teklifi görüntüle</a> : null}
              <button type="submit" name="decision" value="accept" className={dugmeSinifi()} disabled={kararBekliyor} aria-busy={kararBekliyor || undefined}>{kararBekliyor ? "Kaydediliyor…" : "Teklifi kabul ediyorum"}</button>
            </form>
          ) : null}
          {karar.error ? <p className="prt-hata" role="alert">{karar.error}</p> : null}
          {sorular?.length ? <PortalSorular kod={row.tracking_code} sorular={sorular} onGuncel={setSorular} /> : null}
          {!teklifOnayiAcik && !sorular?.length ? <p className="prt-bos">Şu an sizden beklenen bir yanıt yok.</p> : null}
        </div>
      </PanelDrawer>

      <PanelDrawer triggerLabel="İş planı" tetikleyicisiz acmaOlayi={olayAdi("plan")} yerlesim="sag" kicker="İŞ PLANI" title={row.contract_title} description={plan?.source === "addendum" ? "Onaylı ek protokole göre" : "Sözleşmenize göre"}>
        <div className="prt-cekmece-icerik">
          {planIkili}
          {imzaBekliyor || !row.workflow_status ? <p className="prt-not">{status.note}</p> : <>{ilerleme}{asamaListesiGorunumu(asamaListesi)}</>}
          <h3 className="prt-alt-baslik">Ara teslimler</h3>
          {plan?.items.length ? (
            <ol className="prt-teslimler">
              {plan.items.map((item) => (
                <li key={item.sequence} data-gecti={item.due_date < bugun() ? "" : undefined}>
                  <b>{item.title}</b><time dateTime={item.due_date}>{planGunu(item.due_date)}</time>
                </li>
              ))}
            </ol>
          ) : <p className="prt-bos">Ara teslim takvimi henüz paylaşılmadı.</p>}
        </div>
      </PanelDrawer>

      <PanelDrawer triggerLabel="Ödeme planı" tetikleyicisiz acmaOlayi={olayAdi("odeme")} yerlesim="sag" kicker="ÖDEMELER" title="Ödeme planı" description={row.contract_no}>
        <div className="prt-cekmece-icerik">
          <dl className="prt-satirlar prt-satirlar-ozet">
            <div><dt>Toplam</dt><dd>{para(row.total_amount)}</dd></div>
            <div><dt>Ödenen</dt><dd>{para(row.paid_amount)}</dd></div>
            <div><dt>Kalan bakiye</dt><dd>{para(row.remaining_amount)}</dd></div>
          </dl>
          {plan?.payments.length ? (
            <>
              <h3 className="prt-alt-baslik">Ödeme takvimi</h3>
              <ul className="prt-taksitler">
                {plan.payments.map((p) => (
                  <li key={p.sequence}>
                    <span><b>{p.label}</b><small>{p.due_date ? planGunu(p.due_date) : p.trigger ?? "Tarih bildirilecek"}</small></span>
                    <span className="prt-taksit-tutar">{para(p.amount)}{p.status === "paid" ? <DurumEtiketi ton="success">Ödendi</DurumEtiketi> : null}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="prt-not">Peşin ödemeli sözleşme; taksit takvimi yok.</p>}
        </div>
      </PanelDrawer>

      <PanelDrawer triggerLabel="Paylaşımlar ve belgeler" tetikleyicisiz acmaOlayi={olayAdi("belgeler")} yerlesim="sag" kicker="PAYLAŞIMLAR VE BELGELER" title="Paylaşımlar ve belgeler" description="Teklif ve sözleşme belgeleriniz ve ekibinizin paylaştığı ara sürümler.">
        {paylasimSayisi ? belgeSatirlari : <p className="prt-bos">Henüz paylaşılan bir şey yok.</p>}
      </PanelDrawer>

      {/* Tek başlık (kompakt): eskiden çekmecenin başlığının altında sohbet kartının kendi başlığı da vardı.
          Çekmece kapanınca içerik SÖKÜLMEZ: 20 sn'lik yenileme ve yazılan taslak kaybolmasın. */}
      <PanelDrawer triggerLabel="Mesajlar" tetikleyicisiz acmaOlayi={olayAdi("mesajlar")} yerlesim="sag" kompakt basaridaAcikKal title={mesajBasligi}>
        <div className="opd-cekmece-sohbet">
          <PortalSohbeti kod={row.tracking_code} ilkMesajlar={row.messages} acik={cekmece === "mesajlar"} />
        </div>
      </PanelDrawer>

      {row.araSurum ? (
        <PanelDrawer triggerLabel="Çalışma metni" tetikleyicisiz acmaOlayi={olayAdi("ara")} yerlesim="sag" basaridaAcikKal kicker="ARVOLAB · ARA SÜRÜM" title="Çalışma metni" description={`${guncellemeGunu(row.araSurum.paylasildi)} paylaşıldı · ${row.araSurum.kelime.toLocaleString("tr-TR")} kelime`}>
          <div className="prt-cekmece-icerik">
            <p className="prt-bilgi">Yalnızca sizinle paylaşılan bu sürüm açılır. Yorum yazmak için metinden bir bölüm seçin; yorumunuz operasyon ekibine iletilir.</p>
            <PortalAraSurum kod={row.tracking_code} ilk={row.araSurum} />
          </div>
        </PanelDrawer>
      ) : null}
    </div>
  );
}

/* Resmî ArvoOS logosu, koyu zemin sürümü (giriş ekranıyla aynı set). */
const ARVOOS_KOYU_SRCSET = "/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w";

/*
  ÜST ŞERİTTEKİ MARKA — giriş ekranının kuralıyla (lib/takip-markasi →
  girisMarkasi; karar sunucuda): kurumun alan adı doğrulanmışsa ters logosu
  ya da adı, değilse yalnızca ArvoOS. Şerit iki temada da koyu; ters logo
  koyu zemin için. Eskiden dosya ekranının sol menüsünde alan adına
  bakılmadan kurum adı yazıyordu, girişle dosya ekranı farklı marka
  gösteriyordu.
*/
function PortalMarkasiAlani({ marka }: { marka: GirisMarkasi }) {
  if (marka.tur === "arvoos") {
    return (
      <div className="prt-ust-marka" data-marka="arvoos">
        <img className="prt-ust-logo" src="/brand/arvoos-on-dark-320.png" srcSet={ARVOOS_KOYU_SRCSET} sizes="112px" alt="ArvoOS" width={320} height={61} />
        <small>Müşteri Takip Portalı</small>
      </div>
    );
  }
  return (
    <div className="prt-ust-marka" data-marka={marka.tersLogo ? "kurum-ters-logo" : "kurum-ad"}>
      {marka.tersLogo ? <img className="prt-ust-logo" src={marka.tersLogo} alt={marka.ad} /> : <b>{marka.ad}</b>}
      <small>Müşteri Takip Portalı</small>
    </div>
  );
}
