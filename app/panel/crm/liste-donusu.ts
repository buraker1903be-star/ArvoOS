/*
  LİSTEDEN TAM SAYFA DETAYA VE GERİ (10.12.2026, kurum sahibinin talimatı).

  Talepler, Teklifler, Sözleşmeler ve İşler'de satıra ilk tıklama kaydın
  KENDİ adresine gider (/panel/crm/requests/<id> …). Eskiden 09.12.2026'dan
  beri satır kaydı bulunulan sayfanın sağ çekmecesinde açıyordu
  (components/kayit-gezinme.tsx); bu dört listede çekmece aradan kalktı.
  Diğer yerlerde (Tahsilatlar → sözleşme, Ctrl+K…) panel içi açılış aynen.

  Tam sayfaya gidince liste sayfası kalkıyor; geri dönüşte arama, süzgeç
  ve sıralama adresten geri geliyor ama iki şey gelmiyor:
   • kaydırma — liste kendi kutusunda (.talep-tablo) kayıyor, tarayıcının
     kaydırma geri yüklemesi yalnızca pencereye bakıyor;
   • "sayfa" — listeler kaydırdıkça grup yüklüyor (tablo/sonsuz-satirlar),
     yeniden kurulan liste yalnızca ilk grupla geliyor.
  Bu yüzden detaya giderken listenin adresi, yüklü satır sayısı ve
  kaydırma kutularının konumu oturum deposuna yazılıyor; liste aynı
  adresle yeniden kurulunca önce satırlar o sayıya kadar yükleniyor
  (SonsuzSatirlar), sonra kaydırma geri yazılıyor (SatirTiklama).
  Detay sayfasındaki "← Talepler" bağlantısı (ListeyeDon) da bu kayda
  bakıyor: listeden gelindiyse tarayıcının geri adımı, gelinmediyse
  kayıtlı liste adresi.

  Kayıt yalnızca BİR kez tüketilir ve 30 dakika geçerlidir: sonradan menüden
  aynı listeye gelen kişi eski bir konuma atlamasın.
*/

const ANAHTAR = "panel-liste-donusu";
const OMUR_MS = 30 * 60 * 1000;
export const LISTE_DONUS_HAZIR = "panel-liste-donus-hazir";

export type ListeDonusu = {
  /** Liste adresi: yol + sorgu (arama, süzgeç, sıralama). */
  adres: string;
  /** Gidilen detayın yolu (ListeyeDon geri adımın listeye çıkacağını buradan bilir). */
  detay: string;
  /** Tabloda görünen satır sayısı (kaydırdıkça yüklenenler dahil). */
  satir: number;
  /** Kaydırılmış ata kutular: listenin kabından yukarı doğru derinlik → konum. */
  kaydirma: { derinlik: number; ust: number }[];
  pencere: number;
  zaman: number;
};

let kayitliKap: HTMLElement | null = null;

/** Tam sayfa kipindeki liste kabını bildirir (SatirTiklama tamSayfa). Menü kabın dışında (popover) açıldığı için. */
export function listeKabiniBildir(kap: HTMLElement | null) { kayitliKap = kap; }

const bulunulanAdres = () => window.location.pathname + window.location.search;

function atalar(kap: HTMLElement): HTMLElement[] {
  const liste: HTMLElement[] = [];
  for (let el: HTMLElement | null = kap; el && el !== document.body; el = el.parentElement) liste.push(el);
  return liste;
}

/** Detaya gitmeden hemen önce: liste adresi, satır sayısı, kaydırma. */
export function listeDonusunuKaydet(detayAdresi: string, kap: HTMLElement | null = kayitliKap) {
  if (!kap || !kap.isConnected) return;
  try {
    const kaydirma = atalar(kap).map((el, derinlik) => ({ derinlik, ust: el.scrollTop })).filter((k) => k.ust > 0);
    const satir = kap.querySelectorAll("tbody tr:not(.sonsuz-gozcu)").length;
    const kayit: ListeDonusu = { adres: bulunulanAdres(), detay: new URL(detayAdresi, window.location.href).pathname, satir, kaydirma, pencere: window.scrollY, zaman: Date.now() };
    sessionStorage.setItem(ANAHTAR, JSON.stringify(kayit));
  } catch { /* Depo kapalıysa (gizli pencere kotası) dönüş yalnızca adresle olur. */ }
}

/** Kayıt (tüketmeden). Süresi geçmişse yok. */
export function listeDonusu(): ListeDonusu | null {
  try {
    const ham = sessionStorage.getItem(ANAHTAR);
    if (!ham) return null;
    const k = JSON.parse(ham) as ListeDonusu;
    if (!k || typeof k.adres !== "string" || Date.now() - k.zaman > OMUR_MS) return null;
    return k;
  } catch { return null; }
}

/** Bu adresin bekleyen dönüşü (liste yeniden kurulurken). */
export function bekleyenDonus(): ListeDonusu | null {
  const k = listeDonusu();
  return k && k.adres === bulunulanAdres() ? k : null;
}

export function listeDonusunuTuket() {
  try { sessionStorage.removeItem(ANAHTAR); } catch { /* yok sayılır */ }
}

/** Kaydırmayı geri yazar: aynı derinlikteki ata kutular + pencere. */
export function kaydirmayiGeriYaz(kap: HTMLElement, k: ListeDonusu) {
  const zincir = atalar(kap);
  for (const { derinlik, ust } of k.kaydirma) { const el = zincir[derinlik]; if (el) el.scrollTop = ust; }
  if (k.pencere) window.scrollTo(0, k.pencere);
}
