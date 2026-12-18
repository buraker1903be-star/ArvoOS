"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { kimlikMi } from "@/lib/kimlik";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { docentlikBaglami, kriterBelgeleri, kriterUzmanlari, KRITER_SUTUNLARI, type KriterSetiSatiri } from "@/lib/docentlik/erisim";
import { kurallariDenetle, type KriterKurallari, type Kaynak } from "@/lib/docentlik/puan";
import { alintilariTamamla, genelKapsamiDenetle, kaynaklariDenetle, kurallarinKaynaklari, sayfalariDuzelt } from "@/lib/docentlik/kaynak-denetimi";
import { belirsizleriIncelemeyeAl } from "@/lib/docentlik/sayfa-kapsami";
import { bekleyenleriHesapla } from "@/lib/docentlik/yeniden-hesap";
import { arvoaiDurumu, kriterTaslagiCikar, type ArvoaiBelgesi } from "@/lib/docentlik/arvoai";
import { belgeKimligi, UAK_PDF_SINIRI } from "@/lib/docentlik/uak-belge";
import { donemAdi, donemSecenekleri } from "@/lib/docentlik/beyan";
import { pdfSayfaMetinleri } from "@/lib/pdf/sayfa-metni";

/*
  KRİTER SETİ · PDF YÜKLE → TASLAĞI İNCELE → UZMAN ONAYINA GÖNDER
  (15.12.2026, 20261215090859).

  Eskiden PDF'ten taslağı yalnızca yönetici çıkarıyordu ve formda temel
  alanı, "PDF'in dönemini" ve set adını elle seçiyordu; Eğitim Bilimleri
  PDF'i Sağlık seti olarak yüklenebiliyor, belgede yazmayan bir dönem
  "PDF'in dönemi" diye kaydediliyordu. Artık personel yalnızca PDF'leri
  (ve ÜAK adreslerini) verir; tablo, alan ve dönem PDF'in kendi metninden
  okunur (lib/docentlik/uak-belge.ts). Dönem yazmıyorsa TAHMİN EDİLMEZ:
  taslak "Dönem doğrulanmalı" açılır, personel ÜAK duyurusundan doğrular.

  Yetki: yükleme, dönem ve gönderim crm.docentlik.kullan (veritabanında
  owner/admin/manager/member); kural düzeltme atanmış kriter onay uzmanı
  ya da crm.docentlik.kriter; JSON düzenleme yalnızca crm.docentlik.kriter
  (teknik menü, actions.ts → kriterTaslagiKaydet).
*/

const metin = (fd: FormData, ad: string, sinir = 300) => String(fd.get(ad) ?? "").trim().slice(0, sinir);

const PDF_TOPLAM_SINIR = UAK_PDF_SINIRI.toplam; // sunucu işlemi gövdesi 6 MB (next.config.ts)
const PDF_ADET_SINIRI = UAK_PDF_SINIRI.adet;

type YuklemeSonucu = { ad: string; id?: string; yeni?: boolean; donemDogrulanacak?: boolean; tamam?: number; sorunlu?: number; hata?: string };

