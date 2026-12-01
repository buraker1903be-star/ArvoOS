"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { etkinUygulama, type OsUygulama } from "./os-apps";
import { etkinBolum } from "./os-bolumler";
import { OsSimge } from "./os-icons";
import "./os-musteri-kabugu.css";

export function OsUstKonum({ uygulamalar }: { uygulamalar: OsUygulama[] }) {
  const yol = usePathname();
  const sorgu = useSearchParams();
  const uygulama = etkinUygulama(uygulamalar, yol);
  if (!uygulama) return null;
  const etkin = etkinBolum(uygulama.bolumler ?? [], yol, sorgu.toString());

  return (
    <div className="os-ust-konum">
      <nav aria-label="Konum">
        <ol className="os-ust-konum-iz">
          {etkin ? (
            <>
              <li><Link href={uygulama.href}>{uygulama.kisaEtiket ?? uygulama.label}</Link></li>
              <li aria-hidden="true"><OsSimge ad="chevron-right" boyut={14} /></li>
              <li><b aria-current="page">{etkin.label}</b></li>
            </>
          ) : (
            <li><b aria-current="page">{uygulama.kisaEtiket ?? uygulama.label}</b></li>
          )}
        </ol>
      </nav>
    </div>
  );
}
