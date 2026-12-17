/*
  ÇALIŞMA ALANI SEÇİMİ — tek yerde (17.12.2026, performans turu 3).

  Panel bağlamı (lib/panel-context.ts) çerezdeki kurumu, çerez yoksa
  varsayılanı seçiyor. Ara katman da ilk ziyarette çerezi bu varsayılanla
  yazıyor (lib/supabase/proxy.ts). İkisi ayrı yazılırsa ara katman bir
  kurumu çereze yazar, bağlam başka bir kurumu "varsayılan" sayar ve
  kullanıcı ilk sayfadan sonra kurum değiştirmiş gibi olur. Bu yüzden
  kural burada; Next/Supabase'e dokunmuyor, birim testli
  (tests/unit/calisma-alani-secimi.test.ts).

  Çerez YETKİ VERMEZ: bağlam her istekte çerezdeki kurumu kullanıcının
  üyelikleri arasında arıyor; üyesi olmadığı bir kurum yazılmışsa
  varsayılana düşüyor.
*/

export const WORKSPACE_COOKIE = "arvo_workspace_v2";

/** Çerez bir yıl; değeri bağlam her istekte üyelikle yeniden doğruluyor. */
export const CALISMA_ALANI_CEREZ_OMRU = 60 * 60 * 24 * 365;

export type CalismaAlaniAdayi = { organization_id: string; slug: string };

/**
  Çerez yokken seçilecek kurum: akademikmerkez, sonra Arvo'nun kendi
  kurumu, sonra ilk üyelik. Yönetim alan adındaki zorlama (Arvo kurumu)
  ve çerezdeki seçim bağlamın kendi işi; burada yalnızca varsayılan.
*/
export function varsayilanCalismaAlani<T extends CalismaAlaniAdayi>(adaylar: readonly T[]): T | undefined {
  return adaylar.find((a) => a.slug === "akademikmerkez")
    ?? adaylar.find((a) => a.slug === "arvo-os")
    ?? adaylar[0];
}

/**
  Ara katman ilk ziyarette çerezi yazmalı mı? Yalnızca panel yolunda,
  oturum varken ve çerez yokken. Yönetim alan adında yazılmaz (orada
  bağlam kurumu zorla Arvo'nunki yapıyor, çerez app alan adındaki
  seçimi değiştirmemeli). Kurum alan adında da yazılmaz: orada çerezi
  alan adının kurumuyla ara katmanın kendi kuralı yazıyor.
*/
export function ilkZiyaretCereziGerekirMi(x: {
  yol: string; oturumVar: boolean; cerezVar: boolean; yonetimHostu: boolean; kurumAlanAdi: boolean;
}): boolean {
  if (!x.oturumVar || x.cerezVar || x.yonetimHostu || x.kurumAlanAdi) return false;
  return x.yol === "/panel" || x.yol.startsWith("/panel/");
}

/** Çerezin yazım seçenekleri: /api/varlik ve ara katmanın ilk ziyaret çerezi aynısını yazar. */
export function calismaAlaniCerezSecenekleri(uretim: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure: uretim, path: "/", maxAge: CALISMA_ALANI_CEREZ_OMRU };
}

/**
  Ara katmanın ilk ziyarette yazacağı kurum: kullanıcının çalışma
  alanlarından varsayılan. Okuma düşerse ya da üyelik yoksa null — çerez
  yazılmaz ve panel bağlamı eskisi gibi kendi yavaş yolundan seçer
  (geçici bir hata kullanıcıyı panelden atmamalı).
*/
export async function ilkZiyaretKurumuOku(oku: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<string | null> {
  try {
    const { data, error } = await oku();
    if (error || !Array.isArray(data)) return null;
    return varsayilanCalismaAlani(data as CalismaAlaniAdayi[])?.organization_id ?? null;
  } catch {
    return null;
  }
}
