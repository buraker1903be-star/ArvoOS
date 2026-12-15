import { headers } from "next/headers";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import { getLoginBrand } from "@/lib/login-branding";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PortalGiris } from "../durum/[slug]/portal-giris";
import "../durum/[slug]/status-lookup.css";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { alanAdiKurumu } from "@/lib/alan-adi-kurumu";
import { girisMarkasi, kurumMarkasi } from "@/lib/takip-markasi";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";

/*
  Sekme başlığı ve simgesi kurumun: kendi alan adında açılan bu ekran
  kurumun logosunu ve rengini zaten gösteriyordu ama sekmede hâlâ genel
  bir başlık vardı. Paylaşılan adreste genel başlık kalıyor.
*/
export async function generateMetadata(): Promise<Metadata> {
  const marka = await getLoginBrand();
  if (!marka) return { title: "İş Durumu Sorgula", description: "Takip kodunuzla işinizin güncel durumunu görüntüleyin." };
  return {
    title: `${marka.name} | İş Durumu Sorgula`,
    description: `${marka.name} işinizin güncel durumunu takip kodunuzla görüntüleyin.`,
    // Bağlantı önizlemesi de kurumun (lib/kurum-onizleme): yoksa kökteki ArvoOS logosu çıkıyordu.
    ...kurumOnizlemesi({ kurumAdi: marka.name, logoUrl: marka.logo_url, baslik: `${marka.name} | İş Durumu Sorgula`, aciklama: `${marka.name} işinizin güncel durumunu takip kodunuzla görüntüleyin.`, koken: await requestOrigin(), yol: "/is-durumu" }),
    // Sekme simgesi logo değil: yatay logo 16×16 kareye sıkışıyordu (lib/kurum-simgesi).
    icons: kurumSimgeleri(marka),
  };
}

export default async function CustomDomainStatusLookupPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const requestHeaders = await headers();
  const host = requestHeaders.get("host")?.split(":")[0] ?? "";

  const supabase = await createClient();
  const organizationId = await alanAdiKurumu(supabase, host);
  if (!organizationId) notFound();

  /* Varlık denetimi YERLEŞİMDE (yumuşak 404 notu orada); burada
     marka yalnızca okunuyor ve aynı istekte tek sorgu yapılıyor. */
  const [org, marka] = await Promise.all([
    kurumMarkasi(supabase, organizationId),
    // Alan adı buraya çözüldüyse doğrulanmış demektir; karar yine de aynı işlevden (tek kural).
    girisMarkasi(supabase, { organizationId }, logoAdresiMi),
  ]);
  if (!org) notFound();

  return (
    /* Kurum portalı (13.12.2026): /durum/<kurum> ile aynı giriş ve dosya detayı. */
    <PortalGiris org={org} marka={marka} orgSlug={org.slug} prefillCode={code} />
  );
}
