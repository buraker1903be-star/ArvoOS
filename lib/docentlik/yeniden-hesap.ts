import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AdayBeyani } from "./beyan";
import { dogrulanmisKriterSeti, onHesapSetiVeNedeni, setinBelgeleri } from "./erisim";
import { onHesapla, onHesapOzeti } from "./on-hesap";
import type { OnPuan } from "./puan";

/*
  TESLİMİ YENİDEN HESAPLA (15.12.2026, 20261215204959). Adaydan formu
  yeniden istemeden, teslim edilmiş beyan (docentlik_formlari.teslim) o
  alanın GÜNCEL ön hesaplama setiyle yeniden hesaplanır:
    - puanı oluşmamış teslim ('bekleniyor'): teslim anında alanın seti
      yoktu, sonradan ÜAK PDF'i yüklendi;
    - eski ön hesaplama ('on_hesap'): set yeni sürüm aldı ya da puan
      motoru yeni kural öğrendi (aynı kitaptan tek bölüm, eş danışman…).
  Eskiden ikisinde de tek yol adaya formu yeniden doldurtmaktı.
  Onaylı set varsa yenileme YAPILMAZ: o durumda doğru yol uzmanın
  "Onaylı setle puanla"sı (sonuç Doğrulandı), ön hesaplama onu ezmemeli.
  Yazma yalnızca service_role'ün çağırabildiği işlevle; kişi ve set
  koşulu veritabanında yeniden sorulur.
*/

type Supabase = SupabaseClient;
export type YenilenecekForm = { id: string; aday_ad: string; temel_alan: string | null; donem: string | null; kriter_durumu: string | null; teslim: AdayBeyani | null };
export type YenilemeSonucu = { tamam: true; puan: OnPuan } | { tamam: false; neden: string };

export const YENILENECEK_SUTUNLAR = "id,aday_ad,temel_alan,donem,kriter_durumu,teslim";

export async function teslimiYenidenHesapla(supabase: Supabase, kurum: string, f: YenilenecekForm, userId: string): Promise<YenilemeSonucu> {
  if (!f.teslim || !f.temel_alan || !f.donem) return { tamam: false, neden: "Formun teslimi okunamadı." };
  if (f.kriter_durumu !== "bekleniyor" && f.kriter_durumu !== "on_hesap") return { tamam: false, neden: "Yalnızca puanı oluşmamış ya da ön hesaplanmış teslim yeniden hesaplanır." };
  if (await dogrulanmisKriterSeti(supabase, kurum, f.temel_alan, f.donem)) return { tamam: false, neden: "Bu alan ve dönemin onaylı kriter seti var; uzman \"Onaylı setle puanla\" ile puanlar." };
  const secim = await onHesapSetiVeNedeni(supabase, kurum, f.temel_alan, f.donem);
  // 16.12.2026: neden adayın alanını ve DÖNEMİNİ, dışarıda kalan seti ve sebebini yazar. Eskiden yalnız "kriter seti yok" diyordu.
  if (!("set" in secim)) return { tamam: false, neden: secim.neden };
  const set = secim.set;
  const admin = createAdminClient();
  if (!admin) return { tamam: false, neden: "Sunucu anahtarı (SUPABASE_SERVICE_ROLE_KEY) tanımlı değil; yeniden hesaplanamıyor." };
  const puan = onHesapla(f.teslim, set, await setinBelgeleri(supabase, kurum, set.kurallar), { temel_alan: f.temel_alan, donem: f.donem });
  const ozet = `Ön hesaplama yenilendi (adaydan yeni form istenmedi; ${set.ad} s${set.surum}).\n` + onHesapOzeti(f.teslim.kisisel?.ad || f.aday_ad, f.donem, f.temel_alan, puan).split("\n").slice(1).join("\n");
  const { error } = await admin.rpc("docentlik_on_hesabi_yenile", { p_form: f.id, p_kriter_set: set.id, p_on_puan: puan, p_user: userId, p_ozet: ozet });
  if (error) return { tamam: false, neden: error.message };
  return { tamam: true, puan };
}

/*
  Puanı oluşmamış teslimlerin hepsi (kurum, isteğe bağlı temel alan).
  Okuma düşerse fırlatır: "yenilenecek form yok" demek yanlış olurdu.
  Bir formun yazılması düşerse diğerleri sürer; sayı döner.
*/
export async function bekleyenleriHesapla(supabase: Supabase, kurum: string, userId: string, temelAlan?: string): Promise<{ tamam: number; hata: number; nedenler: string[] }> {
  let q = supabase.from("docentlik_formlari").select(YENILENECEK_SUTUNLAR).eq("organization_id", kurum).eq("kriter_durumu", "bekleniyor");
  if (temelAlan) q = q.eq("temel_alan", temelAlan);
  const { data, error } = await q;
  if (error) throw new Error("Puanı oluşmamış teslimler okunamadı: " + error.message);
  let tamam = 0, hata = 0;
  const nedenler = new Set<string>();
  for (const f of (data ?? []) as YenilenecekForm[]) {
    const r = await teslimiYenidenHesapla(supabase, kurum, f, userId);
    // Aday adıyla: iki aday aynı nedenle düşse de kimin hesaplanmadığı okunur (16.12.2026).
    if (r.tamam) tamam++; else { hata++; nedenler.add(`${f.aday_ad}: ${r.neden}`); }
  }
  return { tamam, hata, nedenler: [...nedenler] };
}
