/*
  TABLO SÜTUN TERCİHLERİ VE SIRALAMA (02.12.2026). Saf modül; testi
  tests/unit/tablo-tercihleri.test.ts. Saklama: panel_tablo_tercihleri
  (migration 20261202144931), çalışan + kurum + tablo başına bir satır.

  Kurallar:
   1. Kullanıcı yalnızca GÖRMEYE YETKİLİ OLDUĞU sütunları seçebilir.
      Katalog sayfada kullanıcıya göre kuruluyor (yetki isteyen sütun
      yetkisizde katalogda hiç yok); kayıtlı tercih okunurken bu katalogla
      KESİŞTİRİLİYOR. Tercih satırına yazılmış bir anahtar bir sütunu
      açamaz.
   2. Kimliği taşıyan sütunlar (kayıt no, müşteri) gizlenemez.
   3. Varsayılan sütunlar ve sıraları değişmedi; eklenebilir sütunlar
      (yorum sayısı, son yazan, kayıt tarihi…) VARSAYILAN GİZLİ gelir ve
      başlık menüsünden açılır.
   4. Sıralama yalnızca VERİTABANINDA bir sütunu olan başlıklarda: sıra
      sayfalamadan ÖNCE, süzgece uyan bütün kayıtlara uygulanıyor. Sayfa
      başına hesaplanan sütunlar (yorum sayısı, son yazan, sonraki takip,
      takip sorumlusu, son temas) sıralanmıyor — bellekte sıralamak
      "bu sayfanın sırası" olurdu (AGENTS.md: süzme, sayma, sayfalama
      sunucuda).
*/

/*
  Finans tabloları (09.12.2026): Müşteriler, Tahsilatlar (açık alacaklar ve
  tahsil edilenler ayrı tablo: sütunları farklı), İş Maliyetleri, Ödemeler
  (planlanan/geciken ve ödenenler ayrı), Faturalar ve Raporlar'ın kayıt
  dökümleri. Tercih satırının tablo adı yalnızca biçimle denetleniyor
  (panel_tablo_tercihleri_tablo_check: ^[a-z_]{2,40}$); yeni anahtar
  migration istemiyor, buradaki listeye girmesi yetiyor.
*/
export type TabloAnahtari = "crm_talepler" | "crm_teklifler" | "crm_sozlesmeler" | "operasyon_isler" | "operasyon_gorev_ozeti"
  | "finans_musteriler" | "finans_alacaklar" | "finans_tahsilatlar" | "finans_maliyetler" | "finans_odemeler" | "finans_odeme_kayitlari" | "finans_faturalar" | "finans_tedarikciler"
  | "rapor_satis_buyuk" | "rapor_crm_degerli" | "rapor_teklif_bekleyen" | "rapor_tahsilat_musteri" | "rapor_operasyon_geciken"
  | "ik_personel";
export const TABLOLAR: readonly TabloAnahtari[] = ["crm_talepler", "crm_teklifler", "crm_sozlesmeler", "operasyon_isler", "operasyon_gorev_ozeti",
  "finans_musteriler", "finans_alacaklar", "finans_tahsilatlar", "finans_maliyetler", "finans_odemeler", "finans_odeme_kayitlari", "finans_faturalar", "finans_tedarikciler",
  "rapor_satis_buyuk", "rapor_crm_degerli", "rapor_teklif_bekleyen", "rapor_tahsilat_musteri", "rapor_operasyon_geciken",
  "ik_personel"];

export type VeriTuru = "metin" | "tarih" | "sayi";

export type Sutun = {
  anahtar: string;
  ad: string;
  /** Gizlenemez (kayıt no, müşteri). */
  sabit?: boolean;
  /** Eklenebilir sütun: varsayılan düzende yok, başlık menüsünden açılır. */
  varsayilanGizli?: boolean;
  /** Sıralanabilirse listenin veri kaynağındaki sütun adı ve türü. */
  sira?: { kolon: string; tur: VeriTuru };
  /** Bu sütunu görmek için gereken yetenek (yoksa katalogda yer almaz). */
  yetki?: string;
  /** Sağa hizalı sayı/para sütunu (başlık ve hücre crm-col-amount). Finans tutarları. */
  sag?: boolean;
};

