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
const kapanacaklar = new WeakSet<HTMLFormElement>();
const bekleyenler = new WeakMap<HTMLFormElement, Promise<IslemSonucu>>();

/*
  İŞLEM SONUCU ÇEREZİ (lib/panel-action.ts → ISLEM_COOKIE). Bildirimden
  bağımsız ve yanıtla birlikte geliyor: React formu sıfırladığında
  okunabilir. Gönderimde silinir (önceki işlemin kalıntısı bu gönderime
  yazılmasın), okununca silinir. Eskiden sonuç yalnızca bildirimden
  okunuyordu: bildirim kaybolur ya da 2,5 sn'den geç gelirse kilit
  kalkıyor, açık kalan çekmecede ikinci tıklama ikinci kaydı açıyordu.
*/
const ISLEM_CEREZI = "arvo_islem";
export function islemCereziniAl(): { sonuc: Exclude<IslemSonucu, null>; kapanir: boolean } | null {
  const kayit = document.cookie.split("; ").find((x) => x.startsWith(`${ISLEM_CEREZI}=`));
  if (!kayit) return null;
  islemCereziniSil();
  const deger = kayit.slice(ISLEM_CEREZI.length + 1);
  if (deger === "h") return { sonuc: "hata", kapanir: false };
  if (deger === "b1" || deger === "b0") return { sonuc: "basari", kapanir: deger === "b1" };
  return null;
}
export function islemCereziniSil() {
  document.cookie = `${ISLEM_CEREZI}=; Max-Age=0; path=/`;
}

export function formSonucunuOku(form: HTMLFormElement): IslemSonucu {
  const kayitli = formSonuclari.get(form);
  if (kayitli) return kayitli;
  /* Önce bildirim: FlashToast mesajı hemen göstersin ve başarıda çekmeceyi kendi yolundan kapatsın. */
  let sonuc = islemSonucunuOku();
  const gonderim = gonderimAnlari.get(form);
  if (!sonuc && sonGelen && gonderim !== undefined && sonGelen.an >= gonderim) sonuc = sonGelen.sonuc;
  /* Karar sonuç çerezinden: bildirim kaybolsa ya da gecikse de işlemin kendi sonucu. */
  const cerez = islemCereziniAl();
  if (cerez) {
    sonuc = cerez.sonuc;
    if (cerez.kapanir) kapanacaklar.add(form);
  }
  if (sonuc) formSonuclari.set(form, sonuc);
  return sonuc;
}

/**
 * Başarı mesajlı mıydı: çekmecenin "başarıda kapanır" kuralı bu işleme uygulanacak.
 * Bildirim kaybolduysa ya da gecikiyorsa çekmece kilidi kapatmayı kendisi yapar.
 */
export function formBasaridaKapanir(form: HTMLFormElement) {
  return formSonuclari.get(form) === "basari" && kapanacaklar.has(form);
}

/** Yeni gönderim: önceki sonuç unutulur, gönderim anı yazılır (bu andan önce gelen sonuç bu forma ait değil). */
export function formSonucunuUnut(form: HTMLFormElement) {
  formSonuclari.delete(form);
  kapanacaklar.delete(form);
  bekleyenler.delete(form);
  gonderimAnlari.set(form, performance.now());
  islemCereziniSil();
}

/*
  BİLDİRİM GECİKİRSE (11.12.2026). Sonuç işlem bittiği anda okunamıyorsa
  (çerez henüz yok) kilit hemen kalkmaz: SONUC_BEKLEME_MS boyunca 100 ms'de
  bir yeniden sorulur. runPanelAction'dan geçen her işlem sonuç çerezini
  yanıtla birlikte yazdığı için bekleme artık yalnızca sarmalayıcıdan
  geçmeyen işlemler içindir (onlar sonuç yazmıyor; hata fırlatırlarsa
  React formu sıfırlamaz, sıfırlandıysa işlem bitmiştir). Süre dolunca
  kilit kalkar.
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
