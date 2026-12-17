import Link from "next/link";
import type { PanelWorkspace } from "@/lib/panel-context";
import { paketAdi } from "@/lib/paket-adlari";
import { basHarfler } from "./os-apps";
import { OsSimge } from "./os-icons";
import { OsTemaSecimi } from "./os-tema-secimi";
import { C } from "./dil-baglami";

/*
  Kullanıcı menüsü. Eskiden sağ üstteki çip KURUMUN baş harfini ve rolü
  gösteriyordu; kim olarak oturum açıldığı hiçbir yerde yazmıyordu.
  Kenar menüsünün altındaki "Güvenli oturum" süsü ve çıkış düğmesi de
  buraya taşındı. JavaScript'siz açılır (details): sunucuda çizilir.

  "Ekibe çevrimdışı görün" anahtarı 22.10.2026'da kaldırıldı (kurum
  sahibinin kararı): ekip kimin çevrimiçi olduğunu her zaman görüyor.
*/
export function OsKullaniciMenusu({
  ad,
  rol,
  kurum,
  paket,
  workspaces,
  aktifKurumId,
  abonelik = false,
  ayarlar = true,
  cikis,
  yerlesim = "ust",
}: {
  ad: string;
  rol: string;
  kurum: string;
  paket: string;
  workspaces: PanelWorkspace[];
  aktifKurumId: string;
  /** Abonelik ve faturalama bağlantısı (finance.lisans.yonet; os-bolumler abonelikGorur). */
  abonelik?: boolean;
  /*
    Ayarlar bağlantısı (Ayarlar uygulamasına erişimi olana; layout
    osUygulamalari'nin "settings" girdisine bakıyor). 13.12.2026'dan beri
    Ayarlar sol menüde, rayda ve telefonun alt çubuğunda YOK, yalnızca
    burada: her gün açılan bir modül değil, kişinin ve kurumun ayarı.
    Adres ve yetki aynı; doğrudan /panel/settings açılmaya devam ediyor.
  */
  ayarlar?: boolean;
  cikis: () => Promise<void>;
  /*
    "yan": müşteri panelinin sol menüsünün altında (30.11.2026, onaylı
    AkademikMerkez CRM mockup'ı) — düğmede baş harfler, ad ve rol;
    menü yukarı açılır. Masaüstünde (≥1200 px, geniş menü) üst
    çubuktaki ikizi gizleniyor (os-yanmenu.css); rayda ve telefonda
    bu gizli, üstteki görünür. İkisi aynı bileşen, aynı bağlantılar.
  */
  yerlesim?: "ust" | "yan";
}) {
  const yan = yerlesim === "yan";
  return (
    <details className={yan ? "os-user os-user--yan" : "os-user"}>
      <summary aria-label={`Hesap: ${ad}`}>
        <span className="os-avatar">{basHarfler(ad)}</span>
        {yan ? (
          <>
            <span className="os-user-ozet"><b>{ad}</b><small>{rol}</small></span>
            <OsSimge ad="chevron-down" boyut={16} />
          </>
        ) : null}
      </summary>
      <div className="os-user-menu">
        <div className="os-user-head">
          <span className="os-avatar os-avatar--lg">{basHarfler(ad)}</span>
          {/* Ad, rol ve kurum ayrı satırlarda (13.12.2026): "Kurum Sahibi · AkademikMerkez" tek satırda kurum adını kesiyordu. */}
          <div className="os-user-kimlik">
            <b>{ad}</b>
            <small>{rol}</small>
            <small className="os-user-kurum">{kurum}</small>
          </div>
        </div>
        {workspaces.length > 1 ? (
          /*
            ÇALIŞMA ALANLARI: liste. Eskiden kenar menüsünün koyu zemini için
            yazılmış açılır seçici (beyaz yazı) buraya konmuştu; beyaz menüde
            görünmüyor, telefonda da tamamen gizleniyordu.

            Bilerek düz <a>, Link DEĞİL: Link bağlantıyı önceden yükler ve
            /panel/switch GET isteği çalışma alanını çerezle değiştirir — menü
            açılınca kişi fark etmeden başka kuruma geçerdi. Üyelik kontrolü
            yolun kendisinde (app/panel/switch/route.ts).
          */
          <div className="os-user-section">
            <small className="os-user-label"><C tr="Çalışma alanı" en="Workspace" /></small>
            <ul className="os-ws-list">
              {workspaces.map((alan) => {
                const ad = alan.organization.display_name || alan.organization.name;
                const aktif = alan.organizationId === aktifKurumId;
                const icerik = (
                  <>
                    <span className="os-ws-mark" aria-hidden="true">{ad.slice(0, 1).toLocaleUpperCase("tr")}</span>
                    <span className="os-ws-text"><b>{ad}</b><small>{paketAdi(alan.organization.plan_code)} paket</small></span>
                    {aktif ? <span className="os-ws-check" aria-hidden="true">✓</span> : null}
                  </>
                );
                return (
                  <li key={alan.organizationId}>
                    {aktif
                      ? <span className="os-ws-item is-active" aria-current="true">{icerik}</span>
                      : <a className="os-ws-item" href={`/panel/switch?organization_id=${encodeURIComponent(alan.organizationId)}`}>{icerik}</a>}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {/*
          GÖRÜNÜM SEÇİMİ MENÜDE (30.11.2026). Üst çubuktaki tema düğmesi
          520 px altında gizli (os-shell.css) ve telefonda temayı
          değiştirmenin başka yolu yoktu; üstelik o düğme iki durumlu,
          tercih ise 26.11.2026'dan beri ÜÇ durumlu (Açık/Koyu/Sistem)
          ve "sisteme uy"a dönmenin yolu kalmıyordu. Konsolda aynı
          seçim sol menünün altındaki profil bloğunda.
        */}
        <div className="os-user-section">
          <small className="os-user-label"><C tr="Görünüm" en="Appearance" /></small>
          <OsTemaSecimi />
        </div>
        <nav className="os-user-links" aria-label="Hesap">
          {/* Sıra kurum sahibinin isteği (13.12.2026): Ayarlar, Abonelik ve Faturalama, Bildirimler, Kullanım Kılavuzu, Sözleşmelerim.
              Abonelik ve faturalama 29.10.2026'ya kadar panelde hiçbir menüde yoktu. */}
          {ayarlar ? <Link href="/panel/settings"><OsSimge ad="settings" boyut={16} /><C tr="Ayarlar" en="Settings" /></Link> : null}
          {abonelik ? <Link href="/panel/billing"><OsSimge ad="wallet" boyut={16} /><C tr="Abonelik ve Faturalama" en="Subscription and Billing" /></Link> : null}
          <Link href="/panel/notifications"><OsSimge ad="bell" boyut={16} /><C tr="Bildirimler" en="Notifications" /></Link>
          <Link href="/panel/kilavuz"><OsSimge ad="help" boyut={16} /><C tr="Kullanım Kılavuzu" en="User Guide" /></Link>
          {/* Kişinin kendi sözleşme onayları ve yürürlükteki metin (sözleşmenin 14. maddesi). */}
          <Link href="/panel/sozlesmelerim"><OsSimge ad="documents" boyut={16} /><C tr="Sözleşmelerim" en="My Agreements" /></Link>
        </nav>
        <form action={cikis} className="os-user-logout">
          <button type="submit"><OsSimge ad="logout" boyut={16} /><C tr="Çıkış yap" en="Sign out" /></button>
        </form>
        {/* Birden çok çalışma alanında paket listede yazıyor; tekrar etme. */}
        {workspaces.length > 1 ? null : <p className="os-user-foot">{paketAdi(paket)} paket</p>}
      </div>
    </details>
  );
}
