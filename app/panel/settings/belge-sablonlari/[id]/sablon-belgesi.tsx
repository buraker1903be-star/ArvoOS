import type { ReactNode } from "react";
import { ContractDocument } from "@/app/_components/contract-document";
import { ProposalDocument } from "@/app/_components/proposal-document";
import type { PanelDocument } from "@/app/panel/documents/[type]/[id]/load";
import type { SablonBlogu } from "@/lib/belge-sablonu";

/*
  Tasarımcının önizlemesi ve PDF'i belgenin KENDİ bileşeniyle çizilir
  (panel önizlemesi, /pdf ve müşteri sayfasıyla aynı): şablonun A4'te
  nasıl görüneceğini ayrı bir taklit değil, oluşacak belgenin kendisi
  gösterir. Erişim kaydı yazılmaz (logDocumentId yok): bu bir belge açılışı
  değil, şablon önizlemesi.
*/
export function SablonBelgesi({ belge, bloklar, mode = "screen", backHref, notice }: { belge: PanelDocument; bloklar: SablonBlogu[]; mode?: "screen" | "print"; backHref?: string; notice?: ReactNode }) {
  const print = mode === "print";
  const not = typeof notice === "string" ? notice : null;
  if (belge.type === "contract") {
    return <ContractDocument kurum={belge.kurum} sablon={bloklar} workPlan={belge.workPlan} addenda={belge.addenda} row={belge.row} audit={belge.audit} auditAvailable={belge.auditAvailable} verificationUrl={belge.verificationUrl} verificationHash={belge.verificationHash} mode={mode} overlay={print} backHref={backHref} notice={not} />;
  }
  return <ProposalDocument kurum={belge.kurum} sablon={bloklar} row={belge.row} decision={belge.decision} verificationUrl={belge.verificationUrl} mode={mode} overlay={print} backHref={backHref} notice={not} />;
}
