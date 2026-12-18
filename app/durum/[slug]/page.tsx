import { notFound } from "next/navigation";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { girisMarkasi, slugMarkasi } from "@/lib/takip-markasi";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";
import { PortalGiris } from "./portal-giris";
import "./status-lookup.css";

type Params={slug:string};
/* Başlıkta slug değil kurumun ADI: müşteri sekmede "akademikmerkez"
   gibi bir anahtar değil, tanıdığı kurumu görmeli. Sekme simgesi de
   kurumun logosu. Kurum bulunamazsa genel başlık (sayfa zaten 404). */
export async function generateMetadata({params}:{params:Promise<Params>}):Promise<Metadata>{
 const {slug}=await params;
 const supabase=await createClient();
 /* Marka tek kaynaktan ve 60 sn önbellekli (lib/takip-markasi):
    başlık, yerleşim ve sayfa aynı istekte tek sorgu yapıyor. */
 const org=await slugMarkasi(supabase,slug);
 if(!org)return {title:"İş Durumu Sorgula"};
 const baslik=`${org.name} | İş Durumu Sorgula`;
 const aciklama=`${org.name} dosyanızın güncel durumunu takip kodunuzla görüntüleyin.`;
 return {
  title:baslik,
  description:aciklama,
  // Bağlantı önizlemesi de kurumun (lib/kurum-onizleme): yoksa kökteki ArvoOS logosu çıkıyordu.
  ...kurumOnizlemesi({kurumAdi:org.name,logoUrl:org.logo_url,baslik,aciklama,koken:await requestOrigin(),yol:`/durum/${slug}`}),
  ...(org.logo_url?{icons:{icon:org.logo_url}}:{}),
 };
}
export default async function StatusLookupPage({params,searchParams}:{params:Promise<Params>;searchParams:Promise<{code?:string}>}){
 const {slug}=await params;const {code}=await searchParams;const supabase=await createClient();
 /* Kurumun varlığı YERLEŞİMDE denetleniyor (yumuşak 404 notu
    orada); buradaki kontrol yalnızca tipi daraltıyor. */
 const [org,marka]=await Promise.all([slugMarkasi(supabase,slug),girisMarkasi(supabase,{slug},logoAdresiMi)]);if(!org)notFound();
 /* Sol üstteki marka adresteki kurum adından DEĞİL, kurumun alan adı
    doğrulamasından (lib/takip-markasi → girisMarkasi). */
 return (
  /* Portal (13.12.2026): iki sütunlu giriş ve aynı sayfada dosya detayı (portal-giris.tsx). Eskiden yalnızca durum kartı. */
  <PortalGiris org={org} marka={marka} orgSlug={slug} prefillCode={code}/>
 );
}
