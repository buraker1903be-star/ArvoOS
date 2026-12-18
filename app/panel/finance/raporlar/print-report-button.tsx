"use client";

import { Dugme } from "@/app/panel/components/ui";

/* Ortak Dugme (09.12.2026): eskiden elle yazılmış panel-secondary
   düğmesiydi, Finans’ın öteki eylemlerinden boyu ve köşesiyle ayrışıyordu. */

export function PrintReportButton() {
  return (
    <Dugme tur="ikincil" className="rpt-print-button" onClick={() => window.print()}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 9V3.5h10V9" />
        <rect x="3" y="9" width="18" height="8" rx="2.5" />
        <path d="M7 14h10v6.5H7Z" />
      </svg>
      Yazdır / PDF olarak kaydet
    </Dugme>
  );
}
