/*
  FORM İŞLEMİNİN SONUCU, İŞLEM BİTTİĞİ ANDA (11.12.2026).

  Sunucu işleminin sonucu (runPanelAction → arvo_flash / arvo_flash_ok
  çerezi) yanıtla birlikte tarayıcıya yazılıyor; FlashToast ise çerezi
  400 ms'de bir yokluyordu. Eskiden işlem bitince gönder düğmesi açılıyor,
  çekmece ancak bir sonraki yoklamada (en geç 400 ms sonra) kapanıyordu:
  aradaki ikinci tıklama aynı kaydı ikinci kez gönderiyordu (İK personel
  çekmecesinde ölçüldü: aynı işlem iki kez, 184 ms arayla).

  Düğme işlem bittiği çizimde bu olayı EŞZAMANLI yayar; FlashToast çerezi
  hemen okur ve sonucu olayın üzerine yazar. FlashToast yoksa (panel dışı)
  sonuç `null` kalır ve düğme eskisi gibi davranır.
*/
export type IslemSonucu = "basari" | "hata" | null;

export const ISLEM_SONUCLANDI = "arvo:islem-sonuclandi";

export type IslemSonucuOlayi = CustomEvent<{ sonuc: IslemSonucu }>;

export function islemSonucunuOku(): IslemSonucu {
  const olay: IslemSonucuOlayi = new CustomEvent(ISLEM_SONUCLANDI, { detail: { sonuc: null } });
  window.dispatchEvent(olay);
  return olay.detail.sonuc;
}

/*
  FlashToast'ın KENDİ yoklaması da çerezi okuyup siliyor (400 ms'de bir).
  O önce davranırsa düğme ve çekmece kilidi sonucu çerezden göremez; bu
  yüzden FlashToast bulduğu her sonucu buraya da yazar, form kendi
  gönderiminden SONRA gelen sonucu buradan alır. Eskiden (ilk sürümde) bu
  yarışı kaybeden hata yolu kilidi bekleme süresi dolana kadar tutuyor ve
  formu geri yazmıyordu.
*/
let sonGelen: { sonuc: Exclude<IslemSonucu, null>; an: number } | null = null;
const gonderimAnlari = new WeakMap<HTMLFormElement, number>();

export function islemSonucuGeldi(sonuc: Exclude<IslemSonucu, null>) {
  sonGelen = { sonuc, an: performance.now() };
}

/*
  AYNI FORMUN SONUCUNU İKİ OKUYAN. Çerez okununca siliniyor; çekmece
  kilidi (cekmece-gonderim-kilidi.ts) ve gönder düğmesi aynı gönderimin
  sonucunu soruyor. İlk okuyan forma yazar, ikincisi oradan alır; yeni
  gönderimde unutulur.
*/
const formSonuclari = new WeakMap<HTMLFormElement, Exclude<IslemSonucu, null>>();
const bekleyenler = new WeakMap<HTMLFormElement, Promise<IslemSonucu>>();

export function formSonucunuOku(form: HTMLFormElement): IslemSonucu {
  const kayitli = formSonuclari.get(form);
  if (kayitli) return kayitli;
  let sonuc = islemSonucunuOku();
  const gonderim = gonderimAnlari.get(form);
  if (!sonuc && sonGelen && gonderim !== undefined && sonGelen.an >= gonderim) sonuc = sonGelen.sonuc;
  if (sonuc) formSonuclari.set(form, sonuc);
  return sonuc;
}

/** Yeni gönderim: önceki sonuç unutulur, gönderim anı yazılır (bu andan önce gelen sonuç bu forma ait değil). */
export function formSonucunuUnut(form: HTMLFormElement) {
  formSonuclari.delete(form);
  bekleyenler.delete(form);
  gonderimAnlari.set(form, performance.now());
}

/*
  BİLDİRİM GECİKİRSE (11.12.2026). Sonuç işlem bittiği anda okunamıyorsa
  (çerez henüz yok) kilit hemen kalkmaz: SONUC_BEKLEME_MS boyunca 100 ms'de
  bir yeniden sorulur. Bu sürede gelen başarı çekmeceyi kapatır (kilit
  kalır), hata kilidi kaldırır. Hiç sonuç gelmezse (işlem bildirim
  yazmıyor) kilit süre sonunda kalkar — bildirim yazmayan çekmece formu
  bu kadar süre kilitli kalır; bedeli bu, karşılığı geç gelen başarıda
  ikinci kaydın açılmaması.
*/
export const SONUC_BEKLEME_MS = 2500;

