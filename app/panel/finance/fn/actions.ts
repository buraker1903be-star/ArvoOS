"use server";

import { revalidatePath } from "next/cache";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { kurusOku } from "@/lib/turkish-amount";
import { kimlikMi } from "@/lib/kimlik";
import { telefonAnahtari } from "@/lib/liste-arama";
import { odemeYontemiMi } from "@/lib/finans/odeme-yontemi";
import { EK_HIZMET_ONEKI } from "@/lib/finans/alacak";
import { alacaklariKur, finansVerisi, type FinansBaglami } from "@/lib/finans/veri";
import { createAdminClient } from "@/lib/supabase/admin";
import { tedarikciMi } from "@/lib/finans/maliyet-verisi";
import { adAnahtari } from "@/lib/finans/tedarikci-cari";

/*
  FİNANS İŞLEMLERİ (08.12.2026, Finans yenilemesi).

  Yetkiler sunucuda, mevcut anahtarlarla:
    - tahsilat, ek hizmet, müşteri kaydı/arşivi → finance.cari.yonet
      (+ accounts modülü; app/panel/accounts/actions.ts ile aynı kapı)
    - maliyet, tedarikçi ödemesi, genel gider, yansıtma → finance.maliyet.yonet
    - fatura → finance.kayit.yonet
  Veritabanı da yazımı kurum sahibi/yöneticiyle sınırlıyor (RLS).

  YENİDEN DENEMEYE DAYANIKLI: formlar istek_anahtari taşır; aynı anahtarla
  ikinci gönderim unique kısıta çarpar ve sessizce yok sayılır (ikinci
  tahsilat/ödeme/fatura yazılmaz). Para kuruş tamsayı (kurusOku).
*/

const GUN = /^\d{4}-\d{2}-\d{2}$/;
const metin = (f: FormData, ad: string, en = 500) => String(f.get(ad) ?? "").trim().slice(0, en);
const gun = (f: FormData, ad: string, varsayilan?: string) => {
  const v = String(f.get(ad) ?? "").trim() || varsayilan || "";
  if (!GUN.test(v)) throw new Error("Tarih geçersiz.");
  return v;
};
const anahtar = (f: FormData) => {
  const v = String(f.get("istek_anahtari") ?? "");
  return kimlikMi(v) ? v : crypto.randomUUID();
};
const tekrarMi = (e: { code?: string; message?: string } | null) => Boolean(e && (e.code === "23505" || /istek_anahtari/.test(e.message ?? "")));

async function baglam(yetki: "finance.cari.yonet" | "finance.maliyet.yonet" | "finance.kayit.yonet") {
  const c = await getPanelContext();
  if (!c.modules.some((m) => m.code === "finance")) throw new Error("Finans modülüne erişiminiz yok.");
  if (yetki === "finance.cari.yonet" && !c.modules.some((m) => m.code === "accounts")) throw new Error("Cari hesap modülüne erişiminiz yok.");
  if (!c.isPlatformOwner && !c.izin(yetki)) throw new Error("Bu işlem için finans yetkisi gerekli.");
  assertModuleKeyAccess(c.membership.role, "finance", c.hiddenModuleKeys);
  return c;
}

function yenile() {
  for (const yol of ["/panel/finance", "/panel/finance/genel-bakis", "/panel/finance/tahsilatlar", "/panel/finance/maliyetler", "/panel/finance/odemeler", "/panel/finance/faturalar", "/panel/finance/raporlar", "/panel/finance/tedarikciler"]) revalidatePath(yol);
  revalidatePath("/panel/finance/musteri/[id]", "page");
  revalidatePath("/panel/crm/musteri/[id]", "page");
  revalidatePath("/panel/operations/[id]", "page");
}

