import { redirect } from "next/navigation";

/*
  ESKİ İŞ MALİYETİ ADRESİ. Maliyet detayı 08.12.2026'dan beri İş
  Maliyetleri sayfasında (/panel/finance/maliyetler) sağ çekmece; bu adres
  oraya yönleniyor ki paylaşılmış bağlantılar çalışmaya devam etsin.
*/
export default async function EskiMaliyetAdresi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/panel/finance/maliyetler?maliyet=${encodeURIComponent(`kalem:${id}`)}`);
}
