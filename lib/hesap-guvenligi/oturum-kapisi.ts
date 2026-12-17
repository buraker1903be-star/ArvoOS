/*
  OTURUM KAPISI · ara katmanın kararı (17.12.2026). Saf: hem gerçek ara
  katman (lib/supabase/proxy.ts) hem önizlemeninki
  (scripts/onizleme/proxy.ts) aynı kararı buradan alır; birim testi
  tests/unit/hesap-guvenligi.test.ts.

  Veritabanı her korumalı istekte oturumun durumunu söyler
  (hesap_oturum_denetle): tamam | iki_adim | kapali | oturumsuz.
  - kapali: oturum Güvenlik ekranından kapatıldı. Sayfa girişe döner ve
    oturum çerezleri silinir; API ve sunucu işlemi 401.
  - iki_adim: 2FA etkin hesap şifreyle girdi, kodu henüz girmedi. Yalnızca
    ikinci adım ekranı (ve onun işlemleri) açılır; sayfa oraya
    yönlenir, API ve sunucu işlemi 401.
  Veri katmanında aynı kural kısıtlayıcı RLS'te (hesap_oturumu_gecerli):
  bu kapı uygulamanın adreslerini, RLS doğrudan PostgREST'i korur.
*/

export const IKI_ADIM_ADRESI = "/login/iki-adim";

export type OturumDurumu = "tamam" | "iki_adim" | "kapali" | "oturumsuz";

export type KapiIstegi = {
  yol: string;
  /** Sorgu dizgisi (“?…” dahil ya da boş); ikinci adımdan sonra dönülecek adres için. */
  sorgu?: string;
  /** Next sunucu işlemi mi (Next-Action başlığı). */
  sunucuIslemi: boolean;
};

export type KapiKarari =
  | { tur: "gec" }
  | { tur: "yonlendir"; adres: string; cikis: boolean }
  | { tur: "reddet"; durum: 401; govde: { hata: "oturum_kapatildi" | "iki_adim_gerekli" } };

/*
  Oturum durumunun sorulacağı istekler: panel, uygulamanın API'si, ikinci
  adım ekranı ve her sunucu işlemi. Pazarlama sayfaları ve kamusal uçlar
  (teklif/sözleşme bağlantısı, takip kodu) oturumdan bağımsız; orada
  sorgu boşuna gecikme olurdu.
*/
export function oturumSorulurMu(r: KapiIstegi): boolean {
  return r.sunucuIslemi
    || r.yol === "/panel" || r.yol.startsWith("/panel/")
    || r.yol.startsWith("/api/")
    || r.yol === IKI_ADIM_ADRESI;
}

const ikinciAdimEkrani = (yol: string) => yol === IKI_ADIM_ADRESI;

/** Dönülecek adres yalnızca panel içi (açık yönlendirme olmasın). */
export function guvenliDevam(ham: string | null | undefined): string {
  const s = ham ?? "";
  return /^\/panel(?:[/?#][^\s\\]*)?$/.test(s) && !s.startsWith("//") && !s.includes("..") ? s : "/panel";
}

export function oturumKapisi(r: KapiIstegi, durum: OturumDurumu): KapiKarari {
  const sayfa = !r.sunucuIslemi && !r.yol.startsWith("/api/");
  if (durum === "kapali") {
    if (!sayfa) return { tur: "reddet", durum: 401, govde: { hata: "oturum_kapatildi" } };
    return { tur: "yonlendir", adres: "/login?oturum=kapatildi", cikis: true };
  }
  if (durum === "iki_adim") {
    if (ikinciAdimEkrani(r.yol)) return { tur: "gec" };
    if (!sayfa) return { tur: "reddet", durum: 401, govde: { hata: "iki_adim_gerekli" } };
    const devam = guvenliDevam(r.yol + (r.sorgu ?? ""));
    return { tur: "yonlendir", adres: `${IKI_ADIM_ADRESI}${devam === "/panel" ? "" : `?devam=${encodeURIComponent(devam)}`}`, cikis: false };
  }
  // Tamamlanmış (ya da 2FA'sız) oturum ikinci adım ekranında durmaz.
  if (durum === "tamam" && ikinciAdimEkrani(r.yol) && !r.sunucuIslemi) return { tur: "yonlendir", adres: "/panel", cikis: false };
  return { tur: "gec" };
}
