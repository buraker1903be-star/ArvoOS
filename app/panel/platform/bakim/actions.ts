"use server";

import { revalidatePath } from "next/cache";
import { konsolAlaniniDogrula } from "../konsol-alani";
import { getPanelContext } from "@/lib/panel-context";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { createAdminClient } from "@/lib/supabase/admin";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { panelBildirimiYaz } from "@/lib/panel-bildirimi";
import { duyuruAlicilari, type DuyuruKiracisi, type DuyuruLisansi } from "@/lib/platform-duyuru";
import { kurumYetkilileri } from "@/lib/konsol/kurum-yetkilileri";
import { bakimDogrula, BAKIM_URUNLERI } from "@/lib/konsol/bakim-duyurusu";
import { bakimPostasi } from "@/lib/konsol/bakim-postasi";
import { epostaAyarli, epostaGonder } from "@/lib/eposta-gonder";
import { satici } from "@/lib/faturalama-koprusu";
import { PLATFORM_HOST } from "@/lib/public-host";
import { istanbulDateTime } from "@/lib/istanbul-date";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/*
  PLANLI BAKIM DUYURUSU (30.11.2026). Kural lib/konsol/bakim-duyurusu.ts,
  tablolar 20261130130628, ekran ./page.tsx.

  YETKİ SUNUCUDA: kurucu + "sistem" alanı. Menüde gizlemek yetmez
  (AGENTS.md: yetki üç yerde); bu işlem doğrudan da çağrılabilir.

  TEKİLLEŞTİRME ÜÇ YERDE, ÜÇÜ DE VERİTABANINDA:
   1. `istek_anahtari` benzersiz → çift tıklama ikinci DUYURU açmıyor.
   2. (duyuru, kanal, hedef) benzersiz → aynı alıcıya aynı kanaldan
      ikinci gönderim yok; eşzamanlı yayım ve yeniden deneme de
      buradan eleniyor.
   3. Panel bildiriminin kendi yineleme anahtarı (dedupeKey) duruyor.

  "Önce oku sonra yaz" denetimi yeterli olmazdı: iki istek arasında
  yarışır. Kararı benzersizlik kısıtı veriyor — satırı ÖNCE açıyoruz
  (talep), sonra gönderiyoruz; çakışan istek hiç göndermiyor.
*/

/** Hedef ürünlerin AÇIK lisanslı kurumları; birleşim tekilleştirilmiş. */
async function panelAlicilari(admin: Admin, urunler: string[]): Promise<string[]> {
  const [kiracilar, lisanslar] = await Promise.all([
    tumSatirlar<DuyuruKiracisi>("kiracılar", (bas, son) =>
      admin.from("platform_kiraci_liste").select("id,kind,license_status").order("id").range(bas, son)),
    tumSatirlar<DuyuruLisansi>("ürün lisansları", (bas, son) =>
      admin.from("organization_product_licenses").select("organization_id,product,status").order("organization_id").order("product").range(bas, son)),
  ]);
  /*
    Ürün başına var olan kural (lib/platform-duyuru · duyuruAlicilari)
    yeniden kullanılıyor: Arvo'nun kendi kurumu hariç, lisansı AÇIK
    olanlar, ArvoOS'un çekirdek lisansı dahil. İkinci bir alıcı kuralı
    yazmak ikisinin sapmasına davetiye olurdu.

    BİRLEŞİM TEKİL: iki hedef üründe birden olan kurum bildirimi BİR
    kez alıyor.
  */
  const kume = new Set<string>();
  for (const urun of urunler) for (const id of duyuruAlicilari(kiracilar, lisanslar, urun as "arvoos")) kume.add(id);
  return [...kume];
}

/**
 * E-posta alıcıları: kurum yetkilileri + hedef ürünlerin BİREYSEL
 * aboneleri. Adres bazında tekil — iki üründe de abonesi olan kişi
 * aynı duyuruyu bir kez alıyor.
 */
