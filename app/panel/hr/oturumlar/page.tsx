import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { istanbulDateTime, istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import {
  ACIK_ESIGI_MS, ARALIKLAR, KAPANIS_ADI, PERSONEL_DURUM_ADI, SINYAL_ARALIGI_MS, aralikCoz, personelOzeti, sureYazisi,
  type Kapanis, type OturumSatiri, type PersonelDurumu,
} from "@/lib/personel-oturumlari";
import { formatPersonName } from "@/lib/format-name";
import { roleNames } from "../role-names";
import { SekmeBaglantilari } from "../../components/ui";
import { HrIcon } from "../hr-icons";
import { OturumAraligi } from "./oturum-araligi";
import { OturumTablosu, type KisiSatiri, type OturumSatiriGorunumu } from "./oturum-tablosu";
import "../hr.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../finance/fn/finans.css";
import "./oturumlar.css";

export const metadata: Metadata = { title: "Personel Oturumları" };

/*
  PERSONEL OTURUMLARI (16.12.2026).

  Kim panelde, kim çıktı, kim bugün hiç girmedi; seçili dönemde ne kadar
  süre oturum açık kaldı. Hesap saf modülde (lib/personel-oturumlari.ts):
  kapanış türü (Çıkış yap / çalışma alanı / bağlantı kesildi) ve aynı
  kişinin örtüşen oturumlarını bir kez sayan "Açık oturum süresi".

  YETKİ ÜÇ YERDE: menüde (os-bolumler → oturumlariGorur), burada
  (izin + notFound) ve RLS'te (session_logs_select_own_or_manager:
  owner/admin/manager). Yetenek varsayılanı yalnız Kurum Sahibi, yalnız
  Yönetici rollerine açılabilir (lib/yetkiler.ts → rlsRolleri). Kurum
  kapsamı sorgularda AÇIKÇA (organization_id) — RLS'e ek olarak; birden
  fazla kurumu olan kişi yalnız bu çalışma alanının kayıtlarını görür.

  Saatler SUNUCUDA Türkiye saatiyle yazılır ve istemciye hazır metin
  olarak gider: tarayıcının saat dilimi ne olursa olsun aynı saat.

  Ham satırlar sayfa sayfa (1000) okunur: süre bir TOPLAM, PostgREST'in
  satır tavanına çarpan tek sorgu onu sessizce eksik gösterirdi
  (AGENTS.md → Rakam denetimi).
*/

type Arama = { aralik?: string; bas?: string; bit?: string };
type Uye = { user_id: string; role: string };
type Calisan = { user_id: string | null; full_name: string; job_title: string | null; employment_status: string };

const SAYFA = 1000;
const saatYaz = (d: Date | null) => istanbulDateTime(d, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const tarihSaatYaz = (d: Date | null, bugunAnahtari: string) => {
  if (!d) return "—";
  return todayInIstanbul(d) === bugunAnahtari ? `Bugün ${saatYaz(d)}` : istanbulDateTime(d, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
};

// Saate bağlı değer bileşen gövdesinde okunmaz (react-hooks/purity).
function simdiOku() {
  return new Date();
}

async function oturumlariOku(supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"], org: string, alt: Date, ust: Date) {
  const satirlar: OturumSatiri[] = [];
  for (let bas = 0; ; bas += SAYFA) {
    /*
      Aralığa DOKUNAN her oturum: girişi aralığın sonundan önce, ve son
      sinyali ya da çıkışı aralığın başından sonra. Dünden açık kalan
      oturum da bugüne girer.
    */
    const { data, error } = await supabase
      .from("user_session_logs")
      .select("id,user_id,login_at,last_seen_at,logout_at,logout_reason,user_agent")
      .eq("organization_id", org)
      .lt("login_at", ust.toISOString())
      .or(`last_seen_at.gte.${alt.toISOString()},logout_at.gte.${alt.toISOString()}`)
      .order("login_at", { ascending: false })
      .order("id")
      .range(bas, bas + SAYFA - 1);
    if (error) throw new Error("Oturum kayıtları okunamadı: " + error.message);
    satirlar.push(...((data ?? []) as OturumSatiri[]));
    if (!data || data.length < SAYFA) return satirlar;
  }
}

function kapanisGorunumu(k: Kapanis, bugun: string): OturumSatiriGorunumu["kapanis"] {
  if (k.tur === "acik") return { tur: k.tur, ad: KAPANIS_ADI.acik, saat: null, sonGorulme: null, tahmini: null };
  if (k.tur === "kesildi") return { tur: k.tur, ad: KAPANIS_ADI.kesildi, saat: null, sonGorulme: tarihSaatYaz(k.sonGorulme, bugun), tahmini: tarihSaatYaz(k.tahminiKapanis, bugun) };
  return { tur: k.tur, ad: KAPANIS_ADI[k.tur], saat: tarihSaatYaz(k.zaman, bugun), sonGorulme: null, tahmini: null };
}

const DURUM_TONU: Record<PersonelDurumu, string> = { acik: "success", kapali: "neutral", girmedi: "warning" };

export default async function PersonelOturumlariSayfasi({ searchParams }: { searchParams: Promise<Arama> }) {
  const q = await searchParams;
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  if (!izin("hr.oturum.gor")) notFound();
  const org = membership.organization_id;

  const simdi = simdiOku();
  const bugun = todayInIstanbul(simdi);
  const bugunBas = istanbulMidnight(bugun);
  const aralik = aralikCoz(q, bugun);
  /*
    Okuma aralığın başından ŞİMDİYE kadar: durum, son giriş, son etkinlik
    ve çıkış bugünün gerçeği; süre ise personelOzeti'nde seçili aralıkla
    kırpılır. Eskiden üst sınır aralığın sonuydu: geçmiş bir gün seçilince
    bugünün oturumları hiç okunmuyor, panelde olan herkes "Bugün giriş
    yapmadı" görünüyordu (16.12.2026 kabulünde ölçüldü).
  */
  const okumaAlt = aralik.alt < bugunBas ? aralik.alt : bugunBas;

  const [{ data: uyeVeri, error: uyeHata }, { data: calisanVeri, error: calisanHata }, oturumlar] = await Promise.all([
    supabase.from("organization_memberships").select("user_id,role").eq("organization_id", org).eq("is_active", true),
    supabase.from("hr_employees").select("user_id,full_name,job_title,employment_status").eq("organization_id", org).not("user_id", "is", null),
    oturumlariOku(supabase, org, okumaAlt, simdi),
  ]);
  if (uyeHata) throw new Error("Panel üyelikleri okunamadı: " + uyeHata.message);
  if (calisanHata) throw new Error("Personel kayıtları okunamadı: " + calisanHata.message);
  const calisanlar = (calisanVeri ?? []) as Calisan[];
  const calisan = new Map(calisanlar.map((c) => [c.user_id!, c]));
  /*
    EKİP LİSTESİ ÜÇ KAYNAKTAN. Üyelik tablosunun RLS'i Kurum Sahibi ve
    Yönetici (admin) dışındakilere yalnızca KENDİ satırını okutuyor: bu
    yetki verilen Yönetici (manager) eskiden ekranda yalnız kendini
    görüyordu (16.12.2026 kabulü). Liste: okunabilen aktif üyelikler +
    panel hesabı olan çalışan personel (aktif/izinli) + dönemde oturumu
    olan herkes. Rol, üyelik okunabiliyorsa oradan.
  */
  const rolu = new Map(((uyeVeri ?? []) as Uye[]).map((u) => [u.user_id, u.role]));
  const kimlikler = new Set<string>([
    ...rolu.keys(),
    ...calisanlar.filter((c) => c.employment_status === "active" || c.employment_status === "on_leave").map((c) => c.user_id!),
    ...oturumlar.map((o) => o.user_id),
  ]);
  const uyeler = [...kimlikler].map((user_id) => ({ user_id, role: rolu.get(user_id) ?? "" }));
  /* Personel kaydı olmayan üye (ör. sonradan davet edilmiş Yönetici) için ad profilden. */
  const adsiz = uyeler.filter((u) => !calisan.has(u.user_id)).map((u) => u.user_id);
  const { data: profilVeri, error: profilHata } = adsiz.length
    ? await supabase.from("profiles").select("id,full_name").in("id", adsiz)
    : { data: [] as { id: string; full_name: string | null }[], error: null };
  // hata-tamam: profil adı yalnızca görüntü; okunamazsa satır "Adı personel kaydında yok" yazar, sayılar etkilenmez.
  if (profilHata) console.error("[oturumlar] profil adları okunamadı", profilHata.message);
  const profilAdi = new Map(((profilVeri ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));

  const kisininki = new Map<string, OturumSatiri[]>();
  for (const s of oturumlar) kisininki.set(s.user_id, [...(kisininki.get(s.user_id) ?? []), s]);

  const kisiler: KisiSatiri[] = uyeler.map((u) => {
    const c = calisan.get(u.user_id);
    // Ad ne personel kaydında ne profilde: Yetkilendirme ekranıyla aynı cümle, altında rolü (aynı adsız iki kişi ayırt edilsin).
    const ad = formatPersonName(c?.full_name ?? profilAdi.get(u.user_id) ?? "") || "Adı personel kaydında yok";
    const o = personelOzeti(kisininki.get(u.user_id) ?? [], aralik, bugunBas, simdi);
    const son = o.sonKapanis;
    return {
      id: u.user_id,
      ad,
      unvan: c?.job_title ?? roleNames[u.role] ?? null,
      durum: o.durum,
      durumAdi: PERSONEL_DURUM_ADI[o.durum],
      durumTonu: DURUM_TONU[o.durum],
      sonGiris: tarihSaatYaz(o.sonGiris, bugun),
      sonEtkinlik: tarihSaatYaz(o.sonEtkinlik, bugun),
      cikis: son ? kapanisGorunumu(son, bugun) : null,
      sureMs: o.acikOturumSuresiMs,
      sure: sureYazisi(o.acikOturumSuresiMs),
      hamSure: sureYazisi(o.hamToplamMs),
      ortusmeVar: o.hamToplamMs > o.acikOturumSuresiMs,
      oturumlar: o.oturumlar.map((x) => ({ id: x.id, giris: tarihSaatYaz(x.giris, bugun), kapanis: kapanisGorunumu(x.kapanis, bugun), sure: sureYazisi(x.sureMs), cihaz: x.cihaz })),
    };
  });
  const sira: Record<PersonelDurumu, number> = { acik: 0, kapali: 1, girmedi: 2 };
  kisiler.sort((a, b) => sira[a.durum] - sira[b.durum] || b.sureMs - a.sureMs || a.ad.localeCompare(b.ad, "tr"));

  const say = (d: PersonelDurumu) => kisiler.filter((k) => k.durum === d).length;
  const toplamMs = kisiler.reduce((t, k) => t + k.sureMs, 0);
  const adres = (kod: string) => (kod === "bugun" ? "/panel/hr/oturumlar" : kod === "ozel" ? `/panel/hr/oturumlar?aralik=ozel&bas=${aralik.kod === "ozel" ? aralik.bas : aralikCoz({ aralik: "7" }, bugun).bas}&bit=${aralik.kod === "ozel" ? aralik.bit : bugun}` : `/panel/hr/oturumlar?aralik=${kod}`);

  return (
    <main className="talep cari ekip talepler oturumlar-sayfa ik-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <h1>Personel Oturumları</h1>
          <p className="ek-alt">{aralik.ad} · Saatler Türkiye saatiyle</p>
        </div>
      </header>

      <section className="fn-ozet" aria-label="Bugünkü durum ve dönem toplamı">
        <OzetKarti simge="signal" ad="Oturum açık" deger={say("acik")} alt="Şu an panelde" ton="basari" />
        <OzetKarti simge="login" ad="Oturum kapalı" deger={say("kapali")} alt="Bugün girdi, şu an değil" />
        <OzetKarti simge="ban" ad="Bugün giriş yapmadı" deger={say("girmedi")} alt={`${kisiler.length} kişilik ekip`} />
        <OzetKarti simge="timer" ad="Açık oturum süresi" deger={sureYazisi(toplamMs)} alt={`${aralik.ad} · ekip toplamı`} ton="bilgi" />
      </section>

      <section className="panel-card talep-bilgi" aria-label={`${aralik.ad} oturumları`}>
        <div className="oturum-arac">
          <SekmeBaglantilari etiket="Tarih aralığı" kaydirmasiz sekmeler={ARALIKLAR.filter((a) => a.kod !== "ozel").map((a) => ({ kimlik: a.kod, etiket: a.ad, href: adres(a.kod), secili: aralik.kod === a.kod }))} />
          <OturumAraligi secili={aralik.kod === "ozel"} bas={aralik.kod === "ozel" ? aralik.bas : aralikCoz({ aralik: "7" }, bugun).bas} bit={aralik.kod === "ozel" ? aralik.bit : bugun} enGec={bugun} />
        </div>
        <OturumTablosu kisiler={kisiler} aralikAdi={aralik.ad} />
        <p className="oturum-olcut">
          <b>Açık oturum süresi</b>: girişten çıkışa kadar geçen süre; aynı kişinin aynı anda açık iki cihaz ya da tarayıcısı bir kez sayılır.
          Oturum, son {Math.round(ACIK_ESIGI_MS / 60_000)} dakikada panelden sinyal geldiyse açık sayılır (panel dakikada bir sinyal gönderir).
          Tarayıcı kapanır ya da bağlantı kesilirse kesin çıkış saati yoktur: süre <b>son görülme</b>ye kadar sayılır, <b>tahmini kapanış</b> son sinyalden {Math.round(SINYAL_ARALIGI_MS / 1000)} saniye sonrasıdır.
        </p>
      </section>
    </main>
  );
}

function OzetKarti({ ad, deger, alt, simge, ton }: { ad: string; deger: string | number; alt: string; simge: string; ton?: "basari" | "bilgi" }) {
  return (
    <div className="fn-sayi" data-ton={ton}>
      <span className="fn-sayi-simge"><HrIcon name={simge} size={18} /></span>
      <span className="fn-sayi-metin"><span>{ad}</span><strong>{deger}</strong><small>{alt}</small></span>
    </div>
  );
}
