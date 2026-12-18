/*
  TCMB BÜLTENLERİNİN GÜN ÖNBELLEĞİ (17.12.2026, tcmb_kur_gunleri).

  Sunucu örneğinin bellek önbelleği (tcmb-kur-oku.ts) yeniden başlatmada ve
  her sunucusuz örnekte boş başlıyordu: Giderler listesi yüz farklı günü
  çevirmek için her soğuk açılışta TCMB'ye yüz istek atardı. Yayımlanmış bir
  günün bülteni değişmez; bir kez alınan gün burada saklanır, sonraki her
  okuma veritabanından gelir.

  Yazma service_role ile: tablo kurumdan bağımsız kamusal veri (TCMB
  kurları), kullanıcı yazamaz (RLS + grant). Kullanıcı girdisi buraya
  ulaşmaz — yazılan şey yalnızca TCMB'den okunup ayrıştırılan bülten.

  Önbellek bir HIZLANDIRMA: okunamaz ya da yazılamazsa (tablo canlıda henüz
  yok, ağ) hesap ağdan okumaya devam eder; hata günlüğe yazılır, ekrana
  "kur yok" olarak yansımaz.
*/
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TcmbBulteni } from "./tcmb-kur";

type Satir = { gun: string; yayimlandi: boolean; kurlar: Record<string, number> | null };

/** [ilk, son] aralığındaki saklı günler: gün → bülten (null = o gün bülten yayımlanmadı). */
export async function depodanOku(ilk: string, son: string): Promise<Map<string, TcmbBulteni | null>> {
  const sonuc = new Map<string, TcmbBulteni | null>();
  const db = createAdminClient();
  if (!db) return sonuc;
  const { data, error } = await db.from("tcmb_kur_gunleri").select("gun, yayimlandi, kurlar").gte("gun", ilk).lte("gun", son);
  // hata-tamam: önbellek okunamazsa günler ağdan okunur; sonuç değişmez, yalnız yavaşlar.
  if (error) { console.error("[finans] TCMB kur önbelleği okunamadı:", error.message); return sonuc; }
  for (const s of (data ?? []) as Satir[]) {
    sonuc.set(s.gun, s.yayimlandi && s.kurlar ? { gun: s.gun, kur: s.kurlar } : null);
  }
  return sonuc;
}

/**
 * Günü saklar. Yalnızca KESİNLEŞMİŞ günler gelir (çağıran: bugünden önceki
 * 404'ler ve yayımlanmış bültenler); bugünün 15:30 öncesi "yok"u saklanmaz.
 */
export async function depoyaYaz(gun: string, b: TcmbBulteni | null): Promise<void> {
  const db = createAdminClient();
  if (!db) return;
  const { error } = await db.from("tcmb_kur_gunleri").upsert(
    { gun, yayimlandi: Boolean(b), kurlar: b ? b.kur : null, alindi_at: new Date().toISOString() },
    { onConflict: "gun" },
  );
  // hata-tamam: yazılamayan gün bir sonraki istekte yeniden ağdan okunur.
  if (error) console.error(`[finans] TCMB ${gun} kuru önbelleğe yazılamadı:`, error.message);
}
