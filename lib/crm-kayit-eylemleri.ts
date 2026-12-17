/*
  CRM LİSTELERİNİN DİŞLİ MENÜSÜ: HANGİ İŞLEM KİME, HANGİ DURUMDA (02.12.2026).

  Satır sonundaki dişli yalnızca o kaydın menüsünü açıyor; menüdeki her
  işlem detay sayfasında zaten var olan bir işlem ve AYNI koşulla
  görünüyor. Koşul burada, saf işlevde yazılı — liste sayfası ile detay
  sayfası ayrı ayrı yazınca biri ötekinden sapıyordu: detaydaki "Temsilci
  ata" `crm.talep.yonet`'e bakıyordu, sunucu işlemi (assignOpportunity)
  ise `crm.kayit.ata` istiyor. Yöneticide ikisi birlikte açık olduğu için
  fark görünmüyordu; kurum yetkileri ayırınca düğme görünüp işlem
  reddedilirdi. Artık menü de sunucunun baktığı anahtara bakıyor.

  "Yorum yap" (02.12.2026) üç türde de var: kurum içi yorum bugün CRM
  modülüne erişen herkese açık (actions.ts → yorum kapısı); hangi kaydın
  zincirine yazılabileceğini RLS söylüyor.

  Sıra: aç ve gezinme → kayıt üzerinde işlem → oluşturma → (ayırıcı) →
  kapatan/silen işlemler en altta, kırmızı. Görünürlük yetkiye bağlı
  ama son söz sunucuda ve RLS'te: menü yalnızca "tıklanınca reddedilecek
  düğmeyi göstermemek" için var (AGENTS.md: yetki üç yerde).
*/

export type EylemTonu = "normal" | "tehlike";
export type KayitEylemi = {
  anahtar: string;
  etiket: string;
  ton: EylemTonu;
  /*
    Finans (09.12.2026): işlemin gideceği adres. Finans satırlarının
    işlemleri çoğunlukla aynı sayfanın sağ çekmecesini açıyor (?musteri=,
    ?alacak=, ?maliyet=…); adres sayfada kuruluyor, menü yalnızca gidiyor.
    Aynı sayfadaki adres kaydırmayı korur.
  */
  href?: string;
  /** Adres yeni sekmede açılır (fatura PDF'i: sayfa değil, belge). */
  yeniSekme?: boolean;
  /** Kaydın tam sayfası (çekmecedeki "Tam sayfada aç"): panel içi kayıt açılışına girmeden sayfaya gider. */
  tamSayfa?: boolean;
  /** Finans: sunucu işlemine gidecek alanlar (işlem menüye `sunucuIslemleri` ile verilir). */
  alanlar?: Record<string, string>;
  /** Finans: sunucu işleminden önce sorulacak onay. */
  onay?: { baslik: string; metin: string };
  /*
    Doçentlik (17.12.2026): işlem, sayfadaki sunucuda çizilmiş bir çekmeceyi
    açan pencere olayını yayar (kriter seti ayrıntısı, kural düzeltme, yeni
    sürüm). Olay adı ve ayrıntısı düz veri: menü istemcide, çekmece sunucuda
    çiziliyor ve aralarından işlev geçemez.
  */
  olay?: string;
  olayDetay?: unknown;
};

/** Sayfanın `izin()` işlevinin daraltılmış hâli: testte düz bir küme yetiyor. */
export type Izin = (anahtar: string) => boolean;

const e = (anahtar: string, etiket: string, ton: EylemTonu = "normal"): KayitEylemi => ({ anahtar, etiket, ton });

