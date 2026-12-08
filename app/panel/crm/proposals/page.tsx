import { teklifSayfasi, type TeklifParametreleri } from "./teklif-listesi";

/* Teklifler listesi: gövde teklif-listesi.tsx'te (sayfa ve kaydırdıkça gelen gruplar aynı işlevden, 08.12.2026). */
export default async function ProposalsPage({ searchParams }: { searchParams: Promise<TeklifParametreleri> }) {
  return teklifSayfasi(await searchParams);
}
