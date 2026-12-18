"use server";

import { getPanelContext } from "@/lib/panel-context";
import { assertYetki } from "@/lib/yetkiler";
import { assertCrmAccess } from "./customer-history-query";
import { musteriAra, type MusteriAramaSonucu } from "./musteri-sorgu-sunucu";

/*
  TALEPLER ÇEKMECESİNDEKİ "MÜŞTERİ SORGULA" (02.12.2026).

  YETKİ İKİ KATMANLI. (1) Kim sorgulayabilir: crm.musteri.sorgula yeteneği
  (düğme de aynı yeteneğe bağlı, Ayarlar → Yetkilendirme). (2) Neyi görür:
  kendi kayıt sınırı — arama musteri-sorgu-sunucu.ts'te kullanıcının
  oturumuyla, RLS içinde; yeteneği olsa da kayıt erişimi kısıtlı kullanıcı
  yalnızca kendine atanmış kayıtları görür ve sayar. Yeteneğin katalogdaki
  `rlsBagli` işareti tam bunu söylüyor: yetenek kısıtlayabilir, RLS'in
  izin verdiğinden fazlasını açamaz (AGENTS.md).

  Arama metni POST gövdesinde (URL'ye kişisel veri yazılmaz).
*/

export type MusteriSorguYaniti = ({ ok: true } & MusteriAramaSonucu) | { ok: false; message: string };

const isControlFlowSignal = (error: unknown) =>
  Boolean(error && typeof error === "object" && "digest" in error && typeof (error as { digest?: unknown }).digest === "string");

export async function musteriSorgula(girdi: string): Promise<MusteriSorguYaniti> {
  try {
    const context = await getPanelContext();
    assertCrmAccess(context);
    assertYetki(context.yetkiler, "crm.musteri.sorgula");
    return { ok: true, ...(await musteriAra(context, typeof girdi === "string" ? girdi : "")) };
  } catch (error) {
    if (isControlFlowSignal(error)) throw error; // oturum düştüyse girişe yönlendirme
    console.error("[musteri-sorgu]", error);
    const yetki = error instanceof Error && /erişim|yetki/i.test(error.message);
    return { ok: false, message: yetki ? (error as Error).message : "Sorgu şu an yapılamadı. Bağlantınızı kontrol edip tekrar deneyin." };
  }
}
