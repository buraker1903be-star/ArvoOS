/*
  Açık bir çekmece "arvo:action-success" olayında kapanmalı mı (05.12.2026)?
  Olay hangi gönderimin sonucu olduğunu taşımıyor. Çekmece açılmadan önce
  gönderilmiş ve sonucu gelmemiş bir form varken, bu açılışta çekmecenin
  içinden bir şey gönderilmediyse gelen başarı o ESKİ gönderime aittir:
  çekmece açık kalır (bkz. components/panel-drawer.tsx). Diğer her durumda
  eskisi gibi kapanır.
*/
export type CekmeceGonderimi = {
  /** Açılış anında: daha önce gönderilmiş ve başarısı henüz gelmemiş form vardı. */
  oncekiBekliyor: boolean;
  /** Bu açılışta çekmecenin içinden form gönderildi. */
  buAcilista: boolean;
};

export function basaridaKapanir(g: CekmeceGonderimi): boolean {
  return !(g.oncekiBekliyor && !g.buAcilista);
}
