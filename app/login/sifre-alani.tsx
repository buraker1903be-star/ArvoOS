"use client";

import { useId, useState } from "react";
import { ceviriciKur, type Dil } from "@/lib/konsol-giris/dil";
import { GozKapaliSimgesi, GozSimgesi } from "./simgeler";

/*
  ŞİFRE ALANI: etiket, kutu ve kutunun içinde göster/gizle (30.11.2026).

  Giriş formunda satır içi yazılıydı; şifre belirleme ekranı müşteri
  tarafında aynı düzene geçince iki kutuyla daha gerekti. Üç kopya
  yerine tek bileşen. İşaretleme giriş formundakiyle aynı (ArvoLab
  ui/sifre-girdisi.tsx, commit b3fab7a4): düğme aria-pressed taşır ve
  kutuyu aria-controls ile işaret eder; ekran okuyucu "göster" ile
  "gizle"yi etiketinden ayırır.

  `name` ve `autoComplete` çağırandan gelir ve DEĞİŞTİRİLMEZ: parola
  yöneticisi kaydı "current-password" / "new-password" ayrımına bakıyor.
*/
export default function SifreAlani({
  dil,
  name,
  etiket,
  autoComplete,
  yerTutucu,
  hataVar = false,
  minLength,
}: {
  dil: Dil;
  name: string;
  etiket: string;
  autoComplete: "current-password" | "new-password";
  yerTutucu?: string;
  hataVar?: boolean;
  minLength?: number;
}) {
  const t = ceviriciKur(dil);
  const [goster, setGoster] = useState(false);
  const kimlik = useId();
  return (
    <div className="kg-alan">
      <label className="kg-etiket" htmlFor={kimlik}>
        {etiket}
        <span className="kg-zorunlu" aria-hidden="true">*</span>
      </label>
      <div className="kg-sifre-kap">
        <input
          id={kimlik}
          name={name}
          type={goster ? "text" : "password"}
          className="kg-girdi"
          autoComplete={autoComplete}
          placeholder={yerTutucu}
          minLength={minLength}
          aria-invalid={hataVar ? true : undefined}
          required
        />
        <button
          type="button"
          className="kg-sifre-dugme"
          aria-pressed={goster}
          aria-controls={kimlik}
          aria-label={goster ? t({ tr: "Şifreyi gizle", en: "Hide password" }) : t({ tr: "Şifreyi göster", en: "Show password" })}
          onClick={() => setGoster((onceki) => !onceki)}
        >
          {goster ? <GozKapaliSimgesi size={18} strokeWidth={1.9} /> : <GozSimgesi size={18} strokeWidth={1.9} />}
        </button>
      </div>
    </div>
  );
}
