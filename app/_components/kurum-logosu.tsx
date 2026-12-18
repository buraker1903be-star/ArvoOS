import type { CSSProperties } from "react";
import { logoMurekkepKutusu } from "@/lib/logo-murekkep";
import { murekkepStili } from "@/lib/logo-murekkep-yerlesimi";
import "./kurum-logosu.css";

/*
  KURUM LOGOSU — görünür alanına göre (18.12.2026).

  Giriş ekranları ve panelin markası kurum logosunu bununla çiziyor.
  Kapsayıcı logonun MÜREKKEP oranında (lib/logo-murekkep): tuvalin saydam
  ya da düz renkli boşluğu kesiliyor, CSS'in verdiği yükseklik yazının
  kendi yüksekliği oluyor ve kapsayıcının sol kenarı logonun sol kenarı.
  Eskiden görsel tuvaliyle birlikte kutuya sığdırılıyordu ve 1920×1080'lik
  bir tuvaldeki logo 44 px'lik kutuda okunmayacak kadar küçük kalıyordu.

  Boyu kullanan yer verir: --logo-boy (mürekkep yüksekliği) ve
  --logo-en-tavan (en geniş hâli). Oran korunur; geniş logo tavana,
  kareye yakın logo boya takılır. Ölçülemeyen logo object-fit: contain
  ile aynı tavanlara sığdırılır.
*/
export async function KurumLogosu({ src, alt, className, zemin }: {
  src: string;
  alt: string;
  className?: string;
  /** Giriş formunda tema seçimi için (kurum-girisi.css): açık zemin = normal logo, koyu zemin = ters logo. */
  zemin?: "acik" | "koyu";
}) {
  const kutu = await logoMurekkepKutusu(src);
  const sinif = ["kurum-logosu", className].filter(Boolean).join(" ");
  return (
    <span className={sinif} data-kirpik={kutu ? "var" : "yok"} data-zemin={zemin} style={kutu ? (murekkepStili(kutu) as CSSProperties) : undefined}>
      <img src={src} alt={alt} decoding="async" />
    </span>
  );
}