export type Tercih = {
  /** Varsayılanda görünüp kullanıcının gizlediği sütunlar. */
  gizli: string[];
  /** Varsayılanda gizli olup kullanıcının açtığı sütunlar. */
  acik: string[];
  /** Kullanıcının sütun sırası (boş: varsayılan sıra). */
  sira: string[];
  genislik: Record<string, number>;
};
export const BOS_TERCIH: Tercih = { gizli: [], acik: [], sira: [], genislik: {} };

export const EN_DAR = 72;
export const EN_GENIS = 560;

const t = (kolon: string): Sutun["sira"] => ({ kolon, tur: "tarih" });
const m = (kolon: string): Sutun["sira"] => ({ kolon, tur: "metin" });
const s = (kolon: string): Sutun["sira"] => ({ kolon, tur: "sayi" });

/* Üç tabloda ortak eklenebilir sütunlar. "Hizmet türü" Teklifler ve
   Sözleşmeler'de zaten varsayılan sütun; Talepler'de müşteri panelinde
   konunun alt satırında yazıyor — aynı bilgiyi ikinci kez eklemiyoruz. */
const ortakEk = (kayitAdi: string): Sutun[] => [
  { anahtar: "yorum", ad: "Yorum sayısı", varsayilanGizli: true },
  { anahtar: "sonYazan", ad: "Son yorumu yazan", varsayilanGizli: true },
  { anahtar: "kayit", ad: kayitAdi, varsayilanGizli: true, sira: t("created_at") },
  { anahtar: "takipSorumlu", ad: "Takip sorumlusu", varsayilanGizli: true },
];

