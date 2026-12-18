"use client";

import { startTransition, useActionState, useEffect, useOptimistic, useRef, useState, type KeyboardEvent } from "react";
import { refreshCustomerFileMessages, sendCustomerFileMessage, type CustomerFileMessage, type CustomerMessageState } from "../../takip/actions";
import { SohbetGorunumu, type SohbetSatiri } from "@/app/panel/components/sohbet/sohbet-gorunumu";

/*
  PORTALIN MESAJLAR ÇEKMECESİ (15.12.2026). Görünüş iş detayındaki
  "Müşteri mesajları" çekmecesinin aynısı (SohbetGorunumu: konuşma
  listesi, balonlar, tarih ayraçları, altta sabit yazma alanı); erişim
  portalın kendi yolu: takip kodu + sendCustomerFileMessage /
  refreshCustomerFileMessages. Konuşma, dosyanın müşteriye açık
  yazışması — personelin iş detayında gördüğü konuşmanın kendisi.
  Eskiden portal /takip'in TakipSohbeti'ni kullanıyordu: kartın içinde
  kendi başlığı vardı (çekmecenin başlığıyla iki başlık), balonlar ve
  yazma kutusu --trk-* paletindeydi, gönderim ⌘/Ctrl + Enter'dı.
  /takip ekranı TakipSohbeti'yle kalıyor (panel CSS'i yüklemiyor).

  Davranış TakipSohbeti'nden: iyimser balon, 20 sn'de bir yenileme
  (sekme gizliyken yok), geçici hata yazışmayı boşaltmaz.
  Enter gönderir, Shift + Enter alt satır (paneldeki gibi).
*/
type Mesaj = CustomerFileMessage & { bekliyor?: boolean };

const BOS: CustomerMessageState = { error: null, success: null, messages: null };
const YENILEME_MS = 20000;
const istanbulGunu = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });

export function PortalSohbeti({ kod, ilkMesajlar, acik }: { kod: string; ilkMesajlar: CustomerFileMessage[]; acik: boolean }) {
  const [canli, setCanli] = useState<Mesaj[]>(ilkMesajlar);
  const [mesajlar, iyimserEkle] = useOptimistic(canli, (simdiki: Mesaj[], yeni: Mesaj) => [...simdiki, yeni]);
  const [durum, eylem, bekliyor] = useActionState(async (onceki: CustomerMessageState, veri: FormData) => {
    const govde = String(veri.get("body") ?? "").trim();
    if (govde.length >= 2 && govde.length <= 2000) {
      iyimserEkle({ sender_type: "customer", sender_name: "Siz", body: govde, created_at: new Date().toISOString(), bekliyor: true });
    }
    const sonraki = await sendCustomerFileMessage(onceki, veri);
    const taze = sonraki.messages;
    if (taze) startTransition(() => setCanli(taze));
    return sonraki;
  }, BOS);
  /* Ayraçlar için bugün: portal sonucu istemcide çiziliyor, sunucuyla hidrasyon farkı yok. */
  const [bugun] = useState(istanbulGunu);
  const listeRef = useRef<HTMLDivElement>(null);
  const alanRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /*
    HATADA MESAJ KORUNUR: React işlem formunu her sonuçta sıfırlıyor;
    sunucu reddettiğinde (kod geçersiz, bağlantı koptu) yazılan metin
    kayboluyordu. Gönderimde metin saklanır, hata gelirse geri yazılır.
  */
  const sonGonderilen = useRef("");

  useEffect(() => {
    const zamanlayici = window.setInterval(async () => {
      if (document.hidden) return;
      const yenilenen = await refreshCustomerFileMessages(kod);
      // Geçici bir hata boş liste döndürür; yazışmayı silmek yerine son hâl korunur.
      setCanli((simdiki) => (yenilenen.length || !simdiki.length ? yenilenen : simdiki));
    }, YENILEME_MS);
    return () => window.clearInterval(zamanlayici);
  }, [kod]);

  /* Açılışta ve her yeni mesajda en alta in. Çekmece kapalıyken liste görünmez; açılınca yeniden. */
  useEffect(() => {
    const liste = listeRef.current;
    if (!liste || !acik) return;
    liste.scrollTop = liste.scrollHeight;
  }, [mesajlar.length, acik]);

  useEffect(() => {
    if (durum.error && alanRef.current && !alanRef.current.value) alanRef.current.value = sonGonderilen.current;
  }, [durum]);

  const buyut = () => {
    const alan = alanRef.current;
    if (!alan) return;
    alan.style.height = "auto";
    alan.style.height = `${Math.min(alan.scrollHeight + alan.offsetHeight - alan.clientHeight, 160)}px`;
  };

  /* Enter gönderir; Shift + Enter alt satır; karakter birleştirme (IME) sürerken Enter seçimi onaylar. */
  const tusla = (olay: KeyboardEvent<HTMLTextAreaElement>) => {
    if (olay.key !== "Enter" || olay.shiftKey || olay.altKey) return;
    if (olay.nativeEvent.isComposing || olay.keyCode === 229) return;
    olay.preventDefault();
    if (!olay.currentTarget.value.trim() || bekliyor) return;
    formRef.current?.requestSubmit();
  };

  const satirlar: SohbetSatiri[] = mesajlar.map((m, i) => ({
    id: `${m.created_at}-${i}`,
    kendi: m.sender_type === "customer",
    ad: m.sender_type === "customer" ? "Siz" : m.sender_name,
    govde: m.body,
    zaman: m.created_at,
    silindi: Boolean(m.deleted),
    duzenlendi: Boolean(m.edited),
    bekliyor: Boolean(m.bekliyor),
  }));

  return (
    <SohbetGorunumu
      mesajlar={satirlar}
      bugun={bugun}
      etiket="Dosya mesajları"
      bos={{ baslik: "Henüz mesaj yok", metin: "Dosyanızla ilgili ilk sorunuzu aşağıdan iletebilirsiniz; yanıt bu ekranda görünür." }}
      listeRef={listeRef}
      canli
    >
      {durum.error ? <p className="opd-sohbet-hata" role="alert" id="prt-sohbet-hata">{durum.error}</p> : null}
      <form
        ref={formRef}
        className="opd-sohbet-yaz"
        action={eylem}
        data-gonderim-kilidi="kendi"
        onSubmit={(olay) => {
          const metin = alanRef.current?.value.trim() ?? "";
          if (metin.length < 2 || bekliyor) { olay.preventDefault(); return; }
          sonGonderilen.current = alanRef.current?.value ?? "";
          requestAnimationFrame(() => { if (alanRef.current) alanRef.current.style.height = "auto"; });
        }}
      >
        <input type="hidden" name="tracking_code" value={kod} />
        <textarea
          ref={alanRef} className="os5-metin" name="body" required minLength={2} maxLength={2000} rows={1}
          placeholder="Mesajınızı yazın…" aria-label="Mesajınız (ekibiniz panelde görür)"
          aria-describedby={durum.error ? "prt-sohbet-hata" : undefined}
          onInput={buyut} onKeyDown={tusla}
        />
        <button className="panel-primary" type="submit" disabled={bekliyor} aria-busy={bekliyor || undefined} title="Enter gönderir · Shift + Enter alt satır">
          {bekliyor ? "Gönderiliyor…" : "Gönder"}
        </button>
      </form>
    </SohbetGorunumu>
  );
}