async function tekPdf(supabase: Awaited<ReturnType<typeof docentlikBaglami>>["supabase"], kurum: string, dosya: File, url: string): Promise<YuklemeSonucu> {
  const ad = dosya.name.slice(0, 200);
  if (!/^https:\/\/\S+\.\S+/.test(url)) return { ad, hata: "belgenin ÜAK'taki https adresini yazın (kurallar bu adrese bağlanır)." };
  const veri = new Uint8Array(await dosya.arrayBuffer());
  if (new TextDecoder("latin1").decode(veri.subarray(0, 1024)).indexOf("%PDF-") < 0) return { ad, hata: "bir PDF değil." };
  let sayfalar: string[];
  try {
    ({ sayfalar } = pdfSayfaMetinleri(veri));
  } catch (e) {
    return { ad, hata: e instanceof Error ? e.message : String(e) };
  }
  const kimlik = belgeKimligi(sayfalar);
  if (!kimlik.tabloNo || !kimlik.temelAlan) {
    return { ad, hata: "PDF'in başlığında \"TABLO n. … TEMEL ALANI\" okunamadı; hangi temel alanın tablosu olduğu belirsiz, taslak açılmadı." };
  }
  const belge: ArvoaiBelgesi = { url, ad, sha256: createHash("sha256").update(veri).digest("hex"), sayfalar };
  const { error: belgeHatasi } = await supabase.rpc("docentlik_kriter_belgesi_kaydet", {
    p_organization: kurum, p_url: belge.url, p_ad: belge.ad, p_sha256: belge.sha256, p_sayfalar: belge.sayfalar,
  });
  if (belgeHatasi) return { ad, hata: `kaydedilemedi: ${belgeHatasi.message}` };

  /*
    Aynı PDF zaten bir sette mi: ArvoAI'yı boşuna çağırmamak için önce
    bakılır (veritabanı işlevi de aynı kuralla var olanı döndürür).
  */
  const { data: varolan, error: varHatasi } = await supabase.from("docentlik_kriter_setleri").select("id")
    .eq("organization_id", kurum).eq("kaynak_sha256", belge.sha256).neq("durum", "geri_cekildi").limit(1).maybeSingle();
  if (varHatasi) return { ad, hata: `okunamadı: ${varHatasi.message}` };
  if (varolan) return { ad, id: (varolan as { id: string }).id, yeni: false };

  const cikti = await kriterTaslagiCikar({ temelAlan: kimlik.temelAlan, belgeler: [belge] });
  const { kurallar, hatalar } = kurallariDenetle(cikti.kurallar);
  if (!kurallar) return { ad, hata: "ArvoAI'nın taslağı eksik ya da hatalı; kaydedilmedi: " + hatalar.slice(0, 4).join(" ") };
  // Okunamayan / belirsiz hükümler (sayfa raporu) uzman incelemesine: desteklenmeyen kural olarak (15.12.2026).
  const belirsizSayisi = belirsizleriIncelemeyeAl(kurallar, cikti.sayfalar);
  const duzeltilen = sayfalariDuzelt(kurallar, [belge]);
  // Sayfa düzeltmesinden SONRA: alıntı doğru sayfada aranır.
  const tamamlanan = alintilariTamamla(kurallar, [belge]);
  const kapsamDisi = genelKapsamiDenetle(kurallar);
  const denetim = kaynaklariDenetle(kurallar, [belge]);

  // Dönem yalnızca PDF metninden; ArvoAI'nın önerisi farklıysa yalnızca not.
  const donemPdf = kimlik.donem;
  const donem = donemPdf ?? donemSecenekleri(todayInIstanbul(), 1)[0];
  const notlar: string[] = [];
  if (cikti.kimlik?.temel_alan && cikti.kimlik.temel_alan !== kimlik.temelAlan) notlar.push(`ArvoAI temel alanı "${cikti.kimlik.temel_alan}" okudu; PDF başlığı "${kimlik.temelAlan}" diyor (başlık esas alındı).`);
  if (cikti.kimlik?.tablo_no && cikti.kimlik.tablo_no !== kimlik.tabloNo) notlar.push(`ArvoAI tablo ${cikti.kimlik.tablo_no} okudu; PDF başlığı tablo ${kimlik.tabloNo}.`);
  if (cikti.kimlik?.donem && cikti.kimlik.donem !== donemPdf) notlar.push(`ArvoAI ${donemAdi(cikti.kimlik.donem)} dönemini önerdi ama PDF metninde böyle bir dönem ifadesi bulunamadı; dönem personelce doğrulanacak.`);
  if (kapsamDisi.length) notlar.push(`${kapsamDisi.length} genel kuralın kaynağı tek bir maddeye ait; "İnceleme gerekli" işaretlendi.`);
  if (tamamlanan) notlar.push(`${tamamlanan} kuralın alıntısı PDF'in sonraki satırlarıyla tamamlandı; sayıları alıntıda (kuralda işaretli).`);
  if (duzeltilen) notlar.push(`${duzeltilen} kuralın alıntısı başka sayfada bulundu; sayfası düzeltildi (kuralda işaretli).`);
  if (belirsizSayisi) notlar.push(`${belirsizSayisi} hüküm okunamadı ya da anlamı belirsiz; uzman incelemesine alındı.`);

  const taslak: KriterKurallari = {
    ...kurallar,
    belge: {
      ad: kimlik.baslik ?? ad, tablo_url: url, hazirlanan_donem: donem,
      not: `ArvoAI ile PDF'ten çıkarıldı (tablo ${kimlik.tabloNo}). ${donemPdf ? `Dönem PDF s. ${kimlik.donemKanitlari[0].sayfa}: "${kimlik.donemKanitlari[0].metin}".` : "PDF'te dönem yazmıyor; personel ÜAK duyurusundan doğrulamalı."}${notlar.length ? " " + notlar.join(" ") : ""}`,
    },
    cikarim: {
      saglayici: cikti.saglayici, model: cikti.model, tarih: new Date().toISOString(),
      pdfler: [{ url, ad, sha256: belge.sha256, sayfa_sayisi: sayfalar.length }], tamam: denetim.tamam, sorunlu: denetim.sorunlu,
      sayfalar: cikti.sayfalar,
    },
  };
  const { data, error } = await supabase.rpc("docentlik_kriter_pdf_taslagi", {
    p_organization: kurum, p_temel_alan: kimlik.temelAlan, p_tablo_no: kimlik.tabloNo, p_donem: donem,
    p_donem_durumu: donemPdf ? "pdf" : "dogrulanacak",
    p_donem_kaniti: donemPdf ? { kaynak: "pdf", sayfa: kimlik.donemKanitlari[0].sayfa, metin: kimlik.donemKanitlari[0].metin } : null,
    p_ad: `${kimlik.temelAlan} · ÜAK Tablo ${kimlik.tabloNo}`, p_kurallar: taslak, p_sha256: belge.sha256,
  });
  if (error) return { ad, hata: error.message };
  const satir = (Array.isArray(data) ? data[0] : data) as { id: string; yeni: boolean } | null;
  if (!satir?.id) return { ad, hata: "taslak kaydı dönmedi." };
  return { ad, id: satir.id, yeni: satir.yeni, donemDogrulanacak: !donemPdf, tamam: denetim.tamam, sorunlu: denetim.sorunlu };
}

