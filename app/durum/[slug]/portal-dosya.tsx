"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { respondToProposalFromTracking, type ProposalDecisionState, type TakipState } from "../../takip/actions";
import { TakipSohbeti } from "../../takip/takip-sohbet";
import { PortalSorular } from "./portal-sorular";
import { PortalAraSurum } from "./portal-ara-surum";
import type { PortalMarkasi } from "./portal-giris";
import {
  clampPercent, currentPhaseLabel, describeStatus, FinanceSummary, IconChat, IconCheck, IconChevron, IconClock, IconDoc, IconLock,
  PHASES, phaseProgress, PhaseTimeline, StatusPill,
} from "./status-view";
import { acikSorular, type MusteriSorusu } from "@/lib/musteri-sorulari";
import { beklenenEylemi, beklenenOzeti, ilerlemeSayaci, planPenceresi, siradakiAdim, sizdenBeklenenler, sonrakiOdeme } from "@/lib/portal-ozeti";

/*
  PORTAL DOSYA DETAYI. 13.12.2026'da üstte üç kutu + yatay sekmelerdi;
  14.12.2026'da kurumun onayladığı tasarıma geçti: solda kalıcı menü
  (Genel Bakış, İş Planı, Dosyalar ve Belgeler, Ödemeler, Mesajlar, Ara
  Sürüm), üstte "Müşteri Takip Portalı / …" yolu, Genel Bakış'ta tek satır
  "Sizden beklenen" şeridi, yan yana İş planı / Ödeme özeti ve altta Son
  paylaşılan / Operasyon ekibi. Veri /takip ile aynı okumadan
  (takip/actions takipSonucuOku); yazışma da aynı bileşen (TakipSohbeti).
  Bölüm adrese yazılmaz: kod adres çubuğunda bulunmadığı için sayfa
  yenilenince zaten giriş ekranı açılır.
*/
type Row = NonNullable<TakipState["result"]>;
type Sekme = "genel" | "plan" | "belgeler" | "odemeler" | "mesajlar" | "ara";

type IkonP = { size?: number };
const ik = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false });
const IkonEv = ({ size = 20 }: IkonP) => <svg {...ik(size)}><path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H5.5A1.5 1.5 0 0 1 4 19Z" /></svg>;
const IkonTakvim = ({ size = 20 }: IkonP) => <svg {...ik(size)}><rect x="4" y="5.5" width="16" height="14.5" rx="2.5" /><path d="M8 3.5v4M16 3.5v4M4 10h16M8 14h3" /></svg>;
const IkonKart = ({ size = 20 }: IkonP) => <svg {...ik(size)}><rect x="3.5" y="6" width="17" height="12.5" rx="2.5" /><path d="M3.5 10.5h17M7 15h4" /></svg>;
const IkonKatman = ({ size = 20 }: IkonP) => <svg {...ik(size)}><path d="m12 4 8.5 4.5L12 13 3.5 8.5Z" /><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16.5 12 21l8.5-4.5" /></svg>;
const IkonArti = ({ size = 18 }: IkonP) => <svg {...ik(size)} strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg>;
const IkonYorum = ({ size = 18 }: IkonP) => <svg {...ik(size)}><path d="M5.5 5h13A1.5 1.5 0 0 1 20 6.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17h0A1.5 1.5 0 0 1 4 15.5v-9A1.5 1.5 0 0 1 5.5 5Z" /><path d="M8 9.5h8M8 12.5h5" /></svg>;

const BOLUMLER: { id: Sekme; ad: string; ikon: (p: IkonP) => ReactNode }[] = [
  { id: "genel", ad: "Genel Bakış", ikon: IkonEv },
  { id: "plan", ad: "İş Planı", ikon: IkonTakvim },
  { id: "belgeler", ad: "Dosyalar ve Belgeler", ikon: IconDoc },
  { id: "odemeler", ad: "Ödemeler", ikon: IkonKart },
  { id: "mesajlar", ad: "Mesajlar", ikon: IconChat },
  /* ArvoLab ara sürümü (14.12.2026); yalnızca ekip bir sürüm paylaştıysa görünür. */
  { id: "ara", ad: "Ara Sürüm", ikon: IkonKatman },
];

