import type { SupabaseClient } from "@supabase/supabase-js";

// Bildirim okumaları: /panel/notifications sayfası ve üst çubuktaki
// bildirim çekmecesi aynı işlevi (arvo_bildirimler) ve aynı metin kurgusunu
// (describe.ts) kullanır; ikisi arasında "sayfada var, çekmecede yok"
// farkı oluşmaz. Eski düz tablo okuması (loadNotifications, son N
// bildirim) 13.12.2026'da kaldırıldı.

/** Üst çubuk rozetiyle aynı hesap (layout.tsx) — tarayıcı da kullandığı için ayrı modülde. */
export { countUnreadNotifications } from "./count";

/*
  SAYFA VE ÇEKMECE AYNI OKUMADAN (13.12.2026). İkisi de arvo_bildirimler
  işlevinden okuyor (20261013145720; okunma ve kaldırma bilgisi KİŞİYE
  göre, süzgeç ve sayım sunucuda). Eskiden çekmece son 60 bildirimi düz
  tablodan çekip "Okunmamış"ı o 60'ın içinde süzüyordu: daha eski bir
  okunmamış bildirim zilde sayılıyor ama çekmecede hiç görünmüyordu.

  ARAMA KAYIT ADIYLA. Bildirim metni çoğu zaman kaydın adını taşımıyor
  ("Yeni Talep Ataması"); ad describe.ts'te bağlı kayıttan kuruluyor.
  Bu yüzden önce adı eşleşen talepler, işler ve sözleşmeler (RLS ile,
  kişinin görebildikleri) bulunur, bildirimler metadata'daki kimlikleriyle
  süzülür; başlık ve metin de ayrıca aranır. Okunamayan bir arama
  sorgusu "sonuç yok" sayılmaz, hata olarak fırlatılır.
*/
export const BILDIRIM_SUTUNLARI = "id,title,message,category,action_url,user_id,read_at,created_at,metadata";
const ARAMA_KAYIT_SINIRI = 100;

type Sorgu = { data: unknown; error: { message: string } | null };
const kimlikler = (sonuc: Sorgu, ad: string) => {
  if (sonuc.error) throw new Error(`${ad} aranamadı: ${sonuc.error.message}`);
  return ((sonuc.data ?? []) as { id: string }[]).map((satir) => satir.id);
};

/** Arama terimi için PostgREST `or` süzgecinin parçaları (desen aramaDeseni'nden geçmiş olmalı). */
export async function aramaSuzgeci(supabase: SupabaseClient, organizationId: string, desen: string): Promise<string> {
  const d = `*${desen}*`;
  const [talepler, isler, sozlesmeler] = await Promise.all([
    supabase.from("crm_opportunities").select("id").eq("organization_id", organizationId).or(`customer_name.ilike.${d},title.ilike.${d}`).limit(ARAMA_KAYIT_SINIRI),
    supabase.from("operation_workflows").select("id").eq("organization_id", organizationId).or(`title.ilike.${d},customer_name.ilike.${d}`).limit(ARAMA_KAYIT_SINIRI),
    supabase.from("crm_contracts").select("id").eq("organization_id", organizationId).or(`contract_no.ilike.${d},title.ilike.${d}`).limit(ARAMA_KAYIT_SINIRI),
  ]);
  const talepKimlikleri = kimlikler(talepler as Sorgu, "Talepler");
  const isKimlikleri = kimlikler(isler as Sorgu, "İşler");
  const sozlesmeKimlikleri = kimlikler(sozlesmeler as Sorgu, "Sözleşmeler");
  // Müşteri mesajı bildirimi sözleşmeyi gösteriyor: adı eşleşen talebin sözleşmeleri de.
  if (talepKimlikleri.length) {
    const bagli = await supabase.from("crm_contracts").select("id").eq("organization_id", organizationId).in("opportunity_id", talepKimlikleri).limit(ARAMA_KAYIT_SINIRI);
    sozlesmeKimlikleri.push(...kimlikler(bagli as Sorgu, "Sözleşmeler"));
  }
  const parcalar = [`title.ilike.${d}`, `message.ilike.${d}`];
  if (talepKimlikleri.length) parcalar.push(`metadata->>opportunity_id.in.(${talepKimlikleri.join(",")})`);
  if (isKimlikleri.length) parcalar.push(`metadata->>workflow_id.in.(${isKimlikleri.join(",")})`);
  if (sozlesmeKimlikleri.length) parcalar.push(`metadata->>contract_id.in.(${[...new Set(sozlesmeKimlikleri)].join(",")})`);
  return parcalar.join(",");
}
