"use server";

import { unstable_rethrow } from "next/navigation";
import { epostaGonder } from "@/lib/eposta-gonder";
import { KONU_SINIRI, MESAJ_SINIRI, mesajHtml, varsayilanKonu, varsayilanMesaj, type RaporModeli } from "@/lib/is-raporu";
import { kimlikMi } from "@/lib/kimlik";
import {
  RaporHatasi, girdiyiTemizle, raporAlicilari, raporAlicisiCoz, raporKapsami, raporModeliKur, raporPdf,
  type RaporAdayi, type RaporAlicisi,
} from "./veri";

/*
  İŞ RAPORU İŞLEMLERİ (17.12.2026). Üçü de bağlamı ve kapsamı KENDİ kurar
  (veri.ts → isListesiBaglami: oturum + Operasyon modülü + RLS); istemcinin
  önizlemede gördüğü model sunucuya geri gönderilmez, her adımda yeniden
  üretilir. Gönderimde PDF önizlemenin OLUŞTURMA ANIYLA yeniden üretilir:
  üretici belirlenimci olduğu için ek, indirilen dosyanın bayt bayt aynısı
  (kabulde sha256 ile ölçülür) — veri arada değişmediyse.
*/

type Hata = { ok: false; hata: string };

function hataSonucu(e: unknown, ne: string): Hata {
  /* Oturum düştüyse getPanelContext girişe yönlendiriyor: o sinyal sonuç değil, geçmeli. */
  unstable_rethrow(e);
  if (e instanceof RaporHatasi) return { ok: false, hata: e.message };
  console.error(`[is-raporu] ${ne}`, e);
  return { ok: false, hata: `${ne}. Lütfen tekrar deneyin; sürerse destekle iletişime geçin.` };
}

export type KapsamSonucu =
  | { ok: true; donem: { bas: string; son: string; yazi: string }; kapsam: string[]; adaylar: RaporAdayi[]; alicilar: RaporAlicisi[] }
  | Hata;

export async function raporKapsamiAl(ham: unknown): Promise<KapsamSonucu> {
  try {
    const girdi = girdiyiTemizle(ham);
    const [k, alicilar] = await Promise.all([raporKapsami(girdi), raporAlicilari()]);
    return { ok: true, ...k, alicilar };
  } catch (e) {
    return hataSonucu(e, "Rapor kapsamı okunamadı");
  }
}

export type OnizlemeSonucu =
  | { ok: true; model: RaporModeli; pdf: { ad: string; boyut: number; sha256: string }; konu: string; mesaj: string }
  | Hata;

export async function raporOnizle(ham: unknown, aliciId: string | null): Promise<OnizlemeSonucu> {
  try {
    const girdi = girdiyiTemizle(ham);
    const { model, logo } = await raporModeliKur(girdi);
    const pdf = await raporPdf(model, logo);
    const alici = aliciId && kimlikMi(aliciId) ? (await raporAlicilari()).find((a) => a.id === aliciId) ?? null : null;
    return { ok: true, model, pdf: { ad: pdf.ad, boyut: pdf.veri.length, sha256: pdf.sha256 }, konu: varsayilanKonu(model), mesaj: varsayilanMesaj(model, alici?.ad ?? null) };
  } catch (e) {
    return hataSonucu(e, "Rapor hazırlanamadı");
  }
}

export type GonderimSonucu = { ok: true; alici: string; ek: { ad: string; boyut: number; sha256: string } } | Hata;

export async function raporGonder(ham: unknown, posta: { alici: string; konu: string; mesaj: string }): Promise<GonderimSonucu> {
  try {
    const girdi = girdiyiTemizle(ham);
    if (!girdi.olusturma) throw new RaporHatasi("Önce raporu önizleyin; gönderilen ek önizlenen raporun aynısıdır.");
    if (typeof posta?.alici !== "string" || !kimlikMi(posta.alici)) throw new RaporHatasi("Raporu iletmek için bir yönetici seçin.");
    const konu = String(posta.konu ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, KONU_SINIRI);
    const mesaj = String(posta.mesaj ?? "").trim().slice(0, MESAJ_SINIRI);
    if (!konu) throw new RaporHatasi("Konu boş olamaz.");
    if (!mesaj) throw new RaporHatasi("Mesaj boş olamaz.");
    /* Alıcı sunucuda, kurumun yöneticileri arasından çözülür; adres istemciden gelmez. */
    const alici = await raporAlicisiCoz(posta.alici);
    const { model, logo, hazirlayanEposta } = await raporModeliKur(girdi);
    const pdf = await raporPdf(model, logo);
    const sonuc = await epostaGonder({
      kime: [alici.eposta], konu, metin: mesaj, html: mesajHtml(mesaj),
      yanitAdresi: hazirlayanEposta ?? undefined,
      ekler: [{ ad: pdf.ad, tur: "application/pdf", veri: pdf.veri }],
    });
    if (!sonuc.ok) return { ok: false, hata: sonuc.hata };
    return { ok: true, alici: alici.ad, ek: { ad: pdf.ad, boyut: pdf.veri.length, sha256: pdf.sha256 } };
  } catch (e) {
    return hataSonucu(e, "Rapor gönderilemedi");
  }
}
