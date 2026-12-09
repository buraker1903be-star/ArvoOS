import Link from "next/link";
import { PanelDrawer } from "../../components/panel-drawer";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { Dugme, DugmeBaglanti, DurumEtiketi, SekmeBaglantilari, TarihAlani } from "../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { formatPhone } from "@/lib/format-phone";
import { formatPersonName } from "@/lib/format-name";
import { waMeAdresi } from "@/lib/wa-me";
import { alacaklariKur, musteriOzetleri, type FinansVerisi, finansBaglami } from "@/lib/finans/veri";
import { birimToplamlari } from "@/lib/finans/liste-motoru";
import { bakiyeYonu, cariHareketleri, ekstreKur } from "@/lib/finans/ekstre";
import { formatHistoryDate } from "../../crm/customer-history-query";
import { MusteriBilgiFormu, musteriIletisimiOku, type Cari, type MusteriIletisimi } from "../../musteri/musteri-iletisim";
import { FnKartHatasi, adresKur, gunYaz, oku, tl } from "./ortak";
import { CekmeceAdresi } from "./istemci";
import { musteriArsiv } from "./actions";
import { MUSTERILER, tahsilatAdresi } from "./adresler";
import "./fn-musteri.css";

/*
  FİNANS MÜŞTERİ ÇEKMECESİ — GENİŞ (09.12.2026, Finans son düzenlemeleri).
  Masaüstünde ortak sağ çekmecenin geniş varyantı, telefonda tam ekran.
  Üç sekme: Müşteri bilgileri · Cari ekstre · Bağlı kayıtlar.

  Eskiden 520 px'lik dar çekmeceydi ve ayrıntının yarısı "Müşteri sayfası"
  düğmesinin açtığı ayrı sayfadaydı (iletişim düğmeleri, satış
  temsilcisi, mesajlar, bilgileri düzenle). O sayfanın Finans adresi
  (/panel/finance/musteri/[id]) artık bu çekmeceyi açıyor
  (next.config.ts). İletişim verisi ve "Bilgileri düzenle" formu CRM
  müşteri sayfasıyla ORTAK (musteri/musteri-iletisim.tsx); düzenleme ve
  mesajlar çekmecenin içinde ?islem=duzenle|mesajlar ile açılıyor —
  çekmecenin üstüne ikinci bir pencere açmak odak tuzağını ve katmanı
  (çekmece 1010, pencere 1000) bozuyordu.
*/
export const MUSTERI_OLAYI = "fn-musteri-ac";
type Ozet = ReturnType<typeof musteriOzetleri>[number];
type Ctx = Awaited<ReturnType<typeof finansBaglami>>;
export type CekmeceSorgusu = { musteri?: string; sekme?: string; bas?: string; bit?: string; islem?: string };

