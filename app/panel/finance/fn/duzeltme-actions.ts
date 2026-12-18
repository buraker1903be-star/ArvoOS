"use server";

import { runPanelAction } from "@/lib/panel-action";
import { duzeltmeCoz, formDegerleri, gerekceDenetle } from "@/lib/finans/duzeltme";
import { baglam, finansKaydiniDuzelt, finansKaydiniSil } from "./duzeltme-sunucu";

/* Finans listelerinin Düzenle / Sil çekmecesinin işlemleri (fn/duzeltme-cekmecesi.tsx). Kural: fn/duzeltme-sunucu.ts. */

function kimlikOku(f: FormData) {
  const k = duzeltmeCoz(String(f.get("kayit") ?? ""));
  if (!k) throw new Error("Kayıt seçilmedi.");
  return k;
}

async function duzelt__impl(f: FormData) {
  const { tur, id } = kimlikOku(f);
  const c = await baglam(tur, "duzelt");
  const g = gerekceDenetle(f.get("gerekce"));
  if (g.hata) throw new Error(g.hata);
  const pdfVar = f.get("pdf") === "1";
  const { degerler, hata: alanHatasi } = formDegerleri(tur, (ad) => f.get(ad), pdfVar);
  if (alanHatasi) throw new Error(alanHatasi);
  await finansKaydiniDuzelt(c, tur, id, degerler, g.gerekce);
}

async function sil__impl(f: FormData) {
  const { tur, id } = kimlikOku(f);
  const c = await baglam(tur, "sil");
  const g = gerekceDenetle(f.get("gerekce"));
  if (g.hata) throw new Error(g.hata);
  await finansKaydiniSil(c, tur, id, g.gerekce);
}

export async function finansKaydiDuzelt(f: FormData) { return runPanelAction(() => duzelt__impl(f), "Kayıt düzeltildi"); }
export async function finansKaydiSil(f: FormData) {
  const iptal = String(f.get("kayit") ?? "").startsWith("gider:");
  return runPanelAction(() => sil__impl(f), iptal ? "Gider iptal edildi" : "Kayıt silindi");
}