/*
  DETAYI AÇ (10.12.2026). Dört listede satır menüsünün ilk işlemi; satıra
  tıklamakla aynı yere, kaydın tam sayfa adresine gider (çekmeceye girmez,
  app/panel/crm/liste-donusu.ts). Eskiden türüne göre "Talebi aç",
  "Teklifi aç", "Sözleşmeyi aç", "İşi aç" yazıyordu ve kaydı bulunulan
  sayfanın çekmecesinde açıyordu; satır tıklaması da öyleydi. Detay
  sayfasının kendi menüsünde bu işlem yok (KayitMenusu detayda "ac"ı düşürür).
*/
const DETAYI_AC: KayitEylemi = { anahtar: "ac", etiket: "Detayı aç", ton: "normal", tamSayfa: true };

/* ── Talep ─────────────────────────────────────────────────────────── */

export type TalepMenuGirdisi = {
  stage: string;
  atanmisMi: boolean;
  /** Satışçı listesinden kaldırabilir mi (sayfanın birakabilir kuralı: kendine atanmış, açık, kaldırılmamış). */
  birakabilir: boolean;
};

/* Teklif ve sözleşme aşamasındaki talepte yeni teklif yine verilebiliyor
   (detay sayfasının kuralı); yalnızca "Teklif" aşamasında açık bir
   teklif beklendiği için oluşturma menüde yok. */
const TEKLIF_SONRASI = new Set(["contract", "won", "completed"]);

export function talepEylemleri(talep: TalepMenuGirdisi, izin: Izin): KayitEylemi[] {
  const arsivde = talep.stage === "lost";
  const liste: KayitEylemi[] = [DETAYI_AC, e("duzenle", "Düzenle"), e("yorum", "Yorum yap"), e("hatirlatici", "Hatırlatıcı ekle")];
  /* Atama: arşivdeki talep dışında hepsi — kaynağı (web sitesi, Instagram, WhatsApp…) fark etmez. */
  if (izin("crm.kayit.ata") && !arsivde) liste.push(e("ata", talep.atanmisMi ? "Temsilciyi değiştir" : "Temsilci ata"));
  if (!arsivde && talep.stage !== "proposal") {
    /* createProposal bir yetenek istemiyor (satışçı kendi talebine teklif hazırlayabiliyor; RLS kaydı söylüyor). */
    liste.push(e("teklif", TEKLIF_SONRASI.has(talep.stage) ? "Yeni teklif oluştur" : "Teklif oluştur"));
    /* createContractDirectly crm.sozlesme.yonet istiyor. */
    if (izin("crm.sozlesme.yonet")) liste.push(e("sozlesme", "Direkt sözleşme oluştur"));
  }
  if (talep.birakabilir) liste.push(e("birak", "Listemden kaldır", "tehlike"));
  /*
    TALEP SİLİNMEZ, ARŞİVLENİR. Talepte kalıcı silme hiç olmadı: kayıt
    "Arşivlendi" aşamasına düşüyor, sebebi ve geçmişiyle duruyor (düğme
    eskiden "Sil" yazıyordu ve kayıt silinmiyordu — actions.ts
    archiveOpportunity). Menünün en altındaki kırmızı işlem bu yüzden
    "Talebi arşivle"; silme kuralı değiştirilmedi.
  */
  if (izin("crm.talep.arsivle") && !arsivde) liste.push(e("arsivle", "Talebi arşivle", "tehlike"));
  return liste;
}

/* ── Teklif ────────────────────────────────────────────────────────── */

export type TeklifMenuGirdisi = {
  status: string;
  /** Yeni revizyonla değişmiş teklif (superseded_by dolu). */
  degisti: boolean;
  /** Bu tekliften açılmış sözleşme var. */
  sozlesmeVar: boolean;
  /** Müşteriye gönderilmiş (bağlantısı üretilmiş). */
  gonderildi: boolean;
  revizyonVar: boolean;
};

export const TEKLIF_KILITLI = new Set(["accepted", "rejected", "archived"]);

