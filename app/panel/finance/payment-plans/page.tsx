import { redirect } from "next/navigation";

// Eski adres: taksitler ve tahsilatlar 08.12.2026'dan beri Tahsilatlar sayfasında.
export default function FinanceRedirectPage() {
  redirect("/panel/finance/tahsilatlar");
}