async function postaAlicilari(admin: Admin, kurumlar: string[], urunler: string[]): Promise<Map<string, string | null>> {
  const [yetkililer, aboneler] = await Promise.all([
    kurumYetkilileri(admin, kurumlar),
    tumSatirlar<{ email: string; product: string; status: string; kurum_id: string | null }>("bireysel aboneler", (bas, son) =>
      admin.from("product_subscribers").select("email,product,status,kurum_id").in("product", urunler).order("id").range(bas, son)),
  ]);
  /* adres → kurum kimliği (varsa): gönderim satırı hangi kuruma ait
     olduğunu da taşısın; bireysel abonede null. */
  const adresler = new Map<string, string | null>();
  for (const [kurumId, liste] of yetkililer) for (const adres of liste) if (!adresler.has(adres)) adresler.set(adres, kurumId);
  /* Kuruma geçmiş abone kurumun postasını zaten alıyor; kendi adresi
     ayrıca eklenmiyorsa bile adres tekilliği onu da kapsıyor. */
  for (const a of aboneler) {
    if (!["active", "trialing", "past_due"].includes(a.status)) continue;
    const adres = a.email?.trim().toLowerCase();
    if (adres && !adresler.has(adres)) adresler.set(adres, a.kurum_id);
  }
  return adresler;
}

/**
 * Gönderim satırını AÇMAYA çalışır. `true` dönerse gönderme sırası
 * bizde; `false` dönerse başka bir istek (ya da önceki deneme) o alıcıyı
 * zaten almış.
 */
async function talepEt(admin: Admin, duyuruId: string, kanal: "panel" | "eposta", hedef: string, kurumId: string | null) {
  const { error } = await admin.from("platform_bakim_gonderimleri")
    .insert({ duyuru_id: duyuruId, kanal, hedef, kurum_id: kurumId, durum: "gonderiliyor" });
  if (!error) return true;
  /* 23505: benzersizlik — bu alıcı zaten alınmış. Başka hata gerçek
     bir arıza ve gönderim denenmiyor (kayıtsız gönderim, ikinci turda
     ikinci kez gider). */
  if (error.code === "23505") return false;
  console.error("[bakim] gönderim satırı açılamadı", kanal, hedef, error.message);
  return false;
}

const sonucuYaz = (admin: Admin, duyuruId: string, kanal: string, hedef: string, durum: "tamam" | "hata", hata?: string) =>
  admin.from("platform_bakim_gonderimleri")
    .update({ durum, hata: hata?.slice(0, 500) ?? null, guncellendi: new Date().toISOString() })
    .eq("duyuru_id", duyuruId).eq("kanal", kanal).eq("hedef", hedef);

async function panelKanaliniKos(admin: Admin, duyuru: { id: string; baslik: string; mesaj: string; baslangic: string; bitis: string }, kurumlar: string[]) {
  const aralik = `${istanbulDateTime(duyuru.baslangic, { dateStyle: "medium", timeStyle: "short" })} – ${istanbulDateTime(duyuru.bitis, { dateStyle: "medium", timeStyle: "short" })}`;
  for (const organizationId of kurumlar) {
    if (!(await talepEt(admin, duyuru.id, "panel", organizationId, organizationId))) continue;
    const sonuc = await panelBildirimiYaz(admin, {
      organizationId,
      category: "platform_duyurusu",
      title: duyuru.baslik,
      message: `${duyuru.mesaj}\n\nPlanlanan kesinti: ${aralik} (Türkiye saati)`,
      actionUrl: null,
      dedupeKey: `bakim:${duyuru.id}`,
      metadata: { bakim_id: duyuru.id, sender_name: "ArvoOS" },
      kaynak: "konsol",
    });
    /* "zaten var" da başarıdır: bildirim orada. */
    if (sonuc.yazildi || sonuc.sebep === "zaten var") await sonucuYaz(admin, duyuru.id, "panel", organizationId, "tamam");
    else await sonucuYaz(admin, duyuru.id, "panel", organizationId, "hata", String(sonuc.hata ?? sonuc.sebep));
  }
}

async function postaKanaliniKos(admin: Admin, duyuru: { id: string; baslik: string; mesaj: string; baslangic: string; bitis: string }, adresler: Map<string, string | null>) {
  if (!epostaAyarli()) {
    /* Anahtar yoksa SATIR AÇILMIYOR: "gönderilemedi" diye işaretlemek,
       anahtar girildiğinde yeniden denenecek bir işi hata gibi
       gösterirdi. Ekran kanalı "gönderim yok" diye yazıyor. */
    return { atlandi: true as const };
  }
  const s = await satici(admin);
  const posta = bakimPostasi({
    baslik: duyuru.baslik,
    mesaj: duyuru.mesaj,
    baslangic: duyuru.baslangic,
    bitis: duyuru.bitis,
    adres: `https://${PLATFORM_HOST}/panel/notifications`,
    satici: s.unvan,
  });
  for (const [adres, kurumId] of adresler) {
    if (!(await talepEt(admin, duyuru.id, "eposta", adres, kurumId))) continue;
    const sonuc = await epostaGonder({ kime: [adres], ...posta });
    if (sonuc.ok) await sonucuYaz(admin, duyuru.id, "eposta", adres, "tamam");
    else await sonucuYaz(admin, duyuru.id, "eposta", adres, "hata", sonuc.hata);
  }
  return { atlandi: false as const };
}

