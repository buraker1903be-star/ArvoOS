import type { SupabaseClient } from "@supabase/supabase-js";
import { alicilariTopla } from "@/lib/otomatik-proforma";

/*
  KURUMA GİDEN POSTANIN ALICILARI (02.11.2026'da duyuru ekranında
  yazıldı, 30.11.2026'da buraya alındı).

  Kural otomatik proforma ve toplu hatırlatmayla AYNI: kurumun etkin
  Kurum Sahipleri, sahip adresi yoksa kurumun iletişim adresi. Planlı
  bakım duyurusu da aynı alıcıları kullanıyor; ikinci bir kopya
  yazılsaydı biri ötekinden sapardı (bu depoda tam olarak bu sınıf hata
  birkaç kez yaşandı).

  Üyelikler 100'lük dilimlerle okunuyor: yüzlerce kurumun kimliği tek
  bir `in` süzgecinde adresi taşırırdı.
*/
export async function kurumYetkilileri(
  admin: SupabaseClient,
  kurumlar: string[],
): Promise<Map<string, string[]>> {
  const sahipler = new Map<string, string[]>();
  const iletisim = new Map<string, string | null>();
  for (let i = 0; i < kurumlar.length; i += 100) {
    const dilim = kurumlar.slice(i, i + 100);
    const [uyelik, kurum] = await Promise.all([
      admin.from("organization_memberships").select("organization_id,user_id").in("organization_id", dilim).eq("role", "owner").eq("is_active", true),
      admin.from("organizations").select("id,contact_email").in("id", dilim),
    ]);
    if (uyelik.error || kurum.error) throw new Error("Kurum yetkilileri okunamadı: " + (uyelik.error ?? kurum.error)!.message);
    for (const u of (uyelik.data ?? []) as { organization_id: string; user_id: string }[]) sahipler.set(u.organization_id, [...(sahipler.get(u.organization_id) ?? []), u.user_id]);
    for (const k of (kurum.data ?? []) as { id: string; contact_email: string | null }[]) iletisim.set(k.id, k.contact_email);
  }
  const eposta = new Map<string, string | null>();
  const sonuc = new Map<string, string[]>();
  for (const id of kurumlar) {
    const adresler = await Promise.all((sahipler.get(id) ?? []).map(async (uid) => {
      if (!eposta.has(uid)) eposta.set(uid, (await admin.auth.admin.getUserById(uid)).data.user?.email ?? null);
      return eposta.get(uid) ?? null;
    }));
    let alicilar = alicilariTopla(adresler);
    if (!alicilar.length) alicilar = alicilariTopla([iletisim.get(id) ?? null]);
    sonuc.set(id, alicilar);
  }
  return sonuc;
}