/** Tablonun bütün sütunları, varsayılan sırasıyla (sunucu işlemi yazarken buna göre ayıklar). */
export const TABLO_SUTUNLARI: Record<TabloAnahtari, Sutun[]> = {
  crm_talepler: [
    { anahtar: "no", ad: "No", sabit: true, sira: t("created_at") },
    { anahtar: "konu", ad: "Talep konusu", sira: m("title") },
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("customer_name") },
    { anahtar: "hizmet", ad: "Hizmet türü", sira: m("hizmet_turu") },
    { anahtar: "temsilci", ad: "Temsilci", sira: m("temsilci_adi") },
    { anahtar: "durum", ad: "Durum", sira: m("stage") },
    { anahtar: "teslim", ad: "Teslim", sira: t("expected_close_date") },
    { anahtar: "takip", ad: "Sonraki takip" },
    /* Talepler'de kayıt tarihi = sisteme geliş tarihi: tek sütun. */
    ...ortakEk("Sisteme geliş"),
    { anahtar: "kaynak", ad: "Talep kaynağı", varsayilanGizli: true, sira: m("source") },
    { anahtar: "sonTemas", ad: "Son temas", varsayilanGizli: true },
  ],
  crm_teklifler: [
    { anahtar: "no", ad: "No", sabit: true, sira: m("proposal_no") },
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("customer_name") },
    { anahtar: "hizmet", ad: "Hizmet türü" },
    { anahtar: "temsilci", ad: "Temsilci" },
    { anahtar: "tutar", ad: "Tutar", sira: s("amount") },
    { anahtar: "durum", ad: "Durum", sira: m("teklif_grubu") },
    /* Geçerlilik tarihi zaten varsayılan sütun ("Geçerlilik"). */
    { anahtar: "gecerlilik", ad: "Geçerlilik", sira: t("valid_until") },
    { anahtar: "takip", ad: "Sonraki takip" },
    ...ortakEk("Kayıt tarihi"),
    { anahtar: "gonderim", ad: "Gönderim tarihi", varsayilanGizli: true, sira: t("sent_at") },
    { anahtar: "yanit", ad: "Müşteri yanıtı", varsayilanGizli: true },
  ],
  crm_sozlesmeler: [
    { anahtar: "no", ad: "No", sabit: true, sira: m("contract_no") },
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("customer_name") },
    { anahtar: "hizmet", ad: "Hizmet türü" },
    { anahtar: "temsilci", ad: "Temsilci" },
    { anahtar: "tutar", ad: "Tutar", sira: s("amount") },
    { anahtar: "durum", ad: "Durum", sira: m("sozlesme_grubu") },
    { anahtar: "teslim", ad: "Teslim", sira: t("due_date") },
    { anahtar: "takip", ad: "Sonraki takip" },
    ...ortakEk("Kayıt tarihi"),
    { anahtar: "imzaDurumu", ad: "İmza durumu", varsayilanGizli: true },
    { anahtar: "imzaSon", ad: "İmza son tarihi", varsayilanGizli: true },
    { anahtar: "imzaTarihi", ad: "İmza tarihi", varsayilanGizli: true, sira: t("signed_at") },
  ],
  /*
    OPERASYON → İŞLER (03.12.2026, onaylı AkademikMerkez İşler mockup'ı):
    İş, Müşteri, Aşama, Sorumlu, Teslim, Durum. Sıralama
    operasyon_is_suz'un sütunlarında, yani veritabanında ve süzgece uyan
    BÜTÜN kayıtlar üzerinde (kaydırdıkça yüklenen gruplar ondan sonra
    ayrılıyor). 08.12.2026'dan beri Aşama, Sorumlu, Öncelik ve İlerleme de
    sıralanıyor: görünümde anahtarları var (20261208102141 — aşamanın iş
    akışındaki sırası, alfabetik sorumlu adları, öncelik sırası, yüzde).
    Eskiden bu dört sütun sayfa başına hesaplandığı için sıralanamıyordu;
    bellekte sıralamak "bu sayfanın sırası" olurdu.
  */
  operasyon_isler: [
    { anahtar: "is", ad: "İş", sabit: true, sira: m("title") },
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("customer_name") },
    { anahtar: "asama", ad: "Aşama", sira: s("asama_sirasi") },
    { anahtar: "sorumlu", ad: "Sorumlu", sira: m("sorumlu_adlari") },
    { anahtar: "teslim", ad: "Teslim", sira: t("due_date") },
    { anahtar: "durum", ad: "Durum", sira: m("status") },
    { anahtar: "oncelik", ad: "Öncelik", varsayilanGizli: true, sira: s("oncelik_sirasi") },
    { anahtar: "ilerleme", ad: "İlerleme", varsayilanGizli: true, sira: s("ilerleme_yuzdesi") },
    { anahtar: "sonTemas", ad: "Son temas", varsayilanGizli: true },
    { anahtar: "kayit", ad: "Oluşturulma", varsayilanGizli: true, sira: t("created_at") },
  ],
  /*
    İŞ DETAYI → GÖREVLER KARTI (08.12.2026). Yalnızca sütun GENİŞLİĞİ
    saklanıyor (lib/gorev-sutunlari.ts): dört sütun da sabit, gizlenmez
    ve taşınmaz, sıralama yok. Ayrı bir tercih tablosu açmak yerine aynı
    satır yapısı (kullanıcı + kurum + tablo) kullanılıyor.
  */
  operasyon_gorev_ozeti: [
    { anahtar: "gorev", ad: "Görev", sabit: true },
    { anahtar: "sorumlu", ad: "Sorumlu", sabit: true },
    { anahtar: "termin", ad: "Termin", sabit: true },
    { anahtar: "durum", ad: "Durum", sabit: true },
  ],
  /*
    FİNANS (09.12.2026). Sıralama anahtarı (`sira.kolon`) burada bir
    veritabanı sütunu DEĞİL, satırın hesaplanmış alanı: açık bakiye,
    kalan ve durum alacak dağıtımından geliyor. Sıra yine sunucuda ve
    süzgece uyan BÜTÜN küme üzerinde (lib/finans/liste-motoru.ts), gruplar
    ondan sonra kesiliyor — kural 4 aynen geçerli. Varsayılan sütunlar
    eski Finans tablolarının sütunları; eklenebilirler varsayılan gizli.
  */
  finans_musteriler: [
    { anahtar: "ad", ad: "Ad / unvan", sabit: true, sira: m("ad") },
    { anahtar: "tip", ad: "Tip", sira: m("tip") },
    { anahtar: "iletisim", ad: "İletişim", sira: m("iletisim") },
    { anahtar: "bakiye", ad: "Açık bakiye", sira: s("bakiye"), sag: true },
    { anahtar: "sonHareket", ad: "Son hareket", sira: t("sonHareket") },
    { anahtar: "geciken", ad: "Gecikmiş", varsayilanGizli: true, sira: s("geciken"), sag: true },
    { anahtar: "eposta", ad: "E-posta", varsayilanGizli: true, sira: m("eposta") },
    { anahtar: "vergi", ad: "Vergi no", varsayilanGizli: true, sira: m("vergi") },
    { anahtar: "kayit", ad: "Kayıt tarihi", varsayilanGizli: true, sira: t("kayit") },
  ],
  finans_alacaklar: [
    { anahtar: "vade", ad: "Vade", sira: t("vade") },
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("musteri") },
    { anahtar: "kalem", ad: "Kalem", sabit: true, sira: m("kalem") },
    { anahtar: "tutar", ad: "Tutar", sira: s("tutar"), sag: true },
    { anahtar: "odenen", ad: "Tahsil edilen", sira: s("odenen"), sag: true },
    { anahtar: "kalan", ad: "Kalan", sira: s("kalan"), sag: true },
    { anahtar: "durum", ad: "Durum", sira: m("durum") },
    { anahtar: "sozlesme", ad: "Sözleşme", varsayilanGizli: true, sira: m("sozlesme") },
    { anahtar: "birim", ad: "Para birimi", varsayilanGizli: true, sira: m("birim") },
  ],
  finans_tahsilatlar: [
    { anahtar: "tarih", ad: "Tarih", sira: t("tarih") },
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("musteri") },
    { anahtar: "kaynak", ad: "Kaynak", sira: m("kaynak") },
    { anahtar: "yontem", ad: "Yöntem", sira: m("yontem") },
    { anahtar: "aciklama", ad: "Açıklama", sira: m("aciklama") },
    { anahtar: "tutar", ad: "Tutar", sira: s("tutar"), sag: true },
    { anahtar: "kayit", ad: "Kayıt zamanı", varsayilanGizli: true, sira: t("kayit") },
  ],
  finans_maliyetler: [
    { anahtar: "tarih", ad: "Tarih", sira: t("tarih") },
    { anahtar: "aciklama", ad: "Açıklama", sabit: true, sira: m("aciklama") },
    /* 17.12.2026: Kategori varsayılan görünür (eskiden eklenebilir sütundu). Kayıtlı
       tercihte "gizli"ye alan kullanıcı için gizli kalır; sırası kayıtlıysa korunur. */
    { anahtar: "kategori", ad: "Kategori", sira: m("kategori") },
    { anahtar: "is", ad: "Bağlı iş", sira: m("is") },
    { anahtar: "tedarikci", ad: "Tedarikçi", sira: m("tedarikci") },
    { anahtar: "toplam", ad: "Toplam", sira: s("toplam"), sag: true },
    /* TCMB döviz alış kuruyla, giderin kendi günü (lib/finans/kur-karsilik.ts). */
    { anahtar: "tl_karsilik", ad: "TL Karşılığı", sira: s("tl_karsilik"), sag: true },
    { anahtar: "usd_karsilik", ad: "USD Karşılığı", sira: s("usd_karsilik"), sag: true },
    { anahtar: "kur_tarihi", ad: "Kur tarihi", sira: t("kur_tarihi") },
    { anahtar: "odenen", ad: "Ödenen", sira: s("odenen"), sag: true },
    { anahtar: "kalan", ad: "Kalan", sira: s("kalan"), sag: true },
    { anahtar: "yansitilan", ad: "Yansıtılan", sira: s("yansitilan"), sag: true },
    { anahtar: "durum", ad: "Durum", sira: m("durum") },
    { anahtar: "kapsam", ad: "Kapsam", varsayilanGizli: true, sira: m("kapsam") },
  ],
  finans_odemeler: [
    { anahtar: "vade", ad: "Vade", sira: t("vade") },
    { anahtar: "maliyet", ad: "Maliyet", sabit: true, sira: m("maliyet") },
    { anahtar: "tedarikci", ad: "Tedarikçi", sira: m("tedarikci") },
    { anahtar: "toplam", ad: "Toplam", sira: s("toplam"), sag: true },
    { anahtar: "odenen", ad: "Ödenen", sira: s("odenen"), sag: true },
    { anahtar: "kalan", ad: "Kalan", sira: s("kalan"), sag: true },
    { anahtar: "durum", ad: "Durum", sira: m("durum") },
    { anahtar: "is", ad: "Bağlı iş", varsayilanGizli: true, sira: m("is") },
  ],
  finans_odeme_kayitlari: [
    { anahtar: "tarih", ad: "Ödeme tarihi", sira: t("tarih") },
    { anahtar: "maliyet", ad: "Maliyet", sabit: true, sira: m("maliyet") },
    { anahtar: "tedarikci", ad: "Tedarikçi", sira: m("tedarikci") },
    { anahtar: "yontem", ad: "Yöntem", sira: m("yontem") },
    { anahtar: "tutar", ad: "Tutar", sira: s("tutar"), sag: true },
    { anahtar: "is", ad: "Bağlı iş", varsayilanGizli: true, sira: m("is") },
  ],
  /* Tedarikçiler (18.12.2026): tutarlar Giderler'in maliyet satırlarından (lib/finans/tedarikci-cari.ts). */
  finans_tedarikciler: [
    { anahtar: "ad", ad: "Unvan", sabit: true, sira: m("ad") },
    { anahtar: "acik", ad: "Açık borç", sira: s("acik"), sag: true },
    { anahtar: "gecikmis", ad: "Gecikmiş borç", sira: s("gecikmis"), sag: true },
    { anahtar: "sonOdeme", ad: "Son ödeme tarihi", sira: t("sonOdeme") },
    { anahtar: "iletisim", ad: "İletişim", varsayilanGizli: true, sira: m("iletisim") },
    { anahtar: "vergi", ad: "Vergi no", varsayilanGizli: true, sira: m("vergi") },
    { anahtar: "kayit", ad: "Kayıt tarihi", varsayilanGizli: true, sira: t("kayit") },
  ],
  finans_faturalar: [
    { anahtar: "no", ad: "Fatura no", sabit: true, sira: m("no") },
    { anahtar: "cari", ad: "Cari", sira: m("cari") },
    { anahtar: "belge", ad: "Belge tarihi", sira: t("belge") },
    { anahtar: "vade", ad: "Vade", sira: t("vade") },
    { anahtar: "kaynak", ad: "Bağlı kaynak", sira: m("kaynak") },
    { anahtar: "tutar", ad: "Tutar", sira: s("tutar"), sag: true },
    { anahtar: "pdf", ad: "PDF" },
    { anahtar: "ara", ad: "Ara toplam", varsayilanGizli: true, sira: s("ara"), sag: true },
    { anahtar: "kdv", ad: "KDV", varsayilanGizli: true, sira: s("kdv"), sag: true },
    { anahtar: "aciklama", ad: "Açıklama", varsayilanGizli: true, sira: m("aciklama") },
  ],
  /*
    RAPOR DÖKÜMLERİ (09.12.2026). Raporların KAYIT listeleri (ilk on satış,
    en değerli müşteriler, imza bekleyen sözleşmeler, açık bakiyeli
    müşteriler, termini geçmiş işler) ortak tabloda: sütun tercihleri ve
    sıralama burada. Dönem/kategori özet tabloları ortak tabloya ALINMADI:
    dönem sırası ve toplam satırı o tabloların anlamı.
  */
  rapor_satis_buyuk: [
    { anahtar: "sozlesme", ad: "Sözleşme", sabit: true, sira: m("sozlesme") },
    { anahtar: "musteri", ad: "Müşteri", sira: m("musteri") },
    { anahtar: "imza", ad: "İmza tarihi", sira: t("imza") },
    { anahtar: "tutar", ad: "Tutar", sira: s("tutar"), sag: true },
  ],
  rapor_crm_degerli: [
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("musteri") },
    { anahtar: "adet", ad: "Sözleşme", sira: s("adet"), sag: true },
    { anahtar: "ilk", ad: "İlk imza", sira: t("ilk") },
    { anahtar: "son", ad: "Son imza", sira: t("son") },
    { anahtar: "toplam", ad: "Toplam sözleşme değeri", sira: s("toplam"), sag: true },
  ],
  rapor_teklif_bekleyen: [
    { anahtar: "sozlesme", ad: "Sözleşme", sabit: true, sira: m("sozlesme") },
    { anahtar: "musteri", ad: "Müşteri", sira: m("musteri") },
    { anahtar: "gonderim", ad: "Gönderim", sira: t("gonderim") },
    { anahtar: "bekleme", ad: "Bekleme", sira: s("bekleme"), sag: true },
    { anahtar: "tutar", ad: "Tutar", sira: s("tutar"), sag: true },
  ],
  rapor_tahsilat_musteri: [
    { anahtar: "musteri", ad: "Müşteri", sabit: true, sira: m("musteri") },
    { anahtar: "acik", ad: "Açık bakiye", sira: s("acik"), sag: true },
    { anahtar: "geciken", ad: "Vadesi geçmiş taksit", sira: s("geciken"), sag: true },
    { anahtar: "yaklasan", ad: "Yaklaşan", sira: s("yaklasan"), sag: true },
  ],
  rapor_operasyon_geciken: [
    { anahtar: "is", ad: "İş", sabit: true, sira: m("is") },
    { anahtar: "sorumlu", ad: "Sorumlu", sira: m("sorumlu") },
    { anahtar: "bekleyen", ad: "Kim bekleniyor", sira: m("bekleyen") },
    { anahtar: "termin", ad: "Termin", sira: t("termin") },
    { anahtar: "gecikme", ad: "Gecikme", sira: s("gecikme"), sag: true },
  ],
  /*
    İK → PERSONEL LİSTESİ (16.12.2026). Varsayılan beş sütun eskisi gibi
    (Panel erişimi yalnız ekip yöneticisine). Oturum sütunları Personel
    Oturumları'nın verisi ve hesabıyla (app/panel/hr/oturumlar), YALNIZ
    hr.oturum.gor'u olanın kataloğunda ve VARSAYILAN GİZLİ: yetkisi
    olmayanda menüde de yok, kayıtlı tercih onları açamaz (kural 1).
    "Oturum durumu" (panelde mi) ile "Çalışma durumu" (aktif / izinli /
    ayrıldı) ayrı bilgiler, ayrı sütunlar. Oturum sütunları sıralanmıyor:
    değerleri sayfada hesaplanıyor.
  */
  ik_personel: [
    { anahtar: "personel", ad: "Personel", sabit: true, sira: m("full_name") },
    { anahtar: "departman", ad: "Departman", sira: m("departman") },
    { anahtar: "gorev", ad: "Pozisyon", sira: m("job_title") },
    { anahtar: "erisim", ad: "Panel erişimi", yetki: "hr.ekip.yonet" },
    { anahtar: "durum", ad: "Çalışma durumu", sira: m("employment_status") },
    { anahtar: "oturumDurumu", ad: "Oturum durumu", varsayilanGizli: true, yetki: "hr.oturum.gor" },
    { anahtar: "sonGiris", ad: "Son giriş", varsayilanGizli: true, yetki: "hr.oturum.gor" },
    { anahtar: "sonGorulme", ad: "Son görülme", varsayilanGizli: true, yetki: "hr.oturum.gor" },
    { anahtar: "sonCikis", ad: "Son çıkış", varsayilanGizli: true, yetki: "hr.oturum.gor" },
    { anahtar: "bugunSure", ad: "Bugünkü açık oturum süresi", varsayilanGizli: true, yetki: "hr.oturum.gor" },
  ],
};