async function bakimYayimla__impl(f: FormData) {
  const { supabase, userId, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bakım duyurusunu yalnızca kurucu yayımlayabilir.");
  konsolAlaniniDogrula(konsolKapsami, "sistem");
  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu anahtarı tanımlı değil; duyuru yayımlanamaz.");

  const girdi = bakimDogrula({
    baslik: String(f.get("baslik") ?? ""),
    mesaj: String(f.get("mesaj") ?? ""),
    baslangic: String(f.get("baslangic") ?? ""),
    bitis: String(f.get("bitis") ?? ""),
    urunler: f.getAll("urun").map(String),
  });
  const istekAnahtari = String(f.get("istek_anahtari") ?? "");
  if (!UUID.test(istekAnahtari)) throw new Error("Form anahtarı eksik; sayfayı yenileyip tekrar deneyin.");

  /*
    ÇİFT TIKLAMA İKİNCİ DUYURU AÇMIYOR: aynı istek anahtarıyla gelen
    ikinci gönderim var olan kaydı buluyor ve gönderime devam ediyor
    (alıcı tekilliği zaten ikinci kez göndermiyor).
  */
  const { data: kayit, error } = await supabase.from("platform_bakim_duyurulari")
    .insert({
      istek_anahtari: istekAnahtari,
      baslik: girdi.baslik,
      mesaj: girdi.mesaj,
      baslangic: girdi.baslangic.toISOString(),
      bitis: girdi.bitis.toISOString(),
      urunler: girdi.urunler,
      olusturan: userId,
    })
    .select("id,baslik,mesaj,baslangic,bitis,urunler").single();
  let duyuru = kayit;
  if (error) {
    if (error.code !== "23505") throw new Error("Bakım duyurusu kaydedilemedi: " + error.message);
    const { data: varOlan, error: okumaHatasi } = await supabase.from("platform_bakim_duyurulari")
      .select("id,baslik,mesaj,baslangic,bitis,urunler").eq("istek_anahtari", istekAnahtari).single();
    if (okumaHatasi) throw new Error("Bakım duyurusu okunamadı: " + okumaHatasi.message);
    duyuru = varOlan;
  }
  if (!duyuru) throw new Error("Bakım duyurusu kaydedilemedi.");

  const kurumlar = await panelAlicilari(admin, duyuru.urunler as string[]);
  if (!kurumlar.length) throw new Error("Seçilen ürünlerde duyurunun gideceği kurum yok.");
  await panelKanaliniKos(admin, duyuru, kurumlar);
  const adresler = await postaAlicilari(admin, kurumlar, duyuru.urunler as string[]);
  const posta = await postaKanaliniKos(admin, duyuru, adresler);

  await admin.from("platform_bakim_duyurulari").update({ yayimlandi: new Date().toISOString() }).eq("id", duyuru.id);
  revalidatePath("/panel/platform/bakim");
  const urunAdlari = (duyuru.urunler as string[]).map((k) => BAKIM_URUNLERI.find((u) => u.kod === k)?.ad ?? k).join(", ");
  await flashSuccess([
    `Bakım duyurusu yayımlandı (${urunAdlari})`,
    posta.atlandi ? "e-posta gönderilmedi: gönderim ayarlı değil (RESEND_API_KEY)" : null,
  ].filter(Boolean).join(" · "));
}

export async function bakimYayimla(f: FormData) {
  await runPanelAction(() => bakimYayimla__impl(f));
}

/*
  YENİDEN DENEME YALNIZCA DÜŞEN ALICILARI TOPLUYOR. Başarılı kanal (ya
  da aynı kanalın başarılı alıcıları) yeniden gönderilmiyor: satırları
  "tamam" ve tekillik kısıtı ikinci gönderimi zaten engelliyor, ama
  burada daha baştan seçilmiyorlar — müşteriye iki kez posta gitmesin.
*/
async function bakimYenidenDene__impl(f: FormData) {
  const { isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlemi yalnızca kurucu yapabilir.");
  konsolAlaniniDogrula(konsolKapsami, "sistem");
  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu anahtarı tanımlı değil.");

  const duyuruId = String(f.get("duyuru_id") ?? "");
  const kanal = String(f.get("kanal") ?? "");
  if (!UUID.test(duyuruId)) throw new Error("Duyuru bulunamadı.");
  if (kanal !== "panel" && kanal !== "eposta") throw new Error("Kanal tanınmadı.");

  const { data: duyuru, error } = await admin.from("platform_bakim_duyurulari")
    .select("id,baslik,mesaj,baslangic,bitis,urunler").eq("id", duyuruId).maybeSingle();
  if (error) throw new Error("Bakım duyurusu okunamadı: " + error.message);
  if (!duyuru) throw new Error("Bakım duyurusu bulunamadı.");

  /*
    ALICIYI TALEP ET, OKUMA (20261130135545). Eskiden düşen satırlar
    okunup gönderiliyordu: iki tıklama aynı listeyi okuyup aynı adrese
    İKİ POSTA gönderirdi — yayımlamada satırı INSERT açtığı için bu
    yarış yoktu, yeniden denemede satır zaten açık. Karar artık tek
    bir UPDATE ... RETURNING'de: satırı 'gonderiliyor'a çeviren
    gönderiyor, ikinci istek o satırı hiç almıyor.

    Satır tavanı sorusu da yok: fonksiyon düşen satırların TAMAMINI
    tek seferde döndürüyor (sayfalı okuma sınırı PostgREST'in
    temsilinde, fonksiyonun sonucunda değil) — yine de kurum sayısı
    kadar satır dönebilir, bu yüzden sonuç listesi akışta tek tek
    işleniyor.
  */
  const { data: talep, error: talepHatasi } = await admin.rpc("bakim_gonderim_talebi", { p_duyuru: duyuruId, p_kanal: kanal });
  if (talepHatasi) throw new Error("Gönderim kayıtları okunamadı: " + talepHatasi.message);
  const liste = (talep ?? []) as { hedef: string; kurum_id: string | null }[];
  if (!liste.length) {
    await flashSuccess("Bu kanalda yeniden denenecek alıcı yok (ya da başka bir gönderim onları şu an deniyor).");
    return;
  }

  /* Satırlar talep edildi (durum 'gonderiliyor'); sonuç
     sonucuYaz ile yazılıyor. */
  if (kanal === "panel") {
    const aralik = `${istanbulDateTime(duyuru.baslangic, { dateStyle: "medium", timeStyle: "short" })} – ${istanbulDateTime(duyuru.bitis, { dateStyle: "medium", timeStyle: "short" })}`;
    for (const satir of liste) {
      const sonuc = await panelBildirimiYaz(admin, {
        organizationId: satir.hedef,
        category: "platform_duyurusu",
        title: duyuru.baslik,
        message: `${duyuru.mesaj}\n\nPlanlanan kesinti: ${aralik} (Türkiye saati)`,
        actionUrl: null,
        dedupeKey: `bakim:${duyuru.id}`,
        metadata: { bakim_id: duyuru.id, sender_name: "ArvoOS" },
        kaynak: "konsol",
      });
      if (sonuc.yazildi || sonuc.sebep === "zaten var") await sonucuYaz(admin, duyuru.id, "panel", satir.hedef, "tamam");
      else await sonucuYaz(admin, duyuru.id, "panel", satir.hedef, "hata", String(sonuc.hata ?? sonuc.sebep));
    }
  } else {
    if (!epostaAyarli()) throw new Error("E-posta gönderimi ayarlı değil (RESEND_API_KEY).");
    const s = await satici(admin);
    const posta = bakimPostasi({
      baslik: duyuru.baslik, mesaj: duyuru.mesaj,
      baslangic: duyuru.baslangic, bitis: duyuru.bitis,
      adres: `https://${PLATFORM_HOST}/panel/notifications`, satici: s.unvan,
    });
    for (const satir of liste) {
      const sonuc = await epostaGonder({ kime: [satir.hedef], ...posta });
      if (sonuc.ok) await sonucuYaz(admin, duyuru.id, "eposta", satir.hedef, "tamam");
      else await sonucuYaz(admin, duyuru.id, "eposta", satir.hedef, "hata", sonuc.hata);
    }
  }
  revalidatePath("/panel/platform/bakim");
  await flashSuccess(`${liste.length} alıcı yeniden denendi.`);
}

export async function bakimYenidenDene(f: FormData) {
  await runPanelAction(() => bakimYenidenDene__impl(f));
}