/* ── Tahsilat ─────────────────────────────────────────────────── */
async function tahsilatKaydet__impl(f: FormData) {
  const c = await baglam("finance.cari.yonet");
  const partyId = metin(f, "party_id", 40);
  if (!kimlikMi(partyId)) throw new Error("Müşteri seçin.");
  const tutar = kurusOku(f.get("tutar"));
  if (!Number.isSafeInteger(tutar) || tutar <= 0) throw new Error("Geçerli bir tahsilat tutarı girin.");
  const yontem = metin(f, "odeme_yontemi", 20);
  if (!odemeYontemiMi(yontem)) throw new Error("Ödeme yöntemini seçin.");
  const tarih = gun(f, "tarih", todayInIstanbul());
  if (tarih > todayInIstanbul()) throw new Error("Tahsilat tarihi ileri bir gün olamaz.");
  const kalemId = metin(f, "kalem", 80);
  // Kalem ve kalan tutar sunucuda yeniden hesaplanır (istemcinin gösterdiği kalana güvenilmez).
  const alacaklar = alacaklariKur(await finansVerisi(c as FinansBaglami)).filter((a) => a.partyId === partyId);
  const kalem = kalemId ? alacaklar.find((a) => a.id === kalemId) : null;
  if (kalemId && !kalem) throw new Error("Seçilen alacak kalemi bu müşteriye ait değil.");
  /* Tahsilat TRY yazılıyor: döviz kalemine bağlanırsa USD taksitten ₺ düşülmüş
     olurdu. Form döviz kalemini sunmuyor; bu kontrol elle gönderilen isteğe karşı. */
  if (kalem && kalem.paraBirimi !== "TRY") throw new Error("Döviz kalemine tahsilat bu ekrandan kaydedilmiyor.");
  const sinir = kalem ? kalem.kalan : alacaklar.filter((a) => a.paraBirimi === "TRY").reduce((t, a) => t + a.kalan, 0);
  if (tutar > sinir) throw new Error(kalem ? "Tahsilat seçilen kalemin kalan tutarını aşamaz." : "Tahsilat açık bakiyeyi aşamaz.");
  const [tur, id] = kalemId.split(":");
  const { error } = await c.supabase.from("account_entries").insert({
    organization_id: c.membership.organization_id, party_id: partyId, entry_type: "credit", source_type: "payment",
    amount: tutar, currency: "TRY", description: metin(f, "aciklama") || (kalem ? `Tahsilat · ${kalem.aciklama}` : "Müşteri tahsilatı"),
    reference_no: `TAH:${crypto.randomUUID()}`, transaction_date: tarih, created_by: c.userId, odeme_yontemi: yontem,
    contract_id: kalem?.contractId ?? null,
    uygulanan_taksit_id: tur === "taksit" ? id : null,
    uygulanan_hareket_id: tur === "hareket" ? id : null,
    istek_anahtari: anahtar(f),
  });
  if (error && !tekrarMi(error)) throw new Error("Tahsilat kaydedilemedi: " + error.message);
  yenile();
}

/* ── Ek hizmet: aynı sözleşmeye bağlı ayrı alacak kalemi; taksit planına dokunmaz ── */
async function ekHizmetEkle__impl(f: FormData) {
  const c = await baglam("finance.cari.yonet");
  const sozlesmeId = metin(f, "contract_id", 40);
  if (!kimlikMi(sozlesmeId)) throw new Error("Sözleşme seçin.");
  const ad = metin(f, "ad", 200);
  if (ad.length < 2) throw new Error("Hizmet adı en az 2 karakter olmalı.");
  const tutar = kurusOku(f.get("tutar"));
  if (!Number.isSafeInteger(tutar) || tutar <= 0) throw new Error("Geçerli bir tutar girin.");
  const vade = gun(f, "vade");
  const { data: s, error: sh } = await c.supabase.from("crm_contracts").select("id,party_id,status,currency,contract_no")
    .eq("id", sozlesmeId).eq("organization_id", c.membership.organization_id).maybeSingle();
  if (sh || !s) throw new Error("Sözleşme bulunamadı.");
  if (!s.party_id) throw new Error("Sözleşmenin cari kaydı yok.");
  if (!["signed", "completed"].includes(s.status)) throw new Error("Ek hizmet yalnızca imzalı sözleşmeye eklenir.");
  if ((s.currency || "TRY") !== "TRY") throw new Error("Bu sözleşme TRY dışında; ek hizmet aynı para biriminde tutulamıyor.");
  const { error } = await c.supabase.from("account_entries").insert({
    organization_id: c.membership.organization_id, party_id: s.party_id, entry_type: "debit", source_type: "manual",
    amount: tutar, currency: "TRY", description: `${EK_HIZMET_ONEKI}${ad}`, reference_no: `EKH:${crypto.randomUUID()}`,
    transaction_date: todayInIstanbul(), due_date: vade, created_by: c.userId, contract_id: s.id, istek_anahtari: anahtar(f),
  });
  if (error && !tekrarMi(error)) throw new Error("Ek hizmet kaydedilemedi: " + error.message);
  yenile();
}