export const tabloMu = (deger: unknown): deger is TabloAnahtari => typeof deger === "string" && (TABLOLAR as readonly string[]).includes(deger);

/**
 * Kullanıcının bu sayfada görebildiği sütunlar: sayfanın çizebildiği
 * anahtarlar (ör. konu sütunu yalnızca müşteri panelinde) ∩ yetki.
 * `cizilen` verilmezse tablonun bütün sütunları.
 */
export function kullaniciKatalogu(tablo: TabloAnahtari, cizilen: readonly string[] | null, izin: (anahtar: string) => boolean): Sutun[] {
  const cizilenler = cizilen ? new Set(cizilen) : null;
  return TABLO_SUTUNLARI[tablo].filter((s) => (!cizilenler || cizilenler.has(s.anahtar)) && (!s.yetki || izin(s.yetki)));
}

const genislikSiniri = (n: unknown): number | null => {
  const sayi = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(sayi)) return null;
  return Math.min(EN_GENIS, Math.max(EN_DAR, Math.round(sayi)));
};

const metinListesi = (deger: unknown, izinli: Set<string>) =>
  Array.isArray(deger) ? [...new Set(deger.filter((x): x is string => typeof x === "string" && izinli.has(x)))] : [];

/**
 * Ham tercihi (veritabanından ya da istemciden) katalogla kesiştirir:
 * katalogda olmayan ya da sabit sütun gizlenemez, yalnızca varsayılan
 * gizli sütunlar "açık" olabilir, sıra yalnızca bilinen anahtarlardan,
 * genişlik sınırlar içine çekilir, bilinmeyen anahtarlar düşer.
 */
