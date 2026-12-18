import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { kimlikMi } from "@/lib/kimlik";
import { belgeSablonuAdresi } from "@/lib/belge-sablonu-adresi";
import { onizlemeBelgesi, sablonVerisi } from "../veri";
import { SablonBelgesi } from "../sablon-belgesi";

/*
  Şablon önizlemesinin PDF'i: belgenin /pdf rotasıyla AYNI bileşen ve aynı
  yazdırma kipi (doc-print-overlay, PrintAutorun). Tarayıcının yazdırma
  penceresi açılır; kaydedilen dosya oluşacak belgenin PDF'iyle aynı
  düzendedir.
*/
export const metadata: Metadata = { title: "Şablon önizlemesi", robots: { index: false, follow: false } };

export default async function SablonPdf({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kaynak?: string; surum?: string }> }) {
  const { id } = await params;
  const { kaynak, surum } = await searchParams;
  const veri = await sablonVerisi(id);
  if (!veri) notFound();
  const secilenSurum = kimlikMi(surum) ? veri.surumler.find((v) => v.id === surum) ?? null : null;
  if (surum && !secilenSurum) notFound();
  const onizleme = await onizlemeBelgesi(veri.sablon.tur, kaynak, veri.kaynaklar);
  const backHref = belgeSablonuAdresi(id, "onizleme", { kaynak: onizleme.kaynakId, surum: secilenSurum?.id });
  return <SablonBelgesi belge={onizleme.belge} bloklar={secilenSurum ? secilenSurum.bloklar ?? [] : veri.sablon.taslak} mode="print" backHref={backHref} />;
}
