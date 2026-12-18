import { getPanelContext } from "@/lib/panel-context";
import { assertModuleAccess } from "@/lib/role-permissions";

/* Arşiv (eski Belge Merkezi): rolün "Arşiv" (documents) modül yetkisi.
   Kurumda modülün açık olması sayfalarda (documents ya da crm). */
export default async function ArsivLayout({ children }: { children: React.ReactNode }) {
  const { membership, hiddenModuleKeys } = await getPanelContext();
  assertModuleAccess(membership.role, "/panel/arsiv", hiddenModuleKeys);
  return children;
}
