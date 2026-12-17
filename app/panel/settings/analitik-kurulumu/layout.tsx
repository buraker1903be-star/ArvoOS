import { getPanelContext } from "@/lib/panel-context";
import { modulGerek, yetkiGerek } from "@/lib/modul-kapisi";
import { assertModuleAccess } from "@/lib/role-permissions";

/*
  AYARLAR → ANALİTİK KURULUMU KAPISI (17.12.2026). Analitik yerleşiminin
  (app/panel/analitik/layout.tsx) kapısıyla aynı sıra: modül açık mı, rol
  bölüme girebiliyor mu, sonra YETKİ — burada görme değil analitik.yonet.
  Ayarlar menüsü bölümü aynı kuralla gizliyor (lib/ayarlar-gezinme.ts);
  bu kapı adresi elle yazana karşı sunucu katmanı. Doğrudan açılışta aynı
  karar ara katmanda gerçek 307 olarak verilir (lib/panel-kabuk-yonlendirme.ts,
  Suspense sınırının üstü); buradaki çağrı panel içi geçiş için.
*/
export default async function AnalitikKurulumuYerlesimi({ children }: { children: React.ReactNode }) {
  const { membership, hiddenModuleKeys, modules, izin } = await getPanelContext();
  modulGerek(modules, "analitik");
  assertModuleAccess(membership.role, "/panel/analitik", hiddenModuleKeys);
  yetkiGerek(izin("analitik.yonet"), "analitik");
  return <>{children}</>;
}
