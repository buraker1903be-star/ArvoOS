import { redirect } from "next/navigation";
import { eskiBelgeAdresi } from "@/lib/arsiv-adresleri";

/*
  Eski Dokümanlar adresleri (17.12.2026). Asıl yönlendirme ara katmanda
  (lib/panel-eski-adresler.ts → eskiBelgeAdresi, gerçek 307): sayfadaki
  redirect() panelin Suspense sınırının altında kaldığı için doğrudan
  açılışta React #310 bırakıyordu. Bu sayfa yalnızca yedek: ara katman
  bir sebeple atlanırsa adres yine doğru Arşiv ekranına gider.
*/
export default async function EskiBelgeAdresi({ params, searchParams }: {
  params: Promise<{ yol?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ yol }, sorgu] = await Promise.all([params, searchParams]);
  const p = new URLSearchParams();
  for (const [ad, deger] of Object.entries(sorgu)) {
    for (const tek of Array.isArray(deger) ? deger : deger === undefined ? [] : [deger]) p.append(ad, tek);
  }
  const pathname = ["/panel/documents", ...(yol ?? []).map(encodeURIComponent)].join("/");
  redirect(eskiBelgeAdresi({ pathname, search: p.toString() }) ?? "/panel/arsiv/teklifler");
}
