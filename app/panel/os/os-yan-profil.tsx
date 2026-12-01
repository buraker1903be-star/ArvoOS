import Link from "next/link";
import { basHarfler } from "./os-apps";
import { OsSimge } from "./os-icons";
import { OsTemaSecimi } from "./os-tema-secimi";

/*
  SOL MENÜNÜN ALTINDAKİ PROFİL BLOĞU (30.11.2026, referans paket).

  Konsolda hesap menüsü sağ üstteydi ve yalnızca kurumun baş harfini
  taşıyan bir çipti: kim olarak oturum açıldığı ekranın hiçbir yerinde
  YAZMIYORDU, görünmesi için menüyü açmak gerekiyordu. Referans paket
  bloğu sol menünün altına alıyor ve kapalıyken de adı, soyadı ve rolü
  gösteriyor — kurucu ile kısıtlı kurucu aynı ekranı açtığı için rolün
  sürekli görünmesi bir bilgi, süs değil.

  Blok yalnızca sol menünün göründüğü genişlikte (≥761px) çiziliyor;
  telefonda sol menü yok ve hesap menüsü üst çubukta kalıyor
  (os-yanmenu.css). İki yerde birden durursa aynı menü iki kez
  okunurdu.

  JavaScript'siz açılıyor (details/summary) ve SUNUCUDA çiziliyor: ad,
  rol ve bağlantılar oturumdan geliyor. İçindeki tek istemci parçası
  görünüm seçimi (os-tema-secimi.tsx) — o da <html> özniteliğini
  yazıyor, başka durum tutmuyor.

  Ray görünümünde (64 px) yalnızca avatar kalıyor: ad ve rol
  `os-yan-etiket` taşıdığı için var olan kuralla gizleniyor, erişilebilir
  ad summary'nin aria-label'ında duruyor.
*/
export function OsYanProfil({ ad, rol, ayarlar, cikis }: {
  ad: string;
  /** Oturumdaki kişinin rolü; kısıtlı kurucuda "Kurucu" yazmıyor. */
  rol: string;
  /** Ayarlar ekranının adresi; yetkisi olmayan kurucuda verilmez. */
  ayarlar?: string | null;
  cikis: () => Promise<void>;
}) {
  return (
    <details className="os-yan-profil">
      <summary aria-label={rol === ad ? `Hesap: ${ad}` : `Hesap: ${ad}, ${rol}`}>
        <span className="os-avatar" aria-hidden="true">{basHarfler(ad)}</span>
        <span className="os-yan-etiket os-profil-kimlik">
          <b>{ad}</b>
          {/*
            ROL, ADLA AYNIYSA YAZILMIYOR. Konsol adı personel kaydından
            geliyor ve kayıt yokken ROLE düşüyor (layout: konsolAdim);
            o durumda blok "Kurucu / Owner" yazısını alt alta iki kez
            gösteriyordu. Önizlemede ölçüldü — orada kurucunun personel
            kaydı yok.
          */}
          {rol === ad ? null : <small>{rol}</small>}
        </span>
        <span className="os-yan-etiket os-profil-ok" aria-hidden="true"><OsSimge ad="chevron-up" boyut={16} /></span>
      </summary>
      <div className="os-profil-panel">
        <div className="os-profil-bolum">
          <small className="os-profil-baslik" id="os-profil-gorunum">Görünüm</small>
          <OsTemaSecimi />
        </div>
        <nav className="os-profil-baglantilar" aria-label="Hesap">
          {ayarlar ? <Link href={ayarlar}><OsSimge ad="settings" boyut={16} />Ayarlar</Link> : null}
          <Link href="/panel/notifications"><OsSimge ad="bell" boyut={16} />Bildirimler</Link>
          <Link href="/panel/kilavuz"><OsSimge ad="help" boyut={16} />Kullanım kılavuzu</Link>
        </nav>
        <form action={cikis} className="os-profil-cikis">
          <button type="submit"><OsSimge ad="logout" boyut={16} />Çıkış yap</button>
        </form>
      </div>
    </details>
  );
}