async function kriterPdfYukle__impl(formData: FormData): Promise<void> {
  const { supabase, membership, userId } = await docentlikBaglami("crm.docentlik.kullan");
  const durum = arvoaiDurumu();
  if (!durum.acik) throw new Error(durum.neden ?? "ArvoAI kapalı.");
  const dosyalar = formData.getAll("pdf").filter((d): d is File => d instanceof File && d.size > 0);
  const adresler = formData.getAll("pdf_url").map((u) => String(u).trim().slice(0, 500));
  if (!dosyalar.length) throw new Error("En az bir ÜAK PDF'i seçin.");
  if (dosyalar.length > PDF_ADET_SINIRI) throw new Error(`Bir seferde en çok ${PDF_ADET_SINIRI} PDF yüklenir.`);
  if (dosyalar.reduce((t, d) => t + d.size, 0) > PDF_TOPLAM_SINIR) throw new Error("PDF'lerin toplamı 5 MB'ı geçmemeli.");

  const sonuclar: YuklemeSonucu[] = [];
  // Sırayla: her PDF ayrı bir ArvoAI çağrısı; paralel çağrı kurum kotasını bir anda tüketirdi.
  for (const [i, dosya] of dosyalar.entries()) sonuclar.push(await tekPdf(supabase, membership.organization_id, dosya, adresler[i] ?? ""));
  revalidatePath("/panel/docentlik", "layout");

  const basarili = sonuclar.filter((s) => s.id);
  if (!basarili.length) throw new Error(sonuclar.map((s) => `${s.ad}: ${s.hata}`).join(" · "));
  /*
    Puanı oluşmamış teslimler (15.12.2026): yeni taslak çıkınca alanın
    'bekleniyor' teslimleri adaydan yeni form istenmeden hesaplanır.
    Düşerse yükleme geri alınmaz; sayı bildirime yazılır, form ekranındaki
    "Yeniden hesapla" ile tekrar denenir.
  */
  let yenilenen = "";
  try {
    const r = await bekleyenleriHesapla(supabase, membership.organization_id, userId);
    if (r.tamam || r.hata) yenilenen = ` · puanı oluşmamış ${r.tamam} teslim hesaplandı${r.hata ? `, ${r.hata} teslim hesaplanamadı` : ""}`;
  } catch (e) {
    console.error("[docentlik] bekleyen teslimler hesaplanamadı:", e instanceof Error ? e.message : e);
    yenilenen = " · puanı oluşmamış teslimler okunamadı";
  }
  const ozet = sonuclar.map((s) => !s.id ? `${s.ad}: ${s.hata}`
    : !s.yeni ? `${s.ad}: bu PDF zaten yüklenmiş, var olan taslak açıldı (yeni taslak açılmadı)`
    : `${s.ad}: taslak çıkarıldı (${s.tamam} kural doğrulandı${s.sorunlu ? `, ${s.sorunlu} kural işaretli` : ""})${s.donemDogrulanacak ? "; PDF'te dönem yazmıyor, dönemi doğrulayın" : ""}`);
  await flashSuccess(ozet.join(" · ") + yenilenen);
  redirect(basarili.length === 1 ? `/panel/docentlik/kriter/${basarili[0].id}` : "/panel/docentlik?sekme=kriterler");
}
export async function kriterPdfYukle(formData: FormData) {
  return runPanelAction(() => kriterPdfYukle__impl(formData));
}

