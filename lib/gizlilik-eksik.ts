/*
  GİZLİLİK SÖZLEŞMESİ EKSİK: TEK ÖLÇÜT (12.12.2026).

  İK Genel Bakış'taki "Gizlilik sözleşmesi eksik" kartı, aynı sayfadaki
  "Dikkat gerektiren kayıtlar" listesi ve personel listesindeki
  ?gizlilik=eksik süzgeci bu işlevden sayar. Eskiden kart sayısı
  sayfanın içinde ayrıca hesaplanıyordu ve listenin bağlandığı bir süzgeç
  yoktu: kart 8 derken liste ilk 6 satırı gösteriyor, "Personele git"
  süzgeçsiz listeyi açıyordu. Bir ölçüt iki yerde yazılırsa sayılar ayrışır
  (AGENTS.md → "Süzgeç açan kartın sayısı o süzgeçten").

  Ölçüt: çalışmaya devam eden (aktif ya da izinli) ve İMZALI sözleşmesi
  olmayan personel. Gönderilmiş ama imzalanmamış sözleşme de eksik sayılır
  (listede "İmza bekliyor" etiketiyle); iptal edilmiş sözleşme yok sayılır.
*/
export type GizlilikPersoneli = { id: string; employment_status: string };
export type GizlilikSozlesmesi = { employee_id: string; status: string };

export const calisiyorMu = (durum: string) => durum === "active" || durum === "on_leave";

export function gizlilikDurumu(sozlesmeler: GizlilikSozlesmesi[]) {
  const imzali = new Set(sozlesmeler.filter((s) => s.status === "signed").map((s) => s.employee_id));
  const bekleyen = new Set(sozlesmeler.filter((s) => s.status !== "signed" && s.status !== "revoked").map((s) => s.employee_id));
  return {
    imzali,
    bekleyen,
    eksikMi: (p: GizlilikPersoneli) => calisiyorMu(p.employment_status) && !imzali.has(p.id),
  };
}

/*
  "8 kayıttan 6'sı gösteriliyor": sayının iyelik eki (6'sı, 5'i, 3'ü, 9'u,
  40'ı). Ek, sayının okunuşundaki son sözcüğün son ünlüsüne uyar.
*/
const SON_SOZCUK_EKI: Record<number, string> = { 0: "ı", 1: "i", 2: "si", 3: "ü", 4: "ü", 5: "i", 6: "sı", 7: "si", 8: "i", 9: "u" };
const ONLAR_EKI: Record<number, string> = { 1: "u", 2: "si", 3: "u", 4: "ı", 5: "si", 6: "ı", 7: "i", 8: "i", 9: "ı" };
export function sayiIyelikEki(n: number): string {
  const s = Math.abs(Math.trunc(n));
  if (s === 0) return "ı";
  if (s % 10) return SON_SOZCUK_EKI[s % 10];
  if (s % 100) return ONLAR_EKI[(s % 100) / 10];
  if (s % 1000) return "ü"; // yüz
  if (s % 1_000_000) return "i"; // bin
  return "u"; // milyon
}
export const gosterilenNotu = (toplam: number, gosterilen: number) => `${toplam} kayıttan ${gosterilen}’${sayiIyelikEki(gosterilen)} gösteriliyor`;