export function tercihTemizle(ham: unknown, katalog: readonly Sutun[]): Tercih {
  const nesne = (ham && typeof ham === "object" ? ham : {}) as { gizli?: unknown; acik?: unknown; sira?: unknown; genislik?: unknown };
  const bilinen = new Set(katalog.map((s) => s.anahtar));
  const gizli = metinListesi(nesne.gizli, new Set(katalog.filter((s) => !s.sabit && !s.varsayilanGizli).map((s) => s.anahtar)));
  const acik = metinListesi(nesne.acik, new Set(katalog.filter((s) => s.varsayilanGizli).map((s) => s.anahtar)));
  const sira = metinListesi(nesne.sira, bilinen);
  const genislik: Record<string, number> = {};
  if (nesne.genislik && typeof nesne.genislik === "object" && !Array.isArray(nesne.genislik)) {
    for (const [anahtar, deger] of Object.entries(nesne.genislik as Record<string, unknown>)) {
      const g = genislikSiniri(deger);
      if (bilinen.has(anahtar) && g !== null) genislik[anahtar] = g;
    }
  }
  return { gizli, acik, sira, genislik };
}

export const tercihBosMu = (t: Tercih) => !t.gizli.length && !t.acik.length && !t.sira.length && !Object.keys(t.genislik).length;

