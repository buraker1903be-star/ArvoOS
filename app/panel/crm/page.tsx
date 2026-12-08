import { talepSayfasi, type TalepParametreleri } from "./talep-listesi";

/* Talepler listesi: gövde talep-listesi.tsx'te (sayfa ve kaydırdıkça gelen gruplar aynı işlevden, 08.12.2026). */
export default async function RequestsPage({ searchParams }: { searchParams: Promise<TalepParametreleri> }) {
  return talepSayfasi(await searchParams);
}
