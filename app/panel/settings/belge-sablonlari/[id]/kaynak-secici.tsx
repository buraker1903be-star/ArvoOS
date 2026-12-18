"use client";

import { Secim } from "@/app/panel/components/ui/secim";
import type { SablonTuru } from "@/lib/belge-sablonu";
import type { KaynakSecenegi } from "./veri";

/* Önizlemenin verisi hangi belgeden gelsin: adres değişkeni (?kaynak=), GET formu; seçince gönderilir. */
export function KaynakSecici({ kaynaklar, secili, tur }: { kaynaklar: KaynakSecenegi[]; secili: string | null; tur: SablonTuru }) {
  if (!kaynaklar.length) return null;
  return <form method="get" className="bt-kaynak">
    <Secim etiket={tur === "proposal" ? "Kaynak teklif" : "Kaynak sözleşme"} name="kaynak" defaultValue={secili ?? ""} otomatikGonder>
      {kaynaklar.map((k) => <option key={k.id} value={k.id}>{k.no}{k.baslik ? ` · ${k.baslik}` : ""}</option>)}
    </Secim>
  </form>;
}