export const gorunurMu = (s: Sutun, t: Tercih) => Boolean(s.sabit) || (s.varsayilanGizli ? t.acik.includes(s.anahtar) : !t.gizli.includes(s.anahtar));

/** Katalog, kullanıcının sırasıyla: sırada adı geçenler önce, kalanlar varsayılan sırada. */
export function sirali(katalog: readonly Sutun[], t: Tercih): Sutun[] {
  const konum = new Map(t.sira.map((a, i) => [a, i]));
  return katalog
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const ka = konum.get(a.s.anahtar), kb = konum.get(b.s.anahtar);
      if (ka !== undefined && kb !== undefined) return ka - kb;
      if (ka !== undefined) return -1;
      if (kb !== undefined) return 1;
      return a.i - b.i;
    })
    .map((x) => x.s);
}

/** Tabloda çizilecek sütunlar: kullanıcının sırasıyla, yalnızca görünenler. */
export const gorunurSutunlar = (katalog: readonly Sutun[], t: Tercih) => sirali(katalog, t).filter((s) => gorunurMu(s, t));

/**
 * Bir sütunu başka bir sütunun önüne/arkasına yerleştirir; yeni TAM sırayı
 * (gizli sütunlar dahil) döndürür. Gizli sütunlar tam sıradaki yerlerinde
 * kalır: yeniden açılan sütun kayıtlı konumunda çizilir. (03.12.2026;
 * eskiden sutunuTasi görünenleri başa, gizlileri sona diziyordu — gizlenip
 * yeniden açılan sütun tablonun sonuna düşüyordu.) Sürükle-bırak ve menüdeki
 * "Sola/Sağa taşı" aynı işlevi kullanır.
 */
