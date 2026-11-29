import type { SVGProps } from "react";

/*
  KONSOL KONTROLLERİNİN SİMGELERİ (29.11.2026).

  ArvoLab bu simgeleri `lucide-react`ten alıyor (Search, ChevronDown,
  Check, SlidersHorizontal); ArvoOS'ta ikon kütüphanesi YOK, simgeler
  satır içi SVG olarak yazılıyor (ör. konsol-ui.tsx'teki satır oku).
  Bir paket eklemek yerine lucide'ın ÇİZİM YOLLARI birebir buraya
  alındı: 24 viewBox, 2 px kontur, yuvarlak uç — yani ekranda görünen
  şekil ArvoLab'daki ile aynı, bağımlılık eklenmedi.

  Hepsi `aria-hidden`: erişilebilir adı taşıyan, simgeyi kullanan
  kontrolün kendisi (düğmede aria-label, girdide etiket).
*/
function Simge({ boyut = 16, children, ...geri }: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <svg
      {...geri}
      width={boyut}
      height={boyut}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function SimgeArama(ozellikler: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <Simge {...ozellikler}>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </Simge>
  );
}

export function SimgeOkAsagi(ozellikler: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <Simge {...ozellikler}>
      <path d="m6 9 6 6 6-6" />
    </Simge>
  );
}

export function SimgeOnay(ozellikler: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <Simge {...ozellikler}>
      <path d="M20 6 9 17l-5-5" />
    </Simge>
  );
}

export function SimgeSuzgec(ozellikler: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <Simge {...ozellikler}>
      <path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" />
    </Simge>
  );
}

/*
  Çubuk grafik — "İstatistikler" düğmesi (29.11.2026, onaylı tasarım
  panosu). lucide `bar-chart-3` yollarının birebir kopyası; ArvoOS'ta
  ikon kütüphanesi yok, bu dosyadaki ötekiler de aynı yolla geldi.
*/
export function SimgeGrafik(ozellikler: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <Simge {...ozellikler}>
      <path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3" />
    </Simge>
  );
}

/*
  Ataç — "Dekontu görüntüle" (29.11.2026, onaylı tasarım panosu;
  panoda bağlantının önünde ataç var). lucide `paperclip` yolunun
  birebir kopyası.
*/
export function SimgeDekont(ozellikler: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return (
    <Simge {...ozellikler}>
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </Simge>
  );
}
