import { gunFarki } from "@/lib/is-adimlari";

/*
  TERMİN ROZETİ — OPERASYONUN TEK KAYNAĞI.

  Aynı hesap üç yerde ayrı yazılıydı ve üçü farklı konuşuyordu: genel
  bakış "3 gün kaldı", işler tablosu yalnızca "Gecikti", iş detayı kendi
  dueInfo'suyla "Bugün teslim". Panoda ise hiç yoktu; oradaki "0 gün"
  rozeti kalan günü değil AŞAMADA GEÇEN günü sayıyordu ve geri sayım
  sanılıyordu. Dört ekran aynı işi yapıp başka şey söyleyince "pano ile
  işler senkron değil" oluyor — haklı olarak.

  Artık tek fonksiyon: tarih yoksa ve iş bittiyse de bir yanıtı var.

  Uzak termin "info" (mavi), "success" değil: iş detayındaki kopya
  yeşil basıyordu ama 57 gün sonrası bir BAŞARI değil, yalnızca bilgi.
  Sözler dört ekranda da aynı olmak zorunda olduğu için dar karta da
  geniş kutuya da sığacak biçimde seçildi.
*/
export type TerminRozeti = { tone: "danger" | "warning" | "info" | "success" | "neutral"; label: string; late: boolean };

export function dueBadge(due: string | null | undefined, today: string, status?: string): TerminRozeti {
  if (status === "completed" || status === "archived") return { tone: "success", label: "Tamamlandı", late: false };
  if (!due) return { tone: "neutral", label: "Tarih girilmedi", late: false };
  const days = gunFarki(today, due);
  if (days < 0) return { tone: "danger", label: `${-days} gün gecikti`, late: true };
  if (days === 0) return { tone: "warning", label: "Bugün teslim", late: false };
  if (days <= 3) return { tone: "warning", label: `${days} gün kaldı`, late: false };
  return { tone: "info", label: `${days} gün kaldı`, late: false };
}

/*
  ANA EKRANDA GECİKMİŞ / YAKLAŞAN AYRIMI (10.11.2026).

  Ana ekranın Operasyon ve aşama kartları satırları termine göre sıralıyor
  (gecikmiş en üstte) ama aynı listede, yalnızca rozet rengiyle
  ayrışıyordu: "12 gün gecikti" ile "2 gün kaldı" art arda duruyor, sınır
  bir bakışta görünmüyordu. Gruplama burada ve dueBadge'in `late` kararını
  kullanıyor — "gecikmiş" ikinci bir kuralla yeniden tanımlanmıyor; bugün
  teslim olan yaklaşanlarda. Sıra korunur: sorgunun sıralaması değişmez,
  iş tarihlerine dokunulmaz.
*/
export function terminGruplari<T>(satirlar: readonly T[], termin: (satir: T) => string | null | undefined, today: string, status?: (satir: T) => string | undefined): {
  gecikmis: T[]; yaklasan: T[]; tarihsiz: T[];
} {
  const gruplar = { gecikmis: [] as T[], yaklasan: [] as T[], tarihsiz: [] as T[] };
  for (const satir of satirlar) {
    const due = termin(satir);
    if (!due) gruplar.tarihsiz.push(satir);
    else if (dueBadge(due, today, status?.(satir)).late) gruplar.gecikmis.push(satir);
    else gruplar.yaklasan.push(satir);
  }
  return gruplar;
}

/*
  "BU HAFTA" ARALIĞI (03.12.2026, ana ekranın "Bu hafta teslim" kartı ve
  işler listesinin ?termin=bu-hafta süzgeci). Hafta Türkiye'deki gibi
  pazartesi başlar, pazar biter; aralık BUGÜNDEN pazara kadar. Haftanın
  geçmiş günlerine düşen termin "bu hafta teslim" değil, gecikmiştir
  (o işler "Geciken"de). Gün anahtarı (YYYY-MM-DD) üzerinden çalışır,
  saat dilimine bakmaz: bugünü çağıran Türkiye saatiyle verir.
*/
export function buHaftaAraligi(bugun: string): { bas: string; son: string } {
  const gun = new Date(`${bugun}T12:00:00Z`);
  const haftaGunu = gun.getUTCDay(); // 0 = pazar
  const pazaraKalan = haftaGunu === 0 ? 0 : 7 - haftaGunu;
  gun.setUTCDate(gun.getUTCDate() + pazaraKalan);
  return { bas: bugun, son: gun.toISOString().slice(0, 10) };
}

const KISA_AYLAR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
/** Termin günü anahtarından ("2026-12-05") kısa tarih: "5 Ara 2026" (ana ekranın Yaklaşan teslimler rozeti; gün anahtarı, saat dilimi yok). */
export function kisaTermin(gun: string) {
  const [y, a, g] = gun.split("-").map(Number);
  return y && a && g ? `${g} ${KISA_AYLAR[a - 1]} ${y}` : gun;
}