export function sutunuYerlestir(katalog: readonly Sutun[], t: Tercih, anahtar: string, hedef: string, yer: "once" | "sonra"): string[] {
  const tam = sirali(katalog, t).map((s) => s.anahtar);
  if (anahtar === hedef || !tam.includes(anahtar) || !tam.includes(hedef)) return tam;
  const kalan = tam.filter((a) => a !== anahtar);
  const j = kalan.indexOf(hedef) + (yer === "sonra" ? 1 : 0);
  kalan.splice(j, 0, anahtar);
  return kalan;
}

/** Bir sütunu GÖRÜNEN komşusunun öbür yanına taşır (menü: Sola/Sağa taşı). */
export function sutunuTasi(katalog: readonly Sutun[], t: Tercih, anahtar: string, yon: -1 | 1): string[] {
  const gorunen = gorunurSutunlar(katalog, t).map((s) => s.anahtar);
  const komsu = gorunen[gorunen.indexOf(anahtar) + yon];
  if (!gorunen.includes(anahtar) || !komsu) return sirali(katalog, t).map((s) => s.anahtar);
  return sutunuYerlestir(katalog, t, anahtar, komsu, yon < 0 ? "once" : "sonra");
}

export type Siralama = { anahtar: string; kolon: string; tur: VeriTuru; artan: boolean };

/**
 * Adresteki ?sirala=&yon= değerini katalogla doğrular. Bilinmeyen ya da
 * sıralanamayan anahtar yok sayılır (liste varsayılan sırasında açılır) —
 * adres elle yazılabiliyor; kolon adı KATALOGDAN gelir, adresten değil.
 */
export function siralamaCoz(katalog: readonly Sutun[], sirala: unknown, yon: unknown): Siralama | null {
  if (typeof sirala !== "string") return null;
  const sutun = katalog.find((s) => s.anahtar === sirala && s.sira);
  if (!sutun?.sira) return null;
  return { anahtar: sutun.anahtar, kolon: sutun.sira.kolon, tur: sutun.sira.tur, artan: yon !== "azalan" };
}

/** Başlığa tıklanınca gidilecek sıralama: aynı sütunda yön değişir, yeni sütunda artan başlar. */
export function sonrakiSiralama(mevcut: Siralama | null, anahtar: string): { sirala: string; yon: "artan" | "azalan" } {
  return { sirala: anahtar, yon: mevcut?.anahtar === anahtar && mevcut.artan ? "azalan" : "artan" };
}
