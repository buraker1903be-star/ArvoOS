import type { createAdminClient } from "@/lib/supabase/admin";
import { arvolabClient } from "@/lib/arvolab";
import { PLANS, YILLIK_ODENEN_AY } from "@/lib/site/pricing";
import { birimliPlanTutari, type CokParaliFiyatlar } from "@/lib/site/fiyat-kaynagi";
import { SATIS_PARA_BIRIMLERI } from "@/lib/para";
import { kurumAlicisiKur, type KurumSahibi, type ProformaAlici } from "@/lib/proforma";
import { kullaniciEpostalari } from "@/lib/member-directory";
import { sayfaliSonuc } from "@/lib/rapor-okuma";

/** Proforma alıcısı için okunan kurum sütunları. */
type KurumSatiri = {
  id: string; name: string; display_name: string | null; kind: string | null; grup_markasi: boolean | null;
  legal_name: string | null; legal_address: string | null; legal_district: string | null; legal_city: string | null;
  tax_office: string | null; tax_number: string | null; contact_email: string | null;
};
import type { ProformaFiyatKisayolu } from "./proforma-formu";

/*
  Proforma formunun ön doldurma verisi (28.10.2026). Sayfa dosyası
  zaten uzun; okuma burada, kural (alıcı nasıl kurulur) da burada.
*/

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

export type KurumAlicisi = {
  id: string; ad: string; kind: string | null; grup_markasi: boolean | null; alici: ProformaAlici;
  /** Belgenin gideceği etkin Kurum Sahipleri (lib/otomatik-proforma-isi ile aynı küme). */
  sahipler: KurumSahibi[];
  /** Kurumun Ayarlar → Resmi bilgiler'de girmediği alanlar. */
  eksikler: string[];
};

/*
  Kurumun alıcı bilgisi kendi girdiği resmi bilgilerden; yetkili ve
  gönderim adresleri etkin Kurum Sahiplerinden (kural lib/proforma
  kurumAlicisiKur). Sahip e-postaları Supabase Auth'tan — gönderimin
  kullandığı kaynakla aynı, tek istekte (lib/member-directory).
*/
export async function kurumAlicilari(admin: Admin): Promise<KurumAlicisi[]> {
  /*
    İKİSİ DE SAYFALI. Bu liste proformanın ALICI seçiciSİ: 1.000 satır
    tavanında kesilen bir kurum, kurucunun ona proforma kesememesi
    demek — hem de eksik olduğu hiçbir yerde yazmadan (lib/rapor-okuma).
  */
  const [{ data: kurumlar, error }, { data: sahipSatirlari, error: sahipHatasi }, kullanicilar] = await Promise.all([
    sayfaliSonuc<KurumSatiri>("kurumlar", (bas, son) =>
      admin.from("organizations")
        .select("id,name,display_name,kind,grup_markasi,legal_name,legal_address,legal_district,legal_city,tax_office,tax_number,contact_email")
        .order("id").range(bas, son)),
    sayfaliSonuc<{ organization_id: string; user_id: string }>("kurum sahipleri", (bas, son) =>
      admin.from("organization_memberships").select("organization_id,user_id").eq("role", "owner").eq("is_active", true)
        .order("organization_id").range(bas, son)),
    kullaniciEpostalari(admin),
  ]);
  if (error) throw new Error("Kurumlar okunamadı: " + error.message);
  /* Sahipler yalnızca ön doldurma ve bilgi: okunamazsa alanlar boş gelir,
     kurucu yazar; gönderim kendi okumasını yapıyor. Kurum listesi zorunlu. */
  // hata-tamam: sahipler okunamazsa yetkili ve gönderim listesi boş açılıyor; gönderim kendi okumasını yapıyor.
  const sahipListesi = sahipHatasi ? [] : ((sahipSatirlari ?? []) as { organization_id: string; user_id: string }[]);
  const kullaniciIdleri = [...new Set(sahipListesi.map((s) => s.user_id))];
  const { data: profiller } = kullaniciIdleri.length
    ? await admin.from("profiles").select("id,full_name").in("id", kullaniciIdleri)
    // hata-tamam: profil okunamazsa ad auth kaydındaki addan ya da boş gelir, kurucu yazar.
    : { data: [] as { id: string; full_name: string | null }[] };
  const profilAdi = new Map(((profiller ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name?.trim() || null]));
  const sahipleri = new Map<string, KurumSahibi[]>();
  for (const s of sahipListesi) {
    const auth = kullanicilar.map.get(s.user_id);
    const liste = sahipleri.get(s.organization_id) ?? [];
    liste.push({ ad: profilAdi.get(s.user_id) || auth?.name?.trim() || null, eposta: auth?.email ?? null });
    sahipleri.set(s.organization_id, liste);
  }

  return ((kurumlar ?? []) as KurumSatiri[])
    .map((k) => {
      const kurulan = kurumAlicisiKur(k, sahipleri.get(k.id) ?? []);
      return {
        id: k.id,
        ad: k.legal_name && k.legal_name !== (k.display_name || k.name) ? `${k.display_name || k.name} — ${k.legal_name}` : k.display_name || k.name,
        kind: k.kind,
        grup_markasi: k.grup_markasi,
        ...kurulan,
      };
    })
    .sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
}