export async function MusteriCekmecesi({ v, ozet, q, mevcut, cariYonetir, ctx }: { v: FinansVerisi; ozet: Ozet | null; q: CekmeceSorgusu; mevcut: Record<string, string | undefined>; cariYonetir: boolean; ctx: Ctx }) {
  const sekme = q.sekme === "ekstre" || q.sekme === "kayitlar" ? q.sekme : "bilgiler";
  const islem = sekme === "bilgiler" && (q.islem === "duzenle" || q.islem === "mesajlar") ? q.islem : null;
  const temel = { ...mevcut, musteri: ozet?.id };
  const sekmeAdresi = (s: string, ek: Record<string, string | null> = {}) => adresKur(MUSTERILER, temel, { sekme: s === "bilgiler" ? null : s, islem: null, ...ek });
  const cari: Cari | null = ozet ? { id: ozet.id, name: ozet.name, phone: ozet.phone, email: ozet.email, tax_number: ozet.tax_number, tax_office: ozet.tax_office, address: ozet.address } : null;
  /* İletişim verisi (CRM geçmişi, mesajlar) yalnızca onu gösteren sekmede okunur; ekstre beklemez. */
  const iletisim = cari && sekme !== "ekstre" ? await oku("müşteri iletişimi", () => musteriIletisimiOku(ctx, cari)) : null;
  const baslik = islem === "duzenle" ? "Müşteri bilgilerini düzenle" : islem === "mesajlar" ? "Müşteri mesajları" : ozet?.name ?? "Müşteri";
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz yerlesim="sag" genis acmaOlayi={MUSTERI_OLAYI} baslangicAcik basaridaAcikKal kicker={islem && ozet ? `MÜŞTERİ · ${ozet.name}` : "MÜŞTERİ"} title={baslik}>
      <CekmeceAdresi olay={MUSTERI_OLAYI} degiskenler={["musteri", "sekme", "bas", "bit", "islem"]} />
      {!ozet || !cari ? <p className="fn-bos">Müşteri bulunamadı ya da bu kuruma ait değil.</p> : (
        <div className="fn-cekmece fn-mc">
          {islem ? (
            <p className="fn-mc-geri"><Link className="fn-kaynak" href={sekmeAdresi("bilgiler")}>‹ Müşteri bilgilerine dön</Link></p>
          ) : (
            /* Ortak sekme (os5-sekme). */
            <SekmeBaglantilari etiket="Müşteri bölümleri" kaydirmasiz sekmeler={[
              { kimlik: "bilgiler", etiket: "Müşteri bilgileri", href: sekmeAdresi("bilgiler"), secili: sekme === "bilgiler" },
              { kimlik: "ekstre", etiket: "Cari ekstre", href: sekmeAdresi("ekstre"), secili: sekme === "ekstre" },
              { kimlik: "kayitlar", etiket: "Bağlı kayıtlar", href: sekmeAdresi("kayitlar"), secili: sekme === "kayitlar" },
            ]} />
          )}
          {sekme === "ekstre" ? <EkstreBolumu v={v} ozet={ozet} q={q} temel={temel} />
            : !iletisim || iletisim.hata ? <FnKartHatasi ad="Müşteri bilgileri" />
              : sekme === "kayitlar" ? <BagliKayitlar v={v} ozet={ozet} ctx={ctx} iletisim={iletisim.veri} />
                : islem === "duzenle" ? <DuzenleBolumu cari={cari} iletisim={iletisim.veri} />
                  : islem === "mesajlar" ? <MesajlarBolumu iletisim={iletisim.veri} />
                    : <Bilgiler v={v} ozet={ozet} cariYonetir={cariYonetir} iletisim={iletisim.veri} sekmeAdresi={sekmeAdresi} />}
        </div>
      )}
    </PanelDrawer>
  );
}

