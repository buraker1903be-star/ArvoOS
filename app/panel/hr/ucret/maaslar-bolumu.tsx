import Link from "next/link";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { tl as money } from "@/app/panel/finance/fn/ortak";
import { ayEtiketi, aySecenekleri } from "@/lib/personel-hedefi";
import { liraYazisi } from "@/lib/turkish-amount";
import { csvTutar } from "@/lib/csv";
import { IZIN_ADI, ayinIzinleri, ayinSonu, eksikGun, kadroluMu, maasDurumu, odenecekTutar, type IzinKaydi } from "@/lib/maas";
import { DurumEtiketi, Secim, TarihAlani } from "@/app/panel/components/ui";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { PanelModal } from "../../components/panel-modal";
import { PanelDrawer } from "../../components/panel-drawer";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { maaslariKaydet, maasOde, maasOdemesiGeriAl, maasOncekiAydanKopyala } from "../maas-actions";
import { MusavirDosyasi } from "../maaslar/musavir-dosyasi";
import { HrIcon } from "../hr-icons";
import { BosSatir, KisiHucresi, OzetKarti, YONTEM_ADI, gunYazisi } from "./ucret-ortak";
import "../hr.css";
import "../../components/kayit-formu.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../maaslar/maaslar.css";
import "./ucret.css";

/*
  MAAŞ TAKİBİ (30.10.2026, müşteri isteği: "bordro").

  BORDRO HESAPLANMIYOR (gerekçe migration 20261030065444'te): SGK ve
  vergiyi mali müşavir hesaplıyor. Bu ekran ayın maaş listesini tutuyor:
  anlaşılan net, müşavirin hesapladığı net (girilirse esas o), ek ödeme,
  avans, kesinti ve ödemenin kendisi. Müşavirin istediği iki bilgi —
  eksik gün (ücretsiz izin + rapor) ve o ay ödenen prim — ayrıca
  YAZILMIYOR, izin ve prim kayıtlarından okunuyor: iki yerde tutulan
  sayı ayrışır.

  YALNIZCA KADROLU personel (lib/maas KADROLU_TIPLER). Sözleşmeli
  (freelance) çalışan bordroya girmiyor, Hakedişler sekmesinde.

  12.12.2026 (onaylı mockup): liste SALT OKUNUR ve kompakt — Anlaşılan
  net, Müşavir neti ve Ödenecek ayrı sütunlarda, durum üç değerden biri
  (Girilmedi / Ödeme bekliyor / Ödendi). Eskiden on sütunlu tablonun her
  hücresi bir kutuydu: ekranın yarısı boş kutuydu, "Ödenecek" kutuların
  arasında kayboluyordu ve telefonda satır başına yedi kutu açılıyordu.
  Kutular "Toplu düzenle" çekmecesinde, aynı adlarla aynı işleme
  (maaslariKaydet) gidiyor; ödenmiş satır orada da KİLİTLİ (devre dışı
  kutu forma girmez, sunucu da ödenmiş satırı atlıyor). Bir satırı
  tamamen boşaltmak o ayın kaydını kaldırır — kural değişmedi.
*/

type Personel = { id: string; full_name: string; job_title: string | null; department_id: string | null; employment_type: string; employment_status: string };
type Maas = {
  id: string; employee_id: string; anlasilan_net: number | null; resmi_net: number | null; resmi_brut: number | null;
  ek_odeme: number; avans: number; kesinti: number; notlar: string | null;
  odendi_on: string | null; odenen: number | null; odeme_yontemi: string | null;
};
type Durum = "girilmedi" | "bekliyor" | "odendi";

const CALISAN = ["active", "on_leave"];
const DURUM: Record<Durum, { ad: string; ton: string }> = {
  girilmedi: { ad: "Girilmedi", ton: "neutral" },
  bekliyor: { ad: "Ödeme bekliyor", ton: "warning" },
  odendi: { ad: "Ödendi", ton: "success" },
};
const GORUNUMLER = [["tumu", "Tümü"], ["girilmedi", "Girilmedi"], ["bekliyor", "Ödeme bekliyor"], ["odendi", "Ödendi"]] as const;
const kutuDegeri = (k: number | null | undefined) => (k === null || k === undefined || k === 0 ? "" : liraYazisi(k));

