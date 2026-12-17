import "server-only";
import { createHash } from "node:crypto";
import { isListesiBaglami, listeParametreleri, type IsListeParametreleri } from "../is-listesi";
import { isAsamalari, type AsamaAdimi } from "@/lib/operasyon-panosu";
import { formatPersonName } from "@/lib/format-name";
import { createAdminClient } from "@/lib/supabase/admin";
import { yetkisiOlanlar } from "@/lib/kisi-yetkileri";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { kimlikMi } from "@/lib/kimlik";
import { pdfUret } from "@/lib/teslim-paketi/pdf";
import { pdfYaziTipleri } from "@/lib/teslim-paketi/yazi-tipi-yukle";
import { pdfGorseli, type PdfGorseli } from "@/lib/pdf/gorsel";
import { kurumLogosuIndir } from "@/lib/posta-esitleme";
import {
  EN_COK_IS, NOT_SINIRI, donemAraligi, donemYazisi, donemdeMi, durumGrubu, grupAdi, isleriSirala, olcutGunu, ozetHesapla, raporAkisi,
  raporDosyaAdi, toplamTutarlar, type DonemSecimi, type HamIs, type RaporIsi, type RaporModeli,
} from "@/lib/is-raporu";
import { simdi } from "../../../os/genel-bakis";
import { todayIstanbul, workflowStatusNames } from "../../ops-shared";

/*
  İŞ RAPORU VERİSİ (17.12.2026). Kapsam, önizleme, PDF ve e-posta AYNI
  yoldan geçer: hepsi raporModeliKur'u çağırır, o da her seferinde
  yeniden denetler —
    · oturum + Operasyon modülü (isListesiBaglami: getPanelContext + modulGerek),
    · kurum kapsamı (operasyon_is_suz p_org = oturumun kurumu),
    · işe erişim (RLS: kişinin görebildiği işler; liste süzgeci aynı işlevden),
    · seçilen işler bu kümenin ALT kümesi (istemciden gelen kimlik kümeye
      girmiyorsa rapor üretilmez — başka kurumun ya da göremediği işin
      kimliğini yazan, onu rapora sokamaz),
    · tutar yalnızca finance.gor ile okunur.
  İstemciden gelen hiçbir ad/sayı rapora geçmez; yalnızca süzgeç, dönem,
  kimlikler, not ve oluşturma anı.
*/

export type RaporGirdisi = {
  suzgec: IsListeParametreleri;
  donem: { secim: DonemSecimi; bas?: string; son?: string };
  /** Seçilen işler; verilmezse kapsamdaki hepsi. */
  isler?: string[] | null;
  not?: string;
  /** Önizlemenin oluşturma anı: PDF ve ek bu anla yeniden üretilir (aynı bayt). */
  olusturma?: string;
};

export type RaporAdayi = { id: string; is: string; musteri: string; sorumlu: string; grup: RaporIsi["grup"]; durum: string; teslim: string | null };

export class RaporHatasi extends Error {}

const DONEMLER: DonemSecimi[] = ["bu-hafta", "gecen-hafta", "bu-ay", "gecen-ay", "ozel"];

/** Süzgecin okunur özeti ("Aktif işler · Sorumlu: Ayşe · Arama: "logo""). */
function kapsamYazisi(p: IsListeParametreleri, sorumluAdi: string | null): string[] {
  const k: string[] = [];
  const durum = p.durum ?? "";
  k.push(durum === "tamamlanan" ? "Tamamlanan işler" : durum === "tumu" ? "Tüm işler" : workflowStatusNames[durum] ? `Durum: ${workflowStatusNames[durum]}` : durum === "devam" ? "Devam + bekleyen" : "Aktif işler");
  if (p.termin) k.push({ geciken: "Geciken", "bu-hafta": "Bu hafta teslim", yaklasan: "7 gün içinde", "7-gun": "Önümüzdeki 7 gün" }[p.termin] ?? "Termin süzgeci");
  if (p.onay === "bekleyen") k.push("Onay bekleyen");
  if (p.mesaj === "yeni") k.push("Yeni müşteri mesajı");
  if (p.kaynak === "devir") k.push("Operasyona devredilen");
  if (p.sorumlu) k.push(`Sorumlu: ${p.sorumlu === "atanmamis" ? "Atanmamış" : sorumluAdi ?? "seçili kişi"}`);
  if (p.arama) k.push(`Arama: "${p.arama}"`);
  return k;
}

