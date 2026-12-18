import { notFound } from "next/navigation";
import { sayacOku, sayacSifirla } from "@/scripts/onizleme/sayac";

/*
  ÖNİZLEME SORGU SAYACI UCU (14.12.2026, performans turu). GET okur,
  `?sifirla=1` önce okur sonra sıfırlar. Yalnızca önizlemede; canlıda 404.
*/
export const dynamic = "force-dynamic";

export async function GET(istek: Request) {
  if (process.env.ARVOOS_ONIZLEME !== "1") notFound();
  const sonuc = sayacOku();
  if (new URL(istek.url).searchParams.get("sifirla") === "1") sayacSifirla();
  return Response.json(sonuc, { headers: { "cache-control": "no-store" } });
}
