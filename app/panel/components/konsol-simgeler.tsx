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

/*
  OPERASYON → PANO SİMGELERİ (07.12.2026). ArvoLab'ın lucide-react
  karşılıkları, çizim yolları birebir (yukarıdaki not): Briefcase, Clock,
  Calendar, ChartPie, Mail, Info, ChevronRight, Ellipsis, X.
*/
export function SimgeCanta(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /><rect width="20" height="14" x="2" y="6" rx="2" /></Simge>;
}
export function SimgeSaat(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></Simge>;
}
export function SimgeTakvim(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M8 2v4" /><path d="M16 2v4" /><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M3 10h18" /></Simge>;
}
export function SimgePasta(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z" /><path d="M21.21 15.89A10 10 0 1 1 8 2.83" /></Simge>;
}
export function SimgePosta(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></Simge>;
}
export function SimgeBilgi(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></Simge>;
}
export function SimgeOkSag(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="m9 18 6-6-6-6" /></Simge>;
}
export function SimgeUcNokta(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></Simge>;
}
export function SimgeKapat(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M18 6 6 18" /><path d="m6 6 12 12" /></Simge>;
}
/*
  İŞ DETAYI SİMGELERİ (07.12.2026, iş detayı çizimi). Yine lucide'ın
  yolları birebir: list-checks, maximize-2, layers, pencil,
  message-circle, lock, eye, file-text.
*/
export function SimgeGorevler(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="m3 17 2 2 4-4" /><path d="m3 7 2 2 4-4" /><path d="M13 6h8" /><path d="M13 12h8" /><path d="M13 18h8" /></Simge>;
}
export function SimgeGenislet(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" x2="14" y1="3" y2="10" /><line x1="3" x2="10" y1="21" y2="14" /></Simge>;
}
export function SimgeKatman(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" /><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" /><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" /></Simge>;
}
export function SimgeKalem(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><path d="m15 5 4 4" /></Simge>;
}
export function SimgeBalon(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" /></Simge>;
}
export function SimgeKilit(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></Simge>;
}
export function SimgeGoz(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><circle cx="12" cy="12" r="3" /></Simge>;
}
export function SimgeBelge(p: SVGProps<SVGSVGElement> & { boyut?: number }) {
  return <Simge {...p}><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></Simge>;
}
