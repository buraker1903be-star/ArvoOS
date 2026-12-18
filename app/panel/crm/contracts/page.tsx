import { sozlesmeSayfasi, type SozlesmeParametreleri } from "./sozlesme-listesi";

/* Sözleşmeler listesi: gövde sozlesme-listesi.tsx'te (sayfa ve kaydırdıkça gelen gruplar aynı işlevden, 08.12.2026). */
export default async function ContractsPage({ searchParams }: { searchParams: Promise<SozlesmeParametreleri> }) {
  return sozlesmeSayfasi(await searchParams);
}