/** İstemciden gelen girdiyi daraltır: tanınmayan alan düşer, uzunluklar kesilir. */
export function girdiyiTemizle(ham: unknown): RaporGirdisi {
  const g = (ham ?? {}) as Record<string, unknown>;
  const s = (g.suzgec ?? {}) as Record<string, unknown>;
  const suzgec = listeParametreleri(Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === "string")) as Record<string, string>);
  /* Sıralama rapora girmez (rapor kendi sırasını kullanır). */
  delete suzgec.sira; delete suzgec.sirala; delete suzgec.yon;
  const d = (g.donem ?? {}) as Record<string, unknown>;
  const secim = DONEMLER.includes(d.secim as DonemSecimi) ? (d.secim as DonemSecimi) : "bu-ay";
  const isler = Array.isArray(g.isler) ? [...new Set(g.isler.filter((x): x is string => typeof x === "string" && kimlikMi(x)))].slice(0, EN_COK_IS) : null;
  return {
    suzgec,
    donem: { secim, bas: typeof d.bas === "string" ? d.bas : undefined, son: typeof d.son === "string" ? d.son : undefined },
    isler,
    not: typeof g.not === "string" ? g.not.slice(0, NOT_SINIRI) : "",
    olusturma: typeof g.olusturma === "string" ? g.olusturma : undefined,
  };
}

async function kapsamOku(girdi: RaporGirdisi) {
  const b = await isListesiBaglami(girdi.suzgec);
  const bugun = todayIstanbul();
  const aralik = donemAraligi(girdi.donem.secim, bugun, { bas: girdi.donem.bas, son: girdi.donem.son });
  if ("hata" in aralik) throw new RaporHatasi(aralik.hata);
  const { data, error } = await b.adresSatirlari(girdi.suzgec, "id,title,customer_name,status,due_date,created_at,delivered_at,updated_at,assigned_employee_id")
    .order("due_date", { ascending: true, nullsFirst: false }).order("id", { ascending: true }).limit(2000);
  if (error) throw new Error("İşler okunamadı: " + error.message);
  const tum = ((data ?? []) as unknown as (HamIs & { assigned_employee_id: string | null })[]).filter((w) => donemdeMi(w, aralik.bas, aralik.son));
  if (tum.length > EN_COK_IS) throw new RaporHatasi(`Kapsamda ${tum.length} iş var; rapor en çok ${EN_COK_IS} işle hazırlanır. Dönemi ya da liste süzgecini daraltın.`);
  const onaylar = new Set(b.onayIdleri);
  const olcut = olcutGunu(aralik.son, bugun);
  const sorumluAdi = (id: string | null) => (id ? formatPersonName(b.employeeMap.get(id) ?? "") || "—" : "Atanmamış");
  return { b, aralik, bugun, tum, onaylar, olcut, sorumluAdi };
}

/** Çekmecenin kontrol listesi: kapsamdaki işler (süzgeç + dönem), hepsi seçili başlar. */
export async function raporKapsami(girdi: RaporGirdisi): Promise<{ donem: { bas: string; son: string; yazi: string }; kapsam: string[]; adaylar: RaporAdayi[] }> {
  const { aralik, tum, onaylar, olcut, sorumluAdi } = await kapsamOku(girdi);
  const adaylar = isleriSirala(tum.map((w) => {
    const grup = durumGrubu(w, onaylar.has(w.id), olcut);
    return { id: w.id, is: w.title, musteri: w.customer_name || "—", sorumlu: sorumluAdi(w.assigned_employee_id), grup, durum: grupAdi(grup), teslim: w.due_date };
  }));
  return { donem: { ...aralik, yazi: donemYazisi(aralik.bas, aralik.son) }, kapsam: kapsamYazisi(girdi.suzgec, girdi.suzgec.sorumlu ? sorumluAdi(girdi.suzgec.sorumlu) : null), adaylar };
}

