// İş adımlarının durumu, termini ve hatırlatma kararı.
//
// Saf modül (Next/React/Supabase yok): testi tests/unit/is-adimlari.test.ts.
// Veritabanı tarafı ve gerekçeler:
// supabase/migrations/20260925113839_is_adimlari_tarihli_ve_kiraci_sablonu.sql

export type StepStatus = "planned" | "in_progress" | "review" | "done";
export type ReminderState = "due_soon" | "overdue";

export const STEP_STATUSES: StepStatus[] = ["planned", "in_progress", "review", "done"];

export const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  planned: "Planlandı",
  in_progress: "Çalışılıyor",
  review: "Kontrolde",
  done: "Tamamlandı",
};

export const STEP_STATUS_TONES: Record<StepStatus, string> = {
  planned: "neutral",
  in_progress: "info",
  review: "warning",
  done: "success",
};

/*
  İŞİN durumu (adımın değil). Liste üç yerde ayrı ayrı yazılıydı: iş detayı,
  pano ve sunucu işlemleri. Kayıt geçmişine "Devam ediyor → Tamamlandı"
  yazabilmek için dördüncü bir kopya gerekiyordu; kopya yerine tek kaynak.

  "archived" seçicide yok: arşive yalnızca tamamlanan iş "Arşivle" ile
  gider. Ama geçmişte ve etikette görünmesi gerekiyor.
*/
export const IS_DURUM_ADLARI: Record<string, string> = {
  planned: "Planlandı",
  in_progress: "Devam ediyor",
  blocked: "Beklemede",
  completed: "Tamamlandı",
  cancelled: "İptal",
  archived: "Arşivlendi",
};

export const isDurumAdi = (deger: string) => IS_DURUM_ADLARI[deger] ?? deger;

export const isStepStatus = (value: unknown): value is StepStatus =>
  typeof value === "string" && (STEP_STATUSES as string[]).includes(value);

/** Termin uyarısının açılma eşiği; ekrandaki dueBadge ile aynı (ops-shared.tsx). */
export const YAKLASIK_GUN = 3;

const GUN = 86_400_000;
const ISO_GUN = /^\d{4}-\d{2}-\d{2}$/;

