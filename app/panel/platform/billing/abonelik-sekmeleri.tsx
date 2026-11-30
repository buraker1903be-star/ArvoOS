import Link from "next/link";
import { sayi } from "../bicim";

/*
  ABONELİKLER SAYFASININ GÖRÜNÜM RAYI (02.11.2026; 30.11.2026'da
  genişledi).

  Yenileme takvimi ayrı bir sayfaydı; kurum sahibinin isteğiyle
  Abonelikler'in sekmesi oldu. Sekme adreste (?gorunum=takvim):
  sorgular sunucuda, geri tuşu çalışıyor.

  30.11.2026: ray İKİ DEĞİL DÖRT girişli. "Ödeme sorunları" ve
  "Dönem sonu yaklaşanlar" listenin İÇİNDE ikinci bir raydı; oysa
  dördü de aynı soruyu yanıtlıyor — hangi listeye bakıyorum. Durum
  süzgeci (hepsi/aktif/deneme/gecikmiş) rayda değil, listenin kendi
  süzgeci olarak kaldı: o listeyi değiştirmiyor, daraltıyor.

  Biçim konsolun ortak rayı (`kl-sekme`, konsol-liste.css).
*/
export function AbonelikSekmeleri({ aktif, sorunlar, hatirlatma, hatirlatmaUyari }: {
  aktif: "liste" | "takvim" | "sorunlar" | "hatirlatma";
  /** Ödeme sorunu sayısı; takvim görünümünde bilinmiyorsa verilmez. */
  sorunlar?: number;
  /** Dönem sonu yaklaşan abonelik sayısı. */
  hatirlatma?: number;
  /** Aralarında süresi GEÇMİŞ olan var mı — sayı uyarı tonunda yazılır. */
  hatirlatmaUyari?: boolean;
}) {
  const bag = (kod: typeof aktif, href: string, metin: string, adet?: number, uyari?: boolean) => (
    <Link href={href} className={aktif === kod ? "is-active" : undefined} aria-current={aktif === kod ? "page" : undefined}>
      {metin}
      {adet === undefined ? null : <small className={uyari ? "talep-uyari" : undefined}>{sayi(adet)}</small>}
    </Link>
  );
  return (
    <nav className="kl-sekme" aria-label="Abonelik görünümü">
      {bag("liste", "/panel/platform/billing", "Abonelikler")}
      {bag("takvim", "/panel/platform/billing?gorunum=takvim", "Yenileme takvimi")}
      {bag("sorunlar", "/panel/platform/billing?bolum=sorunlar", "Ödeme sorunları", sorunlar, Boolean(sorunlar))}
      {bag("hatirlatma", "/panel/platform/billing?bolum=hatirlatma", "Dönem sonu yaklaşanlar", hatirlatma, hatirlatmaUyari)}
    </nav>
  );
}
