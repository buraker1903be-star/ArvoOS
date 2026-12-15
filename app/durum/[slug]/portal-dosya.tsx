"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { respondToProposalFromTracking, type ProposalDecisionState, type TakipState } from "../../takip/actions";
import { TakipSohbeti } from "../../takip/takip-sohbet";
import { PortalSorular } from "./portal-sorular";
import { PortalAraSurum } from "./portal-ara-surum";
import { PortalCekmece } from "./portal-cekmece";
import { formatDateTime } from "./status-view";
import type { GirisMarkasi } from "@/lib/takip-markasi";
import {
  clampPercent, currentPhaseLabel, describeStatus, FinanceSummary, IconChat, IconCheck, IconChevron, IconClock, IconLock,
  PHASES, phaseProgress, PhaseTimeline, StatusPill,
} from "./status-view";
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
  Veri /takip ile aynı okumadan (takip/actions takipSonucuOku); yazışma da
  aynı bileşen (TakipSohbeti). Kod adres çubuğunda tutulmaz; sayfa
  yenilenince giriş ekranı açılır.
*/
type Row = NonNullable<TakipState["result"]>;
type Cekmece = "beklenen" | "plan" | "odeme" | "belgeler" | "mesajlar" | "ara";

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
  const [cekmece, setCekmece] = useState<Cekmece | null>(null);
  const [sorular, setSorular] = useState<MusteriSorusu[] | null>(row.sorular ?? null);
  const [karar, kararAction, kararBekliyor] = useActionState(respondToProposalFromTracking, kararBos);
  const baslikRef = useRef<HTMLHeadingElement>(null);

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
  const kapat = () => setCekmece(null);
  const paylasimSayisi = belgeler.length + (row.araSurum ? 1 : 0);
  const odenenTaksit = plan?.payments.filter((p) => p.status === "paid").length ?? 0;
  const sonMesajlar = row.messages.slice(-2).reverse();
  /* Şeridin her satırı kendi işini açar: sorular/teklif çekmecede, imza ve ek protokol belgenin kendisinde, paylaşım ara sürümde. */
  const beklenenEylem = (b: Beklenen) => {
    if (b.tur === "imza" && imzaAdresi) return <a className="prt-dugme prt-dugme-sik" href={imzaAdresi} target="_blank" rel="noreferrer">{BEKLENEN_EYLEMI.imza}</a>;
    if (b.tur === "ek_protokol" && links?.contract_share_token) return <a className="prt-dugme prt-dugme-ikincil prt-dugme-sik" href={`/sozlesme/${links.contract_share_token}#ek-protokoller`} target="_blank" rel="noreferrer">{BEKLENEN_EYLEMI.ek_protokol}</a>;
    if (b.tur === "paylasim") return <button type="button" className="prt-dugme prt-dugme-ikincil prt-dugme-sik" onClick={() => setCekmece("ara")}>{BEKLENEN_EYLEMI.paylasim}</button>;
    return <button type="button" className="prt-dugme prt-dugme-sik" onClick={() => setCekmece("beklenen")}>{BEKLENEN_EYLEMI[b.tur]}</button>;
  };

  const belgeSatirlari = (
    <>
      {row.araSurum ? (
        <li className="prt-belge" data-tur="arvolab">
          <span className="prt-belge-ikon" aria-hidden="true">AL</span>
          <span className="prt-belge-metin">
            <b>Çalışma metni · Ara sürüm</b>
            <small>ArvoLab · {guncellemeGunu(row.araSurum.paylasildi)} paylaşıldı{row.araSurum.yorumlar.length ? ` · ${row.araSurum.yorumlar.length} yorumunuz` : ""}</small>
          </span>
          <button type="button" className="prt-dugme prt-dugme-sik" onClick={() => setCekmece("ara")}><IkonYorum size={16} />İncele ve yorum yaz</button>
        </li>
      ) : null}
      {belgeler.map((b) => (
        <li key={b.href} className="prt-belge">
          <span className="prt-belge-ikon" aria-hidden="true">PDF</span>
          <span className="prt-belge-metin"><b>{b.ad}</b>{b.alt ? <small>{b.alt}</small> : null}</span>
          <a className="prt-metin-bag" href={b.href} target="_blank" rel="noreferrer">Görüntüle<span className="trk-sr"> (yeni sekmede açılır)</span></a>
        </li>
      ))}
    </>
  );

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

  const asamaListesiGorunumu = (liste: typeof pencere) => (
    <ol className="prt-asamalar" aria-label="Aşamalar">
      {liste.map((a, i) => (
        <li key={`${a.ad}-${i}`} data-durum={a.durum} aria-current={a.durum === "current" ? "step" : undefined}>
          <span className="prt-asama-nokta" aria-hidden="true">{a.durum === "done" ? <IconCheck size={12} /> : null}</span>
          <span className="prt-asama-ad">{a.ad}</span>
          <span className="prt-asama-durum" data-durum={a.durum}>{DURUM_ETIKETI[a.durum]}</span>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="prt-tek">
      <header className="prt-ust">
        <div className="prt-ust-ic">
          <PortalMarkasiAlani marka={marka} />
          <span className="prt-ust-ayrac" aria-hidden="true" />
          <div className="prt-ust-dosya">
            <h1 ref={baslikRef} tabIndex={-1}>{row.contract_title}</h1>
            <p className="prt-ust-meta">
              <span className="prt-ust-no">{row.contract_no}</span>
              <StatusPill status={status} />
              <span>Güncelleme {guncellemeGunu(row.last_update)}</span>
            </p>
          </div>
          <button type="button" className="prt-dugme prt-dugme-ikincil prt-dugme-sik prt-ust-yeni" onClick={onCikis}><IkonArti size={16} />Yeni sorgu</button>
        </div>
      </header>

      <main className="prt-govde">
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
        {karar.success ? <p className="trk-inline-success" role="status">{karar.success}</p> : null}

        <div className="prt-izgara">
          <section className="prt-kart" aria-labelledby="prt-plan-baslik">
            <div className="prt-kart-bas">
              <h2 id="prt-plan-baslik">İş planı</h2>
              <button type="button" className="prt-metin-bag" onClick={() => setCekmece("plan")} aria-haspopup="dialog">Ayrıntı<IconChevron size={14} /></button>
            </div>
            <dl className="prt-plan-ikili">
              <div><dt>Şu an</dt><dd>{suAn}</dd></div>
              <div><dt>Sıradaki adım</dt><dd>{siradaki}</dd></div>
            </dl>
            {imzaBekliyor || !row.workflow_status ? <p className="prt-not">{status.note}</p> : (
              <>
                <div className="prt-ilerleme">
                  <div className="prt-ilerleme-cubuk" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={yuzde} aria-label="Genel ilerleme">
                    <span style={{ width: `${Math.max(yuzde, 4)}%` }} />
                  </div>
                  <span className="prt-ilerleme-sayac">{sayac ? `${sayac.tamamlanan} / ${sayac.toplam} ${sayac.birim}` : `%${yuzde}`}</span>
                </div>
                {pencere.length ? asamaListesiGorunumu(pencere) : null}
              </>
            )}
          </section>

          <section className="prt-kart" aria-labelledby="prt-odeme-baslik">
            <div className="prt-kart-bas">
              <h2 id="prt-odeme-baslik">Ödeme özeti</h2>
              <button type="button" className="prt-metin-bag" onClick={() => setCekmece("odeme")} aria-haspopup="dialog">Ödeme planı<IconChevron size={14} /></button>
            </div>
            <div className="prt-bakiye">
              <strong>{para(row.remaining_amount)}</strong>
              <span>Kalan bakiye · toplam {para(row.total_amount)}</span>
            </div>
            <dl className="prt-satirlar">
              <div>
                <dt>Sonraki ödeme</dt>
                <dd>
                  {sonraki.tur === "tarih" ? `${planGunu(sonraki.gun)} · ${para(sonraki.tutar)}`
                    : sonraki.tur === "tetik" ? `${sonraki.metin} · ${para(sonraki.tutar)}`
                    : sonraki.tur === "tamam" || (row.total_amount > 0 && row.remaining_amount <= 0) ? "Ödeme tamamlandı"
                    : "Taksit takvimi yok"}
                  {sonraki.tur === "tarih" && sonraki.gun < bugun() ? <b className="prt-odeme-gecikme"> · Vadesi geçti</b> : null}
                </dd>
              </div>
              <div><dt>Ödenen</dt><dd>{para(row.paid_amount)}{odenenTaksit ? ` · ${odenenTaksit} taksit` : ""}</dd></div>
            </dl>
          </section>

          <section className="prt-kart" aria-labelledby="prt-paylasim-baslik">
            <div className="prt-kart-bas">
              <h2 id="prt-paylasim-baslik">Paylaşımlar ve belgeler</h2>
              {paylasimSayisi ? <button type="button" className="prt-metin-bag" onClick={() => setCekmece("belgeler")} aria-haspopup="dialog">Tümü ({paylasimSayisi})<IconChevron size={14} /></button> : null}
            </div>
            {paylasimSayisi ? <ul className="prt-belgeler">{belgeSatirlari}</ul> : <p className="prt-bos">Henüz paylaşılan bir şey yok.</p>}
          </section>

          <section className="prt-kart" aria-labelledby="prt-mesaj-baslik">
            <div className="prt-kart-bas">
              <h2 id="prt-mesaj-baslik">Mesajlar{row.messages.length ? <span className="prt-sayi"> · {row.messages.length}</span> : null}</h2>
              {row.messages.length ? <button type="button" className="prt-metin-bag" onClick={() => setCekmece("mesajlar")} aria-haspopup="dialog">Tümü<IconChevron size={14} /></button> : null}
            </div>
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
            <button type="button" className="prt-dugme prt-dugme-ikincil" onClick={() => setCekmece("mesajlar")} aria-haspopup="dialog"><IconChat size={18} />Mesaj yaz</button>
          </section>
        </div>

        <p className="trk-note"><IconLock size={14} /><span>Bu bilgiler yalnızca size özel takip koduyla görüntülenir. Kodunuzu kimseyle paylaşmayın.</span></p>
      </main>

      <PortalCekmece id="prt-c-beklenen" acik={cekmece === "beklenen"} onKapat={kapat} ust="SİZDEN BEKLENEN" baslik="Yanıtınızı bekleyenler" aciklama="Sorulara verdiğiniz cevaplar ve onaylarınız doğrudan ekibinize iletilir.">
        <div className="prt-beklenen">
          {teklifOnayiAcik && teklif ? (
            <form action={kararAction} className="prt-beklenen-oge">
              <input type="hidden" name="tracking_code" value={row.tracking_code} />
              <div><b>Teklifinizi onaylayın</b><span>{teklif.no ? `${teklif.no} numaralı teklif` : "Teklif"} onayınızı bekliyor.</span></div>
              {links?.proposal_share_token ? <a className="prt-dugme prt-dugme-ikincil" href={`/teklif/${links.proposal_share_token}`} target="_blank" rel="noreferrer">Teklifi görüntüle</a> : null}
              <button type="submit" name="decision" value="accept" className="prt-dugme" disabled={kararBekliyor}>{kararBekliyor ? "Kaydediliyor…" : "Teklifi kabul ediyorum"}</button>
            </form>
          ) : null}
          {karar.error ? <p className="trk-inline-error" role="alert">{karar.error}</p> : null}
          {sorular?.length ? <PortalSorular kod={row.tracking_code} sorular={sorular} onGuncel={setSorular} /> : null}
          {!teklifOnayiAcik && !sorular?.length ? <p className="prt-bos">Şu an sizden beklenen bir yanıt yok.</p> : null}
        </div>
      </PortalCekmece>

      <PortalCekmece id="prt-c-plan" acik={cekmece === "plan"} onKapat={kapat} ust="İŞ PLANI" baslik={row.contract_title} aciklama={plan?.source === "addendum" ? "Onaylı ek protokole göre" : "Sözleşmenize göre"}>
        <dl className="prt-plan-ikili">
          <div><dt>Şu an</dt><dd>{suAn}</dd></div>
          <div><dt>Sıradaki adım</dt><dd>{siradaki}</dd></div>
        </dl>
        {!imzaBekliyor ? <PhaseTimeline progress={row.progress_percentage} tone={status.tone} asamalar={row.asamalar} /> : null}
        <h3 className="trk-plan-sub">Ara teslimler</h3>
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
      </PortalCekmece>

      <PortalCekmece id="prt-c-odeme" acik={cekmece === "odeme"} onKapat={kapat} ust="ÖDEMELER" baslik="Ödeme planı" aciklama={row.contract_no}>
        <FinanceSummary total={row.total_amount} paid={row.paid_amount} remaining={row.remaining_amount} />
        {odemeTakvimi ? <><h3 className="trk-plan-sub">Ödeme takvimi</h3>{odemeTakvimi}</> : <p className="prt-not">Peşin ödemeli sözleşme; taksit takvimi yok.</p>}
      </PortalCekmece>

      <PortalCekmece id="prt-c-belgeler" acik={cekmece === "belgeler"} onKapat={kapat} ust="PAYLAŞIMLAR VE BELGELER" baslik="Paylaşımlar ve belgeler" aciklama="Teklif ve sözleşme belgeleriniz ve ekibinizin paylaştığı ara sürümler.">
        {paylasimSayisi ? <ul className="prt-belgeler">{belgeSatirlari}</ul> : <p className="prt-bos">Henüz paylaşılan bir şey yok.</p>}
      </PortalCekmece>

      <PortalCekmece id="prt-c-mesajlar" acik={cekmece === "mesajlar"} onKapat={kapat} ust="MESAJLAR" baslik={imzaBekliyor ? "Ekibimize sorun" : "Operasyon ekibine sorun"}>
        {/* Çekmece kapanınca da SÖKÜLMEZ: 20 sn'lik yenileme ve gönderilen mesajlar kaybolmasın. */}
        <TakipSohbeti
          kod={row.tracking_code}
          ilkMesajlar={row.messages}
          baslik={imzaBekliyor ? "Ekibimize sorun" : "Operasyon ekibine sorun"}
          aciklama={imzaBekliyor ? "Müşteri temsilciniz panel üzerinden bilgilendirilir." : "Operasyon sorumlunuz panel üzerinden bilgilendirilir."}
          odak={cekmece === "mesajlar"}
        />
      </PortalCekmece>

      {row.araSurum ? (
        <PortalCekmece id="prt-c-ara" acik={cekmece === "ara"} onKapat={kapat} ust="ARVOLAB · ARA SÜRÜM" baslik="Çalışma metni" aciklama={`${guncellemeGunu(row.araSurum.paylasildi)} paylaşıldı · ${row.araSurum.kelime.toLocaleString("tr-TR")} kelime`}>
          <p className="prt-bilgi">Yalnızca sizinle paylaşılan bu sürüm açılır. Yorum yazmak için metinden bir bölüm seçin; yorumunuz operasyon ekibine iletilir.</p>
          <PortalAraSurum kod={row.tracking_code} ilk={row.araSurum} />
        </PortalCekmece>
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
