import type { Metadata } from "next";
import { kimlikMi } from "@/lib/kimlik";
import { notFound } from "next/navigation";
import { ContractDocument } from "@/app/_components/contract-document";
import { ProposalDocument } from "@/app/_components/proposal-document";
import { pdfFileName } from "@/app/_components/legal/format";
import { loadPanelDocument } from "../load";
import { arsivBelgeAdresi, arsivListeAdresi, belgeTuru } from "@/lib/arsiv-adresleri";

// Panelden A4/PDF: belge panel arayüzünün üstünde tam ekran açılır,
// yazdırmada panel çerçevesi tamamen gizlenir (document-styles.ts).
export async function generateMetadata({ params }: { params: Promise<{ tur: string; id: string }> }): Promise<Metadata> {
  const { tur, id } = await params;
  const type = belgeTuru(tur);
  /* Başlık işlevi bozuk değerde fırlatmıyor, tıpkı bilinmeyen türde
     olduğu gibi: sayfanın kendisi notFound() veriyor. */
  if (!kimlikMi(id) || !type) return { title: "Belge" };
  const document = await loadPanelDocument(type, id);
  return { title: document ? pdfFileName(document.type === "contract" ? "Sozlesme" : "Teklif", document.number) : "Belge", robots: { index: false, follow: false } };
}

export default async function DocumentPdfPage({ params }: { params: Promise<{ tur: string; id: string }> }) {
  const { tur, id } = await params;
  const type = belgeTuru(tur);
  /* Bozuk/kırpılmış kimlik "kayıt yok"tur: Postgres uuid olmayan değeri
     22P02 ile reddediyor ve sayfa onu çökme ekranına çeviriyordu. */
  if (!kimlikMi(id)) notFound();
  if (!type) notFound();
  const document = await loadPanelDocument(type, id);
  if (!document) notFound();
  const backHref = arsivBelgeAdresi(type, id, "preview");
  if (document.type === "contract") {
    return <ContractDocument kurum={document.kurum} sablon={document.sablon} workPlan={document.workPlan} addenda={document.addenda} row={document.row} audit={document.audit} auditAvailable={document.auditAvailable} verificationUrl={document.verificationUrl} verificationHash={document.verificationHash} mode="print" overlay backHref={backHref} />;
  }
  return <ProposalDocument kurum={document.kurum} sablon={document.sablon} row={document.row} decision={document.decision} verificationUrl={document.verificationUrl} mode="print" overlay backHref={backHref} />;
}