function Bilgiler({ v, ozet, cariYonetir, iletisim, sekmeAdresi }: { v: FinansVerisi; ozet: Ozet; cariYonetir: boolean; iletisim: MusteriIletisimi; sekmeAdresi: (s: string, ek?: Record<string, string | null>) => string }) {
  const { telefon, eposta, musteri } = iletisim;
  const duzenler = iletisim.talepDuzenler || iletisim.cariDuzenler;
  const yeniMesaj = iletisim.mesajlar.filter((m) => m.sender_type === "customer" && !m.read_at).length;
  const ikincil = dugmeSinifi({ tur: "ikincil" });
  /* Açık bakiye birim birim (TRY + döviz ayrı); kur çevrimi yok, birimler toplanmaz. */
  const acik = birimToplamlari(alacaklariKur(v).filter((a) => a.partyId === ozet.id && a.kalan > 0), (a) => a.paraBirimi, (a) => a.kalan);
  return (
    <>
      <section className="fn-mc-kimlik" aria-label="Müşteri">
        <span className="fn-mc-avatar" aria-hidden="true">{musteri.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("")}</span>
        <div className="fn-mc-kimlik-metin">
          <strong>{musteri}</strong>
          <span>{ozet.musteri_tipi === "kurumsal" ? "Kurumsal" : "Bireysel"} · kayıt {gunYaz(todayInIstanbul(new Date(ozet.created_at)))} · {ozet.arsivlendi_at ? <DurumEtiketi>Arşivde</DurumEtiketi> : <DurumEtiketi ton="success">Aktif</DurumEtiketi>}</span>
        </div>
      </section>
      {/* İletişim işlemleri CRM müşteri sayfasıyla aynı: tel:, wa.me, mailto, takip ekranı mesajları, ortak düzenleme formu. */}
      <div className="fn-mc-eylemler" role="group" aria-label="İletişim işlemleri">
        {telefon ? <a className={ikincil} href={`tel:${telefon}`}>Ara</a> : null}
        {telefon ? <a className={ikincil} href={waMeAdresi(telefon, `Merhaba ${musteri},`)} target="_blank" rel="noreferrer">WhatsApp</a> : null}
        {eposta ? <a className={ikincil} href={`mailto:${eposta}`}>E-posta</a> : null}
        {iletisim.crmVar ? <DugmeBaglanti tur="ikincil" href={sekmeAdresi("bilgiler", { islem: "mesajlar" })}>Mesajlar{yeniMesaj ? <span className="fn-mc-rozet" aria-label={`${yeniMesaj} yeni`}>{yeniMesaj}</span> : null}</DugmeBaglanti> : null}
        {duzenler ? <DugmeBaglanti tur="ikincil" href={sekmeAdresi("bilgiler", { islem: "duzenle" })}>Bilgileri düzenle</DugmeBaglanti> : null}
        <DugmeBaglanti tur="ikincil" href={sekmeAdresi("ekstre")}>Cari ekstre</DugmeBaglanti>
      </div>
      <div className="fn-mc-izgara">
        <section className="fn-bolum" aria-labelledby="fn-mc-il">
          <h3 id="fn-mc-il">İletişim</h3>
          <dl className="fn-bilgi">
            <dt>Telefon</dt><dd>{formatPhone(telefon) || "—"}</dd>
            <dt>E-posta</dt><dd>{eposta || "—"}</dd>
            {iletisim.crmVar ? <><dt>Satış temsilcisi</dt><dd>{iletisim.sonSatis ?? "—"}</dd></> : null}
          </dl>
        </section>
        <section className="fn-bolum" aria-labelledby="fn-mc-fb">
          <h3 id="fn-mc-fb">Fatura bilgileri</h3>
          <dl className="fn-bilgi">
            <dt>Vergi no</dt><dd>{ozet.tax_number || "—"}</dd>
            <dt>Vergi dairesi</dt><dd>{ozet.tax_office || "—"}</dd>
            <dt>Adres</dt><dd>{ozet.address || "—"}</dd>
          </dl>
        </section>
      </div>
      <p className="fn-toplam" data-birimler={acik.map((x) => x.birim).join(" ")}>
        <span>Açık bakiye</span>
        <span className="fn-mc-bakiye">
          {acik.length ? acik.map((x) => <strong key={x.birim}>{tl(x.tutar, x.birim)}</strong>) : <strong>{tl(0)}</strong>}
          {ozet.geciken > 0 ? <DurumEtiketi ton="danger">{tl(ozet.geciken)} gecikmiş</DurumEtiketi> : null}
        </span>
      </p>
      {cariYonetir ? (
        <div className="panel-form-actions kayit-formu-eylem fn-cekmece-islem">
          {/* Tahsilat ortak formla (Tahsilatlar çekmecesi, müşteri seçili açılır): her giriş aynı form ve aynı kayıt işlemi. */}
          {!ozet.arsivlendi_at && ozet.acikBakiye > 0 ? <DugmeBaglanti href={tahsilatAdresi({ musteri: ozet.id }) + `&yeni=tahsilat&secilen=${ozet.id}`} tur="birincil">Tahsilat kaydet</DugmeBaglanti> : null}
          {ozet.arsivlendi_at ? (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="geri" /><GonderDugmesi className={ikincil}>Arşivden çıkar</GonderDugmesi></form>
          ) : ozet.acikBakiye > 0 || ozet.dovizBakiye.length ? null : (
            <form action={musteriArsiv}><input type="hidden" name="party_id" value={ozet.id} /><input type="hidden" name="islem" value="arsivle" /><GonderDugmesi className={ikincil}>Arşivle</GonderDugmesi></form>
          )}
          <p className="fn-not">{ozet.arsivlendi_at ? "Arşivden çıkan müşteri Aktif listesine döner." : ozet.acikBakiye > 0 || ozet.dovizBakiye.length ? "Açık bakiyesi olan müşteri arşivlenemez." : ozet.gecmisiVar ? "Geçmişi olan müşteri silinmez; arşivlenince listeden kalkar, kayıtları korunur." : "Arşivlenen müşteri Arşiv sekmesinden geri alınabilir."}</p>
        </div>
      ) : null}
    </>
  );
}

