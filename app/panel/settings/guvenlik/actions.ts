"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { base32Kodla, hexBayt, kodSadelestir, otpauthAdresi } from "@/lib/hesap-guvenligi/totp";
import type { Metin } from "@/lib/panel-dil";

/*
  GÜVENLİK SUNUCU İŞLEMLERİ (17.12.2026, Ayarlar → Güvenlik).

  İki adımlı doğrulama (2FA) isteğe bağlı ve varsayılan KAPALI. Gizli
  anahtar veritabanında üretilir ve orada doğrulanır
  (iki_adim_kurulum_baslat / _tamamla, migration 20261217120000);
  uygulama onu YALNIZCA kurulum yanıtında bir kez görür: base32'ye çevirip
  QR kodunu ve elle kurulum metnini aynı değerden üretir — iki yöntem tek
  kurulum kaydı. Anahtar hiçbir günlüğe, analitik olayına ya da hata
  metnine yazılmaz; bu dosyadaki console.error'lar yalnızca Supabase hata
  kodunu yazar. İlk doğru kodla etkinleşir; QR ve anahtar ondan sonra bir
  daha gösterilemez (veritabanı istemciye geri vermez).

  Hata kodları veritabanından gelir: hatali, kilitli (5 hatalı denemede
  5 dakika), kurulum_yok (15 dakikalık kurulum süresi doldu).
*/
const m = (tr: string, en: string): Metin => ({ tr, en });
export type GuvenlikSonucu = { ok: true; mesaj?: Metin; kodlar?: string[] } | { ok: false; hata: Metin };

const HATALAR: Record<string, Metin> = {
  hatali: m("Kod doğrulanamadı. Uygulamadaki güncel 6 haneli kodu yazın.", "The code could not be verified. Enter the current 6-digit code from your app."),
  kilitli: m("Çok fazla hatalı deneme. 5 dakika sonra tekrar deneyin.", "Too many failed attempts. Try again in 5 minutes."),
  kurulum_yok: m("Kurulumun süresi doldu. Kurulumu yeniden başlatın.", "The setup expired. Start the setup again."),
  bos: m("Doğrulama uygulamasındaki 6 haneli kodu yazın.", "Enter the 6-digit code from your authenticator app."),
  sunucu: m("İşlem tamamlanamadı. Lütfen tekrar deneyin.", "The action could not be completed. Please try again."),
};
const hata = (k: string): GuvenlikSonucu => ({ ok: false, hata: HATALAR[k] ?? HATALAR.sunucu });

export type KurulumBilgisi = { ok: true; gizli: string; qrSvg: string } | { ok: false; hata: Metin };

export async function ikiAdimKurulumBaslat(): Promise<KurulumBilgisi> {
  const { supabase } = await getPanelContext();
  const { data, error } = await supabase.rpc("iki_adim_kurulum_baslat");
  if (error) {
    console.error("[guvenlik] kurulum başlatılamadı", error.code ?? "");
    return { ok: false, hata: error.code === "22023" ? m("İki adımlı doğrulama zaten etkin.", "Two-step verification is already on.") : HATALAR.sunucu };
  }
  const bayt = hexBayt(String(data ?? ""));
  if (!bayt) return { ok: false, hata: HATALAR.sunucu };
  const gizli = base32Kodla(bayt);
  const { data: kim } = await supabase.auth.getUser();
  const adres = otpauthAdresi({ gizli, hesap: kim?.user?.email || "ArvoOS" });
  // QR sunucuda SVG olarak çiziliyor: anahtar üçüncü bir QR hizmetine gitmez.
  const qrSvg = await QRCode.toString(adres, { type: "svg", errorCorrectionLevel: "M", margin: 1 });
  return { ok: true, gizli, qrSvg };
}

export async function ikiAdimKurulumTamamla(ham: string): Promise<GuvenlikSonucu> {
  const kod = kodSadelestir(ham);
  if (kod.tur !== "uygulama") return hata(kod.tur === "bos" ? "bos" : "hatali");
  const { supabase } = await getPanelContext();
  const { data, error } = await supabase.rpc("iki_adim_kurulum_tamamla", { p_kod: kod.kod });
  if (error) { console.error("[guvenlik] kurulum tamamlanamadı", error.code ?? ""); return hata("sunucu"); }
  const s = data as { tamam?: boolean; hata?: string; kodlar?: string[] } | null;
  if (!s?.tamam) return hata(s?.hata ?? "sunucu");
  revalidatePath("/panel/settings/guvenlik");
  return { ok: true, kodlar: s.kodlar ?? [], mesaj: m("İki adımlı doğrulama açıldı.", "Two-step verification is on.") };
}

