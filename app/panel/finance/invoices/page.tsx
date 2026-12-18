import { redirect } from "next/navigation";

// Eski adres: faturalar 08.12.2026'dan beri kendi sayfasında.
export default function FinanceRedirectPage() {
  redirect("/panel/finance/faturalar");
}
