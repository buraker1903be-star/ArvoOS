"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ceviriciKur, type Dil } from "@/lib/konsol-giris/dil";

/*
  ADRESİN #… KISMINDAKİ OTURUMU YAKALA (16.10.2026).

  Eski biçimli davet e-postasında düğme Supabase'in doğrulama adresine
  gidiyor ve davet (implicit akış) oturumu adresin #access_token=… kısmına
  koyup dönüyor. Sunucuda çalışan /auth/callback o kısmı göremediği için
  davetli buraya "bağlantı süresi dolmuş" diye düşüyordu — bağlantı
  aslında geçerliydi. Tarayıcı yönlendirmede #… kısmını korur; bu bileşen
  onu okuyup oturumu kurar ve şifre ekranına geçirir. Kanca yeni biçime
  geçince (doğrudan /auth/callback?token_hash=…) bu yol boşa düşer ama
  gönderilmiş eski e-postalar için kalır.

  30.11.2026: müşteri alanındaki ekran yeni kimlik düzenine (.kg-)
  geçti, yönetim konağındaki eski kartta (.login-) kaldı. Bileşen iki
  düzende de çalışmalı: `kimlik` verilirse bildirim .kg-bildirim'in
  data-ton'uyla, verilmezse eski sınıflarla çizilir. Metin dili de
  çağırandan gelir (müşteri ekranı iki dilli).
*/
export function HashOturumu({ kimlik = false, dil = "tr" }: { kimlik?: boolean; dil?: Dil }) {
  const [hata, setHata] = useState(false);
  const t = ceviriciKur(dil);
  const dogrulaniyor = t({ tr: "Bağlantınız doğrulanıyor…", en: "Verifying your link…" });

  useEffect(() => {
    const parca = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const access = parca.get("access_token");
    const refresh = parca.get("refresh_token");
    if (!access || !refresh) return;
    const tur = parca.get("type");
    // Jeton adres çubuğunda ve geçmişte kalmasın.
    window.history.replaceState(null, "", window.location.pathname);
    /* Sunucu bu adrese "süresi dolmuş" diye yönlendirmişti; bağlantı geçerli.
       Uyarının yerine "doğrulanıyor" yazılıyor (state değil: efektte eşzamanlı
       state değişimi ikinci bir çizime yol açıyor). */
    const uyari = document.querySelector<HTMLElement>("[data-sunucu-hatasi]");
    if (uyari) {
      if (kimlik) uyari.setAttribute("data-ton", "basari");
      else uyari.className = "login-success";
      uyari.setAttribute("role", "status");
      uyari.textContent = dogrulaniyor;
    }
    createClient().auth.setSession({ access_token: access, refresh_token: refresh }).then(({ error }) => {
      if (error) { uyari?.remove(); setHata(true); return; }
      window.location.replace(`/auth/set-password?next=%2Fpanel${tur === "recovery" ? "&tur=yenile" : ""}`);
    });
    /* Bağımlılıklar ilk çizimde sabit; efekt sayfa başına bir kez koşmalı. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!hata) return null;
  const metin = t({ tr: "Bağlantı doğrulanamadı. Aşağıdan yeni bir bağlantı isteyin.", en: "The link could not be verified. Request a new link below." });
  return kimlik ? (
    <div className="kg-bildirim" data-ton="hata" role="alert">{metin}</div>
  ) : (
    <div className="login-error" role="alert">{metin}</div>
  );
}
