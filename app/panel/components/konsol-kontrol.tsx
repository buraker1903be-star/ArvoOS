"use client";

import Link from "next/link";
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { kAciklamaBaglantisi, kAlanKimlikleri, kDugmeSinifi, type KDugmeBoyutu, type KDugmeTuru } from "@/lib/konsol/kontrol";
import { SimgeArama, SimgeOkAsagi } from "./konsol-simgeler";
import "../konsol-bilesen.css";

/*
  YÖNETİM MERKEZİ'NİN ORTAK KONTROLLERİ (29.11.2026).

  Kaynak ArvoLab'ın çalışan bileşenleri (app/_components/ui/*):
  dugme.tsx → KDugme, alan.tsx → KAlan, girdi.tsx → KGirdi,
  secim.tsx → KSecim; arama kutusu editor/project-filters.tsx'ten.
  Görünüm app/panel/konsol-bilesen.css (kb-*), değerler
  panel-tokens.css — ham renk yok.

  NEDEN ORTAK BİLEŞEN: konsolun kontrol görünümü yedi ayrı CSS dosyasına
  dağılmıştı (panel-compact 34 px, panel-premium degrade + gölge,
  panel-motion, panel-mobile, panel-page-system, os-shell,
  mobil-uygulama) ve arama kutusunun hiç kuralı yoktu — tarayıcı
  varsayılanı, ölçülen 23 px. Ekran başına CSS yazmak yerine kontrol
  tek yerden geliyor; yeni bir ekran kendi girdi stilini üretmiyor.

  Dosya "use client": KGirdi/KSecim useId çağırıyor ve KDugme onClick
  alıyor. Sunucu bileşeninden de kullanılabilir (istemci sınırı burada
  başlar), davranış değişmez.
*/

type DugmeOrtak = {
  tur?: KDugmeTuru;
  boyut?: KDugmeBoyutu;
  tamGenislik?: boolean;
  children: ReactNode;
};