async function kriterDonemiDogrula__impl(formData: FormData): Promise<void> {
  const { supabase } = await docentlikBaglami("crm.docentlik.kullan");
  const id = metin(formData, "set_id", 80);
  if (!kimlikMi(id)) throw new Error("Kriter seti bulunamadı.");
  const donem = metin(formData, "donem", 7);
  if (!/^\d{4}-(03|10)$/.test(donem)) throw new Error("Başvuru dönemini seçin.");
  const url = metin(formData, "donem_belgesi_url", 500);
  if (!/^https:\/\/\S+\.\S+/.test(url)) throw new Error("Dönemi gösteren ÜAK duyurusunun https adresini yazın.");
  if (formData.get("dogruladim") !== "on") throw new Error("Tablonun bu dönem için geçerli olduğunu ÜAK duyurusundan doğruladığınızı onaylayın.");
  const { error } = await supabase.rpc("docentlik_kriter_donemi_dogrula", { p_id: id, p_donem: donem, p_donem_belgesi_url: url });
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/docentlik/kriter/${id}`);
  revalidatePath("/panel/docentlik", "layout");
  await flashSuccess(`Dönem doğrulandı: ${donemAdi(donem)}`);
}
export async function kriterDonemiDogrula(formData: FormData) {
  return runPanelAction(() => kriterDonemiDogrula__impl(formData));
}

async function kriterIncelemeyeGonder__impl(formData: FormData): Promise<void> {
  const { supabase } = await docentlikBaglami("crm.docentlik.kullan");
  const id = metin(formData, "set_id", 80);
  if (!kimlikMi(id)) throw new Error("Kriter seti bulunamadı.");
  const { error } = await supabase.rpc("docentlik_kriter_incelemeye_gonder", { p_id: id });
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/docentlik/kriter/${id}`);
  revalidatePath("/panel/docentlik", "layout");
  await flashSuccess("Taslak uzman onayına gönderildi");
}
export async function kriterIncelemeyeGonder(formData: FormData) {
  return runPanelAction(() => kriterIncelemeyeGonder__impl(formData));
}

