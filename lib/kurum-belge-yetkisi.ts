import type { SupabaseClient } from "@supabase/supabase-js";
import { etkinYetkiler } from "@/lib/yetkiler";

/*
  KURUMSAL BELGEYE KİM ERİŞİR (30.11.2026).

  Ürün köprüsünün `org_billing` ucu kurumun ödemelerini, proformalarını
  ve FATURA PDF'lerini döndürüyor. 26.10.2026'dan beri yetki kararı
  ÜRÜN TARAFINDAYDI: "çağıran kullanıcının o kurumun yöneticisi
  olduğunu ArvoLab doğruluyor; burası paylaşılan anahtarla korunuyor."
  Yani ArvoOS, gövdede gelen `organizationId`'yi doğrulamadan o kurumun
  bütün finans belgelerini veriyordu — anahtarı taşıyan bir çağıran
  (ya da üründeki bir hata) başka kurumun belgelerini isteyebilirdi.

  Kurum sahibinin kuralı: kurumsal belgeye YALNIZCA kurum yöneticisi
  erişir. Karar artık ArvoOS'ta da veriliyor ve ürünün söylediğine
  güvenilmiyor (AGENTS.md: yetki üç yerde, "service_role istemcisi
  RLS'i atlar, kullanan yol yetkiyi kendisi doğrulamalı").

  KİMLİK EŞLEŞMESİ: ArvoOS kurumun üyelerini ArvoLab'a KENDİ auth
  kimlikleriyle gönderiyor (lib/arvolab.ts · pushArvolabMembers), yani
  köprüdeki `userId` ArvoOS'taki `auth.users.id`. Üyelik ve yetki bu
  kimlikle okunabiliyor.

  YETKİ ROL LİSTESİYLE DEĞİL YETENEK ANAHTARIYLA (AGENTS.md): panelde
  "Abonelik ve faturalama" bölümünü açan yetki `finance.lisans.yonet`;
  kurum bunu Ayarlar → Yetkilendirme'den rol ve kişi düzeyinde
  değiştirebiliyor. Kurum Sahibi hiçbir koşulda kısıtlanamaz
  (etkinYetkiler).
*/
export const KURUM_BELGE_YETKISI = "finance.lisans.yonet";

export type BelgeYetkisi = { acik: true } | { acik: false; neden: "uye_degil" | "yetki_yok" | "okunamadi" };

export type YetkiKurali = { capability_key: string; allowed: boolean };

/*
  KARAR SAF (testi tests/unit/kurum-belge-yetkisi.test.ts). Okuma
  aşağıdaki işlevde; burada yalnızca "bu girdiyle kim görebilir".
*/
export function belgeKarari(girdi: {
  /** Okuma düştüyse true: "yetkisi var" demek DEĞİL, kapalı. */
  okunamadi?: boolean;
  uyelik: { role: string | null; is_active: boolean | null } | null;
  rolKurallari?: readonly YetkiKurali[];
  kisiKurallari?: readonly YetkiKurali[];
}): BelgeYetkisi {
  if (girdi.okunamadi) return { acik: false, neden: "okunamadi" };
  if (!girdi.uyelik || girdi.uyelik.is_active === false) return { acik: false, neden: "uye_degil" };
  const rol = String(girdi.uyelik.role ?? "");
  if (!rol) return { acik: false, neden: "uye_degil" };
  /* Kurum Sahibi kısıtlanamaz (lib/yetkiler · etkinYetkiler). */
  if (rol === "owner") return { acik: true };
  const yetkiler = etkinYetkiler({
    rol,
    rolKurallari: girdi.rolKurallari ?? [],
    kisiKurallari: girdi.kisiKurallari ?? [],
  });
  return yetkiler.has(KURUM_BELGE_YETKISI) ? { acik: true } : { acik: false, neden: "yetki_yok" };
}

export async function kurumBelgeYetkisi(
  admin: SupabaseClient,
  organizationId: string,
  userId: string,
): Promise<BelgeYetkisi> {
  const { data: uyelik, error } = await admin.from("organization_memberships")
    .select("role,is_active").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  /*
    OKUNAMAMAK "YETKİSİ VAR" DEMEK DEĞİL. Burada açık geçmek, geçici bir
    veritabanı arızasında başka kurumun faturalarını göndermek olurdu;
    belge erişiminde kapalı kalmak doğru taraf.
  */
  if (error) {
    console.error("[kopru] kurum üyeliği okunamadı", organizationId, error.message);
    return belgeKarari({ okunamadi: true, uyelik: null });
  }
  const satir = uyelik as { role: string | null; is_active: boolean | null } | null;
  const onKarar = belgeKarari({ uyelik: satir });
  /* Kurum Sahibi ya da üye değil: kural kuralları okumaya gerek yok. */
  if (onKarar.acik || onKarar.neden === "uye_degil") return onKarar;

  const rol = String(satir?.role ?? "");
  const [rolKurallari, kisiKurallari] = await Promise.all([
    admin.from("role_capability_permissions").select("capability_key,allowed")
      .eq("organization_id", organizationId).eq("role", rol),
    admin.from("member_capability_permissions").select("capability_key,allowed")
      .eq("organization_id", organizationId).eq("user_id", userId),
  ]);
  if (rolKurallari.error || kisiKurallari.error) {
    console.error("[kopru] yetki kuralları okunamadı", organizationId, (rolKurallari.error ?? kisiKurallari.error)!.message);
    return belgeKarari({ okunamadi: true, uyelik: satir });
  }
  return belgeKarari({
    uyelik: satir,
    rolKurallari: (rolKurallari.data ?? []) as YetkiKurali[],
    kisiKurallari: (kisiKurallari.data ?? []) as YetkiKurali[],
  });
}