/** Oluşturma anı: önizlemeninki (son 24 saat, gelecekte değil) ya da şimdi. */
function olusturmaAni(gelen: string | undefined): string {
  const su = simdi();
  if (gelen && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(gelen)) {
    const t = Date.parse(gelen);
    if (!Number.isNaN(t) && t <= su + 60_000 && su - t <= 86_400_000) return new Date(t).toISOString();
  }
  return new Date(su).toISOString();
}

type SozlesmeTutari = { id: string; amount: number | null; currency: string | null };

/** İşin bağlı sözleşmesinin tutarı (kuruş). İki düz okuma: iş → contract_id, sözleşme → tutar; ikisi de RLS altında. */
async function sozlesmeTutarlari(supabase: Awaited<ReturnType<typeof isListesiBaglami>>["context"]["supabase"], idler: string[]): Promise<{ data: SozlesmeTutari[]; error: { message: string } | null }> {
  const { data: isler, error } = await supabase.from("operation_workflows").select("id,contract_id").in("id", idler);
  if (error) return { data: [], error };
  const baglar = ((isler ?? []) as { id: string; contract_id: string | null }[]).filter((w) => w.contract_id);
  if (!baglar.length) return { data: [], error: null };
  const { data: sozlesmeler, error: sHata } = await supabase.from("crm_contracts").select("id,amount,currency").in("id", [...new Set(baglar.map((w) => w.contract_id!))]);
  if (sHata) return { data: [], error: sHata };
  const harita = new Map(((sozlesmeler ?? []) as SozlesmeTutari[]).map((c) => [c.id, c]));
  return { data: baglar.flatMap((w) => { const c = harita.get(w.contract_id!); return c ? [{ id: w.id, amount: c.amount, currency: c.currency }] : []; }), error: null };
}