export async function MaaslarBolumu({ ay: istenenAy, durum: istenenDurum, sekmeler }: { ay?: string; durum?: string; sekmeler: React.ReactNode }) {
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  /* Maaş kurumdaki en hassas veri: yetkisi olmayana ekran hiç yok
     (menüde de görünmüyor). RLS zaten satır vermezdi; boş bir tablo
     "kimseye maaş girilmemiş" gibi okunurdu. */
  if (!izin("hr.maas.yonet")) notFound();
  const org = membership.organization_id;

  const bugun = todayInIstanbul();
  const secenekler = aySecenekleri(bugun, 6, 1);
  const buAy = secenekler.find((a) => a.slice(0, 7) === bugun.slice(0, 7))!;
  const ay = istenenAy && secenekler.includes(istenenAy) ? istenenAy : buAy;
  const oncekiAy = secenekler[Math.max(0, secenekler.indexOf(ay) - 1)];
  const son = ayinSonu(ay);
  const gorunum = (GORUNUMLER.find(([k]) => k === istenenDurum)?.[0] ?? "tumu") as (typeof GORUNUMLER)[number][0];

  const [pS, dS, mS, iS, prS, oS] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name,job_title,department_id,employment_type,employment_status").eq("organization_id", org).order("full_name"),
    supabase.from("hr_departments").select("id,name").eq("organization_id", org),
    supabase.from("hr_maaslar")
      .select("id,employee_id,anlasilan_net,resmi_net,resmi_brut,ek_odeme,avans,kesinti,notlar,odendi_on,odenen,odeme_yontemi")
      .eq("organization_id", org).eq("donem", ay),
    /* Aya DOKUNAN onaylı izinler: ay sınırını aşanın yalnızca bu aya
       düşen günleri lib/maas'ta sayılıyor. */
    supabase.from("hr_leave_requests").select("employee_id,leave_type,start_date,end_date,status")
      .eq("organization_id", org).eq("status", "approved").lte("start_date", son).gte("end_date", ay),
    supabase.from("hr_commission_payments").select("employee_id,amount")
      .eq("organization_id", org).gte("paid_on", ay).lte("paid_on", son),
    ay === oncekiAy
      ? Promise.resolve({ data: [] as { employee_id: string }[], error: null })
      : supabase.from("hr_maaslar").select("employee_id").eq("organization_id", org).eq("donem", oncekiAy).not("anlasilan_net", "is", null),
  ]);
  /* Okunamayan bir sorgu "maaş yok / izin yok / prim yok" diye
     çizilmesin: müşavire eksik dosya giderdi. */
  for (const [ad, s] of [["Personel", pS], ["Departmanlar", dS], ["Maaş kayıtları", mS], ["İzinler", iS], ["Prim ödemeleri", prS], ["Önceki ay", oS]] as const) {
    if (s.error) throw new Error(`${ad} okunamadı: ${s.error.message}`);
  }

  const departman = new Map(((dS.data ?? []) as { id: string; name: string }[]).map((d) => [d.id, d.name]));
  const maaslar = (mS.data ?? []) as Maas[];
  const maas = new Map(maaslar.map((m) => [m.employee_id, m]));
  /* Kadrolu ve çalışan herkes; ayrılmış ya da tipi değişmiş biri o ay
     için satırı varsa yine listede — ödenmiş maaşı ekrandan düşürmek
     ayın toplamını eksik gösterirdi. */
  const personel = ((pS.data ?? []) as Personel[])
    .filter((p) => (kadroluMu(p.employment_type) && CALISAN.includes(p.employment_status)) || maas.has(p.id));
  const izinler = new Map<string, IzinKaydi[]>();
  for (const i of (iS.data ?? []) as (IzinKaydi & { employee_id: string })[]) {
    izinler.set(i.employee_id, [...(izinler.get(i.employee_id) ?? []), i]);
  }
  const prim = new Map<string, number>();
  for (const p of (prS.data ?? []) as { employee_id: string; amount: number }[]) prim.set(p.employee_id, (prim.get(p.employee_id) ?? 0) + Number(p.amount));
  const ekipAdi = (p: Personel) => (p.department_id && departman.get(p.department_id)) || p.job_title?.trim() || "—";

  const satirlar = personel.map((p) => {
    const m = maas.get(p.id) ?? null;
    const izin = ayinIzinleri(izinler.get(p.id) ?? [], ay);
    const odenecek = m ? odenecekTutar(m) : { tutar: null, eksi: false };
    const durum: Durum = maasDurumu(m);
    return { p, m, izin, eksik: eksikGun(izin), prim: prim.get(p.id) ?? 0, odenecek, durum };
  });
  const say = (d: Durum) => satirlar.filter((s) => s.durum === d).length;
  const odenen = satirlar.reduce((t, s) => t + (s.m?.odenen ?? 0), 0);
  const bekleyen = satirlar.reduce((t, s) => t + (s.durum === "bekliyor" ? s.odenecek.tutar ?? 0 : 0), 0);
  const toplamOdenecek = odenen + bekleyen;
  const bosSatir = personel.filter((p) => !maas.has(p.id)).length;
  const oncekiSayi = (oS.data ?? []).length;
  const gosterilen = gorunum === "tumu" ? satirlar : satirlar.filter((s) => s.durum === gorunum);
  const adres = (ek: Record<string, string>) => `/panel/hr/ucret?${new URLSearchParams({ sekme: "maaslar", ay, ...ek })}`;

  const izinYazisi = (izin: Record<string, number>) =>
    Object.entries(izin).map(([tur, gun]) => `${IZIN_ADI[tur] ?? tur} ${gun} gün`).join(", ");
  const csvSatirlari = satirlar.map((s) => [
    s.p.full_name, s.p.job_title ?? "", s.eksik || "", izinYazisi(s.izin),
    csvTutar(s.m?.anlasilan_net), csvTutar(s.m?.resmi_net), csvTutar(s.m?.ek_odeme || null),
    csvTutar(s.m?.avans || null), csvTutar(s.m?.kesinti || null), csvTutar(s.prim || null),
    csvTutar(s.odenecek.tutar), s.m?.odendi_on ?? "", s.m?.notlar ?? "",
  ]);

  return <main className="talep cari ekip talepler teklifler hedefler-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Ücret ve Hakediş</h1>
        <p className="ek-alt">
          {ayEtiketi(ay)}{ay === buAy ? " (bu ay)" : ""} · {personel.length} kadrolu personel · SGK ve vergiyi mali müşaviriniz hesaplar.
          Sözleşmeli çalışanlar <Link href="/panel/hr/ucret?sekme=hakedisler">Hakedişler</Link>&apos;de.
        </p>
      </div>
      <div className="talep-bas-eylem">
        <MusavirDosyasi
          basliklar={["Personel", "Unvan", "Eksik gün", "İzinler", "Anlaşılan net", "Müşavir neti", "Ek ödeme", "Avans", "Kesinti", "Bu ay ödenen prim", "Ödenecek", "Ödeme tarihi", "Not"]}
          satirlar={csvSatirlari}
          dosyaAdi={`maaslar-${ay.slice(0, 7)}.csv`}
        />
        {personel.length ? (
          <PanelDrawer triggerLabel="Toplu düzenle" yerlesim="sag" genis kicker={`MAAŞ · ${ayEtiketi(ay).toLocaleUpperCase("tr-TR")}`} title="Toplu düzenle"
            description="Anlaşılan net, müşavir neti, ek ödeme, avans, kesinti ve not. Ödenmiş satır kilitli; bir satırı tamamen boşaltmak o ayın kaydını kaldırır.">
            <form action={maaslariKaydet} className="panel-form kayit-formu">
              <input type="hidden" name="ay" value={ay} />
              <div className="wide ucret-toplu-sarmal">
                <table className="crm-data-table ucret-toplu-tablo">
                  <thead><tr><th>Personel</th><th>Anlaşılan net</th><th>Müşavir neti</th><th>Ek ödeme</th><th>Avans</th><th>Kesinti</th><th>Not</th></tr></thead>
                  <tbody>
                    {satirlar.map(({ p, m }) => {
                      const kilitli = Boolean(m?.odendi_on);
                      const kutu = (ad: string, deger: number | null | undefined, etiket: string) => (
                        <input className="os5-girdi" name={`${ad}_${p.id}`} type="text" inputMode="decimal" autoComplete="off" maxLength={18}
                          defaultValue={kutuDegeri(deger)} disabled={kilitli} aria-label={`${p.full_name} · ${etiket}`} placeholder="0,00" />
                      );
                      return (
                        <tr key={p.id} data-kilitli={kilitli || undefined}>
                          <td data-label="Personel"><span className="maaslar-deger"><b>{p.full_name}</b><small>{kilitli ? <>Ödendi · {gunYazisi(m!.odendi_on)} · kilitli</> : ekipAdi(p)}</small></span></td>
                          <td data-label="Anlaşılan net">{kutu("anlasilan", m?.anlasilan_net, "anlaşılan net")}</td>
                          <td data-label="Müşavir neti">{kutu("resmi", m?.resmi_net, "müşavirin hesapladığı net")}</td>
                          <td data-label="Ek ödeme">{kutu("ek", m?.ek_odeme, "ek ödeme")}</td>
                          <td data-label="Avans">{kutu("avans", m?.avans, "avans")}</td>
                          <td data-label="Kesinti">{kutu("kesinti", m?.kesinti, "kesinti")}</td>
                          <td data-label="Not"><input className="os5-girdi" name={`not_${p.id}`} type="text" maxLength={500} defaultValue={m?.notlar ?? ""} disabled={kilitli} aria-label={`${p.full_name} · not`} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="wide ucret-form-notu">Müşavir neti girilirse ödenecek tutar ondan hesaplanır, girilmezse anlaşılan netten. Ödenmiş satırı düzeltmek için önce ödemesini geri alın.</p>
              <CekmeceFormEylemi bekleyen="Kaydediliyor…">Maaşları kaydet</CekmeceFormEylemi>
            </form>
          </PanelDrawer>
        ) : null}
        {/* Kopyalama ayrı bir form: kaydet formundaki ikinci düğme, Enter'a basanın yazdıklarının üstüne geçen ayı kopyalardı. */}
        {oncekiSayi > 0 && bosSatir > 0 ? (
          <details className="os-menu talep-menu">
            <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
            <div className="os-menu-list" role="menu">
              <form action={maasOncekiAydanKopyala}>
                <input type="hidden" name="ay" value={ay} />
                <input type="hidden" name="kaynak" value={oncekiAy} />
                <button className="os-menu-item" type="submit" role="menuitem" title="Yalnızca bu ay satırı olmayan kişilere, anlaşılan net kopyalanır">{ayEtiketi(oncekiAy)} maaşlarını kopyala</button>
              </form>
            </div>
          </details>
        ) : null}
      </div>
    </header>

    {sekmeler}

    <section className="fn-ozet hedef-ozet" aria-label={`${ayEtiketi(ay)} ödeme özeti`}>
      <OzetKarti simge="wallet" ad="Ayın toplamı" deger={toplamOdenecek ? money(toplamOdenecek) : "—"} alt={`${personel.length - say("girilmedi")} kişinin tutarı girildi`} ton="bilgi" />
      <OzetKarti simge="check" ad="Ödendi" deger={odenen ? money(odenen) : "—"} alt={`${say("odendi")} kişi`} ton={say("odendi") && !say("bekliyor") && !say("girilmedi") ? "basari" : undefined} />
      <OzetKarti simge="hourglass" ad="Ödeme bekliyor" deger={bekleyen ? money(bekleyen) : "—"} alt={`${say("bekliyor")} kişi`} />
      {/* Maaşı girilmemiş kişi ayrı sayılıyor: "ödenecek ₺0" diyip unutulmuş bir maaşı ödenmiş gibi göstermemek için. */}
      <OzetKarti simge="users" ad="Girilmedi" deger={say("girilmedi")} alt={say("girilmedi") ? "Toplu düzenle ile girin" : "Herkesin tutarı var"} />
    </section>

    <section className="panel-card talep-bilgi hedef-kart" aria-label={`${ayEtiketi(ay)} maaşları`}>
      <ListeSuzgeci
        eylem="/panel/hr/ucret"
        sekmeler={GORUNUMLER.map(([k, v]) => ({ etiket: v, sayi: k === "tumu" ? satirlar.length : say(k), href: adres(k === "tumu" ? {} : { durum: k }), aktif: k === gorunum }))}
        gizli={[["sekme", "maaslar"], ...(gorunum !== "tumu" ? [["durum", gorunum] as [string, string]] : [])]}
        ekSecimler={[{ ad: "ay", etiket: "Ay", deger: ay, secenekler: secenekler.map((s) => ({ deger: s, etiket: ayEtiketi(s) })) }]}
        temizle={ay !== buAy || gorunum !== "tumu" ? "/panel/hr/ucret?sekme=maaslar" : null}
      />
      <div className="talep-tablo">
        <table className="crm-data-table ucret-tablo maaslar-liste">
          <thead>
            <tr><th>Personel</th><th className="crm-col-amount">Anlaşılan net</th><th className="crm-col-amount">Müşavir neti</th><th className="crm-col-amount">Ödenecek</th><th>Durum</th><th className="crm-table-actions"><span className="sr-only">İşlemler</span></th></tr>
          </thead>
          <tbody>
            {personel.length === 0 ? (
              <BosSatir sutun={6}>Kadrolu personel yok. Maaş listesine tam zamanlı, yarı zamanlı ve stajyer personel girer; <Link href="/panel/hr">personel kaydında</Link> çalışma tipini kontrol edin.</BosSatir>
            ) : gosterilen.length === 0 ? (
              <BosSatir sutun={6}>Bu görünümde kişi yok.</BosSatir>
            ) : gosterilen.map(({ p, m, izin, eksik, prim: primTutari, odenecek, durum }) => {
              const altBilgi = [ekipAdi(p), eksik ? `${eksik} eksik gün` : Object.keys(izin).length ? "izinli" : null, primTutari ? `prim ödendi ${money(primTutari)}` : null].filter(Boolean).join(" · ");
              return (
                <tr key={p.id} data-durum={durum}>
                  <td data-label="Personel"><KisiHucresi id={p.id} ad={p.full_name} alt={<span title={izinYazisi(izin) || undefined}>{altBilgi}</span>} /></td>
                  <td className="crm-col-amount hedef-tutar" data-label="Anlaşılan net">{m?.anlasilan_net != null ? money(m.anlasilan_net) : <span className="talep-bos">—</span>}</td>
                  <td className="crm-col-amount hedef-tutar" data-label="Müşavir neti">{m?.resmi_net != null ? money(m.resmi_net) : <span className="talep-bos">—</span>}</td>
                  <td className="crm-col-amount" data-label="Ödenecek">
                    {durum === "odendi" ? <span className="maaslar-deger ucret-tutar"><b>{money(m!.odenen!)}</b><small>ödendi</small></span>
                      : odenecek.tutar === null ? <span className="talep-bos">—</span>
                      : (
                        <span className="maaslar-deger ucret-tutar">
                          <b>{money(odenecek.tutar)}</b>
                          {/* Avans/kesinti maaşı aşıyor: fark gelecek aya devreden bir alacak, sessizce yok olmamalı. */}
                          {odenecek.eksi ? <small className="talep-uyari">kesinti maaşı aşıyor</small>
                            : <small>{m?.resmi_net != null ? "müşavir netinden" : "anlaşılan netten"}{m && (m.ek_odeme || m.avans || m.kesinti) ? " · ek/kesinti dahil" : ""}</small>}
                        </span>
                      )}
                  </td>
                  <td data-label="Durum">
                    <span className="maaslar-deger"><DurumEtiketi ton={DURUM[durum].ton}>{DURUM[durum].ad}</DurumEtiketi>{durum === "odendi" ? <small>{gunYazisi(m!.odendi_on)} · {YONTEM_ADI[m!.odeme_yontemi ?? ""] ?? ""}</small> : null}</span>
                  </td>
                  <td className="crm-table-actions">
                    {durum === "bekliyor" && odenecek.tutar ? (
                      <PanelModal triggerLabel="Öde" triggerClassName="panel-primary maaslar-kucuk" kicker="Maaş ödemesi" title={`${p.full_name} · ${ayEtiketi(ay)}`} boy="dar" basaridaKapan>
                        {/* Tutar formda YOK: sunucu kayıttan hesaplıyor, ekrandaki rakamla ödenen ayrışmasın. */}
                        <form action={maasOde} className="panel-form kayit-formu">
                          <input type="hidden" name="id" value={m!.id} />
                          <p className="wide maaslar-odeme-tutar">Ödenecek: <b>{money(odenecek.tutar!)}</b></p>
                          <div className="wide"><TarihAlani etiket="Ödeme tarihi" name="tarih" defaultValue={bugun} required /></div>
                          <div className="wide"><Secim etiket="Yöntem" name="yontem" defaultValue="havale">
                            {Object.entries(YONTEM_ADI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </Secim></div>
                          <p className="wide maaslar-not-yazi">Finansa &quot;Personel Maaşı&quot; gideri olarak yazılır.</p>
                          <CekmeceFormEylemi bekleyen="Kaydediliyor…">Ödendi olarak kaydet</CekmeceFormEylemi>
                        </form>
                      </PanelModal>
                    ) : durum === "odendi" ? (
                      <details className="os-menu talep-menu">
                        <summary className="panel-secondary" aria-label={`${p.full_name} maaşı için işlemler`}><HrIcon name="more" size={16} /></summary>
                        <div className="os-menu-list" role="menu">
                          <form action={maasOdemesiGeriAl}>
                            <input type="hidden" name="id" value={m!.id} />
                            <button type="submit" className="os-menu-item os-menu-item-tehlike" role="menuitem" title="Ödeme kaydını ve finanstaki gideri kaldırır">Ödemeyi geri al</button>
                          </form>
                          <Link className="os-menu-item" href={`/panel/hr/${p.id}`} role="menuitem">Personeli aç</Link>
                        </div>
                      </details>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  </main>;
}
