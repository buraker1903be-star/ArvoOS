import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

const ANAHTAR = /^[A-Za-z0-9_-]{32,128}$/;

/*
  Geçersiz anahtar GERÇEK 404 (AGENTS.md → notFound() ve durum kodu):
  denetim yerleşimde, Suspense sınırından önce. Süresi dolan ya da iptal
  edilen bağlantı 404 değil — aday nedenini görür (sayfa).
*/
export default async function DocentlikFormuYerlesimi({ children, params }: { children: ReactNode; params: Promise<{ anahtar: string }> }) {
  const { anahtar } = await params;
  if (!ANAHTAR.test(anahtar)) notFound();
  const admin = createAdminClient();
  // Sunucu anahtarı yoksa karar sayfaya kalır: aday 404 değil "şu an açılamıyor" görmeli.
  if (!admin) return children;
  const { data, error } = await admin.rpc("arvo_docentlik_aday_formu", { p_anahtar: anahtar });
  if (error) throw new Error("Form okunamadı: " + error.message);
  if (!data) notFound();
  return children;
}