export async function raporModeliKur(girdi: RaporGirdisi): Promise<{ model: RaporModeli; logo: string | null; hazirlayanEposta: string | null }> {
  const { b, aralik, tum, onaylar, olcut, sorumluAdi } = await kapsamOku(girdi);
  const { supabase, membership, userId, izin } = b.context;
  const kume = new Map(tum.map((w) => [w.id, w]));
  const secilen = girdi.isler ?? tum.map((w) => w.id);
  if (!secilen.length) throw new RaporHatasi("Rapora girecek en az bir iş seçin.");
  const disarida = secilen.filter((id) => !kume.has(id));
  if (disarida.length) throw new RaporHatasi("Seçilen işlerden bazıları bu kapsamda değil ya da artık görünmüyor. Kapsamı yenileyip yeniden deneyin.");
  const isler = secilen.map((id) => kume.get(id)!);
  const idler = isler.map((w) => w.id);

  const tutarGoster = izin("finance.gor");
  const [{ data: org, error: orgHatasi }, { data: ben, error: benHatasi }, adimSonucu, sozlesmeSonucu] = await Promise.all([
    supabase.from("organizations").select("name,legal_name,logo_url").eq("id", membership.organization_id).maybeSingle(),
    supabase.from("hr_employees").select("full_name,email").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle(),
    supabase.rpc("operasyon_is_asamalari", { p_isler: idler }).then((r) =>
      r.error && (r.error.code === "PGRST202" || r.error.code === "42883")
        ? supabase.from("operation_steps").select("workflow_id,title,phase_title,sort_order,is_completed").in("workflow_id", idler)
        : r),
    /* Tutar yalnızca finans yetkisiyle OKUNUR; yetkisizde sorgu hiç gitmez. */
    tutarGoster ? sozlesmeTutarlari(supabase, idler) : Promise.resolve({ data: [] as SozlesmeTutari[], error: null }),
  ]);
  if (orgHatasi) throw new Error("Kurum bilgisi okunamadı: " + orgHatasi.message);
  if (benHatasi) throw new Error("Personel kaydı okunamadı: " + benHatasi.message);
  if (adimSonucu.error) throw new Error("İş aşamaları okunamadı: " + adimSonucu.error.message);
  if (sozlesmeSonucu.error) throw new Error("Sözleşme tutarları okunamadı: " + sozlesmeSonucu.error.message);

  const adimlar = new Map<string, AsamaAdimi[]>();
  for (const a of (adimSonucu.data ?? []) as (AsamaAdimi & { workflow_id: string })[]) adimlar.set(a.workflow_id, [...(adimlar.get(a.workflow_id) ?? []), a]);
  const tutarlar = new Map<string, { amount: number | null; currency: string | null }>();
  for (const s of sozlesmeSonucu.data ?? []) tutarlar.set(s.id, s);

  const raporIsleri: RaporIsi[] = isleriSirala(isler.map((w) => {
    const grup = durumGrubu(w, onaylar.has(w.id), olcut);
    const asama = w.status === "completed" ? "Tamamlandı" : isAsamalari(adimlar.get(w.id) ?? []).guncel ?? "—";
    const durum = grup === "devam" && w.status === "blocked" ? `${grupAdi(grup)} · Beklemede` : grupAdi(grup);
    const satir: RaporIsi = { id: w.id, musteri: w.customer_name || "—", is: w.title, sorumlu: sorumluAdi(w.assigned_employee_id), asama, grup, durum, teslim: w.due_date };
    if (tutarGoster) {
      const t = tutarlar.get(w.id);
      satir.tutar = t?.amount === null || t?.amount === undefined ? null : Number(t.amount);
      satir.paraBirimi = t?.currency || "TRY";
    }
    return satir;
  }));

  const o = (org ?? {}) as { name?: string | null; legal_name?: string | null; logo_url?: string | null };
  const p = (ben ?? null) as { full_name?: string | null; email?: string | null } | null;
  let hazirlayan = formatPersonName(p?.full_name ?? "");
  let hazirlayanEposta = p?.email ?? null;
  if (!hazirlayan || !hazirlayanEposta) {
    const { data: kim } = await supabase.auth.getUser();
    hazirlayanEposta ??= kim?.user?.email ?? null;
    if (!hazirlayan) {
      const { data: profil } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
      hazirlayan = formatPersonName((profil as { full_name?: string | null } | null)?.full_name ?? "") || hazirlayanEposta || "Personel";
    }
  }
  const olusturma = olusturmaAni(girdi.olusturma);
  const model: RaporModeli = {
    kurum: { ad: o.name ?? "Kurum", unvan: o.legal_name ?? null },
    donem: { ...aralik, yazi: donemYazisi(aralik.bas, aralik.son) },
    hazirlayan,
    olusturma,
    olusturmaYazisi: istanbulDateTime(olusturma, { dateStyle: "long", timeStyle: "short" }),
    kapsam: kapsamYazisi(girdi.suzgec, girdi.suzgec.sorumlu ? sorumluAdi(girdi.suzgec.sorumlu) : null),
    ozet: ozetHesapla(raporIsleri),
    isler: raporIsleri,
    not: (girdi.not ?? "").trim().slice(0, NOT_SINIRI),
    tutarGoster,
    toplamTutar: tutarGoster ? toplamTutarlar(raporIsleri) : [],
  };
  return { model, logo: o.logo_url ?? null, hazirlayanEposta };
}

async function logoOku(adres: string | null): Promise<PdfGorseli | null> {
  if (!adres) return null;
  const gomulu = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(adres);
  if (gomulu) return pdfGorseli(Buffer.from(gomulu[2], "base64"));
  const inen = await kurumLogosuIndir(adres).catch(() => null);
  return inen ? pdfGorseli(inen.veri) : null;
}