/* Taslağı okuyup yetkiyi (uzman ya da kriter yöneticisi) soran ortak giriş. */
async function duzeltmeBaglami(id: string) {
  const ctx = await docentlikBaglami("crm.docentlik.kullan");
  const { supabase, membership, userId } = ctx;
  const uzman = (await kriterUzmanlari(supabase, membership.organization_id)).some((u) => u.user_id === userId);
  if (!uzman && !ctx.izin("crm.docentlik.kriter")) throw new Error("Kuralı yalnızca atanmış kriter onay uzmanı ya da yönetici düzeltebilir.");
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI).eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (error) throw new Error("Kriter seti okunamadı: " + error.message);
  const s = data as KriterSetiSatiri | null;
  if (!s) throw new Error("Kriter seti bulunamadı.");
  if (s.durum !== "taslak") throw new Error("Yalnızca taslak setin kuralı düzeltilir; onaylı sete yeni sürümle başlayın.");
  const { kurallar, hatalar } = kurallariDenetle(structuredClone(s.kurallar));
  if (!kurallar) throw new Error("Kurallar okunamıyor: " + hatalar.slice(0, 3).join(" "));
  return { ...ctx, s, kurallar, uzman };
}

type Degisiklik = { alan: string; eski: unknown; yeni: unknown };