// İş planı tarihleri "YYYY-AA-GG"; öğlen saatiyle okunur ki saat dilimi günü kaydırmasın.
const planGunu = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const para = (cents: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(cents / 100);
const bugun = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
const guncellemeGunu = (value: string) => new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" }).format(new Date(value));
const kararBos: ProposalDecisionState = { error: null, success: null, documents: null };
const DURUM_ETIKETI = { done: "Tamamlandı", current: "Devam ediyor", upcoming: "Sıradaki" } as const;

export function PortalDosya({ org, row, onCikis }: { org: PortalMarkasi; row: Row; onCikis: () => void }) {
  const [sekme, setSekme] = useState<Sekme>("genel");
  const [mesajOdak, setMesajOdak] = useState(false);
  const [beklenenAcik, setBeklenenAcik] = useState(false);
  const [sorular, setSorular] = useState<MusteriSorusu[] | null>(row.sorular ?? null);
  const [karar, kararAction, kararBekliyor] = useActionState(respondToProposalFromTracking, kararBos);
  const baslikRef = useRef<HTMLHeadingElement>(null);
  const beklenenRef = useRef<HTMLElement>(null);

  useEffect(() => { baslikRef.current?.focus({ preventScroll: true }); }, []);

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
  const eylem = beklenenEylemi(beklenenler);
  const belgeler = [
    ...(links?.proposal_share_token ? [{ href: `/teklif/${links.proposal_share_token}`, ad: "Teklif belgesi", alt: links.proposal_no }] : []),
    ...(links?.contract_share_token ? [{ href: `/sozlesme/${links.contract_share_token}`, ad: "Sözleşme belgesi", alt: links.contract_no }] : []),
  ];
  const bolumler = row.araSurum ? BOLUMLER : BOLUMLER.filter((s) => s.id !== "ara");
  const bolumAdi = sekme === "genel" ? "Dosya detayı" : bolumler.find((b) => b.id === sekme)?.ad ?? "Dosya detayı";
  const git = (hedef: Sekme) => { setSekme(hedef); setMesajOdak(hedef === "mesajlar"); if (typeof window !== "undefined") window.scrollTo({ top: 0 }); };
  /* Şeridin düğmesi soruları/onayları AÇAR ve oraya götürür. Tasarımda Genel Bakış'ta form yok; formu
     her zaman açık bırakmak iki kartı ekranın altına itiyordu. */
  const beklenenleriAc = () => {
    setBeklenenAcik(true);
    requestAnimationFrame(() => { beklenenRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); beklenenRef.current?.focus({ preventScroll: true }); });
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

  const beklenenKarti = (
    <section ref={beklenenRef} tabIndex={-1} className="trk-card prt-beklenen" aria-labelledby="prt-beklenen-baslik">
      <div className="trk-card-head"><h2 id="prt-beklenen-baslik">Sizden beklenenler</h2>{beklenenler.length ? <span className="trk-badge is-wait">{beklenenler.length}</span> : null}</div>
      {beklenenler.length ? null : <p className="prt-bos">Şu an sizden beklenen bir şey yok. Yeni bir soru ya da onay gerektiğinde burada görünür.</p>}
      {teklifOnayiAcik && teklif ? (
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
  );

  return (
    <div className="prt-dosya prt-yerlesim">
      <aside className="prt-yan" aria-label="Portal menüsü">
        {/* Kurumun beyaz logosu hazır olana kadar ad METİN olarak (kurum kararı, 14.12.2026); koyu zeminde renkli logo okunmuyordu. */}
        <p className="prt-yan-kurum">{org.name}</p>
        <nav className="prt-yan-menu" aria-label="Dosya bölümleri">
          {bolumler.map((b) => (
            <button key={b.id} type="button" className="prt-yan-oge" aria-current={sekme === b.id ? "page" : undefined} onClick={() => git(b.id)}>
              <b.ikon size={20} />
              <span>{b.ad}</span>
              {b.id === "genel" && beklenenler.length ? <span className="prt-rozet" aria-label={`${beklenenler.length} bekleyen`}>{beklenenler.length}</span> : null}
              {b.id === "mesajlar" && row.messages.length ? <span className="prt-sayi">{row.messages.length}</span> : null}
              {b.id === "ara" && row.araSurum?.yorumlar.length ? <span className="prt-sayi">{row.araSurum.yorumlar.length}</span> : null}
            </button>
          ))}
        </nav>
        <button type="button" className="prt-yan-yeni" onClick={onCikis}><IkonArti /><span>Yeni sorgu</span></button>
      </aside>

      <div className="prt-ana">
        <nav className="prt-yol" aria-label="Bulunduğunuz yer">
          <ol>
            <li><button type="button" onClick={() => git("genel")}>Müşteri Takip Portalı</button></li>
            <li aria-current="page">{bolumAdi}</li>
          </ol>
        </nav>

        <div className="prt-ekran">
          <div className="prt-bas">
            <h1 ref={baslikRef} tabIndex={-1}>{row.contract_title}</h1>
            <div className="prt-bas-meta">
              <span className="trk-contract-no">{row.contract_no}</span>
              <StatusPill status={status} />
              <span>Güncelleme: {guncellemeGunu(row.last_update)}</span>
            </div>
          </div>

          {sekme === "genel" ? (
            <>
              <section className="prt-uyari" data-ton={beklenenler.length ? "bekliyor" : "tamam"} aria-label="Sizden beklenen">
                <span className="prt-uyari-ikon" aria-hidden="true">{beklenenler.length ? <IconClock size={22} /> : <IconCheck size={18} />}</span>
                <b className="prt-uyari-etiket">Sizden beklenen</b>
                <span className="prt-uyari-metin">{beklenenOzeti(beklenenler)}</span>
                {eylem ? <button type="button" className="prt-birincil prt-uyari-dugme" aria-expanded={beklenenAcik} aria-controls="prt-beklenen-alani" onClick={beklenenleriAc}>{eylem}</button> : null}
              </section>
              {/* Açıldıktan sonra son soru yanıtlansa da kart kalır: "cevabınız alındı" ve yanıtlananlar orada; yoksa onay mesajı kartla birlikte kayboluyordu. */}
              {beklenenAcik ? <div id="prt-beklenen-alani">{beklenenKarti}</div> : null}

              <div className="prt-ikili">
                <section className="trk-card" aria-labelledby="prt-plan-ozet-baslik">
                  <h2 id="prt-plan-ozet-baslik">İş planı</h2>
                  <dl className="prt-plan-ikili">
                    <div><dt>Şu an</dt><dd>{suAn}</dd></div>
                    <div><dt>Sıradaki adım</dt><dd>{siradaki}</dd></div>
                  </dl>
                  {imzaBekliyor || !row.workflow_status ? <p className="prt-not">{status.note}</p> : (
                    <>
                      <div className="prt-ilerleme">
                        <div className="prt-ilerleme-cubuk" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={yuzde} aria-label="Genel ilerleme">
                          <span style={{ width: `${Math.max(yuzde, 8)}%` }}>%{yuzde}</span>
                        </div>
                        {sayac ? <span className="prt-ilerleme-sayac">{sayac.tamamlanan} / {sayac.toplam} {sayac.birim} tamamlandı</span> : null}
                      </div>
                      {pencere.length ? (
                        <ol className="prt-asamalar" aria-label="Aşamalar">
                          {pencere.map((a, i) => (
                            <li key={`${a.ad}-${i}`} data-durum={a.durum} aria-current={a.durum === "current" ? "step" : undefined}>
                              <span className="prt-asama-nokta" aria-hidden="true">{a.durum === "done" ? <IconCheck size={12} /> : null}</span>
                              <span className="prt-asama-ad">{a.ad}</span>
                              <span className="prt-asama-durum" data-durum={a.durum}>{DURUM_ETIKETI[a.durum]}</span>
                            </li>
                          ))}
                        </ol>
                      ) : null}
                    </>
                  )}
                </section>

                <section className="trk-card" aria-labelledby="prt-odeme-ozet-baslik">
                  <h2 id="prt-odeme-ozet-baslik">Ödeme özeti</h2>
                  <div className="prt-odeme-bakiye">
                    <strong>{para(row.remaining_amount)}</strong>
                    <span>Kalan bakiye</span>
                  </div>
                  <div className="prt-odeme-sonraki">
                    <span>Sonraki ödeme</span>
                    <strong>
                      {sonraki.tur === "tarih" ? planGunu(sonraki.gun)
                        : sonraki.tur === "tetik" ? sonraki.metin
                        : sonraki.tur === "tamam" || (row.total_amount > 0 && row.remaining_amount <= 0) ? "Ödeme tamamlandı"
                        : "Taksit takvimi yok"}
                    </strong>
                    {sonraki.tur === "tarih" || sonraki.tur === "tetik" ? <small>{para(sonraki.tutar)}{sonraki.tur === "tarih" && sonraki.gun < bugun() ? <b className="prt-odeme-gecikme"> · Vadesi geçti</b> : null}</small> : null}
                  </div>
                  <button type="button" className="prt-metin-bag prt-odeme-bag" onClick={() => git("odemeler")}>Ödeme planı<IconChevron size={14} /></button>
                </section>
              </div>

              <div className="prt-ikili prt-ikili-alt">
                <section className="trk-card" aria-labelledby="prt-son-baslik">
                  <h2 id="prt-son-baslik">Son paylaşılan</h2>
                  <ul className="prt-son-liste">
                    {row.araSurum ? (
                      <li>
                        <span className="prt-son-ikon" aria-hidden="true"><IconDoc size={22} /></span>
                        <span className="prt-son-ad"><b>Çalışma metni</b><span aria-hidden="true"> · </span><span>Ara sürüm · {guncellemeGunu(row.araSurum.paylasildi)}</span></span>
                        <button type="button" className="prt-son-eylem" onClick={() => git("ara")}><IkonYorum />İncele ve yorum yaz</button>
                      </li>
                    ) : null}
                    {belgeler.map((b) => (
                      <li key={b.href}>
                        <span className="prt-son-ikon" aria-hidden="true"><IconDoc size={22} /></span>
                        <span className="prt-son-ad"><b>{b.ad}</b>{b.alt ? <><span aria-hidden="true"> · </span><span>{b.alt}</span></> : null}</span>
                        <a className="prt-son-eylem" href={b.href} target="_blank" rel="noreferrer">Görüntüle<span className="trk-sr"> (yeni sekmede açılır)</span></a>
                      </li>
                    ))}
                  </ul>
                  {!row.araSurum && !belgeler.length ? <p className="prt-bos">Henüz paylaşılan bir şey yok.</p> : null}
                </section>

                <section className="trk-card prt-mesaj-kisayol" aria-labelledby="prt-mesaj-ozet">
                  <h2 id="prt-mesaj-ozet">Operasyon ekibi</h2>
                  <p className="prt-not">Dosyanızla ilgilenen ekibe buradan yazın; yanıt bu ekranda görünür.</p>
                  <button type="button" className="prt-birincil" onClick={() => git("mesajlar")}><IconChat size={20} />Mesaj yaz</button>
                </section>
              </div>
            </>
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

          {/* Yazışma bölüm değişince SÖKÜLMEZ: 20 sn'lik yenileme ve gönderilen mesajlar geri dönünce kaybolmasın. */}
          <section className="prt-panel" aria-label="Mesajlar" hidden={sekme !== "mesajlar"}>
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
    </div>
  );
}
