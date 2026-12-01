/*
  BAĞLAM ÇEKMECESİ: AÇIK / KAPALI TERCİHİ (01.12.2026, onaylı AkademikMerkez
  CRM mockup'ı).

  Müşteri panelinde modülün bölümleri (CRM: Genel Bakış, Talepler,
  Teklifler, Sözleşmeler, Takvim) ana menünün hemen sağındaki ayrı bir
  çekmecede duruyor (app/panel/os/os-baglam-cekmecesi.tsx). Çekmece sola
  doğru kapanabiliyor ve bu seçim kişinin tarayıcısında kalıyor.

  ANA MENÜNÜN TERCİHİNDEN BAĞIMSIZ. Ana menü 240 px ↔ 64 px daralıyor
  (lib/konsol/gezinme.ts, `data-konsol-menu`); çekmece ayrı bir seçim.
  İkisi tek bir öznitelikte birleşseydi "menüyü daralt" bölümleri de
  saklardı ve kullanıcı bulunduğu modülün sayfalarını kaybederdi.

  Model yan menüyle aynı: <html> özniteliği + <head>'de ön boyama betiği.
  React çizdikten sonra uygulansaydı kapalı tercihli kullanıcı her sayfa
  açılışında çekmecenin açılıp kapandığını görürdü.

  Saf modül: DOM'a dokunmaz, birim testi tests/unit/baglam-cekmecesi.test.ts.
*/

export const BAGLAM_ANAHTARI = "arvoos.baglam";
export const BAGLAM_OZNITELIGI = "data-baglam";
export const BAGLAM_KAPALI = "kapali";

/** Depodan gelen ham değer → kapalı mı. Bilinmeyen her şey "açık". */
export function kapaliMi(ham: unknown): boolean {
  return ham === BAGLAM_KAPALI;
}

/** Depoya yazılacak değer. */
export function kapaliDegeri(kapali: boolean): string {
  return kapali ? BAGLAM_KAPALI : "acik";
}

/*
  ÖN BOYAMA BETİĞİ. Kök yerleşim bunu yan menünün betiğinin yanına koyar.
  ES5 ve try/catch: depolama kapalıysa (gizli sekme) çekmece AÇIK sayılır —
  kullanıcı bölümleri görmeden kalmaz. "storage" olayı başka sekmedeki
  seçimi bu sekmeye taşır.
*/
export const BAGLAM_BETIGI = `(function(){var K=${JSON.stringify(BAGLAM_ANAHTARI)},O=${JSON.stringify(BAGLAM_OZNITELIGI)},D=${JSON.stringify(BAGLAM_KAPALI)},d=document.documentElement;function uygula(){var v=null;try{v=localStorage.getItem(K)}catch(e){}if(v===D)d.setAttribute(O,D);else d.removeAttribute(O)}uygula();window.addEventListener("storage",function(o){if(o.key===K||o.key===null)uygula()})})()`;
