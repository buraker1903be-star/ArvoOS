import type { SupabaseClient } from "@supabase/supabase-js";
import { kisaOnbellek } from "@/lib/kisa-onbellek";

/*
  TAKİP EKRANLARININ KURUM MARKASI — TEK KAYNAK (17.10.2026).

  İki kamusal ekran var: /durum/<kurum> (slug ile) ve kurumun kendi
  alan adındaki /is-durumu (alan adı ile). İkisi de markayı hem
  `generateMetadata` içinde hem sayfada okuyordu, yani her istekte
  AYNI sorgu iki kez gidiyordu. Üstüne bir de sayfanın 404 kararını
  düzeltmek için üçüncü bir okuma gerekti; o yüzden okuma buraya
  toplandı ve `kisaOnbellek` ile 60 saniye saklanıyor — alan adı
  çözümünde zaten kullanılan desen (lib/alan-adi-kurumu).

  Yalnızca KAMUSAL bilgi: kurum adı, logo, renk. Kişiye ya da
  yetkiye bağlı hiçbir şey burada saklanmıyor. Bulunamayan kurum da
  saklanıyor (botların denediği adresler veritabanına gitmesin),
  HATA saklanmıyor.
*/
export type TakipMarkasi = {
  slug: string;
  name: string;
  logo_url?: string | null;
  primary_color?: string | null;
};

type Sonuc = { marka: TakipMarkasi | null; hata: boolean };

const ilk = (data: unknown): TakipMarkasi | null => {
  const satir = Array.isArray(data) ? data[0] : data;
  return (satir as TakipMarkasi | null) ?? null;
};

/** Slug ile: /durum/<kurum>. */
export function slugMarkasi(supabase: SupabaseClient, slug: string): Promise<TakipMarkasi | null> {
  return kisaOnbellek<Sonuc>(
    "takip-markasi-slug",
    slug.toLowerCase(),
    async () => {
      const { data, error } = await supabase.rpc("get_public_organization_branding", { p_slug: slug });
      return { marka: ilk(data), hata: Boolean(error) };
    },
    (sonuc) => !sonuc.hata,
  ).then((sonuc) => sonuc.marka);
}

/** Kurum kimliği ile: kendi alan adındaki /is-durumu. */
export function kurumMarkasi(supabase: SupabaseClient, organizationId: string): Promise<TakipMarkasi | null> {
  return kisaOnbellek<Sonuc>(
    "takip-markasi-kurum",
    organizationId,
    async () => {
      const { data, error } = await supabase.rpc("get_public_organization_branding_by_id", { p_org_id: organizationId });
      return { marka: ilk(data), hata: Boolean(error) };
    },
    (sonuc) => !sonuc.hata,
  ).then((sonuc) => sonuc.marka);
}

/*
  GİRİŞ EKRANININ MARKA KARARI (15.12.2026; app/durum/[slug]/portal-giris.tsx).

  Sol üstte kimin markası görünecek, kurumun ÖZEL ALAN ADINA göre:
  doğrulanmış (custom_domain_status = 'verified') alan adı varsa kurumun
  TERS logosu (koyu zemin için, logo_acik_url; yoksa kurum adı metin) ve
  altında "Powered by ArvoOS", yoksa yalnızca ArvoOS. Renkli (normal) logo
  burada kullanılmaz: lacivert zeminde okunmuyor; 15.12.2026'nın ilk
  sürümünde beyaz bir levhanın üstünde gösteriliyordu, kurum sahibinin
  kararıyla kaldırıldı. Eskiden
  /durum/<kurum> adresindeki kurum adı tek başına yetiyordu: alan adı
  olmayan her kurum da sol üstte kendi adını görüyordu.

  Karar sunucuda (get_public_portal_branding, 20261215071440); istemciye
  yalnızca sonuç gidiyor. İşlev okunamazsa (migration canlıya henüz
  uygulanmadıysa ya da sorgu düştüyse) karar "ArvoOS": doğrulanmamış bir
  kurumun markasını göstermektense ürünün kendi markası. Hata günlüğe
  yazılıyor ve önbelleğe alınmıyor (bir sonraki istek yeniden sorar).
*/
export type GirisMarkasi =
  | { tur: "arvoos" }
  | { tur: "kurum"; ad: string; tersLogo: string | null };

type MarkaSatiri = { name: string; logo_acik_url: string | null; ozel_alan_adi: boolean | null };
type KararSonucu = { karar: GirisMarkasi; hata: boolean };

const ARVOOS: GirisMarkasi = { tur: "arvoos" };

/** Saf karar: satır → çizilecek marka. Ters logo adresi lib/kurum-logo-adresi ölçütünden geçer. */
export function girisMarkasiKarari(satir: MarkaSatiri | null, logoUygun: (adres: string | null | undefined) => boolean): GirisMarkasi {
  if (!satir || satir.ozel_alan_adi !== true) return ARVOOS;
  return {
    tur: "kurum",
    ad: satir.name,
    tersLogo: logoUygun(satir.logo_acik_url) ? satir.logo_acik_url : null,
  };
}

export function girisMarkasi(
  supabase: SupabaseClient,
  hedef: { slug: string } | { organizationId: string },
  logoUygun: (adres: string | null | undefined) => boolean,
): Promise<GirisMarkasi> {
  const kutu = "slug" in hedef ? "giris-markasi-slug" : "giris-markasi-kurum";
  const anahtar = "slug" in hedef ? hedef.slug.toLowerCase() : hedef.organizationId;
  return kisaOnbellek<KararSonucu>(
    kutu,
    anahtar,
    async () => {
      const { data, error } = await supabase.rpc(
        "get_public_portal_branding",
        "slug" in hedef ? { p_slug: hedef.slug } : { p_org_id: hedef.organizationId },
      );
      if (error) {
        console.error("[takip-markasi] giriş markası okunamadı, ArvoOS düzeni gösteriliyor:", error.message);
        return { karar: ARVOOS, hata: true };
      }
      const satir = (Array.isArray(data) ? data[0] : data) as MarkaSatiri | null;
      return { karar: girisMarkasiKarari(satir ?? null, logoUygun), hata: false };
    },
    (sonuc) => !sonuc.hata,
  ).then((sonuc) => sonuc.karar);
}
