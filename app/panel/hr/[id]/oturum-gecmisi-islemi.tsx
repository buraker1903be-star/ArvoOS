"use client";

import { kisiOturumGecmisiniAc } from "../oturumlar/oturum-gecmisi-cekmecesi";
import "./personel-detay.css";

/*
  Personel detayı → Genel Bakış → İşlemler: "Oturum geçmişini aç". Diğer
  işlemlerle aynı görünüm (.ik-islem). Panel hesabı olmayan personelde de
  görünür; çekmece "Bu personelin panel hesabı yok" der (gizlemek "neden
  yok" sorusunu cevapsız bırakırdı).
*/
export function OturumGecmisiIslemi({ personel, ad, children }: { personel: string; ad: string; children: React.ReactNode }) {
  return (
    <button type="button" className="ik-islem" aria-haspopup="dialog" data-islem="oturum-gecmisi" onClick={() => kisiOturumGecmisiniAc({ personel, ad })}>
      {children}
    </button>
  );
}