/** Modelden PDF (antet: logo ya da monogram + kurum adı; altta dönem · hazırlayan · oluşturma ve Sayfa X / Y). */
export async function raporPdf(model: RaporModeli, logoAdresi: string | null): Promise<{ veri: Buffer; ad: string; sha256: string }> {
  const logo = await logoOku(logoAdresi);
  const unvan = model.kurum.unvan || model.kurum.ad;
  const veri = pdfUret(raporAkisi(model), { sayfa: "A4", ust: 3.2, alt: 2.2, sol: 1.8, sag: 1.8, sayfaNumarasi: false, baslikNumarasi: false }, await pdfYaziTipleri(),
    { baslik: `İş Raporu · ${model.donem.yazi} · ${model.hazirlayan}`, yazar: unvan, uretici: "ArvoOS İş Raporu" },
    { logo, harf: model.kurum.ad.slice(0, 1), unvan, altUnvan: model.kurum.unvan && model.kurum.unvan !== model.kurum.ad ? model.kurum.ad : undefined, altSol: `İş raporu · ${model.donem.yazi} · ${model.hazirlayan} · ${model.olusturmaYazisi}` });
  return { veri, ad: raporDosyaAdi(model), sha256: createHash("sha256").update(veri).digest("hex") };
}

export type RaporAlicisi = { id: string; ad: string; unvan: string | null; varsayilan: boolean };

/*
  ALICI YÖNETİCİLER: kurumun etkin personelinden "Ekip yükü"nü
  (operations.ekip.gor) görebilenler, e-postası olanlar, kişinin
  kendisi hariç. Karar rol listesiyle değil yetenekle (AGENTS.md):
  kurum bir şefe ekip yükünü açtıysa rapor ona da gönderilebilir.
  Varsayılan: kişinin personel kaydındaki yöneticisi (listede varsa).
  E-posta adresi istemciye GİTMEZ; gönderimde sunucu kimlikten çözer.
*/
async function aliciKumesi(): Promise<{ alicilar: (RaporAlicisi & { eposta: string })[] }> {
  const b = await isListesiBaglami({});
  const { supabase, membership, userId } = b.context;
  const { data, error } = await supabase.from("hr_employees").select("id,user_id,full_name,job_title,email,manager_employee_id")
    .eq("organization_id", membership.organization_id).eq("employment_status", "active").not("user_id", "is", null);
  if (error) throw new Error("Personel listesi okunamadı: " + error.message);
  const satirlar = (data ?? []) as { id: string; user_id: string; full_name: string; job_title: string | null; email: string | null; manager_employee_id: string | null }[];
  /* Yetenek çözümü rol + kişi istisnalarını okur; o tablolar personele kapalı olduğu için yönetici istemcisi.
     Sorgu oturumun KENDİ kurumuyla sınırlı, kimlik istemciden gelmiyor. */
  const admin = createAdminClient();
  if (!admin) throw new RaporHatasi("Alıcı listesi şu an kurulamıyor (sunucu yapılandırması eksik).");
  const yoneticiler = await yetkisiOlanlar(admin, membership.organization_id, "operations.ekip.gor", satirlar.map((s) => s.user_id));
  const benim = satirlar.find((s) => s.user_id === userId)?.manager_employee_id ?? null;
  const alicilar = satirlar
    .filter((s) => s.user_id !== userId && yoneticiler.has(s.user_id) && s.email && /.+@.+\..+/.test(s.email))
    .map((s) => ({ id: s.id, ad: formatPersonName(s.full_name), unvan: s.job_title, eposta: s.email!.trim(), varsayilan: s.id === benim }))
    .sort((a, c) => Number(c.varsayilan) - Number(a.varsayilan) || a.ad.localeCompare(c.ad, "tr"));
  return { alicilar };
}

export async function raporAlicilari(): Promise<RaporAlicisi[]> {
  /* E-posta adresi istemciye gitmez. */
  return (await aliciKumesi()).alicilar.map((a) => ({ id: a.id, ad: a.ad, unvan: a.unvan, varsayilan: a.varsayilan }));
}

export async function raporAlicisiCoz(id: string): Promise<RaporAlicisi & { eposta: string }> {
  const a = (await aliciKumesi()).alicilar.find((x) => x.id === id);
  if (!a) throw new RaporHatasi("Seçilen alıcı bu kurumda rapor gönderilebilecek bir yönetici değil.");
  return a;
}