/*
  DÜĞME. Bir tür, iki boy; hiyerarşi renkten ve dolgudan geliyor.

  `yukleniyor`: düğme kendiliğinden kapanmıyor ama aria-busy taşıyor ve
  ikinci tıklamayı yutuyor — form iki kez gönderilmesin. Yazı yerinde
  kalıyor ki düğmenin eni değişip yerleşim zıplamasın (ArvoLab'daki
  gerekçenin aynısı).
*/
export function KDugme({
  tur,
  boyut,
  tamGenislik,
  yukleniyor = false,
  className,
  type = "button",
  disabled,
  onClick,
  children,
  ...geri
}: DugmeOrtak & { yukleniyor?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...geri}
      type={type}
      className={kDugmeSinifi({ tur, boyut, tamGenislik, ek: className })}
      disabled={disabled}
      aria-busy={yukleniyor || undefined}
      onClick={yukleniyor ? (olay) => olay.preventDefault() : onClick}
    >
      {yukleniyor ? <span className="kb-donen" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/** Gezinme bir düğme DEĞİL: ekran okuyucu onu "bağlantı" diye okumalı. */
export function KDugmeBaglanti({
  href,
  tur,
  boyut,
  tamGenislik,
  className,
  children,
  ...geri
}: DugmeOrtak & { href: string; className?: string; "aria-expanded"?: boolean; prefetch?: boolean; scroll?: boolean }) {
  return (
    <Link {...geri} href={href} className={kDugmeSinifi({ tur, boyut, tamGenislik, ek: className })}>
      {children}
    </Link>
  );
}

/*
  İKON DÜĞMESİ (40×40). Erişilebilir ad ÇAĞIRANIN sorumluluğu: simge
  aria-hidden, düğmede `etiket` zorunlu — yoksa ekran okuyucu boş bir
  düğme okur.
*/
export function KIkonDugme({
  etiket,
  className,
  type = "button",
  children,
  ...geri
}: { etiket: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...geri} type={type} className={className ? `kb-ikon-dugme ${className}` : "kb-ikon-dugme"} aria-label={etiket} title={etiket}>
      {children}
    </button>
  );
}

/*
  ALAN ÇERÇEVESİ: etiket + kontrol + hata/açıklama. Girdi ve seçim aynı
  çerçeveyi paylaşıyor ki etiket, boşluk ve hata metni her formda aynı
  yerde dursun. Kimlikler lib/konsol/kontrol.ts'ten: kontrolün
  aria-describedby'ı ile buradaki metinler aynı kökten türer.
*/
export function KAlan({
  kimlik,
  etiket,
  zorunlu,
  aciklama,
  hata,
  sonEk,
  sinif,
  children,
}: {
  kimlik: string;
  etiket: string;
  zorunlu?: boolean;
  aciklama?: ReactNode;
  hata?: ReactNode;
  sonEk?: ReactNode;
  /* Çerçevenin YERLEŞİM sınıfı (ör. kayıt formundaki `wide`). Kontrolün
     görünümü aileden geliyor; ızgaradaki yeri ekranın kendi sınıfından.
     Olmasaydı bileşen var olan form ızgaralarına hiç giremezdi. */
  sinif?: string;
  children: ReactNode;
}) {
  const k = kAlanKimlikleri(kimlik);
  return (
    <div className={sinif ? `kb-alan ${sinif}` : "kb-alan"}>
      <label className="kb-etiket" htmlFor={kimlik}>
        {etiket}
        {zorunlu ? (
          <span className="kb-zorunlu" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children}
      {/* Hata ÖNCE: ekran okuyucu describedby'ın ilk kimliğini önce okuyor. */}
      {hata ? (
        <span className="kb-hata-metni" id={k.hata}>
          {hata}
        </span>
      ) : null}
      {aciklama ? (
        <span className="kb-aciklama" id={k.aciklama}>
          {aciklama}
        </span>
      ) : null}
      {sonEk}
    </div>
  );
}

/** GİRDİ: 40 px, 4 px yarıçap, 1 px kenarlık; hata hem kenarlıkta hem metinde. */
export function KGirdi({
  etiket,
  aciklama,
  hata,
  sinif,
  id,
  required,
  ...geri
}: { etiket: string; aciklama?: ReactNode; hata?: ReactNode; sinif?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const uretilen = useId();
  const kimlik = id ?? uretilen;
  return (
    <KAlan kimlik={kimlik} etiket={etiket} zorunlu={required} aciklama={aciklama} hata={hata} sinif={sinif}>
      <input
        {...geri}
        id={kimlik}
        required={required}
        className="kb-girdi"
        aria-invalid={hata ? true : undefined}
        aria-describedby={kAciklamaBaglantisi(kimlik, { aciklama: Boolean(aciklama), hata: Boolean(hata) })}
      />
    </KAlan>
  );
}

/*
  FORM SEÇİCİSİ: yerel <select>. Özel bir açılır liste yerine yerel
  denetim, çünkü telefonda sistem seçicisi ve ekran okuyucu desteği
  kendiliğinden geliyor — ArvoLab'ın kuralı da bu: liste çubuğunda
  bağlam seçicisi (konsol-secici.tsx), FORMDA yerel select. Görünüm
  girdiyle aynı ölçüde.
*/
export function KSecim({
  etiket,
  aciklama,
  hata,
  sinif,
  id,
  required,
  children,
  ...geri
}: { etiket: string; aciklama?: ReactNode; hata?: ReactNode; sinif?: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const uretilen = useId();
  const kimlik = id ?? uretilen;
  return (
    <KAlan kimlik={kimlik} etiket={etiket} zorunlu={required} aciklama={aciklama} hata={hata} sinif={sinif}>
      <div className="kb-secim-kap">
        <select
          {...geri}
          id={kimlik}
          required={required}
          className="kb-secim"
          aria-invalid={hata ? true : undefined}
          aria-describedby={kAciklamaBaglantisi(kimlik, { aciklama: Boolean(aciklama), hata: Boolean(hata) })}
        >
          {children}
        </select>
        <SimgeOkAsagi className="kb-secim-ok" />
      </div>
    </KAlan>
  );
}

/*
  ARAMA KUTUSU: 40 px, simge kutunun İÇİNDE, odak halkası kutunun
  tamamında. Etiket görünmez ama var: `etiket` aria-label'a gidiyor,
  yer tutucu bir etiket değildir (yazı girilince kaybolur).

  ERİŞİLEBİLİR AD AYNI ZAMANDA İMLEÇ İPUCU. Yer tutucu dar ekranda
  kesiliyor, bu yüzden kısa tutuluyor; neyin arandığının tam listesi
  `etiket`te duruyor ve `title` ile masaüstünde de okunabiliyor.
  Kaynak: ArvoLab kaynak-alani.tsx — orada da yer tutucu "Kaynaklarda
  ara", erişilebilir ad "Kaynaklarda ara (başlık, yazar, dergi, DOI)".
*/
export function KArama({
  etiket,
  className,
  title,
  ...geri
}: { etiket: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={className ? `kb-arama ${className}` : "kb-arama"} title={title ?? etiket}>
      <SimgeArama />
      <input {...geri} type="search" aria-label={etiket} />
    </label>
  );
}
