"use client";

import { useSyncExternalStore } from "react";

/*
  ÖNİZLEME UYARISI KÜÇÜLTÜLEBİLİR (12.12.2026).

  Sağ alttaki uyarı kutusu (~420×75 px) Hedefler ve Prim Hesaplama
  tablolarının son sütununu ve satır "⋯" menüsünü örtüyordu. Kutu
  tıklamayı geçiriyordu (pointer-events:none) ama altındakini görmek
  mümkün değildi. Artık bir düğmeyle 32 px'lik bir işarete küçülüyor;
  tercih tarayıcıda saklanıyor (localStorage), sayfa değişince ve
  yenilemede küçük kalıyor.

  Erişilebilirlik: düğme gerçek bir <button>; aria-expanded metnin açık
  olup olmadığını, aria-controls metni söylüyor, etiketi her iki hâlde
  ne yapacağını söylüyor. Odak aynı düğmede kalıyor (öğe değişmiyor).
  Küçükken de "Önizleme" adı ekran okuyucuya düğmenin etiketiyle gidiyor.
*/
const ANAHTAR = "arvoos.onizleme.kucuk";
const OLAY = "arvoos-onizleme-kucuk";

function abone(bildir: () => void) {
  window.addEventListener("storage", bildir);
  window.addEventListener(OLAY, bildir);
  return () => { window.removeEventListener("storage", bildir); window.removeEventListener(OLAY, bildir); };
}
function oku() {
  try { return window.localStorage.getItem(ANAHTAR) === "1"; } catch { return false; }
}

export function OnizlemeSeritIstemci() {
  const kucuk = useSyncExternalStore(abone, oku, () => false);
  const degistir = () => {
    try { window.localStorage.setItem(ANAHTAR, kucuk ? "0" : "1"); } catch {}
    window.dispatchEvent(new Event(OLAY));
  };
  return (
    <div className="onizleme-serit" data-kucuk={kucuk ? "" : undefined}>
      <b aria-hidden={kucuk || undefined}>ÖNİZLEME</b>
      <span id="onizleme-serit-metin" role="status" hidden={kucuk}>
        Veriler örnek, yazma işlemleri SİMÜLASYON: onay, yayım, yanıt ve otomasyon hiçbir şey kaydetmiyor.
        Başarı bildirimi işlemin gerçekleştiği anlamına gelmez.
      </span>
      <button type="button" className="onizleme-serit-dugme" onClick={degistir}
        aria-expanded={!kucuk} aria-controls="onizleme-serit-metin"
        aria-label={kucuk ? "Önizleme uyarısını göster" : "Önizleme uyarısını küçült"}
        title={kucuk ? "Önizleme uyarısını göster" : "Önizleme uyarısını küçült"}>
        {kucuk ? (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8h.01M11 12h1v4h1" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 12h12" /></svg>
        )}
      </button>
    </div>
  );
}
