"use client";

import { useState } from "react";
import { groupFeedByDay, type NotificationFeedItem } from "./feed";
import { BildirimGrubu, BildirimSatiri } from "./bildirim-satiri";
import { bildirimiOku, useOkunanlar } from "./bildirim-islemleri";

/*
  TAM SAYFA LİSTESİ (13.12.2026): çekmeceyle aynı satır ve aynı okundu
  işlemi (bildirim-islemleri.ts). Sayfa sunucuda süzüp sayfalıyor; bu
  bileşen yalnızca satırları çiziyor ve okundu işaretliyor. Okundu
  işlemi sunucuda sayfayı yeniler (revalidatePath): Okunmamış
  sekmesindeyken okunan satır yenilemeyle listeden çıkar.
*/
export function BildirimListesi({ ogeler, simdi }: { ogeler: NotificationFeedItem[]; simdi: number }) {
  const okunduMu = useOkunanlar();
  const [uyari, setUyari] = useState<string | null>(null);
  const oku = async (oge: NotificationFeedItem) => {
    if (okunduMu(oge)) return;
    const hata = await bildirimiOku(oge.id);
    if (hata) setUyari(hata);
  };
  return (
    <>
      {uyari ? <p className="bld-uyari" role="alert">{uyari}</p> : null}
      {groupFeedByDay(ogeler, simdi).map((grup) => (
        <BildirimGrubu key={grup.key} etiket={grup.label}>
          {grup.items.map((oge) => (
            <BildirimSatiri key={oge.id} oge={oge} okundu={okunduMu(oge)} simdi={simdi} onOkundu={() => void oku(oge)} onAc={() => void oku(oge)} />
          ))}
        </BildirimGrubu>
      ))}
    </>
  );
}
