"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Dugme } from "../components/ui";
import { icAdresOku, icAdresYaz, useKayitIci } from "../components/kayit-gezinme";
import { yorumGonder } from "./actions";
import "./yorum-yaz-alani.css";

/*
  YORUM YAZ (02.12.2026, detayın Yorumlar sekmesi). Üstte yazma alanı,
  "Yalnızca ekibiniz görür" ve "Yorumu gönder".

  • Gönderim onSubmit + geçişle: form `action`'ı başarısız gönderimde de
    formu sıfırlıyordu ve yazılan yorum kayboluyordu. Taslak yalnızca
    sunucu "gönderildi" deyince boşalıyor.
  • Dişli / satır sağ tık → "Yorum yap": liste ?sekme=yorumlar&yorum=1 ile
    gelir, detayın kendi menüsü "crm:yorum-odak" olayını yayar; ikisinde
    de odak bu alana gelir (adresteki yorum=1 bir kez okunup silinir).
*/
export function YorumYazAlani({ opportunityId, contextType, contextId, yazar, basHarf }: {
  opportunityId: string;
  contextType: "request" | "proposal" | "contract" | "operation";
  contextId: string;
  yazar: string;
  basHarf: string;
}) {
  const [metin, setMetin] = useState("");
  const [hata, setHata] = useState<string | null>(null);
  const [gonderiliyor, baslat] = useTransition();
  const alan = useRef<HTMLTextAreaElement>(null);

  const kayitIci = useKayitIci();
  useEffect(() => {
    /*
      Odak birkaç kez denenir: listeden gelişte Next gezinmesi bitince odağı
      sayfa gövdesine alıyor, detayın menüsünde ise sekme paneli bir sonraki
      çizimde görünür oluyor. Tek bir erken focus() iki durumda da boşa
      düşüyordu (kabulde ölçüldü: odak body'de kalıyordu).
    */
    const odakla = () => {
      for (const gecikme of [60, 300, 800]) {
        window.setTimeout(() => {
          const oge = alan.current;
          if (!oge || document.activeElement === oge || oge.offsetParent === null && gecikme < 800) return;
          oge.focus({ preventScroll: true });
          oge.scrollIntoView({ block: "center" });
        }, gecikme);
      }
    };
    /* Kayıt çekmecesinde ?yorum=1 kaydın kendi adresinde (kayit_ac). */
    if (icAdresOku(kayitIci).searchParams.get("yorum") === "1") {
      odakla();
      icAdresYaz(kayitIci, (adres) => adres.searchParams.delete("yorum"));
    }
    window.addEventListener("crm:yorum-odak", odakla);
    return () => window.removeEventListener("crm:yorum-odak", odakla);
  }, [kayitIci]);

  return (
    <form
      className="crm-internal-comment-form yorum-yaz"
      onSubmit={(olay) => {
        olay.preventDefault();
        const veri = new FormData(olay.currentTarget);
        setHata(null);
        /* Sunucu reddederse bildirim zaten çıkıyor (runPanelAction); bağlantı koparsa istisna burada yakalanıp taslak korunuyor. */
        baslat(async () => {
          try {
            if (await yorumGonder(veri)) setMetin("");
          } catch {
            setHata("Yorum gönderilemedi; yazdığınız korundu. Bağlantıyı kontrol edip yeniden deneyin.");
          }
        });
      }}
    >
      <input type="hidden" name="opportunity_id" value={opportunityId} />
      <input type="hidden" name="context_type" value={contextType} />
      <input type="hidden" name="context_id" value={contextId} />
      <div className="crm-internal-comment-composer-avatar" aria-hidden="true">{basHarf}</div>
      <div className="crm-internal-comment-composer">
        <label htmlFor={`yorum-yaz-${contextId}`} className="yorum-yaz-etiket">Yorum yaz</label>
        <textarea
          ref={alan}
          id={`yorum-yaz-${contextId}`}
          name="body"
          required
          maxLength={4000}
          value={metin}
          onChange={(o) => setMetin(o.target.value)}
          aria-describedby={`yorum-yaz-ipucu-${contextId}`}
          placeholder={`${yazar}: müşteriyle ne konuşuldu, bir sonraki adım ne?`}
        />
        {hata ? <p className="yorum-yaz-hata" role="alert">{hata}</p> : null}
        <div>
          <small id={`yorum-yaz-ipucu-${contextId}`}>Yalnızca ekibiniz görür</small>
          <Dugme type="submit" yukleniyor={gonderiliyor} disabled={gonderiliyor || !metin.trim()}>{gonderiliyor ? "Gönderiliyor…" : "Yorumu gönder"}</Dugme>
        </div>
      </div>
    </form>
  );
}