function DuzenleBolumu({ cari, iletisim }: { cari: Cari; iletisim: MusteriIletisimi }) {
  if (!iletisim.talepDuzenler && !iletisim.cariDuzenler) return <p className="fn-bos">Bu müşterinin bilgilerini düzenleme yetkiniz yok.</p>;
  return (
    <section className="fn-bolum fn-mc-form" aria-label="Müşteri bilgilerini düzenle">
      <p className="fn-not">İletişim bilgileri CRM ile Finans arasında ortak; tek yerden değişir.</p>
      <MusteriBilgiFormu talepDuzenler={iletisim.talepDuzenler} cariDuzenler={iletisim.cariDuzenler} enSonTalep={iletisim.enSonTalep} cari={cari} hamAd={iletisim.hamAd} telefon={iletisim.telefon} eposta={iletisim.eposta} kunye={iletisim.kunye} />
    </section>
  );
}

function MesajlarBolumu({ iletisim }: { iletisim: MusteriIletisimi }) {
  const { mesajlar, musteri } = iletisim;
  return (
    <section className="fn-bolum" aria-label="Müşteri mesajları">
      <p className="fn-not">Müşterinin takip ekranından yazdıkları; yanıt için ilgili iş ya da sözleşmeyi açın.</p>
      {mesajlar.length === 0 ? <p className="fn-bos">Müşteri takip ekranından mesaj yazmamış.</p> : (
        <ul className="fn-mc-mesajlar">
          {mesajlar.map((m) => {
            const href = m.workflow_id ? `/panel/operations/${m.workflow_id}?pencere=mesajlar` : m.contract_id ? `/panel/crm/contracts/${m.contract_id}` : null;
            const icerik = (
              <>
                <b>{m.sender_type === "customer" ? musteri : formatPersonName(m.sender_name)}{m.sender_type === "customer" && !m.read_at ? <DurumEtiketi ton="info">yeni</DurumEtiketi> : null}</b>
                <span>{m.body || "Bu mesaj silindi"}</span>
                <small>{formatHistoryDate(m.created_at)}</small>
              </>
            );
            return <li key={m.id}>{href ? <Link href={href}>{icerik}</Link> : <div>{icerik}</div>}</li>;
          })}
        </ul>
      )}
    </section>
  );
}

