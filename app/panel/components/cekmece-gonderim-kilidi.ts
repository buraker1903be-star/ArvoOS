"use client";

import { useEffect, useRef, type RefObject } from "react";
import { formBasaridaKapanir, formGoruntusuAl, formGoruntusunuGeriYaz, formSonucunuBekle, formSonucunuUnut, type FormGoruntusu, type IslemSonucu } from "./islem-sonucu";

/*
  ÇEKMECEDE ÇİFT KAYIT KİLİDİ — DÜĞMEDEN BAĞIMSIZ (11.12.2026).

  Ortak gönder düğmesi (gonder-dugmesi.tsx) işlem sürerken kendini
  kilitliyor; ama çekmecelerin bir kısmı düz `<button type="submit">`
  kullanıyor (CRM "Talebi kaydet", Ayarlar'ın metin ve hizmet çekmeceleri,
  kayıt menüsünün temsilci/kapatma formları…). Onlarda hızlı ikinci tıklama
  ya da Enter, aynı talebi ikinci kez açıyordu. Kilit bu yüzden ÇEKMECEDE:
  pencerenin içinden gelen gönderim, aynı form için önceki gönderim
  sonuçlanmadan ya da başarıyla kapanış beklenirken ikinci kez geçemez.

  Bitişi React söylüyor: `action` verilmiş bir form işlem bitince her
  sonuçta sıfırlanıyor (`reset` olayı) — düğme türünden bağımsız tek
  güvenilir "bitti" işareti. Sonuç o anda okunur (islem-sonucu.ts):
    - hata → kilit kalkar, formdaki değerler geri yazılır;
    - başarı ve çekmece kapanıyor → kilit, çekmece yeniden açılana kadar kalır;
    - mesajlı başarı ama bildirim YOK ya da gecikiyor → çekmeceyi kilit
      kapatır (aynı kurallarla: `basaridaAcikKal`, başka gönderimin geç
      başarısı), kilit kalır. Eskiden 2,5 sn bekleyip kilidi kaldırıyordu:
      kayıt oluştuğu hâlde çekmece açık ve kilitsiz kalıyor, ikinci tıklama
      ikinci kaydı açıyordu;
    - mesajsız başarı (çekmece bilerek açık kalır) / sonuç yok → kilit kalkar.

  Yalnızca React işlem formlarına uygulanır (istemcide çizilen işlem
  formunun `action` özniteliği React'in "javascript:throw …" işaretidir;
  çekmece portalla yalnızca istemcide çizildiği için içindeki her işlem
  formu bu biçimde). Kendi onSubmit'inde gönderimi KOŞULLU durduran form
  (ör. boş mesajı göndermeyen sohbet kutusu) `data-gonderim-kilidi="kendi"`
  yazar: durdurulan gönderimde React işlemi çalıştırmaz, sıfırlama olmaz ve
  kilit yalnızca güvenlik süresiyle kalkardı.
*/
const REACT_ISLEM_ISARETI = "javascript:throw new Error('A React form";
/* Sıfırlama hiç gelmezse (ör. işlem sırasında sayfa değişti) kilit en geç bu sürede kalkar; FlashToast'ın yoklama süresiyle aynı. */
const GUVENLIK_SURESI_MS = 15000;

type Durum = { tur: "isleniyor" | "kapaniyor"; goruntu: FormGoruntusu; zamanlayici: number };

export function gonderimKilidiUygulanirMi(form: HTMLFormElement, gonderen: HTMLElement | null) {
  if (form.dataset.gonderimKilidi === "kendi") return false;
  const hedef = gonderen?.getAttribute("formaction") ?? form.getAttribute("action") ?? "";
  return hedef.startsWith(REACT_ISLEM_ISARETI);
}

export function useCekmeceGonderimKilidi(pencereRef: RefObject<HTMLElement | null>, basaridaKapaniyor: () => boolean, pencereCizili: boolean, basariylaKapat: () => boolean) {
  const durumlar = useRef(new Map<HTMLFormElement, Durum>());
  const kapaniyorRef = useRef(basaridaKapaniyor);
  const kapatRef = useRef(basariylaKapat);
  useEffect(() => { kapaniyorRef.current = basaridaKapaniyor; kapatRef.current = basariylaKapat; });

  useEffect(() => {
    const pencere = pencereRef.current;
    if (!pencere) return;
    const kaldir = (form: HTMLFormElement) => {
      const durum = durumlar.current.get(form);
      if (durum) window.clearTimeout(durum.zamanlayici);
      durumlar.current.delete(form);
      form.removeAttribute("aria-busy");
    };
    const gonderim = (olay: SubmitEvent) => {
      const form = olay.target;
      if (!(form instanceof HTMLFormElement) || !gonderimKilidiUygulanirMi(form, olay.submitter)) return;
      if (durumlar.current.has(form)) {
        /* Yakalama evresinde durduruluyor: React'in belge düzeyindeki dinleyicisine hiç ulaşmaz. */
        olay.preventDefault();
        olay.stopImmediatePropagation();
        return;
      }
      formSonucunuUnut(form);
      const zamanlayici = window.setTimeout(() => kaldir(form), GUVENLIK_SURESI_MS);
      durumlar.current.set(form, { tur: "isleniyor", goruntu: formGoruntusuAl(form), zamanlayici });
      form.setAttribute("aria-busy", "true");
    };
    const sifirlandi = (olay: Event) => {
      const form = olay.target;
      if (!(form instanceof HTMLFormElement)) return;
      const durum = durumlar.current.get(form);
      if (!durum || durum.tur !== "isleniyor") return;
      /* `reset` olayı alanlar sıfırlanmadan ÖNCE yayılıyor; sonuç ve geri yazma
         React'in işlemesi (yerleşim etkileri dahil) bittikten sonra. */
      const uygula = (sonuc: IslemSonucu) => {
        if (durumlar.current.get(form) !== durum) return;
        if (sonuc === "hata") { formGoruntusunuGeriYaz(durum.goruntu); kaldir(form); return; }
        if (sonuc === "basari" && kapaniyorRef.current()) { durum.tur = "kapaniyor"; return; }
        if (sonuc === "basari" && formBasaridaKapanir(form) && kapatRef.current()) { durum.tur = "kapaniyor"; return; }
        kaldir(form);
      };
      /* Sonuç hemen okunamıyorsa kilit, bildirim gelene ya da bekleme süresi dolana kadar kalır (islem-sonucu.ts). */
      queueMicrotask(() => { void formSonucunuBekle(form).then(uygula); });
    };
    pencere.addEventListener("submit", gonderim, true);
    pencere.addEventListener("reset", sifirlandi, true);
    const kayitlar = durumlar.current;
    return () => {
      pencere.removeEventListener("submit", gonderim, true);
      pencere.removeEventListener("reset", sifirlandi, true);
      for (const form of [...kayitlar.keys()]) kaldir(form);
    };
  }, [pencereRef, pencereCizili]);

  /* Çekmece yeniden açılınca: önceki açılışın "kapanıyor" kilitleri kalkar. */
  return () => {
    for (const [form, durum] of [...durumlar.current]) {
      if (durum.tur !== "kapaniyor") continue;
      window.clearTimeout(durum.zamanlayici);
      durumlar.current.delete(form);
      form.removeAttribute("aria-busy");
    }
  };
}
