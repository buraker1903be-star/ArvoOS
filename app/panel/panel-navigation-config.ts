import { isNavigationGroupHiddenForRole } from "@/lib/role-permissions";

export type PanelModule = {
  code: string;
  name: string;
  icon?: string | null;
};

export type NavigationGroup = {
  key: string;
  label: string;
  icon: string;
  codes: string[];
  preferredHref?: string;
  /**
   * Grubu kendi modül kodu kurumda yokken de açan modüller (Arşiv: crm).
   * Sayfanın modül kapısıyla AYNI kural olmalı (lib/panel-kabuk-yonlendirme
   * MODUL_KAPILARI): menüde görünen her şey açılmalı, açılan her şey
   * menüde görünmeli.
   */
  acanKodlar?: string[];
};

export const navigationGroups: NavigationGroup[] = [
  // Modül menüsü genel bakış sekmesini açar (operasyonla aynı). Panelin
  // diğer bağlantıları (/panel/crm talepler, /panel/finance cari) değişmez.
  { key: "crm", label: "CRM", icon: "C", codes: ["crm", "requests", "sales", "proposals", "contracts"], preferredHref: "/panel/crm/genel-bakis" },
  { key: "operations", label: "Operasyon", icon: "O", codes: ["operations", "tasks", "calendar", "workflows"], preferredHref: "/panel/operations" },
  { key: "finance", label: "Finans", icon: "F", codes: ["finance", "accounts", "banking", "billing", "payments", "e_invoice"], preferredHref: "/panel/finance/genel-bakis" },
  { key: "hr", label: "İnsan Kaynakları", icon: "İK", codes: ["hr"], preferredHref: "/panel/hr/genel-bakis" },
  /*
    Arşiv (17.12.2026, eski "Dokümanlar"/Belge Merkezi). Anahtar "documents"
    kaldı: rolün modül yetkisi (role_module_permissions), kişinin menü
    tercihleri ve kayıtlı gizlenen modüller bu anahtarla saklanıyor.
    Eskiden grup yalnızca kurumda "documents" modülü açıkken görünüyordu,
    sayfa ise "documents ya da crm" ile açılıyordu: CRM'i olup Belgeler
    modülü olmayan kurumda (önizleme tohumu dahil) menüde yoktu, adresle
    açılıyordu. Artık ikisi aynı kural (acanKodlar).
  */
  { key: "documents", label: "Arşiv", icon: "Ar", codes: ["documents", "files", "templates"], acanKodlar: ["crm"] },
  // Ayrı satılan modül (20261022092820): kurumda kapalıysa dock'ta yok.
  { key: "analitik", label: "Analitik", icon: "A", codes: ["analitik"], preferredHref: "/panel/analitik" },
  // Raporlar ayrı menü değil: Finans → Raporlar sekmesi (/panel/finance/raporlar).
];

export const normalizeModuleCode = (value: string) => value.replaceAll("-", "_").toLowerCase();

export function resolveNavigationGroups(modules: PanelModule[], role?: string, hiddenModuleKeys?: ReadonlySet<string>) {
  return navigationGroups
    .filter((group) => !role || !isNavigationGroupHiddenForRole(role, group.key, hiddenModuleKeys ?? new Set()))
    .map((group) => {
      const items = modules.filter((module) => group.codes.includes(normalizeModuleCode(module.code)));
      const acik = items.length > 0 || modules.some((module) => (group.acanKodlar ?? []).includes(normalizeModuleCode(module.code)));
      return { ...group, items, acik };
    });
}

export function resolveGroupHref(group: ReturnType<typeof resolveNavigationGroups>[number]) {
  if (group.preferredHref && group.items.some((item) => normalizeModuleCode(item.code) === group.key)) {
    return group.preferredHref;
  }
  const first = group.items[0];
  return first ? `/panel/${first.code}` : group.preferredHref ?? "/panel";
}
