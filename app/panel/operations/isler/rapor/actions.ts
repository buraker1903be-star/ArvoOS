"use server";

import { unstable_rethrow } from "next/navigation";
import { RaporHatasi, raporKapsami, type RaporAdayi } from "./veri";

/*
  Rapor Hazırla çekmecesinin aday listesi (17.12.2026). Bağlamı ve yetkiyi
  veri.ts kurar (oturum + Operasyon modülü + RLS + liste süzgeci). Yanıt
  yalnızca kimlik, müşteri, iş adı ve güncel adım taşır; finansal alan yok.
*/
export type KapsamSonucu = { ok: true; kapsam: string[]; adaylar: RaporAdayi[] } | { ok: false; hata: string };

export async function raporKapsamiAl(suzgec: unknown): Promise<KapsamSonucu> {
  try {
    return { ok: true, ...(await raporKapsami(suzgec)) };
  } catch (e) {
    /* Oturum düştüyse getPanelContext girişe yönlendiriyor: o sinyal sonuç değil, geçmeli. */
    unstable_rethrow(e);
    if (e instanceof RaporHatasi) return { ok: false, hata: e.message };
    console.error("[is-raporu] kapsam okunamadı", e);
    return { ok: false, hata: "Rapor için işler okunamadı. Lütfen tekrar deneyin; sürerse destekle iletişime geçin." };
  }
}
