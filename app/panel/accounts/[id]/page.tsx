import { Yonlendir } from "../../finance/fn/yonlendir";
import { musteriAdresi } from "../../finance/fn/adresler";

/*
  ESKİ CARİ HESAP ADRESİ. Cari ekstre Finans → Müşteriler'in geniş müşteri
  çekmecesinde (09.12.2026); asıl yönlendirme next.config.ts'te, bu sayfa
  yedek. Eskiden /panel/finance/musteri/[id]?pencere=cari'ye sunucuda
  redirect() ediyordu; o sayfa da artık çekmeceye yönleniyor ve panel içi
  redirect() React #310 bırakıyordu.
*/
export default async function EskiCariAdresi({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Yonlendir hedef={musteriAdresi(id, "ekstre")} metin="Cari ekstre açılıyor…" />;
}