/* ── Müşteri: CRM ile aynı kayıt (account_parties); mükerrer kayıt yerine mevcut seçilir ── */
async function musteriKaydet__impl(f: FormData) {
  const c = await baglam("finance.cari.yonet");
  const ad = metin(f, "ad", 180);
  if (ad.length < 2) throw new Error("Ad veya unvan en az 2 karakter olmalı.");
  const tip = metin(f, "musteri_tipi", 20);
  if (!["bireysel", "kurumsal"].includes(tip)) throw new Error("Müşteri tipini seçin.");
  const telefon = metin(f, "telefon", 40) || null;
  const eposta = metin(f, "eposta", 200) || null;
  if (eposta && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(eposta)) throw new Error("E-posta geçersiz.");
  const org = c.membership.organization_id;
  const { data: mevcut, error: me } = await c.supabase.from("account_parties").select("id,name,phone").eq("organization_id", org).neq("party_type", "supplier");
  if (me) throw new Error("Müşteriler okunamadı: " + me.message);
  const anahtarTel = telefon ? telefonAnahtari(telefon) : null;
  const adAnahtari = ad.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
  const ayni = (mevcut ?? []).find((m) => (anahtarTel && m.phone && telefonAnahtari(m.phone) === anahtarTel) || m.name.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ") === adAnahtari);
  if (ayni) throw new Error(`Bu müşteri zaten kayıtlı: ${ayni.name}. Listeden seçin.`);
  const { error } = await c.supabase.from("account_parties").insert({
    organization_id: org, party_type: "customer", name: ad, musteri_tipi: tip, phone: telefon, email: eposta,
    address: metin(f, "adres", 500) || null, tax_number: metin(f, "vergi_no", 20) || null, tax_office: metin(f, "vergi_dairesi", 120) || null,
    is_active: true, created_by: c.userId,
  });
  if (error) throw new Error("Müşteri kaydedilemedi: " + error.message);
  yenile();
}

/* Yeni müşteri öncesi arama (09.12.2026, ortak müşteri araması:
   components/musteri-arama.tsx). Müşteriler listesinin arama kuralıyla
   aynı: ad ve e-posta içerir, telefon on haneli yerel anahtarla
   (lib/liste-arama). Yetki musteriKaydet ile aynı (finance.cari.yonet):
   arama yeni kayıt açmanın ilk adımı. Eskiden çekmecede ayrı bir "Ara"
   formu vardı, her aramada sayfa sunucudan yeniden çiziliyordu. */
export async function musteriAra(ham: string): Promise<{ ok: true; kartlar: { id: string; ad: string; telefon: string | null; eposta: string | null; etiket: string | null }[]; kesik: boolean } | { ok: false; message: string }> {
  try {
    const c = await baglam("finance.cari.yonet");
    const n = String(ham ?? "").toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim().slice(0, 80);
    if (n.length < 2) return { ok: true, kartlar: [], kesik: false };
    const tel = telefonAnahtari(n);
    // Liste ve musteriKaydet'in yinelenme denetimi de kurumun bütün müşterilerini okuyor; sayfalanmış okuma burada eksik sonuç verirdi.
    const { data, error } = await c.supabase.from("account_parties").select("id,name,phone,email,arsivlendi_at").eq("organization_id", c.membership.organization_id).neq("party_type", "supplier").order("name");
    if (error) throw new Error(error.message);
    const eslesen = (data ?? []).filter((m) => m.name.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").includes(n) || (m.email ?? "").toLowerCase().includes(n) || Boolean(tel && m.phone && (telefonAnahtari(m.phone) ?? "").includes(tel)));
    return { ok: true, kesik: eslesen.length > 8, kartlar: eslesen.slice(0, 8).map((m) => ({ id: m.id, ad: m.name, telefon: m.phone, eposta: m.email, etiket: m.arsivlendi_at ? "Arşivde" : null })) };
  } catch (hata) {
    console.error("[finans] müşteri araması:", hata);
    return { ok: false, message: "Arama şu an yapılamadı. Bağlantınızı ya da yetkinizi kontrol edip tekrar deneyin." };
  }
}

/* Arşiv: geçmişi olan müşteri silinmez, arşivlenir; açık bakiyesi olan arşivlenemez (borç gözden kaybolmasın). */
async function musteriArsiv__impl(f: FormData) {
  const c = await baglam("finance.cari.yonet");
  const id = metin(f, "party_id", 40);
  if (!kimlikMi(id)) throw new Error("Müşteri seçilemedi.");
  const arsivle = metin(f, "islem", 10) === "arsivle";
  if (arsivle) {
    const acik = alacaklariKur(await finansVerisi(c as FinansBaglami)).filter((a) => a.partyId === id).reduce((t, a) => t + a.kalan, 0);
    if (acik > 0) throw new Error("Açık bakiyesi olan müşteri arşivlenemez.");
  }
  const { data, error } = await c.supabase.from("account_parties").update({ arsivlendi_at: arsivle ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("organization_id", c.membership.organization_id).select("id");
  if (error) throw new Error("Müşteri güncellenemedi: " + error.message);
  if (!data?.length) throw new Error("Müşteri bulunamadı ya da yetkiniz yok.");
  yenile();
}

/* ── Tedarikçi ödemesi: maliyet kalemine ya da genel gidere, kısmi olabilir ── */
async function maliyetOdemesiKaydet__impl(f: FormData) {
  const c = await baglam("finance.maliyet.yonet");
  const kaynak = metin(f, "kaynak", 90);
  const [tur, id] = kaynak.split(":");
  if (!kimlikMi(id) || !["kalem", "gider"].includes(tur)) throw new Error("Maliyet kaydı seçin.");
  const tutar = kurusOku(f.get("tutar"));
  if (!Number.isSafeInteger(tutar) || tutar <= 0) throw new Error("Geçerli bir ödeme tutarı girin.");
  const yontem = metin(f, "odeme_yontemi", 20);
  if (!odemeYontemiMi(yontem)) throw new Error("Ödeme yöntemini seçin.");
  const tarih = gun(f, "tarih", todayInIstanbul());
  const { error } = await c.supabase.from("tedarikci_odemeleri").insert({
    organization_id: c.membership.organization_id, maliyet_kalemi_id: tur === "kalem" ? id : null, gider_id: tur === "gider" ? id : null,
    tutar, odeme_tarihi: tarih, odeme_yontemi: yontem, aciklama: metin(f, "aciklama") || null, istek_anahtari: anahtar(f), created_by: c.userId,
  });
  if (error && !tekrarMi(error)) throw new Error(error.message.includes("kalan") ? error.message : "Ödeme kaydedilemedi: " + error.message);
  if (tur === "kalem") await maliyetOzetiniEsitle(c, id);
  yenile();
}

/* Sözleşmenin eski tek satırlık maliyet özeti (finance_transactions "Hizmet maliyeti") ödemelerle aynı kalsın. */
async function maliyetOzetiniEsitle(c: Awaited<ReturnType<typeof baglam>>, kalemId: string) {
  const { data: k } = await c.supabase.from("contract_cost_items").select("contract_id").eq("id", kalemId).maybeSingle();
  if (!k?.contract_id) return;
  const org = c.membership.organization_id;
  const [{ data: s }, { data: kalemler }] = await Promise.all([
    c.supabase.from("crm_contracts").select("id,contract_no,title,service_cost_transaction_id").eq("id", k.contract_id).eq("organization_id", org).maybeSingle(),
    c.supabase.from("contract_cost_items").select("amount,status").eq("contract_id", k.contract_id).eq("organization_id", org),
  ]);
  if (!s) return;
  const toplam = (kalemler ?? []).reduce((t, x) => t + Number(x.amount), 0);
  const odendi = (kalemler ?? []).length > 0 && (kalemler ?? []).every((x) => x.status === "paid");
  await c.supabase.from("crm_contracts").update({ service_cost: toplam, service_cost_status: toplam > 0 && odendi ? "paid" : "planned" }).eq("id", s.id).eq("organization_id", org);
}

/* ── Maliyet kaydı: işe bağlı (sözleşme) ya da genel gider (işe yüklenmez) ── */
async function maliyetEkle__impl(f: FormData) {
  const c = await baglam("finance.maliyet.yonet");
  const kapsam = metin(f, "kapsam", 10);
  const aciklama = metin(f, "aciklama", 300);
  if (aciklama.length < 2) throw new Error("Açıklama en az 2 karakter olmalı.");
  const tutar = kurusOku(f.get("tutar"));
  if (!Number.isSafeInteger(tutar) || tutar <= 0) throw new Error("Geçerli bir tutar girin.");
  /*
    Tedarikçi KAYITTAN seçilir ya da hiç seçilmez (18.12.2026). Eskiden
    "+ Yeni tedarikçi" seçilince ad serbest alandan (tedarikci_adi)
    yalnızca METİN olarak maliyete yazılıyor, tedarikçi kaydı hiç
    açılmıyordu: form listesi hiçbir kurumda dolmadı, tedarikçinin borcu
    ve ödemesi hiçbir yerde toplanamadı. Yeni tedarikçi artık formun
    içinden kayıt olarak açılıyor (tedarikciEkle) ve otomatik seçiliyor;
    burada yalnızca bu kurumun AKTİF tedarikçi kaydı kabul edilir.
  */
  const tedarikciId = metin(f, "tedarikci_id", 40);
  if (tedarikciId && !kimlikMi(tedarikciId)) throw new Error("Tedarikçiyi listeden seçin.");
  const org = c.membership.organization_id;
  let tedarikci: { id: string; name: string } | null = null;
  if (tedarikciId) {
    const { data, error: te } = await c.supabase.from("account_parties").select("id,name,party_type,is_active,arsivlendi_at").eq("id", tedarikciId).eq("organization_id", org).maybeSingle();
    if (te) throw new Error("Tedarikçi okunamadı: " + te.message);
    if (!data || !tedarikciMi(data)) throw new Error("Tedarikçi bulunamadı.");
    if (!data.is_active || data.arsivlendi_at) throw new Error("Seçilen tedarikçi pasif; başka bir tedarikçi seçin.");
    tedarikci = { id: data.id, name: data.name };
  }
  const kategori = metin(f, "kategori", 80) || (kapsam === "genel" ? "Genel gider" : "Dış hizmet");
  if (kapsam === "is") {
    const sozlesmeId = metin(f, "contract_id", 40);
    if (!kimlikMi(sozlesmeId)) throw new Error("İşe bağlı maliyet için sözleşme seçin.");
    const { data: s } = await c.supabase.from("crm_contracts").select("id").eq("id", sozlesmeId).eq("organization_id", org).maybeSingle();
    if (!s) throw new Error("Sözleşme bulunamadı.");
    const { data: yeni, error } = await c.supabase.from("contract_cost_items").insert({
      organization_id: org, contract_id: sozlesmeId, category: kategori, description: aciklama, supplier: tedarikci?.name ?? null,
      tedarikci_id: tedarikci?.id ?? null, amount: tutar, cost_date: gun(f, "tarih", todayInIstanbul()), status: "planned", created_by: c.userId,
    }).select("id").single();
    if (error) throw new Error("Maliyet kaydedilemedi: " + error.message);
    await maliyetOzetiniEsitle(c, yeni.id);
  } else if (kapsam === "genel") {
    const { error } = await c.supabase.from("finance_transactions").insert({
      organization_id: org, transaction_type: "expense", status: "planned", title: aciklama, counterparty: tedarikci?.name ?? null,
      category: kategori === "Hizmet maliyeti" ? "Genel gider" : kategori, amount: tutar, currency: "TRY", due_date: gun(f, "tarih", todayInIstanbul()),
      tedarikci_id: tedarikci?.id ?? null, party_id: tedarikci?.id ?? null, created_by: c.userId,
    });
    if (error) throw new Error("Genel gider kaydedilemedi: " + error.message);
  } else throw new Error("Maliyetin kapsamını seçin.");
  yenile();
}

/*
  ── Yeni tedarikçi (18.12.2026): Maliyet ekle formunun içinden ──
  Kayıt döner, form kapanmaz: istemci yeni kaydı listeye ekleyip seçer,
  formdaki açıklama/tutar/tarih yerinde kalır (yeni-maliyet-formu.tsx).
  Bu yüzden runPanelAction değil, sonuç nesnesi (musteriAra gibi).
  Aynı ada sahip tedarikçi varsa ikinci kayıt açılmaz, mevcut seçilir
  (katlanmış ad: büyük/küçük harf, aksan ve noktalama farkı yok sayılır).
  Yetki maliyet yazmakla aynı (finance.maliyet.yonet); veritabanı cari
  yazımını kurum sahibi/yöneticiyle sınırlıyor (owners_manage_account_parties).
*/
export type TedarikciEkleSonucu = { ok: true; id: string; ad: string; mevcut: boolean } | { ok: false; message: string };
export async function tedarikciEkle(veri: { ad?: string; vergiNo?: string; telefon?: string; eposta?: string }): Promise<TedarikciEkleSonucu> {
  try {
    const c = await baglam("finance.maliyet.yonet");
    const ad = String(veri?.ad ?? "").trim().replace(/\s+/g, " ").slice(0, 180);
    if (ad.length < 2) return { ok: false, message: "Tedarikçinin adını ya da unvanını yazın (en az 2 karakter)." };
    const eposta = String(veri?.eposta ?? "").trim().slice(0, 200) || null;
    if (eposta && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(eposta)) return { ok: false, message: "E-posta geçersiz." };
    const org = c.membership.organization_id;
    const { data: mevcut, error: me } = await c.supabase.from("account_parties").select("id,name,party_type,is_active,arsivlendi_at").eq("organization_id", org).in("party_type", ["supplier", "both"]);
    if (me) throw new Error(me.message);
    const anahtarAd = adAnahtari(ad);
    const ayni = (mevcut ?? []).find((t) => adAnahtari(t.name) === anahtarAd);
    if (ayni) {
      if (!ayni.is_active || ayni.arsivlendi_at) return { ok: false, message: `“${ayni.name}” adlı tedarikçi kayıtlı ama pasif. Tedarikçiler ekranından etkinleştirin.` };
      return { ok: true, id: ayni.id, ad: ayni.name, mevcut: true };
    }
    const { data, error } = await c.supabase.from("account_parties").insert({
      organization_id: org, party_type: "supplier", name: ad, tax_number: String(veri?.vergiNo ?? "").trim().slice(0, 20) || null,
      phone: String(veri?.telefon ?? "").trim().slice(0, 40) || null, email: eposta, is_active: true, created_by: c.userId,
    }).select("id,name").single();
    if (error) {
      console.error("[finans] tedarikçi eklenemedi:", error);
      return { ok: false, message: error.code === "42501" ? "Tedarikçi kaydı açma yetkiniz yok (kurum sahibi ya da yönetici)." : "Tedarikçi kaydedilemedi: " + error.message };
    }
    revalidatePath("/panel/finance/tedarikciler");
    return { ok: true, id: data.id, ad: data.name, mevcut: false };
  } catch (hata) {
    return { ok: false, message: hata instanceof Error ? hata.message : "Tedarikçi kaydedilemedi." };
  }
}

/* ── Müşteriye yansıtma: ayrı alacak hareketi + kaynak maliyet bağı (tek işlem, finans_maliyet_yansit) ── */
async function maliyetiYansit__impl(f: FormData) {
  const c = await baglam("finance.maliyet.yonet");
  if (!c.isPlatformOwner && !c.izin("finance.cari.yonet")) throw new Error("Müşteriye borç yazmak için cari yetkisi gerekli.");
  const kalemId = metin(f, "kalem_id", 40);
  if (!kimlikMi(kalemId)) throw new Error("Maliyet seçilemedi.");
  const tutar = kurusOku(f.get("tutar"));
  if (!Number.isSafeInteger(tutar) || tutar <= 0) throw new Error("Geçerli bir tutar girin.");
  const { error } = await c.supabase.rpc("finans_maliyet_yansit", { p_maliyet: kalemId, p_tutar: tutar, p_vade: gun(f, "vade"), p_anahtar: anahtar(f) });
  if (error) throw new Error("Yansıtma kaydedilemedi: " + error.message);
  yenile();
}

/* ── Fatura: belge kaydı ve bağlantı; BAKİYEYE DOKUNMAZ ───────── */
const PDF_EN_BUYUK = 10 * 1024 * 1024;
async function faturaKaydet__impl(f: FormData) {
  const c = await baglam("finance.kayit.yonet");
  const org = c.membership.organization_id;
  const yon = metin(f, "yon", 10);
  if (!["satis", "alis"].includes(yon)) throw new Error("Fatura türünü seçin.");
  const no = metin(f, "fatura_no", 60);
  if (!no) throw new Error("Fatura numarası gerekli.");
  const partyId = metin(f, "party_id", 40);
  if (!kimlikMi(partyId)) throw new Error(yon === "satis" ? "Müşteri seçin." : "Tedarikçi seçin.");
  const ara = kurusOku(f.get("ara_toplam"));
  if (!Number.isSafeInteger(ara) || ara <= 0) throw new Error("Ara toplam geçersiz.");
  const oran = Number(String(f.get("kdv_orani") ?? "20").replace(",", "."));
  if (!Number.isFinite(oran) || oran < 0 || oran > 100) throw new Error("KDV oranı geçersiz.");
  // Kuruş tamsayı: KDV = ara × oran / 100, kuruşa yuvarlanır (oran yüzde iki haneli).
  const kdv = Math.round((ara * Math.round(oran * 100)) / 10000);
  const baglanti = metin(f, "baglanti", 90);
  const [bt, bid] = baglanti.split(":");
  const satir: Record<string, unknown> = {
    organization_id: org, yon, fatura_no: no, party_id: partyId, belge_tarihi: gun(f, "belge_tarihi", todayInIstanbul()),
    vade_tarihi: String(f.get("vade_tarihi") ?? "") ? gun(f, "vade_tarihi") : null, ara_toplam: ara, kdv_orani: oran, kdv_tutari: kdv, toplam: ara + kdv,
    aciklama: metin(f, "aciklama") || null, istek_anahtari: anahtar(f), created_by: c.userId,
    contract_id: yon === "satis" && bt === "sozlesme" && kimlikMi(bid) ? bid : null,
    maliyet_kalemi_id: yon === "alis" && bt === "kalem" && kimlikMi(bid) ? bid : null,
    gider_id: yon === "alis" && bt === "gider" && kimlikMi(bid) ? bid : null,
  };
  /* Cari bu kurumun kaydı ve faturanın yönüne uygun mu (18.12.2026)? Eskiden
     yalnızca kimliğin biçimine bakılıyordu; alış faturası bir müşteriye de yazılabiliyordu. */
  const { data: cariKaydi, error: ce } = await c.supabase.from("account_parties").select("id,name,party_type,is_active,arsivlendi_at").eq("id", partyId).eq("organization_id", org).maybeSingle();
  if (ce) throw new Error("Cari okunamadı: " + ce.message);
  if (!cariKaydi || (yon === "alis" ? !tedarikciMi(cariKaydi) : cariKaydi.party_type === "supplier")) throw new Error(yon === "satis" ? "Müşteri bulunamadı." : "Tedarikçi bulunamadı.");
  // Bağlanan kaynak aynı kurumda ve aynı carinin mi?
  if (satir.contract_id) {
    const { data } = await c.supabase.from("crm_contracts").select("party_id").eq("id", satir.contract_id as string).eq("organization_id", org).maybeSingle();
    if (!data || data.party_id !== partyId) throw new Error("Sözleşme seçilen müşteriye ait değil.");
  }
  if (satir.maliyet_kalemi_id || satir.gider_id) {
    const { data } = satir.maliyet_kalemi_id
      ? await c.supabase.from("contract_cost_items").select("id,tedarikci_id").eq("id", satir.maliyet_kalemi_id as string).eq("organization_id", org).maybeSingle()
      : await c.supabase.from("finance_transactions").select("id,tedarikci_id").eq("id", satir.gider_id as string).eq("organization_id", org).eq("transaction_type", "expense").maybeSingle();
    if (!data) throw new Error("Bağlanan maliyet bulunamadı.");
    /* Bağlı fatura maliyetle AYNI borcun belgesi: tedarikçi ekstresinde tek hareket
       (lib/finans/tedarikci-cari.ts). Başka tedarikçinin maliyetine bağlanırsa borç bir
       tedarikçide, belgesi ötekinde kalırdı. */
    if (data.tedarikci_id && data.tedarikci_id !== partyId) throw new Error("Bağlanan maliyet başka bir tedarikçiye ait.");
  }
  /*
    TEK BAŞINA ALIŞ FATURASI GİDER DE AÇAR (19.12.2026, kurum sahibinin
    kararı). Maliyete bağlanmadan kaydedilen alış faturası tedarikçinin
    borcudur (lib/finans/tedarikci-cari.ts), ama ödeme yalnızca bir
    maliyete yazılabiliyor (tedarikci_odemeleri: maliyet kalemi ya da
    gider). Eskiden böyle bir fatura hiçbir yerde borç sayılmıyordu; borç
    sayılıp ödenemeseydi sonsuza kadar açık ve gecikmiş kalırdı. Bu yüzden
    aynı tutarda, aynı tedarikçiye ve faturanın vadesine genel gider
    açılır, fatura ona bağlanır: borç bir kez (gider satırında, belgesi
    fatura), kısmi ödeme Ödemeler'deki mevcut akışla, Giderler ile
    tedarikçi ekstresi aynı satırdan. Gider yazmak maliyet yetkisi
    istediği için ikisi birden aranır.
  */
  const giderAc = yon === "alis" && !satir.maliyet_kalemi_id && !satir.gider_id;
  if (giderAc) {
    if (!c.isPlatformOwner && !c.izin("finance.maliyet.yonet")) throw new Error("Maliyete bağlı olmayan alış faturası gider de açar; bunun için maliyet yetkisi gerekli. Faturayı mevcut bir maliyete bağlayın.");
    if (!cariKaydi.is_active || cariKaydi.arsivlendi_at) throw new Error("Seçilen tedarikçi pasif; başka bir tedarikçi seçin.");
    /* Aynı gönderim ikinci kez geldiyse (çift tıklama) ikinci gider açılmasın. */
    if (satir.istek_anahtari) {
      const { data: onceki, error: oe } = await c.supabase.from("finans_faturalari").select("id").eq("organization_id", org).eq("istek_anahtari", satir.istek_anahtari as string).maybeSingle();
      if (oe) throw new Error("Fatura okunamadı: " + oe.message);
      if (onceki) { yenile(); return; }
    }
  }
  const pdf = f.get("pdf");
  if (pdf instanceof File && pdf.size > 0) {
    if (pdf.type !== "application/pdf" || pdf.size > PDF_EN_BUYUK) throw new Error("Belge en çok 10 MB PDF olmalı.");
    const yol = `${org}/${yon}/${crypto.randomUUID()}.pdf`;
    const admin = createAdminClient();
    if (!admin) throw new Error("Belge deposu yapılandırılmamış; PDF yüklenemedi.");
    const { error: ye } = await admin.storage.from("finans-faturalari").upload(yol, pdf, { contentType: "application/pdf", upsert: false });
    if (ye) throw new Error("PDF yüklenemedi: " + ye.message);
    satir.pdf_yolu = yol;
  }
  let acilanGider: string | null = null;
  if (giderAc) {
    const baslik = [`Alış faturası ${no}`, satir.aciklama as string | null].filter(Boolean).join(" · ").slice(0, 300);
    const { data: g, error: ge } = await c.supabase.from("finance_transactions").insert({
      organization_id: org, transaction_type: "expense", status: "planned", title: baslik, counterparty: cariKaydi.name,
      category: "Alış faturası", amount: satir.toplam, currency: "TRY", due_date: (satir.vade_tarihi as string | null) ?? satir.belge_tarihi,
      tedarikci_id: partyId, party_id: partyId, created_by: c.userId,
    }).select("id").single();
    if (ge) throw new Error("Faturanın gideri açılamadı: " + ge.message);
    acilanGider = g.id;
    satir.gider_id = g.id;
    /* İşaret: bu gider faturadan açıldı; fatura düzeltilince tutarı ve vadesi
       aynı işlemde eşitlenir, silinince iptal edilir (20261219121401). Elle
       bağlanan gider işaretsiz kalır ve kendiliğinden değişmez. */
    satir.gider_faturadan = true;
  }
  const { error } = await c.supabase.from("finans_faturalari").insert(satir);
  if (error && acilanGider) {
    /* Fatura yazılamadıysa açılan gider de geri alınır; yoksa belgesiz bir borç kalırdı. */
    const { error: se } = await c.supabase.from("finance_transactions").delete().eq("id", acilanGider).eq("organization_id", org);
    if (se) throw new Error(`Fatura kaydedilemedi ve açılan gider geri alınamadı (${acilanGider}): ${se.message}`);
  }
  if (error && tekrarMi(error) && /istek_anahtari/.test(error.message)) { yenile(); return; }
  if (error) throw new Error(error.code === "23505" ? "Bu fatura numarası zaten kayıtlı." : "Fatura kaydedilemedi: " + error.message);
  yenile();
}

export async function tahsilatKaydet(f: FormData) { return runPanelAction(() => tahsilatKaydet__impl(f), "Tahsilat kaydedildi"); }
export async function ekHizmetEkle(f: FormData) { return runPanelAction(() => ekHizmetEkle__impl(f), "Ek hizmet eklendi"); }
export async function musteriKaydet(f: FormData) { return runPanelAction(() => musteriKaydet__impl(f), "Müşteri kaydedildi"); }
export async function musteriArsiv(f: FormData) { return runPanelAction(() => musteriArsiv__impl(f), "Müşteri güncellendi"); }
export async function maliyetOdemesiKaydet(f: FormData) { return runPanelAction(() => maliyetOdemesiKaydet__impl(f), "Ödeme kaydedildi"); }
export async function maliyetEkle(f: FormData) { return runPanelAction(() => maliyetEkle__impl(f), "Maliyet kaydedildi"); }
export async function maliyetiYansit(f: FormData) { return runPanelAction(() => maliyetiYansit__impl(f), "Müşteriye yansıtıldı"); }
export async function faturaKaydet(f: FormData) { return runPanelAction(() => faturaKaydet__impl(f), "Fatura kaydedildi"); }