function EkstreBolumu({ v, ozet, q, temel }: { v: FinansVerisi; ozet: Ozet; q: CekmeceSorgusu; temel: Record<string, string | undefined> }) {
  const GUN = /^\d{4}-\d{2}-\d{2}$/;
  const bit = q.bit && GUN.test(q.bit) ? q.bit : v.bugun;
  const bas = q.bas && GUN.test(q.bas) && q.bas <= bit ? q.bas : `${bit.slice(0, 4)}-01-01`;
  // TRY dışı sözleşme/hareket ekstreye karışmaz (dönüşüm kuralı yok).
  const sozlesmeler = v.sozlesmeler.filter((s) => s.party_id === ozet.id && (s.currency || "TRY") === "TRY")
    .map((s) => ({ ...s, tarih: s.signed_at ? todayInIstanbul(new Date(s.signed_at)) : todayInIstanbul(new Date(s.created_at)) }));
  const kayitlar = v.kayitlar.filter((k) => k.party_id === ozet.id && (k.currency || "TRY") === "TRY");
  const e = ekstreKur(cariHareketleri({ sozlesmeler, kayitlar }), bas, bit);
  /* TRY DIŞI AÇIK ALACAK EKSTREDE SÖYLENİR (09.12.2026). Ekstre kur
     çevrimi olmadığı için yalnızca TRY; eskiden yalnızca USD alacağı olan
     müşteride "Kapanış ₺0,00 kapalı" yazıyor, açık 1.500 USD hiçbir yerde
     görünmüyordu. Döviz kalanı Tahsilatlar listesinin toplamıyla aynı
     işlevden (birimToplamlari). */
  const dovizAcik = birimToplamlari(alacaklariKur(v).filter((a) => a.partyId === ozet.id && a.paraBirimi !== "TRY" && a.kalan > 0), (a) => a.paraBirimi, (a) => a.kalan);
  const kaynakAdresi = (h: (typeof e.satirlar)[number]) =>
    h.kaynak.contractId ? tahsilatAdresi({ sekme: "acik", alacak: h.kaynak.contractId }) : null;
  return (
    <section className="fn-bolum" aria-label="Cari ekstre">
      {/* Başlangıç, bitiş ve Uygula masaüstünde tek satır (fn-mc-aralik); telefonda alt alta. */}
      <form className="fn-suzgec fn-mc-aralik" action={MUSTERILER} method="get" aria-label="Ekstre tarih aralığı">
        {Object.entries(temel).map(([k, val]) => (val && k !== "sekme" && k !== "islem" ? <input key={k} type="hidden" name={k} value={val} /> : null))}
        <input type="hidden" name="sekme" value="ekstre" />
        <TarihAlani etiket="Başlangıç" name="bas" defaultValue={bas} max={bit} />
        <TarihAlani etiket="Bitiş" name="bit" defaultValue={bit} />
        <Dugme type="submit" tur="ikincil">Uygula</Dugme>
      </form>
      <div className="fn-ekstre-ozet fn-mc-ozet">
        <div><span>Açılış</span><strong>{tl(e.acilis)}</strong></div>
        <div><span>Dönem borç</span><strong>{tl(e.donemBorc)}</strong></div>
        <div><span>Dönem alacak</span><strong>{tl(e.donemAlacak)}</strong></div>
        <div><span>Kapanış</span><strong>{tl(Math.abs(e.kapanis))} {bakiyeYonu(e.kapanis)}</strong></div>
      </div>
      {dovizAcik.length ? (
        <p className="fn-not" data-doviz="">
          Ekstre yalnızca TRY hareketlerini gösterir (kur çevrimi yok). Bu müşterinin ayrıca{" "}
          <b>{dovizAcik.map((x) => tl(x.tutar, x.birim)).join(" + ")}</b> açık alacağı var:{" "}
          <Link href={tahsilatAdresi({ sekme: "acik", musteri: ozet.id })}>Tahsilatlar’da gör</Link>.
        </p>
      ) : null}
      {/* Sabit sütun düzeni: tarih ve üç tutar sütunu dar ve sağa hizalı,
          kalan genişlik açıklamanın. Eskiden sütunlar içeriğe göre
          paylaşılıyor, uzun açıklama 520 px çekmecede üç satıra bölünüyordu. */}
      <table className="fn-mini fn-mc-ekstre">
        <colgroup><col className="fn-mc-k-tarih" /><col /><col className="fn-mc-k-tutar" /><col className="fn-mc-k-tutar" /><col className="fn-mc-k-tutar" /></colgroup>
        <thead><tr><th className="fn-mini-tarih">Tarih</th><th>Açıklama</th><th className="fn-sag">Borç</th><th className="fn-sag">Alacak</th><th className="fn-sag">Bakiye</th></tr></thead>
        <tbody>
          <tr><td className="fn-mini-tarih">{gunYaz(bas)}</td><td>Açılış bakiyesi<span className="fn-mini-ek">{gunYaz(bas)}</span></td><td /><td /><td className="fn-sag">{tl(e.acilis)}</td></tr>
          {e.satirlar.map((h) => {
            const adres = kaynakAdresi(h);
            return (
              <tr key={h.id}>
                {/* Telefonda tarih sütunu gizlenir, tarih açıklamanın altına iner. */}
                <td className="fn-mini-tarih">{gunYaz(h.tarih)}</td>
                <td>{adres ? <Link className="fn-kaynak" href={adres}>{h.aciklama}</Link> : h.aciklama}<span className="fn-mini-ek">{gunYaz(h.tarih)}</span></td>
                <td className="fn-sag">{h.borc ? tl(h.borc) : ""}</td>
                <td className="fn-sag">{h.alacak ? tl(h.alacak) : ""}</td>
                <td className="fn-sag">{tl(h.bakiye)}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr><td className="fn-mini-tarih">{gunYaz(bit)}</td><td><b>Kapanış bakiyesi</b><span className="fn-mini-ek">{gunYaz(bit)}</span></td><td className="fn-sag">{tl(e.donemBorc)}</td><td className="fn-sag">{tl(e.donemAlacak)}</td><td className="fn-sag"><b>{tl(e.kapanis)}</b></td></tr>
        </tfoot>
      </table>
      <p className="fn-not">İmzalı sözleşmesi olan müşteride borç sözleşme tutarı + ek hizmetlerdir; faturalar bakiyeyi ikinci kez artırmaz. Eksi bakiye müşterinin alacaklı olduğunu gösterir.</p>
    </section>
  );
}

const SOZLESME_DURUMU: Record<string, string> = { draft: "Taslak", sent: "Gönderildi", signed: "İmzalı", completed: "Tamamlandı", cancelled: "İptal", rejected: "Reddedildi" };

async function BagliKayitlar({ v, ozet, ctx, iletisim }: { v: FinansVerisi; ozet: Ozet; ctx: Ctx; iletisim: MusteriIletisimi }) {
  /* Yetki: teklif ve sözleşme bağlantısı CRM modülüyle, iş bağlantısı
     Operasyon modülüyle; CRM geçmişindeki her kaydın canOpen'ı RLS ile
     aynı kural (customer-history-query). Sözleşme listesi carinin kendi
     sözleşmeleri (finans verisi), teklif ve iş başlıkları CRM geçmişinden. */
  const crmVar = iletisim.crmVar;
  const opVar = ctx.modules.some((m) => m.code === "operations");
  const teklifler = iletisim.kayitlar.filter((k) => k.kind === "proposal");
  const gecmisIsler = new Map(iletisim.kayitlar.filter((k) => k.kind === "job").map((k) => [k.key.slice(4), k]));
  const sozlesmeler = v.sozlesmeler.filter((s) => s.party_id === ozet.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const isler = [
    ...sozlesmeler.filter((s) => s.workflow_id).map((s) => ({ id: s.workflow_id!, baslik: gecmisIsler.get(s.workflow_id!)?.title ?? s.title, durum: gecmisIsler.get(s.workflow_id!)?.statusLabel ?? null, ton: gecmisIsler.get(s.workflow_id!)?.tone, sozlesme: s.contract_no, acilir: gecmisIsler.get(s.workflow_id!)?.canOpen ?? true })),
  ];
  for (const [id, k] of gecmisIsler) if (!isler.some((i) => i.id === id)) isler.push({ id, baslik: k.title, durum: k.statusLabel, ton: k.tone, sozlesme: k.detail ?? "", acilir: k.canOpen });
  const faturalar = await oku("müşteri faturaları", async () => {
    const { data, error } = await ctx.supabase.from("finans_faturalari").select("id,fatura_no,belge_tarihi,toplam,para_birimi,contract_id")
      .eq("organization_id", ctx.membership.organization_id).eq("party_id", ozet.id).eq("yon", "satis").order("belge_tarihi", { ascending: false }).limit(50);
    if (error) throw error;
    return data ?? [];
  });
  return (
    <div className="fn-mc-kayitlar">
      {crmVar ? (
        <section className="fn-bolum" aria-labelledby="fn-bk-t">
          <h3 id="fn-bk-t">Teklifler <span className="fn-mc-sayi">{teklifler.length}</span></h3>
          {teklifler.length === 0 ? <p className="fn-bos">Teklif yok.</p> : (
            <table className="fn-mini fn-mc-kayit"><tbody>
              {teklifler.map((t) => (
                <tr key={t.key}>
                  <td className="fn-mc-no">{t.canOpen ? <Link className="fn-kaynak" href={t.href}>{t.detail?.split(" · ").at(-1) || "Teklif"}</Link> : t.detail?.split(" · ").at(-1) || "Teklif"}</td>
                  <td>{t.title}</td>
                  <td><DurumEtiketi ton={t.tone}>{t.statusLabel}</DurumEtiketi></td>
                  {/* Finans para biçimi (tl): CRM etiketi "$2.500,00" yazıyordu, aynı listede sözleşme "2.500,00 USD". */}
                  <td className="fn-sag">{t.tutarKurus ? tl(t.tutarKurus, t.tutarBirimi ?? "TRY") : ""}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </section>
      ) : null}
      <section className="fn-bolum" aria-labelledby="fn-bk-s">
        <h3 id="fn-bk-s">Sözleşmeler <span className="fn-mc-sayi">{sozlesmeler.length}</span></h3>
        {sozlesmeler.length === 0 ? <p className="fn-bos">Sözleşme yok.</p> : (
          <table className="fn-mini fn-mc-kayit"><tbody>
            {sozlesmeler.map((s) => (
              <tr key={s.id}>
                {/* Sözleşme numarası tek satır (fn-mc-no: nowrap). Eskiden "SZL-2026-/0012" diye bölünüyordu. */}
                <td className="fn-mc-no">{crmVar ? <Link className="fn-kaynak" href={`/panel/crm/contracts/${s.id}`}>{s.contract_no}</Link> : s.contract_no}</td>
                <td>{s.title}</td>
                <td><DurumEtiketi ton={s.status === "signed" || s.status === "completed" ? "success" : s.status === "cancelled" || s.status === "rejected" ? "danger" : "neutral"}>{SOZLESME_DURUMU[s.status] ?? s.status}</DurumEtiketi></td>
                <td className="fn-sag">{tl(s.amount, s.currency)}</td>
                <td className="fn-mc-baglanti">{["signed", "completed"].includes(s.status) ? <Link className="fn-kaynak" href={tahsilatAdresi({ sekme: "acik", alacak: s.id })}>Alacak</Link> : null}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>
      {opVar || isler.length ? (
        <section className="fn-bolum" aria-labelledby="fn-bk-i">
          <h3 id="fn-bk-i">İşler <span className="fn-mc-sayi">{isler.length}</span></h3>
          {isler.length === 0 ? <p className="fn-bos">İş yok.</p> : (
            <table className="fn-mini fn-mc-kayit"><tbody>
              {isler.map((i) => (
                <tr key={i.id}>
                  <td className="fn-mc-no">{opVar && i.acilir ? <Link className="fn-kaynak" href={`/panel/operations/${i.id}`}>İşi aç</Link> : "İş"}</td>
                  <td>{i.baslik}{i.sozlesme ? <span className="fn-mini-alt">{i.sozlesme}</span> : null}</td>
                  <td>{i.durum ? <DurumEtiketi ton={i.ton}>{i.durum}</DurumEtiketi> : null}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </section>
      ) : null}
      <section className="fn-bolum" aria-labelledby="fn-bk-f">
        <h3 id="fn-bk-f">Satış faturaları {faturalar.veri ? <span className="fn-mc-sayi">{faturalar.veri.length}</span> : null}</h3>
        {faturalar.hata ? <FnKartHatasi ad="Faturalar" /> : faturalar.veri.length === 0 ? <p className="fn-bos">Fatura yok.</p> : (
          <table className="fn-mini fn-mc-kayit"><tbody>
            {faturalar.veri.map((f) => (
              <tr key={f.id}>
                <td className="fn-mc-no"><Link className="fn-kaynak" href={`/panel/finance/faturalar?fatura=${f.id}`}>{f.fatura_no}</Link></td>
                <td>{gunYaz(f.belge_tarihi)}</td>
                <td className="fn-sag">{tl(Number(f.toplam), f.para_birimi)}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </section>
    </div>
  );
}