export function isoGunMu(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_GUN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** İki gün anahtarı arasındaki fark (hedef - bugün). */
export const gunFarki = (bugun: string, hedef: string) =>
  Math.round((Date.parse(`${hedef}T00:00:00Z`) - Date.parse(`${bugun}T00:00:00Z`)) / GUN);

/**
 * Bir adım için hangi uyarı durumu geçerli: geçti mi, yaklaştı mı, yoksa
 * daha erken mi. Tarih yoksa ya da adım bittiyse uyarı yok.
 */
export function hatirlatmaDurumu(
  adim: { due_date: string | null; is_completed: boolean },
  bugun: string,
): ReminderState | null {
  if (adim.is_completed || !isoGunMu(adim.due_date)) return null;
  const fark = gunFarki(bugun, adim.due_date);
  if (fark < 0) return "overdue";
  if (fark <= YAKLASIK_GUN) return "due_soon";
  return null;
}

/*
  GÖREV SATIRININ DURUM ROZETİ (07.12.2026, iş detayı çizimi: Görev ·
  Sorumlu · Termin · Durum). Tek sütunda hem adımın kendi durumu hem
  termin uyarısı: geciken görevde "Gecikti", yaklaşanda "Yaklaştı" adımın
  durumunun ÖNÜNE geçiyor — satırda bakılan şey o. Eskiden durum seçici
  ile gecikme bayrağı satırda iki ayrı öğeydi. Termin değişince rozet
  yeni tarihe göre yeniden hesaplanıyor (aynı hatirlatmaDurumu).
  "Planlandı" bu sütunda "Bekliyor": görev listesinde planlanmış olmak
  sıranın gelmesini beklemek demek.
*/
export function gorevRozeti(
  adim: { due_date: string | null; is_completed: boolean; status: StepStatus },
  bugun: string,
): { etiket: string; ton: string; uyari: ReminderState | null } {
  if (adim.is_completed) return { etiket: "Tamamlandı", ton: "success", uyari: null };
  const uyari = hatirlatmaDurumu(adim, bugun);
  if (uyari === "overdue") return { etiket: "Gecikti", ton: "danger", uyari };
  if (uyari === "due_soon") return { etiket: "Yaklaştı", ton: "warning", uyari };
  if (adim.status === "planned") return { etiket: "Bekliyor", ton: "neutral", uyari: null };
  return { etiket: STEP_STATUS_LABELS[adim.status] ?? adim.status, ton: STEP_STATUS_TONES[adim.status] ?? "neutral", uyari: null };
}

/*
  Görevler kartında gösterilen PENCERE: sıradaki görev ortada kalacak
  biçimde `boy` satır (öncesinden en çok iki tamamlanmış görev bağlam
  için). Liste kısaysa hepsi; sondaysa son `boy` satır. Bütün liste
  çekmecede.
*/
export function ozetPenceresi(toplam: number, siradaki: number, boy = 4): { bas: number; son: number } {
  if (toplam <= boy) return { bas: 0, son: toplam };
  const merkez = siradaki < 0 ? toplam - 1 : siradaki;
  const bas = Math.max(0, Math.min(merkez - 2, toplam - boy));
  return { bas, son: bas + boy };
}

export interface HatirlatilacakAdim {
  id: string;
  workflow_id: string;
  organization_id: string;
  title: string;
  due_date: string | null;
  is_completed: boolean;
  reminder_state: ReminderState | null;
  assigned_employee_id: string | null;
}

/**
 * Bu koşuda kime uyarı gidecek.
 *
 * Aynı uyarı iki kez gitmiyor: adımda en son hangi durum için
 * gönderildiği yazılı (reminder_state) ve yalnızca DEĞİŞTİĞİNDE yeniden
 * gidiyor. Böylece "yaklaştı" bir kez, gün geçince "gecikti" bir kez daha
 * düşüyor; her gece aynı satırı tekrar bildirmiyor.
 *
 * Geri de gidebiliyor: adımın tarihi ileri alınırsa veritabanı işareti
 * temizliyor (arvo_operation_step_status_sync), yani ertelenen iş yeniden
 * gecikirse uyarı tekrar gelir.
 */
export function hatirlatilacaklar(adimlar: HatirlatilacakAdim[], bugun: string) {
  return adimlar
    .map((adim) => ({ adim, durum: hatirlatmaDurumu(adim, bugun) }))
    .filter((satir): satir is { adim: HatirlatilacakAdim; durum: ReminderState } =>
      satir.durum !== null && satir.durum !== satir.adim.reminder_state);
}

/** Bildirim metni: "3 gün kaldı" / "2 gün gecikti". */
export function hatirlatmaMetni(baslik: string, due: string, bugun: string) {
  const fark = gunFarki(bugun, due);
  if (fark < 0) return `“${baslik}” adımının teslimi ${-fark} gün gecikti.`;
  if (fark === 0) return `“${baslik}” adımı bugün teslim edilmeli.`;
  return `“${baslik}” adımının teslimine ${fark} gün kaldı.`;
}

// ---------- Kurum adım şablonu ----------

export interface StepTemplateRow {
  code: string;
  title: string;
  sort_order: number;
  day_offset: number | null;
  is_active: boolean;
  /** Görevin ait olduğu aşama; boşsa görev gruplanmadan listelenir. */
  phase_title: string | null;
}

/** Veritabanıyla aynı sınırlar (organization_step_templates CHECK'leri). */
export const SABLON_KODU = /^[a-z0-9_]{2,40}$/;
export const SABLON_EN_COK = 40;
export const OFSET_EN_COK = 3650;
export const ASAMA_EN_UZUN = 80;
/*
  Kurum başına çalışma türü sayısı. Sınır keyfi değil: türler panoda ve
  şablon ekranında SEKME olarak duruyor; onu aşan bir liste sekmeleri
  kaydırmalı bir şeride çevirir ve seçimi zorlaştırır. Gerçek ihtiyaç
  bugün dört (tez, makale, ödev, analiz).
*/
export const SET_EN_COK = 12;

/*
  Kurum şablonu tanımlamamışsa add_standard_operation_steps bu sekiz adımı
  kullanıyor. Liste burada da duruyor çünkü ekran "varsayılanı kopyala"
  düğmesi sunuyor: kurum kendi şablonunu sıfırdan yazmak yerine bugünkü
  listeden başlayıp düzenleyebilsin. İki yer de değişirse ikisi birden
  değişmeli; testi bunu sabitliyor.
*/
export const VARSAYILAN_ADIMLAR: { code: string; title: string }[] = [
  { code: "is_kabul", title: "İş Kabul Edildi" },
  { code: "hazirlik", title: "Hazırlık Yapılıyor" },
  { code: "hazirlaniyor", title: "Hazırlanıyor" },
  { code: "ic_kontrol", title: "İç Kontrol Yapılıyor" },
  { code: "hazirlandi", title: "Hazırlandı" },
  { code: "talimat", title: "Müşteri İlişkileri Talimatı Bekleniyor" },
  { code: "revizyon", title: "Revizyonlar Yapılıyor" },
  { code: "teslime_hazir", title: "Evrak Teslimine Hazır" },
];

/** Formdan gelen şablonu veritabanına göndermeden önce denetler. Hata metni ya da null. */
export function sablonSorunu(satirlar: unknown): string | null {
  if (!Array.isArray(satirlar)) return "Şablon okunamadı. Sayfayı yenileyip tekrar deneyin.";
  if (satirlar.length > SABLON_EN_COK) return `Şablona en fazla ${SABLON_EN_COK} adım eklenebilir.`;
  const kodlar = new Set<string>();
  for (const [sira, ham] of satirlar.entries()) {
    const satir = (ham ?? {}) as Partial<StepTemplateRow>;
    const title = String(satir.title ?? "").trim();
    if (title.length < 2 || title.length > 180) return `${sira + 1}. adımın adını yazın (2–180 karakter).`;
    const code = String(satir.code ?? "").trim();
    if (!SABLON_KODU.test(code)) return `${sira + 1}. adımın kodu geçersiz (küçük harf, rakam ve alt çizgi).`;
    if (kodlar.has(code)) return `“${code}” kodu iki kez kullanılmış; her adımın kodu benzersiz olmalı.`;
    kodlar.add(code);
    const asama = String(satir.phase_title ?? "").trim();
    if (asama.length === 1 || asama.length > ASAMA_EN_UZUN) {
      return `${sira + 1}. satırın aşama adı 2–${ASAMA_EN_UZUN} karakter olmalı (boş bırakılabilir).`;
    }
    const offset = satir.day_offset;
    if (offset !== null && offset !== undefined) {
      if (!Number.isInteger(offset) || offset < 0 || offset > OFSET_EN_COK) {
        return `${sira + 1}. adımın gün sayısı 0 ile ${OFSET_EN_COK} arasında olmalı.`;
      }
    }
  }
  return null;
}

/**
 * Başlıktan kod türetir ("Literatür 1. kısım" → "literatur_1_kisim").
 *
 * Türkçe harfler ASCII'ye çevriliyor: kod deseni yalnızca [a-z0-9_] kabul
 * ediyor ve "ş" ya da "İ" içeren bir başlık aksi hâlde boş koda düşerdi.
 * "I" ve "İ" ayrımı önemli: toLocaleLowerCase("tr") "I"yı "ı" yapar, o da
 * ASCII'de "i"dir — sırasıyla yapılmazsa "IŞIK" ile "Işık" farklı kod üretir.
 */
export function kodTuret(baslik: string, kullanilan: Set<string> = new Set()) {
  const ascii = baslik
    .replace(/İ/g, "I").replace(/ı/g, "i")
    .toLowerCase()
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/ğ/g, "g").replace(/ş/g, "s").replace(/ç/g, "c").replace(/ö/g, "o").replace(/ü/g, "u")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  const govde = ascii.length >= 2 ? ascii : "adim";
  if (!kullanilan.has(govde)) return govde;
  for (let ek = 2; ek < 100; ek += 1) {
    const aday = `${govde.slice(0, 37)}_${ek}`;
    if (!kullanilan.has(aday)) return aday;
  }
  return `${govde.slice(0, 34)}_${Date.now() % 1000}`;
}

