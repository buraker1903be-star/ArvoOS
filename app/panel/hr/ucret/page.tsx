import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { ucretSekmeleri, ucretSekmesiCoz } from "@/lib/ik-sekmeleri";
import { UcretSekmeleri } from "../ik-sekmeleri";
import { MaaslarBolumu } from "./maaslar-bolumu";
import { HakedislerBolumu } from "./hakedisler-bolumu";
import { PrimKurallariBolumu } from "./prim-kurallari-bolumu";
import { PrimHesaplamaBolumu } from "./prim-hesaplama-bolumu";

export const metadata: Metadata = { title: "Ücret ve Hakediş" };

/*
  ÜCRET VE HAKEDİŞ (10.12.2026). Maaşlar, Hakedişler, Prim Kuralları ve
  Prim Hesaplama tek sayfanın sekmeleri; her sekme KENDİ yetkisiyle
  (lib/ik-sekmeleri). Eskiden Maaşlar ve Hakedişler ayrı menü öğeleriydi,
  ikisi de maaş yetkisine bağlıydı; prim kuralı ve aylık prim onayı yoktu
  (prim yalnızca personel kartındaki orandan birikiyordu).
  Yetkisi olmayan sekme istenirse 404 (eski /panel/hr/maaslar davranışı).
*/
export default async function UcretSayfasi({ searchParams }: { searchParams: Promise<{ sekme?: string; ay?: string; durum?: string; kaynak?: string; donem?: string; personel?: string; departman?: string; ekip?: string }> }) {
  const q = await searchParams;
  const { modules, yetkiler } = await getPanelContext();
  modulGerek(modules, "hr");
  const gorunen = ucretSekmeleri(yetkiler);
  const sekme = ucretSekmesiCoz(q.sekme, gorunen);
  if (!sekme) notFound();
  const sekmeler = <UcretSekmeleri gorunen={gorunen} secili={sekme} />;
  if (sekme === "maaslar") return <MaaslarBolumu ay={q.ay} durum={q.durum} sekmeler={sekmeler} />;
  if (sekme === "hakedisler") return <HakedislerBolumu durum={q.durum} kaynak={q.kaynak} sekmeler={sekmeler} />;
  if (sekme === "prim-kurallari") return <PrimKurallariBolumu sekmeler={sekmeler} ekip={q.ekip} />;
  return <PrimHesaplamaBolumu arama={{ donem: q.donem, personel: q.personel, departman: q.departman, ekip: q.ekip }} sekmeler={sekmeler} />;
}
