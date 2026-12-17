/*
  MÜŞTERİ PANELİNİN SORGUYA/PARAMETREYE BAĞLI ESKİ ADRESLERİ — KARAR
  TEK YERDE VE SAF (13.12.2026, React #310 taraması).

  Bu adreslerin yönlendirmesi sayfadaydı. `app/panel/loading.tsx` bütün
  panel sayfalarını tek Suspense sınırına aldığı için sayfadaki
  `redirect()` HTTP 307 değil, akışın içinde bir işaret olarak gidiyor;
  doğrudan açılışta ve yenilemede Next 16.2.6'nın Router'ı hidrasyonda
  React #310 atıyor, kullanıcı "This page couldn't load" görüp ~1,4 sn
  sonra meta yenilemeyle hedefe geçiyordu. 13.12.2026'da önizlemede
  bu adreslerin hepsinde ölçüldü (~/kanit/arvoos-346/yonlendirme-tarama).

  Yalnızca sabit yol olanlar next.config.ts → redirects()'te. Buradakiler
  sorgu değerine bakıyor ya da hedefi kodlayarak kuruyor; next.config'in
  `has` eşleşmesi sorgu değerini kodlamadan hedefe taşıdığı ve kaynağın
  ÖTEKİ sorgu değerlerini de eklediği için kural burada, testli. Ara
  katman (lib/supabase/proxy.ts ve önizlemede scripts/onizleme/proxy.ts)
  hiçbir şey çizilmeden çağırıyor: gerçek 307.

  Sayfalardaki karşılıklar SİLİNMEDİ: ara katman bir sebeple atlanırsa
  adresler yine doğru yere gidiyor — yalnızca yumuşak.

  Yetki burada verilmez: hedef sayfa kendi kapısını (modül, rol, kurucu)
  uygular. Kaynak sayfada yetkisi olmayan biri hedefte de aynı ekranı
  görür (platform sayfaları kurucu değilse 404).
*/

import { eskiBelgeAdresi } from "./arsiv-adresleri";

/** Eski panel adresinin yeni hedefi; eşleşme yoksa null. */
export function eskiPanelAdresi(girdi: { pathname: string; search?: string }): string | null {
  const yol = girdi.pathname.replace(/\/+$/, "") || "/";
  const p = new URLSearchParams(girdi.search ?? "");

  /* Dokümanlar → Arşiv (17.12.2026): liste (?tab=), yaşam döngüsü,
     önizleme, PDF ve erişim geçmişi. Kural lib/arsiv-adresleri.ts'te. */
  const arsiv = eskiBelgeAdresi(girdi);
  if (arsiv) return arsiv;

  /* Eski iş maliyeti detayı → İş Maliyetleri çekmecesi (08.12.2026). */
  const maliyet = yol.match(/^\/panel\/finance\/costs\/([^/]+)$/);
  if (maliyet) {
    /* Bozuk yüzde kodlaması ara katmanı düşürmesin: çözülemezse ham değer
       gider, hedef sayfa tanımadığı kalemi zaten açmaz. */
    let id = maliyet[1];
    try { id = decodeURIComponent(id); } catch { /* ham değer kalır */ }
    return `/panel/finance/maliyetler?maliyet=${encodeURIComponent(`kalem:${id}`)}`;
  }

  /* Finans'ın eski "İş Maliyetleri" görünümü kendi sayfasında. */
  if (yol === "/panel/finance" && p.get("gorunum") === "maliyet") {
    const secili = p.get("maliyet");
    return secili ? `/panel/finance/maliyetler?maliyet=${encodeURIComponent(secili)}` : "/panel/finance/maliyetler";
  }

  /* Operasyon'un eski liste bağlantıları (?arama=, ?durum=) işler tablosuna;
     yalnızca bu iki değer taşınır (sayfadaki kuralla aynı). */
  if (yol === "/panel/operations" && (p.get("arama") || p.get("durum"))) {
    const q = new URLSearchParams();
    if (p.get("arama")) q.set("arama", p.get("arama")!);
    if (p.get("durum")) q.set("durum", p.get("durum")!);
    return `/panel/operations/isler?${q.toString()}`;
  }

  /* Konsol: eski "Platform ayarları" sekmesi Ayarlar'da (02.11.2026). */
  if (yol === "/panel/platform/saglik" && p.get("sekme") === "ayar") return "/panel/platform/ayarlar?bolum=baglantilar";

  /* Konsol: ürünlerin eski ?bolum=fiyat'ı listeye düşüyor (27.11.2026). */
  if (yol === "/panel/platform/urunler" && p.get("bolum") === "fiyat") return "/panel/platform/urunler";

  return null;
}