// ---------- Aşama grupları ----------

/*
  AkademikMerkez'in operasyon tablosu iki seviyeli: sekiz AŞAMA, içlerinde
  yirmi GÖREV; tarih, sorumlu ve durum görevin. Veritabanında yalnızca
  görevin aşama BAŞLIĞI duruyor (operation_steps.phase_title) — numara
  saklanmıyor, burada sıradan türetiliyor. İkinci bir sütun tutulsaydı sıra
  ile numara birbirinden ayrı düşebilir, "3. aşama"nın altında 2 numaralı
  görev görünebilirdi.

  Aşamasız görevler de listeden düşmemeli: başlıksız bir grupta, numarasız
  ve başlıksız olarak bulundukları yerde kalıyorlar (sonradan elle eklenen
  "sunum dosyası" gibi).
*/
export interface AsamaGrubu<T> {
  /** Aşama başlığı; null ise bu grup aşamasız görevlerden oluşuyor. */
  baslik: string | null;
  /** Ekranda görünen sıra numarası; aşamasız grupta null. */
  no: number | null;
  adimlar: T[];
}

/** Karşılaştırma anahtarı: "Veri ve  Analiz" ile "veri ve analiz" aynı aşamadır. */
const asamaAnahtari = (baslik: string) => baslik.trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");