export function teklifEylemleri(teklif: TeklifMenuGirdisi, izin: Izin): KayitEylemi[] {
  const kilitli = TEKLIF_KILITLI.has(teklif.status);
  const yonetir = izin("crm.teklif.yonet");
  const liste: KayitEylemi[] = [DETAYI_AC];
  if (!kilitli) liste.push(e("duzenle", "Düzenle"));
  liste.push(e("yorum", "Yorum yap"), e("hatirlatici", "Hatırlatıcı ekle"));
  /* Detay sayfasıyla aynı: gönderilmemiş teklifte "Müşteriye gönder", her iki hâlde de (müşteri sözlü onay verdiyse) "Sözleşmeye dönüştür". */
  const acik = !kilitli && !teklif.degisti && !teklif.sozlesmeVar && yonetir;
  if (acik && !teklif.gonderildi) liste.push(e("gonder", "Müşteriye gönder"));
  if (!kilitli && !teklif.sozlesmeVar && yonetir) liste.push(e("donustur", "Sözleşmeye dönüştür"));
  liste.push(e("talep", "Talebe git"));
  if (teklif.revizyonVar) liste.push(e("revizyonlar", "Revizyon geçmişi"));
  if (!kilitli && yonetir) liste.push(e("kapat", "Teklifi kapat", "tehlike"));
  /*
    Silme, detaydaki kuralla: yalnızca kapanmamış teklifte ve
    crm.teklif.sil ile (RLS de owner/admin'e açık). Sözleşmesi olan
    teklifi sunucu zaten reddediyor (deleteProposal); menü o düğmeyi hiç
    göstermiyor ki kullanıcı reddi tıkladıktan sonra öğrenmesin.
  */
  if (!kilitli && !teklif.sozlesmeVar && izin("crm.teklif.sil")) liste.push(e("sil", "Teklifi sil", "tehlike"));
  return liste;
}

/* ── Sözleşme ──────────────────────────────────────────────────────── */

export type SozlesmeMenuGirdisi = {
  status: string;
  isVar: boolean;
  /** İmza bağlantısı üretilmiş (müşteriye gitmiş olması gerekmez). */
  baglantiVar: boolean;
};

export const SOZLESME_KILITLI = new Set(["signed", "completed", "rejected", "cancelled"]);

export function sozlesmeEylemleri(sozlesme: SozlesmeMenuGirdisi, izin: Izin): KayitEylemi[] {
  const kilitli = SOZLESME_KILITLI.has(sozlesme.status);
  const yonetir = izin("crm.sozlesme.yonet");
  const liste: KayitEylemi[] = [DETAYI_AC];
  if (!kilitli) liste.push(e("duzenle", "Düzenle"));
  liste.push(e("yorum", "Yorum yap"), e("hatirlatici", "Hatırlatıcı ekle"));
  /*
    TASLAK → BAĞLANTI → GÖNDERİM (02.12.2026, lib/sozlesme-gonderim.ts).
    Eskiden tek "İmzaya gönder" vardı ve bağlantıyı üretirken durumu da
    "Gönderildi"ye alıyordu. Taslakta önce "Sözleşme linki oluştur",
    bağlantı hazırsa "Müşteriye gönder" (detaydaki gönderim kontrolleri).
    Gönderilmiş sözleşmede ikisi de yok.
  */
  if (sozlesme.status === "draft" && !sozlesme.isVar && yonetir) {
    liste.push(sozlesme.baglantiVar ? e("gonder", "Müşteriye gönder") : e("baglanti", "Sözleşme linki oluştur"));
  }
  if (sozlesme.isVar) liste.push(e("is", "İşe git"));
  liste.push(e("talep", "Talebe git"));
  if (!kilitli && yonetir) liste.push(e("kapat", "Sözleşmeyi kapat", "tehlike"));
  /*
    Silme detaydaki kuralla: crm.sozlesme.sil (RLS owner/admin). İmzalı
    sözleşmede de görünüyor çünkü detayda da görünüyordu; asıl engeller
    sunucuda (iş, ödeme planı, maliyet, ek, müşteri yazışması —
    deleteContract) ve imza kanıtı tetikleyicide. Menü bunları
    gevşetmiyor, yalnızca aynı yere bağlanıyor.
  */
  if (izin("crm.sozlesme.sil")) liste.push(e("sil", "Sözleşmeyi sil", "tehlike"));
  return liste;
}

