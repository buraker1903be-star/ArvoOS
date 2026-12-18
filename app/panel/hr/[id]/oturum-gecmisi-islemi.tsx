"use client";

import { kisiOturumGecmisiniAc } from "../oturumlar/oturum-gecmisi-cekmecesi";
import "./personel-detay.css";

/*
  Personel detayı → Genel Bakış → İşlemler: "Oturum geçmişini aç". Diğer
  işlemlerle aynı görünüm (.ik-islem). Panel hesabı olmayan personelde de
  görünür; çekmece "Bu personelin panel hesabı yok" der (gizlemek "neden
  yok" sorusunu cevapsız bırakırdı).
*/
/* bicim "dugme" (16.12.2026): Erişim ve Yetkiler → Panel hareketleri kartında panelin ikincil düğmesi; aynı çekmece. */
export function OturumGecmisiIslemi({ personel, ad, children, bicim = "islem" }: { personel: string; ad: string; children: React.ReactNode; bicim?: "islem" | "dugme" }) {
  return (
    <button type="button" className={bicim === "dugme" ? "panel-secondary" : "ik-islem"} aria-haspopup="dialog" data-islem="oturum-gecmisi" onClick={() => kisiOturumGecmisiniAc({ personel, ad })}>
      {children}
    </button>
  );
}
