import Link from "next/link";

/*
  ÜRÜNLER SAYFASININ SEKMELERİ (02.11.2026). Modül matrisi ayrı bir
  sayfaydı (/panel/platform/moduller); kurum sahibinin isteğiyle Ürünler'in
  sekmesi oldu. Sekme adreste (?gorunum=moduller): sorgular sunucuda,
  geri tuşu çalışıyor.
*/
export function UrunSekmeleri({ aktif, baslik, ek }: {
  /* "tanimlar" 29.11.2026'da eklendi: ürün ekleme/düzenleme ekranı.
     Özet sekmesi SATIŞI gösteriyor (kaç müşteri, kaç tahsilat), tanımlar
     sekmesi ürünün KENDİSİNİ. İkisini tek tabloya sıkıştırmak, satır
     başına on sütun demekti. */
  aktif: "ozet" | "moduller" | "tanimlar";
  /*
    BAŞLIK BU SATIRDA (29.11.2026, sadeleştirme). Eskiden sayfa başlığı
    ayrı bir satırdaydı (`url-bas` → `<h1>Ürünler</h1>`) ve etkin sekme
    de "Ürünler" yazıyordu: aynı sözcük alt alta iki kez, dönem
    seçicisi de üçüncü bir hizada. Başlık, sekmeler ve sağdaki
    eylemler artık TEK satırda hizalı; telefonda sağ grup kendi
    satırına iniyor (urun-listesi.css).
  */
  baslik?: string;
  /* Sekmelerin sağındaki eylemler: dönem seçicisi ve "⋯" menüsü. */
  ek?: React.ReactNode;
}) {
  return (
    <div className="ek-arac urun-arac">
      {baslik ? <h1 className="urun-arac-baslik">{baslik}</h1> : null}
      <nav className="ek-segment" aria-label="Ürün görünümü">
        <Link href="/panel/platform/urunler" className={aktif === "ozet" ? "is-active" : undefined} aria-current={aktif === "ozet" ? "page" : undefined}>Ürünler</Link>
        <Link href="/panel/platform/urunler?gorunum=moduller" className={aktif === "moduller" ? "is-active" : undefined} aria-current={aktif === "moduller" ? "page" : undefined}>Modül matrisi</Link>
        <Link href="/panel/platform/urunler?gorunum=tanimlar" className={aktif === "tanimlar" ? "is-active" : undefined} aria-current={aktif === "tanimlar" ? "page" : undefined}>Tanımlar</Link>
      </nav>
      {ek ? <div className="urun-arac-sag">{ek}</div> : null}
    </div>
  );
}