/*
  Abonenin adı ArvoOS'taki abone kaydında boşsa ArvoLab profilinden.
  Eskiden seçim kutusunda yalnızca e-posta görünüyordu: köprü adı
  yalnızca kayıt anında taşıyordu, profilini sonra dolduran kişinin adı
  ArvoOS'a hiç gelmiyordu. Köprü kapalıysa ya da okuma düşerse e-posta
  kalır — proforma yine kesilebilir, ad formda elle yazılır.
*/
export async function arvolabAdlari(kullaniciIdleri: string[]): Promise<Map<string, string>> {
  const sonuc = new Map<string, string>();
  const istemci = arvolabClient();
  if (!istemci || !kullaniciIdleri.length) return sonuc;
  const { data, error } = await istemci.from("profiles").select("id,full_name").in("id", kullaniciIdleri.slice(0, 500));
  // hata-tamam: ad okunamazsa seçim kutusunda e-posta kalıyor; proforma yine kesilebiliyor.
  if (error) return sonuc;
  for (const p of (data ?? []) as { id: string; full_name: string | null }[]) if (p.full_name?.trim()) sonuc.set(p.id, p.full_name.trim());
  return sonuc;
}

const URUN_ADI: Record<string, string> = { arvoos: "ArvoOS", arvolab: "ArvoLab", randevu: "ArvoCal" };

/*
  Yayımlı fiyat listesinden kalem kısayolları: her basamağın aylığı ve
  yıllığı, ek kalemler.

  BİRİM BİRİM (28.11.2026). Eskiden yalnızca TL tablosu okunuyordu
  (`Fiyatlar`) ve kısayollar "₺" ile yazılıyordu: USD proforma kesmek
  isteyen kurucuya TL tutarlar öneriliyordu. Artık çok para birimli
  tablodan okunuyor ve her kısayol KENDİ birimini taşıyor; form yalnızca
  seçili birimin kısayollarını gösteriyor.

  Birimi olmayan basamak (teklif usulü, ya da o birimde yayımlanmamış)
  listeye hiç girmiyor: var olmayan bir fiyatı kısayol diye göstermek,
  kurucuya uydurma tutar önermek olurdu.
*/
export function fiyatKisayollari(tablo: CokParaliFiyatlar): ProformaFiyatKisayolu[] {
  const liste: ProformaFiyatKisayolu[] = [];
  for (const birim of SATIS_PARA_BIRIMLERI) {
    for (const plan of PLANS) {
      if (!(plan.product in URUN_ADI)) continue;
      const aylik = birimliPlanTutari(plan.code, birim, tablo);
      if (aylik === null) continue;
      const ad = `${URUN_ADI[plan.product]} ${plan.ad.tr}`;
      liste.push({ urun: plan.product, paraBirimi: birim, etiket: `${plan.ad.tr} aylık`, aciklama: `${ad} aboneliği (1 ay)`, kurus: aylik });
      liste.push({ urun: plan.product, paraBirimi: birim, etiket: `${plan.ad.tr} yıllık`, aciklama: `${ad} aboneliği (12 ay, ${YILLIK_ODENEN_AY} ay bedeli)`, kurus: aylik * YILLIK_ODENEN_AY });
    }
    const ekKullanici = birimliPlanTutari("ek-kullanici", birim, tablo);
    if (ekKullanici !== null) liste.push({ urun: "arvoos", paraBirimi: birim, etiket: "Ek kullanıcı", aciklama: "ArvoOS ek kullanıcı (1 ay)", kurus: ekKullanici });
    const ekSube = birimliPlanTutari("ek-sube", birim, tablo);
    if (ekSube !== null) liste.push({ urun: "randevu", paraBirimi: birim, etiket: "Ek şube", aciklama: "ArvoCal ek şube (1 ay)", kurus: ekSube });
  }
  return liste;
}