export function formSonucunuBekle(form: HTMLFormElement): Promise<IslemSonucu> {
  const hazir = formSonucunuOku(form);
  if (hazir) return Promise.resolve(hazir);
  const var_ = bekleyenler.get(form);
  if (var_) return var_;
  const vaat = new Promise<IslemSonucu>((coz) => {
    const bas = performance.now();
    const zamanlayici = window.setInterval(() => {
      const sonuc = formSonucunuOku(form);
      if (sonuc || performance.now() - bas >= SONUC_BEKLEME_MS) {
        window.clearInterval(zamanlayici);
        bekleyenler.delete(form);
        coz(sonuc);
      }
    }, 100);
  });
  bekleyenler.set(form, vaat);
  return vaat;
}

/*
  HATADA FORM VERİSİ KORUNUR (11.12.2026).

  React 19, `action` verilmiş bir formu işlem BAŞLARKEN sıfırlanmak üzere
  işaretliyor ve sıfırlamayı işlem bitince uyguluyor — sonuç ne olursa
  olsun. runPanelAction hatayı yakalayıp normal döndüğü için React bunu
  başarı sanıyor: eskiden "Bu adla bir departman zaten var" uyarısıyla
  birlikte formdaki her alan boşalıyordu, kullanıcı yeniden denemek için
  hepsini yeniden yazmak zorundaydı (Yeni departman çekmecesinde ölçüldü).
  Daha kötüsü, durumunu React'te tutan seçicilerin gizli alanı varsayılana
  dönüp ekranda seçili görünen değer GÖNDERİLMİYORDU.

  Gönderim anında alanların değeri alınır; işlem hatayla biterse sıfırlamadan
  sonra geri yazılır. Başarıda sıfırlama olduğu gibi kalır.
*/
type AlanDegeri =
  | { tur: "deger"; oge: HTMLInputElement | HTMLTextAreaElement; deger: string }
  | { tur: "isaret"; oge: HTMLInputElement; isaretli: boolean }
  | { tur: "secim"; oge: HTMLSelectElement; secili: boolean[] }
  | { tur: "dosya"; oge: HTMLInputElement; dosyalar: FileList | null };

export type FormGoruntusu = AlanDegeri[];

export function formGoruntusuAl(form: HTMLFormElement): FormGoruntusu {
  const alanlar: FormGoruntusu = [];
  for (const oge of Array.from(form.elements)) {
    if (oge instanceof HTMLInputElement) {
      if (oge.type === "checkbox" || oge.type === "radio") alanlar.push({ tur: "isaret", oge, isaretli: oge.checked });
      else if (oge.type === "file") alanlar.push({ tur: "dosya", oge, dosyalar: oge.files });
      else if (oge.type !== "submit" && oge.type !== "button" && oge.type !== "reset" && oge.type !== "image") alanlar.push({ tur: "deger", oge, deger: oge.value });
    } else if (oge instanceof HTMLTextAreaElement) {
      alanlar.push({ tur: "deger", oge, deger: oge.value });
    } else if (oge instanceof HTMLSelectElement) {
      alanlar.push({ tur: "secim", oge, secili: Array.from(oge.options, (secenek) => secenek.selected) });
    }
  }
  return alanlar;
}

export function formGoruntusunuGeriYaz(alanlar: FormGoruntusu) {
  for (const alan of alanlar) {
    if (!alan.oge.isConnected) continue;
    if (alan.tur === "deger") { if (alan.oge.value !== alan.deger) alan.oge.value = alan.deger; }
    else if (alan.tur === "isaret") alan.oge.checked = alan.isaretli;
    else if (alan.tur === "secim") Array.from(alan.oge.options).forEach((secenek, i) => { if (i < alan.secili.length) secenek.selected = alan.secili[i]; });
    else if (alan.dosyalar && alan.oge.files !== alan.dosyalar) {
      try { alan.oge.files = alan.dosyalar; } catch { /* Eski tarayıcı FileList atamasını reddederse dosya yeniden seçilir. */ }
    }
  }
}
