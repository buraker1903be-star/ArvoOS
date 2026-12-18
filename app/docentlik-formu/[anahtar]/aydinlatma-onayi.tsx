"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { AydinlatmaMetni } from "@/lib/docentlik/aydinlatma";
import type { AdayIslemDurumu } from "../actions";
import { AydinlatmaMetniGoster } from "./aday-formu";
import "./aday.css";

const BOS: AdayIslemDurumu = { durum: "bos", mesaj: null, eksikler: [], an: null };

function Devam() {
  const { pending } = useFormStatus();
  return <button type="submit" className="dfa-birincil" disabled={pending} aria-busy={pending}>{pending ? "Kaydediliyor…" : "Okudum, forma devam et"}</button>;
}

/*
  KVKK AYDINLATMASI · İLK EKRAN (14.12.2026). Aday bu ekranı geçmeden form
  alanları hiç çizilmez: aydınlatma veri toplanmadan ÖNCE yapılır (KVKK
  m.10). "Okudum" rıza değildir; açık rıza, kurum istiyorsa formun içinde
  AYRI bir düğmeyle verilir. Eskiden form doğrudan alanlarla açılıyordu.
*/
export function AydinlatmaOnayi({ kurum, metin, eylem }: { kurum: string; metin: AydinlatmaMetni; eylem: (onceki: AdayIslemDurumu, fd: FormData) => Promise<AdayIslemDurumu> }) {
  const [durum, gonder] = useActionState(eylem, BOS);
  return (
    <section className="dfa-adim-kart" aria-labelledby="dfa-aydinlatma-baslik">
      <h2 id="dfa-aydinlatma-baslik">Kişisel verilerinizin işlenmesi hakkında aydınlatma</h2>
      <p className="dfa-not">Bilgilerinizi girmeden önce {kurum} tarafından hazırlanan aydınlatma metnini okuyun. Bu metni okuduğunuzu onaylamak bir rıza beyanı değildir.</p>
      <AydinlatmaMetniGoster metin={metin} />
      {durum.mesaj ? <p className="dfa-uyari" data-ton="hata" role="alert">{durum.mesaj}</p> : null}
      <form action={gonder} className="dfa-aydinlatma-eylem">
        <Devam />
      </form>
    </section>
  );
}
