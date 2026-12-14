"use client";

import { useActionState, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { respondToProposalFromTracking, type ProposalDecisionState, type TakipState } from "../../takip/actions";
import { TakipSohbeti } from "../../takip/takip-sohbet";
import { PortalSorular } from "./portal-sorular";
import { PortalAraSurum } from "./portal-ara-surum";
import type { PortalMarkasi } from "./portal-giris";
import {
  currentPhaseLabel, describeStatus, FinanceSummary, formatDateTime, IconChat, IconChevron, IconClock, IconDoc, IconLock,
  IconSearch, PHASES, phaseProgress, PhaseTimeline, ProgressOverview, StatusPill,
} from "./status-view";
import { acikSorular, type MusteriSorusu } from "@/lib/musteri-sorulari";
import { beklenenOzeti, siradakiAdim, sizdenBeklenenler } from "@/lib/portal-ozeti";

/*
  PORTAL DOSYA DETAYI (13.12.2026). Üstte üç kutu (Şu an / Sıradaki adım /
  Sizden beklenen), altında beş sekme: Genel Bakış, İş Planı, Dosyalar ve
  Belgeler, Ödemeler, Mesajlar. Veri /takip ile aynı okumadan
  (takip/actions takipSonucuOku); yazışma da aynı bileşen (TakipSohbeti).
  Genel Bakış'ta mevcut aşama, sıradaki adım, açık sorular (cevap formu),
  ödeme özeti, belge bağlantıları ve operasyon ekibine mesaj kısayolu.
  Sekme adresine yazılmaz: kod adres çubuğunda bulunmadığı için sayfa
  yenilenince zaten giriş ekranı açılır.
*/
type Row = NonNullable<TakipState["result"]>;
type Sekme = "genel" | "plan" | "ara" | "belgeler" | "odemeler" | "mesajlar";
const SEKMELER: { id: Sekme; ad: string }[] = [
  { id: "genel", ad: "Genel Bakış" },
  { id: "plan", ad: "İş Planı" },
  /* ArvoLab ara sürümü (14.12.2026); yalnızca ekip bir sürüm paylaştıysa görünür. */
  { id: "ara", ad: "Ara Sürüm" },
  { id: "belgeler", ad: "Dosyalar ve Belgeler" },
  { id: "odemeler", ad: "Ödemeler" },
  { id: "mesajlar", ad: "Mesajlar" },
];

// İş planı tarihleri "YYYY-AA-GG"; öğlen saatiyle okunur ki saat dilimi günü kaydırmasın.
const planGunu = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const para = (cents: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(cents / 100);
const bugun = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
const kararBos: ProposalDecisionState = { error: null, success: null, documents: null };

export function PortalDosya({ org, row, onCikis }: { org: PortalMarkasi; row: Row; onCikis: () => void }) {
  const [sekme, setSekme] = useState<Sekme>("genel");
  const [mesajOdak, setMesajOdak] = useState(false);
  const [sorular, setSorular] = useState<MusteriSorusu[] | null>(row.sorular ?? null);
  const [karar, kararAction, kararBekliyor] = useActionState(respondToProposalFromTracking, kararBos);
  const baslikRef = useRef<HTMLHeadingElement>(null);
  const sekmeRefleri = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => { baslikRef.current?.focus({ preventScroll: true }); }, []);

  const status = describeStatus(row.workflow_status, row.contract_status);
  const links = row.documentLinks;
  const plan = row.workPlan;
  const docs = karar.documents ?? row.documents;
  const teklif = docs?.proposal ?? null;
  const iptal = docs?.contract?.status === "cancelled" || status.tone === "cancelled";
  const imzaBekliyor = !row.workflow_status && ["draft", "sent"].includes(row.contract_status);
  const imzaAdresi = row.contract_status === "sent" && !iptal && links?.contract_share_token ? `/sozlesme/${links.contract_share_token}#imza` : null;
  const acik = sorular ? acikSorular(sorular) : [];
  const beklenenler = sizdenBeklenenler({
    bekleyenSoru: acik.filter((s) => s.durum === "bekliyor").length,
    belliDegilSoru: acik.filter((s) => s.durum === "belli_degil").length,
    imzaBekliyor: Boolean(imzaAdresi),
    teklifOnayBekliyor: Boolean(teklif?.canAccept) && !karar.success,
    ekProtokolBekliyor: Boolean(plan?.pendingAddendum),
  });
  const genel = phaseProgress(row.progress_percentage, status.tone);
  /* "Şu an": iş açılmadan önce sözleşmenin durumu ("İmzalandı"); genel beş
     aşamanın hesabı ilerlemesi 0 olan imzalı dosyayı "Planlama" diye
     yazıyordu, sıradaki adım da "İş planınız hazırlanıyor" deyince iki
     kutu aynı şeyi söylüyordu. */
  const siradaki = siradakiAdim({
    tamamlandi: status.tone === "done",
    iptal,
    imzaBekliyor,
    isVar: Boolean(row.workflow_status),
    asamalar: row.asamalar?.asamalar ?? null,
    genelSiradaki: genel.current >= 0 ? (PHASES[genel.current + 1] ?? null) : null,
  });
  const belgeler = [
    ...(links?.proposal_share_token ? [{ href: `/teklif/${links.proposal_share_token}`, ad: "Teklif belgesi", alt: links.proposal_no }] : []),
    ...(links?.contract_share_token ? [{ href: `/sozlesme/${links.contract_share_token}`, ad: "Sözleşme belgesi", alt: links.contract_no }] : []),
  ];
  const sekmeler = row.araSurum ? SEKMELER : SEKMELER.filter((s) => s.id !== "ara");
  const mesajaGec = () => { setSekme("mesajlar"); setMesajOdak(true); };

  // Sekme listesi: ok tuşlarıyla gezilir (WAI-ARIA sekme deseni).
  const sekmeTusu = (olay: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const yon = olay.key === "ArrowRight" ? 1 : olay.key === "ArrowLeft" ? -1 : 0;
    if (!yon) return;
    olay.preventDefault();
    const sonraki = sekmeler[(i + yon + sekmeler.length) % sekmeler.length];
    setSekme(sonraki.id);
    sekmeRefleri.current[sonraki.id]?.focus();
  };

  const belgeListesi = belgeler.length ? (
    <ul className="trk-list">
      {belgeler.map((b) => (
        <li key={b.href}>
          <a href={b.href} target="_blank" rel="noreferrer">
            <span className="trk-doc-icon" aria-hidden="true"><IconDoc /></span>
            <span className="trk-doc-text"><b>{b.ad}</b>{b.alt ? <small>{b.alt}</small> : null}</span>
            <span className="trk-sr">(yeni sekmede açılır)</span>
            <span className="trk-chevron" aria-hidden="true"><IconChevron /></span>
          </a>
        </li>
      ))}
    </ul>
  ) : <p className="prt-bos">Henüz paylaşılan belge yok.</p>;

  const odemeTakvimi = plan?.payments.length ? (
    <ul className="trk-plan-pay">
      {plan.payments.map((p) => (
        <li key={p.sequence}>
          <div><b>{p.label}</b><small>{p.due_date ? planGunu(p.due_date) : p.trigger ?? "Tarih bildirilecek"}</small></div>
          <span className={p.status === "paid" ? "trk-plan-amount is-paid" : "trk-plan-amount"}>{para(p.amount)}{p.status === "paid" ? <small>Ödendi</small> : null}</span>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <div className="prt-dosya">
      <header className="trk-topbar">
        <div className="trk-topbar-inner">
          <div className="trk-org">
            {org.logo_url ? (
              // Kurum logosu harici, boyutu bilinmeyen bir URL (bkz. eslint.config.mjs).
              <img src={org.logo_url} alt={org.name} className="trk-org-logo" />
            ) : <span className="trk-org-name">{org.name}</span>}
            <span className="trk-org-sub"><IconLock size={12} />Güvenli müşteri alanı</span>
          </div>
          <button type="button" className="trk-topbar-action" onClick={onCikis}><IconSearch size={17} /><span>Kodu değiştir</span></button>
        </div>
      </header>

      <div className="prt-ekran">
        <div className="prt-bas">
          <p className="trk-contract-no">{row.contract_no}</p>
          <h1 ref={baslikRef} tabIndex={-1}>{row.contract_title}</h1>
          <div className="trk-hero-meta">
            <StatusPill status={status} />
            <span className="trk-updated"><IconClock />Son güncelleme {formatDateTime(row.last_update)}</span>
          </div>
        </div>

        <dl className="prt-serit">
          <div><dt>Şu an</dt><dd>{imzaBekliyor || !row.workflow_status ? status.label : currentPhaseLabel(row.progress_percentage, status, row.asamalar)}</dd></div>
          <div><dt>Sıradaki adım</dt><dd>{siradaki}</dd></div>
          <div data-ton={beklenenler.length ? "bekliyor" : "tamam"}>
            <dt>Sizden beklenen</dt>
            <dd>{beklenenler.length ? <button type="button" className="prt-serit-bag" onClick={() => setSekme("genel")}>{beklenenOzeti(beklenenler)}</button> : beklenenOzeti(beklenenler)}</dd>
          </div>
        </dl>

        <div className="prt-sekmeler" role="tablist" aria-label="Dosya bölümleri">
          {sekmeler.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => { sekmeRefleri.current[s.id] = el; }}
              type="button"
              role="tab"
              id={`prt-sekme-${s.id}`}
              aria-controls={`prt-panel-${s.id}`}
              aria-selected={sekme === s.id}
              tabIndex={sekme === s.id ? 0 : -1}
              className="prt-sekme"
              onClick={() => { setSekme(s.id); setMesajOdak(false); }}
              onKeyDown={(e) => sekmeTusu(e, i)}
            >
              {s.ad}
              {s.id === "genel" && beklenenler.length ? <span className="prt-rozet" aria-label={`${beklenenler.length} bekleyen`}>{beklenenler.length}</span> : null}
              {s.id === "ara" && row.araSurum?.yorumlar.length ? <span className="prt-sayi">{row.araSurum.yorumlar.length}</span> : null}
              {s.id === "mesajlar" && row.messages.length ? <span className="prt-sayi">{row.messages.length}</span> : null}
            </button>
          ))}
        </div>

        {sekme !== "mesajlar" ? (
        <section className="prt-panel" role="tabpanel" id={`prt-panel-${sekme}`} aria-labelledby={`prt-sekme-${sekme}`} tabIndex={0}>
          {sekme === "genel" ? (
            <div className="prt-izgara">
              <div className="trk-col">
                <section className="trk-card prt-beklenen" aria-labelledby="prt-beklenen-baslik">
                  <div className="trk-card-head"><h2 id="prt-beklenen-baslik">Sizden beklenenler</h2>{beklenenler.length ? <span className="trk-badge is-wait">{beklenenler.length}</span> : null}</div>
                  {beklenenler.length ? null : <p className="prt-bos">Şu an sizden beklenen bir şey yok. Yeni bir soru ya da onay gerektiğinde burada görünür.</p>}
                  {teklif?.canAccept && !karar.success ? (
                    <form action={kararAction} className="prt-beklenen-oge">
                      <input type="hidden" name="tracking_code" value={row.tracking_code} />
                      <div><b>Teklifinizi onaylayın</b><span>{teklif.no ? `${teklif.no} numaralı teklif` : "Teklif"} onayınızı bekliyor.</span></div>
                      {links?.proposal_share_token ? <a className="prt-ikincil" href={`/teklif/${links.proposal_share_token}`} target="_blank" rel="noreferrer">Teklifi görüntüle</a> : null}
                      <button type="submit" name="decision" value="accept" className="prt-birincil" disabled={kararBekliyor}>{kararBekliyor ? "Kaydediliyor…" : "Teklifi kabul ediyorum"}</button>
                    </form>
                  ) : null}
                  {karar.success ? <p className="trk-inline-success" role="status">{karar.success}</p> : null}
                  {karar.error ? <p className="trk-inline-error" role="alert">{karar.error}</p> : null}
                  {imzaAdresi ? (
                    <div className="prt-beklenen-oge">
                      <div><b>Sözleşmenizi imzalayın</b><span>İmzaladığınızda çalışma planlanır ve başlar.</span></div>
                      <a className="prt-birincil" href={imzaAdresi} target="_blank" rel="noreferrer">Sözleşmeyi incele ve imzala</a>
                    </div>
                  ) : null}
                  {plan?.pendingAddendum && links?.contract_share_token ? (
                    <div className="prt-beklenen-oge">
                      <div><b>Ek protokolü onaylayın</b><span>Güncellenen takvimi inceleyip onaylayın.</span></div>
                      <a className="prt-ikincil" href={`/sozlesme/${links.contract_share_token}#ek-protokoller`} target="_blank" rel="noreferrer">Ek protokolü aç</a>
                    </div>
                  ) : null}
                  {sorular?.length ? <PortalSorular kod={row.tracking_code} sorular={sorular} onGuncel={setSorular} /> : null}
                </section>

                <section className="trk-card trk-progress-card" aria-labelledby="prt-ilerleme-baslik">
                  <div className="trk-card-head"><h2 id="prt-ilerleme-baslik">Mevcut aşama</h2><span>Sıradaki: {siradaki}</span></div>
                  {imzaBekliyor ? <p className="trk-sign-note">{status.note}</p> : (
                    <>
                      <ProgressOverview progress={row.progress_percentage} status={status} asamalar={row.asamalar} />
                      <PhaseTimeline progress={row.progress_percentage} tone={status.tone} asamalar={row.asamalar} />
                    </>
                  )}
                </section>
              </div>
              <aside className="trk-col" aria-label="Özet">
                <section className="trk-card trk-finance-card" aria-labelledby="prt-odeme-ozet">
                  <div className="trk-card-head"><h2 id="prt-odeme-ozet">Ödeme özeti</h2><button type="button" className="prt-metin-bag" onClick={() => setSekme("odemeler")}>Ödemeler</button></div>
                  <FinanceSummary total={row.total_amount} paid={row.paid_amount} remaining={row.remaining_amount} />
                </section>
                <section className="trk-card trk-docs-card" aria-labelledby="prt-belge-ozet">
                  <div className="trk-card-head"><h2 id="prt-belge-ozet">Belgeleriniz</h2></div>
                  {belgeListesi}
                </section>
                <section className="trk-card prt-mesaj-kisayol" aria-labelledby="prt-mesaj-ozet">
                  <div className="trk-card-head"><h2 id="prt-mesaj-ozet">Operasyon ekibi</h2></div>
                  <p className="prt-not">Sorunuz mu var? Dosyanızla ilgilenen ekibe buradan yazın; yanıt bu ekranda görünür.</p>
                  <button type="button" className="prt-birincil" onClick={mesajaGec}><IconChat size={17} />Operasyon ekibine yaz</button>
                </section>
              </aside>
            </div>
          ) : sekme === "plan" ? (
            <section className="trk-card trk-plan-card" aria-labelledby="prt-plan-baslik">
              <div className="trk-card-head"><h2 id="prt-plan-baslik">İş planı</h2><span>{plan?.source === "addendum" ? "Onaylı ek protokole göre" : "Sözleşmenize göre"}</span></div>
              {!imzaBekliyor ? <PhaseTimeline progress={row.progress_percentage} tone={status.tone} asamalar={row.asamalar} /> : null}
              {plan?.items.length ? (
                <ol className="trk-plan-list">
                  {plan.items.map((item) => (
                    <li key={item.sequence} className={item.due_date < bugun() ? "is-past" : undefined}>
                      <span className="trk-plan-dot" aria-hidden="true" />
                      <div><b>{item.title}</b><time dateTime={item.due_date}>{planGunu(item.due_date)}</time></div>
                    </li>
                  ))}
                </ol>
              ) : <p className="trk-plan-empty">Ara teslim takvimi henüz paylaşılmadı.</p>}
            </section>
          ) : sekme === "ara" && row.araSurum ? (
            <PortalAraSurum kod={row.tracking_code} ilk={row.araSurum} />
          ) : sekme === "belgeler" ? (
            <section className="trk-card trk-docs-card" aria-labelledby="prt-belgeler-baslik">
              <div className="trk-card-head"><h2 id="prt-belgeler-baslik">Dosyalar ve belgeler</h2></div>
              {belgeListesi}
              <p className="prt-not">Teklif ve sözleşme belgeleriniz her zaman burada. Ekip size dosya iletirse Mesajlar&apos;da görürsünüz.</p>
            </section>
          ) : sekme === "odemeler" ? (
            <section className="trk-card trk-finance-card" aria-labelledby="prt-odemeler-baslik">
              <div className="trk-card-head"><h2 id="prt-odemeler-baslik">Ödemeler</h2></div>
              <FinanceSummary total={row.total_amount} paid={row.paid_amount} remaining={row.remaining_amount} />
              {odemeTakvimi ? <><h3 className="trk-plan-sub">Ödeme takvimi</h3>{odemeTakvimi}</> : <p className="prt-not">Peşin ödemeli sözleşme; taksit takvimi yok.</p>}
            </section>
          ) : null}
        </section>
        ) : null}
        {/* Yazışma sekme değişince SÖKÜLMEZ: 20 sn'lik yenileme ve gönderilen mesajlar geri dönünce kaybolmasın. */}
        <section className="prt-panel" role="tabpanel" id="prt-panel-mesajlar" aria-labelledby="prt-sekme-mesajlar" hidden={sekme !== "mesajlar"}>
          <TakipSohbeti
            kod={row.tracking_code}
            ilkMesajlar={row.messages}
            baslik={imzaBekliyor ? "Ekibimize sorun" : "Operasyon ekibine sorun"}
            aciklama={imzaBekliyor ? "Müşteri temsilciniz panel üzerinden bilgilendirilir." : "Operasyon sorumlunuz panel üzerinden bilgilendirilir."}
            odak={mesajOdak && sekme === "mesajlar"}
          />
        </section>

        <p className="trk-note"><IconLock size={14} /><span>Bu bilgiler yalnızca size özel takip koduyla görüntülenir. Kodunuzu kimseyle paylaşmayın.</span></p>
      </div>
    </div>
  );
}