/*
  Kuralın sayısı (puan / tavan / asgari) ve kaynağı (bent, sayfa,
  alıntı) formdan. Eskiden tek yol bütün JSON'u yeniden yazmaktı: uzman
  bir puanı düzeltmek için 80 kurallık metni düzenliyor, yanlışlıkla
  başka bir satırı bozabiliyordu ve neyi değiştirdiği kayıtta yoktu.
*/
async function kuralDuzelt__impl(formData: FormData): Promise<void> {
  const id = metin(formData, "set_id", 80);
  if (!kimlikMi(id)) throw new Error("Kriter seti bulunamadı.");
  const { supabase, membership, s, kurallar } = await duzeltmeBaglami(id);
  const yer = metin(formData, "yer", 120);
  const kural = kurallarinKaynaklari(kurallar).find((r) => r.yer === yer);
  if (!kural) throw new Error("Bu sette olmayan kural.");
  // Kaynağı hiç olmayan kurala kaynak nesnesi buradan eklenmez (url seçimi gerekir): teknik menü.
  if (!kural.kaynak) throw new Error("Bu kuralın kaynağı yok; teknik menüden JSON ile eklenmeli.");
  const kaynak: Kaynak = kural.kaynak;
  const notu = metin(formData, "notu", 500);
  if (notu.length < 3) throw new Error("Düzeltmenin nedenini yazın (belgede ne yazıyor?).");
  const degisiklikler: Degisiklik[] = [];

  const sayiHam = metin(formData, "deger", 12).replace(",", ".");
  const [tur, ad] = yer.includes(":") ? [yer.slice(0, yer.indexOf(":")), yer.slice(yer.indexOf(":") + 1)] : [yer, ""];
  const sayiOku = (bosNull: boolean): number | null => {
    if (!sayiHam) { if (bosNull) return null; throw new Error("Değeri yazın."); }
    const n = Number(sayiHam);
    if (!Number.isFinite(n) || n < 0 || n > 1000) throw new Error("Değer 0 ile 1000 arasında bir sayı olmalı.");
    return Math.round(n * 100) / 100;
  };
  if (formData.has("deger")) {
    if (tur === "madde") {
      const m = kurallar.maddeler.find((x) => x.kod === ad)!;
      const yeni = sayiOku(true);
      if (yeni !== m.tavan) { degisiklikler.push({ alan: "tavan", eski: m.tavan, yeni }); m.tavan = yeni; }
    } else if (tur === "yayin") {
      const r = kurallar.yayin_puanlari[Number(ad) - 1];
      const yeni = sayiOku(false)!;
      if (yeni !== r.puan) { degisiklikler.push({ alan: "puan", eski: r.puan, yeni }); r.puan = yeni; }
    } else if (tur === "faaliyet") {
      const f = kurallar.faaliyetler.find((x) => x.alan === ad)!;
      const yeni = sayiOku(false)!;
      if (yeni !== f.puan) { degisiklikler.push({ alan: "puan", eski: f.puan, yeni }); f.puan = yeni; }
    } else if (tur === "grup") {
      const eski = kurallar.grup_tavanlari?.[ad];
      const yeni = sayiOku(false)!;
      if (yeni !== eski) { degisiklikler.push({ alan: "alt tavan", eski, yeni }); kurallar.grup_tavanlari = { ...kurallar.grup_tavanlari, [ad]: yeni }; }
    } else if (tur === "kosul") {
      const c = kurallar.kosullar.find((x) => x.kod === ad)!;
      if (!("asgari" in c.olcut)) throw new Error("Bileşik koşulun sayısı formdan düzeltilmez; teknik menüden JSON ile düzenlenir.");
      const yeni = sayiOku(false)!;
      if (yeni !== c.olcut.asgari) { degisiklikler.push({ alan: "asgari", eski: c.olcut.asgari, yeni }); c.olcut.asgari = yeni; }
    } else if (yer === "genel:es_danisman" && kurallar.genel?.es_danisman) {
      const yeni = sayiOku(false)!;
      if (yeni <= 0 || yeni > 1) throw new Error("İkinci danışmanın payı 0 ile 1 arasında olmalı (yarısı: 0,5).");
      if (yeni !== kurallar.genel.es_danisman.carpan) { degisiklikler.push({ alan: "pay", eski: kurallar.genel.es_danisman.carpan, yeni }); kurallar.genel.es_danisman.carpan = yeni; }
    } else if (yer === "genel:kadro_yili" && kurallar.genel?.kadro_yili) {
      const yeni = sayiOku(false)!;
      if (yeni !== kurallar.genel.kadro_yili.puan) { degisiklikler.push({ alan: "puan", eski: kurallar.genel.kadro_yili.puan, yeni }); kurallar.genel.kadro_yili.puan = yeni; }
    }
  }

  const bent = metin(formData, "bent", 80);
  const sayfa = Number(metin(formData, "sayfa", 3));
  const alinti = metin(formData, "alinti", 600);
  if (bent && bent !== kaynak.bent) { degisiklikler.push({ alan: "bent", eski: kaynak.bent ?? null, yeni: bent }); kaynak.bent = bent; }
  if (Number.isInteger(sayfa) && sayfa >= 1 && sayfa !== kaynak.sayfa) { degisiklikler.push({ alan: "sayfa", eski: kaynak.sayfa, yeni: sayfa }); kaynak.sayfa = sayfa; delete kaynak.sayfa_duzeltildi; }
  if (alinti && alinti !== kaynak.alinti) { degisiklikler.push({ alan: "alıntı", eski: kaynak.alinti ?? null, yeni: alinti }); kaynak.alinti = alinti; }
  if (formData.get("isaret_kaldir") === "on" && (kaynak.belirsiz || kaynak.celiski)) {
    degisiklikler.push({ alan: "işaret", eski: kaynak.belirsiz ?? kaynak.celiski, yeni: null });
    delete kaynak.belirsiz; delete kaynak.celiski;
  }
  if (!degisiklikler.length) throw new Error("Değişiklik yok.");
  const { kurallar: denetlenen, hatalar } = kurallariDenetle(kurallar);
  if (!denetlenen) throw new Error("Düzeltme kuralları bozuyor: " + hatalar.slice(0, 3).join(" "));
  const { error } = await supabase.rpc("docentlik_kriter_kurali_duzelt", {
    p_id: s.id, p_kurallar: kurallar, p_yerler: [yer], p_kayit: { yer, etiket: kural.etiket, degisiklikler, notu },
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/docentlik/kriter/${s.id}`);
  const belgeler = await kriterBelgeleri(supabase, membership.organization_id, [kaynak.url]);
  const yeniDurum = kaynaklariDenetle(kurallar, belgeler).sonuclar.find((r) => r.yer === yer);
  await flashSuccess(`Kural düzeltildi (${degisiklikler.map((d) => d.alan).join(", ")}); incelemesi yeniden bekliyor${yeniDurum && yeniDurum.durum !== "tamam" ? ` · kaynak denetimi: ${yeniDurum.aciklama}` : " · kaynak denetimi tamam"}`);
}
export async function kuralDuzelt(formData: FormData) {
  return runPanelAction(() => kuralDuzelt__impl(formData));
}

/*
  Motorun hesaplamadığı kuralın çözümü: yalnızca atanmış kriter onay
  uzmanı. "Elle değerlendirilir": rapor bu kuralı uzmanın bakacağı bir
  not olarak taşır; "kapsam dışı": kurumun ön değerlendirmesinde
  aranmaz. İkisi de gerekçe ister; karar geri alınabilir.
*/
async function desteklenmeyenCoz__impl(formData: FormData): Promise<void> {
  const id = metin(formData, "set_id", 80);
  if (!kimlikMi(id)) throw new Error("Kriter seti bulunamadı.");
  const { supabase, s, kurallar, uzman } = await duzeltmeBaglami(id);
  if (!uzman) throw new Error("Desteklenmeyen kuralı yalnızca atanmış kriter onay uzmanı çözer.");
  const kod = metin(formData, "kod", 80);
  const d = kurallar.desteklenmeyen?.find((x) => x.kod === kod);
  if (!d) throw new Error("Bu sette olmayan kural.");
  const karar = metin(formData, "karar", 12);
  if (karar === "sil") {
    delete d.cozum;
  } else {
    if (karar !== "elle" && karar !== "kapsam_disi") throw new Error("Bir karar seçin.");
    const notu = metin(formData, "notu", 500);
    if (notu.length < 3) throw new Error("Kararın gerekçesini yazın.");
    d.cozum = { karar, notu, at: new Date().toISOString() };
  }
  const { error } = await supabase.rpc("docentlik_kriter_kurali_duzelt", {
    p_id: s.id, p_kurallar: kurallar, p_yerler: [], p_kayit: { yer: `destek:${kod}`, etiket: d.ad, degisiklikler: [{ alan: "çözüm", eski: null, yeni: karar }], notu: d.cozum?.notu ?? "karar geri alındı" },
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/docentlik/kriter/${s.id}`);
  await flashSuccess(karar === "sil" ? "Karar geri alındı" : karar === "elle" ? "Kural “elle değerlendirilir” olarak çözüldü" : "Kural “kapsam dışı” olarak çözüldü");
}
export async function desteklenmeyenCoz(formData: FormData) {
  return runPanelAction(() => desteklenmeyenCoz__impl(formData));
}

/*
  "YENİ SÜRÜM" ÇEKMECESİNİN KURALLARI AÇILIŞTA (17.12.2026, performans
  turu 4). Eskiden onaylı ve eski her setin satırındaki çekmece, setin
  kurallarını (biçimli JSON, set başına ~40 KB) sayfanın içinde taşıyordu:
  çekmece hiç açılmasa da Kriter setleri sekmesi iki setle 378 KB'a
  çıkıyordu. Artık metin çekmece açılınca okunur.

  Yetki, yazma işlemiyle (actions.ts → kriterTaslagiKaydet) AYNI:
  crm.docentlik.kriter; okuma RLS'ten (kurumun setleri) geçer. Set
  bulunamazsa ya da okunamazsa hata METNİ döner, boş kural değil —
  boş bir alanla "Taslak olarak kaydet" kullanıcıyı yanlış sete götürür.
*/
export async function kriterKurallariOku(setId: string): Promise<{ kurallar: string } | { hata: string }> {
  if (!kimlikMi(setId)) return { hata: "Kriter seti bulunamadı." };
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select("kurallar")
    .eq("organization_id", membership.organization_id).eq("id", setId).maybeSingle();
  if (error) return { hata: "Kurallar okunamadı: " + error.message };
  if (!data) return { hata: "Kriter seti bulunamadı." };
  return { kurallar: JSON.stringify((data as { kurallar: unknown }).kurallar, null, 2) };
}