/* Kapatmak yeniden doğrulama ister: uygulamadaki kod ya da kullanılmamış bir kurtarma kodu. */
export async function ikiAdimKapat(ham: string): Promise<GuvenlikSonucu> {
  const kod = kodSadelestir(ham);
  if (kod.tur === "bos") return hata("bos");
  const { supabase } = await getPanelContext();
  const { data, error } = await supabase.rpc("iki_adim_kapat", { p_kod: kod.kod });
  if (error) { console.error("[guvenlik] 2FA kapatılamadı", error.code ?? ""); return hata("sunucu"); }
  const s = data as { tamam?: boolean; hata?: string } | null;
  if (!s?.tamam) return hata(s?.hata ?? "sunucu");
  revalidatePath("/panel/settings/guvenlik");
  return { ok: true, mesaj: m("İki adımlı doğrulama kapatıldı.", "Two-step verification is off.") };
}

export async function kurtarmaKodlariniYenile(ham: string): Promise<GuvenlikSonucu> {
  const kod = kodSadelestir(ham);
  if (kod.tur !== "uygulama") return hata(kod.tur === "bos" ? "bos" : "hatali");
  const { supabase } = await getPanelContext();
  const { data, error } = await supabase.rpc("iki_adim_kurtarma_yenile", { p_kod: kod.kod });
  if (error) { console.error("[guvenlik] kurtarma kodları yenilenemedi", error.code ?? ""); return hata("sunucu"); }
  const s = data as { tamam?: boolean; hata?: string; kodlar?: string[] } | null;
  if (!s?.tamam) return hata(s?.hata ?? "sunucu");
  revalidatePath("/panel/settings/guvenlik");
  return { ok: true, kodlar: s.kodlar ?? [], mesaj: m("Yeni kurtarma kodları üretildi; eskiler geçersiz.", "New recovery codes were generated; the old ones no longer work.") };
}

/*
  Oturumlar: kişi yalnızca KENDİ oturumunu kapatabilir, kullandığı oturumu
  buradan kapatamaz (Çıkış yap var). Kapatılan oturumun erişimi hem ara
  katmanda (hesap_oturum_denetle → 'kapali') hem RLS'te
  (hesap_oturumu_gecerli kısıtlayıcı politikası) biter.
*/
export async function oturumuKapat(id: string): Promise<GuvenlikSonucu> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return hata("sunucu");
  const { supabase } = await getPanelContext();
  const { data, error } = await supabase.rpc("hesap_oturum_kapat", { p_oturum: id });
  if (error) { console.error("[guvenlik] oturum kapatılamadı", error.code ?? ""); return hata("sunucu"); }
  if (!data) return { ok: false, hata: m("Oturum bulunamadı ya da zaten kapalı.", "Session not found or already closed.") };
  revalidatePath("/panel/settings/guvenlik");
  return { ok: true, mesaj: m("Oturum kapatıldı.", "Session signed out.") };
}

export async function digerOturumlariKapat(): Promise<GuvenlikSonucu> {
  const { supabase } = await getPanelContext();
  const { data, error } = await supabase.rpc("hesap_oturumlarim");
  if (error) { console.error("[guvenlik] oturumlar okunamadı", error.code ?? ""); return hata("sunucu"); }
  const digerleri = ((data ?? []) as { id: string; bu_oturum: boolean }[]).filter((o) => !o.bu_oturum);
  let kapanan = 0;
  for (const o of digerleri) {
    const r = await supabase.rpc("hesap_oturum_kapat", { p_oturum: o.id });
    if (r.error) { console.error("[guvenlik] oturum kapatılamadı", r.error.code ?? ""); return hata("sunucu"); }
    if (r.data) kapanan++;
  }
  revalidatePath("/panel/settings/guvenlik");
  return { ok: true, mesaj: m(`${kapanan} oturum kapatıldı.`, `${kapanan} session(s) signed out.`) };
}