export function asamalaraBol<T extends { phase_title?: string | null }>(adimlar: T[]): AsamaGrubu<T>[] {
  const gruplar: AsamaGrubu<T>[] = [];
  let oncekiAnahtar: string | null = null;
  let no = 0;

  for (const adim of adimlar) {
    const baslik = (adim.phase_title ?? "").trim();
    const anahtar = baslik ? asamaAnahtari(baslik) : null;
    /*
      Grup ARDIŞIKLIKLA kuruluyor: aynı başlık listenin iki ayrı yerinde
      geçiyorsa iki grup olur. Başlığa göre toplamak görevlerin sırasını
      bozardı; sıra operasyonun akışıdır, aşama yalnızca onun başlığı.
    */
    if (gruplar.length === 0 || anahtar !== oncekiAnahtar) {
      if (baslik) no += 1;
      gruplar.push({ baslik: baslik || null, no: baslik ? no : null, adimlar: [adim] });
    } else {
      gruplar.at(-1)!.adimlar.push(adim);
    }
    oncekiAnahtar = anahtar;
  }
  return gruplar;
}

/** Listede hiç aşama tanımlı değilse ekran grup başlığı basmaz. */
export const asamaliMi = (adimlar: { phase_title?: string | null }[]) =>
  adimlar.some((adim) => (adim.phase_title ?? "").trim().length > 0);

/** Çalışma türünün adı: boş ya da aşırı uzun ad reddedilir. Hata metni ya da null. */
export function setAdiSorunu(ad: string): string | null {
  const temiz = ad.trim();
  if (temiz.length < 2 || temiz.length > 80) return "Çalışma türünün adı 2–80 karakter olmalı.";
  return null;
}

/*
  HİZMET TÜRÜ → ÇALIŞMA TÜRÜ (13.10.2026). Talep formunda hizmet türü
  seçilince çalışma türü (dolayısıyla işin adım listesi) kendiliğinden
  seçiliyor; eşleme çalışma türünün satırında (organization_step_template_sets.
  hizmet_turleri), kurum Şablon sayfasından değiştirir. Hizmet türü
  serbest metin olarak saklanıyor; karşılaştırma büyük/küçük harf ve baş/son
  boşluk duyarsız, Türkçe kurallarıyla ("İ"/"ı").
*/
export function calismaTuruBul(
  turler: readonly { code: string; hizmet_turleri?: readonly string[] | null }[],
  hizmetTuru: string | null | undefined,
): string | null {
  const ara = (hizmetTuru ?? "").trim().toLocaleLowerCase("tr");
  if (!ara) return null;
  return turler.find((tur) => (tur.hizmet_turleri ?? []).some((ad) => ad.trim().toLocaleLowerCase("tr") === ara))?.code ?? null;
}

/*
  "TAMAMLA" ZATEN UYGULANMIŞ MI (10.11.2026, çift gönderim).

  Ana ekrandaki ve iş detayındaki "Tamamla" yavaş bağlantıda iki kez
  gönderilebiliyordu: adım yine "done" kalıyordu (güncelleme tekrara
  dayanıklı) ama kayıt geçmişine iki "Aşama tamamlandı" satırı düşüyordu.
  Sunucu artık güncellemeyi koşullu yapıyor; koşul sıfır satır etkilerse
  adımın şimdiki durumuna bakıp bunun "zaten hedefte" mi yoksa yetki mi
  olduğunu buradaki kuralla ayırıyor. Arayüz kilidi (ortak gönderim
  düğmesi) yardımcıdır, veri bütünlüğünün garantisi değildir.
*/
export function adimZatenHedefte(simdikiDurum: string | null | undefined, tamamla: boolean): boolean {
  if (!simdikiDurum) return false;
  return tamamla ? simdikiDurum === "done" : simdikiDurum !== "done";
}