/* ── Operasyon işi ─────────────────────────────────────────────────── */

/*
  OPERASYON → İŞLER DİŞLİ MENÜSÜ (03.12.2026, onaylı İşler mockup'ı;
  08.12.2026'da genişledi). Her biri iş detayında zaten var olan bir
  işleme ve AYNI yetki koşuluna bağlı (app/panel/operations/actions.ts):
    • İşi düzenle → updateWorkflowDetails (tek Kaydet): yöneticiler
      (operations.is.yonet) ve işin asıl ya da ek sorumlusu
      (isManagerOrAssignee). Arşivdeki iş değişmiyor. Eskiden adı
      "Düzenle"ydi ve yalnızca termin ile durumu değiştiriyordu.
    • Sorumlu ata / değiştir → setWorkflowAssignees (çoklu seçim):
      operations.gorev.ata.
    • Aşamayı güncelle → iş detayının Görevler çekmecesi İşler'de açılır;
      görev işlemleri oradaki yetkileriyle. Yönetici ya da sorumlu, işin
      adımı varsa, arşivde değilse. Eskiden aşama adlarının radyo
      listesiydi (moveWorkflowToStage).
    • Müşteri görüşmeleri · Kurum içi yorumlar (08.12.2026) → iş
      detayındaki iki çekmece İşler'de açılır. Okumak işi görebilen
      herkese açık (detay sayfasıyla aynı); yazma kuralları çekmecenin
      içinde. Yorumlar talebin kaydında tutulduğu için yalnızca talebe
      bağlı işte (yorumVar). Arşivdeki işte de açılıyor: yazışma kaydı
      okunabilir kalmalı.
    • İşi arşivle (08.12.2026) → yalnızca TAMAMLANAN iş, yönetici ya da
      sorumlu (archiveWorkflow'un kuralı). Masaüstünde satırın sağında,
      dişlinin solunda ikon düğmesi de var; dar ekranda o düğme gizli ve
      işlem buradan. Eskiden yalnızca Durum hücresindeki "Arşivle"
      düğmesiyle yapılabiliyordu (telefonda ulaşılmıyordu).
  Son söz yine sunucuda ve RLS'te.
*/
export type IsMenuGirdisi = {
  status: string;
  /** Kullanıcı yönetici ya da işin asıl/ek sorumlusu mu (isManagerOrAssignee). */
  yonetirVeyaSorumlu: boolean;
  /** İşin en az bir adımı var mı (aşama seçenekleri adımlardan çıkıyor). */
  adimVar: boolean;
  /** İşin sorumlusu var mı (asıl ya da ek): menü metni "ata" ya da "değiştir". */
  atanmisMi?: boolean;
  /** Kurum içi yorum yeri var mı (iş bir talebe bağlı). */
  yorumVar?: boolean;
};

export function isEylemleri(is: IsMenuGirdisi, izin: Izin): KayitEylemi[] {
  const arsivde = is.status === "archived";
  const liste: KayitEylemi[] = [DETAYI_AC];
  if (!arsivde && is.yonetirVeyaSorumlu) liste.push(e("duzenle", "İşi düzenle"));
  if (!arsivde && izin("operations.gorev.ata")) liste.push(e("sorumlu", is.atanmisMi === false ? "Sorumlu ata" : "Sorumlu değiştir"));
  if (!arsivde && is.yonetirVeyaSorumlu && is.adimVar) liste.push(e("asama", "Aşamayı güncelle"));
  liste.push(e("gorusmeler", "Müşteri görüşmeleri"));
  if (is.yorumVar) liste.push(e("yorumlar", "Kurum içi yorumlar"));
  if (is.status === "completed" && is.yonetirVeyaSorumlu) liste.push(e("arsivle", "İşi arşivle"));
  return liste;
}
