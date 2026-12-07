"use server";

import { openTrackingAccess, trackingAccessMessage } from "@/lib/tracking-access";
import type { TakipAsamalari } from "./status-view";

export type LookupState={error:string|null;results:{contract_no:string;contract_title:string;contract_status:string;workflow_status:string|null;last_update:string;total_amount:number;paid_amount:number;remaining_amount:number;progress_percentage:number}[]|null;
 /* 07.12.2026: "Dosyalarınız" (evrak teslimi) kalktı; eskiden burada
    sorgulanan kod (indirme isteği için) ve müşteri portalı dosyaları da
    dönüyordu. */
 /** İşin kendi aşamaları; null → genel beş aşama gösterilir. */
 asamalar:TakipAsamalari|null};

const empty={asamalar:null} as const;

export async function lookupStatus(orgSlug:string,_previousState:LookupState,formData:FormData):Promise<LookupState>{
 const code=String(formData.get("tracking_code")??"").trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
 if(code.length!==6)return {error:"Lütfen size gönderilen 6 haneli takip kodunu girin.",results:null,...empty};
 // Sorgu ekranından giriş: portal ziyaretinde "son giriş" olarak yazılır.
 const access=await openTrackingAccess(code,"giris");
 if(!access.ok)return {error:trackingAccessMessage(access.reason),results:null,...empty};
 const {supabase}=access;
 const {data,error}=await supabase.rpc("lookup_contract_by_tracking_code",{p_org_slug:orgSlug,p_tracking_code:code});
 if(error)return {error:"Sorgulama yapılamadı, lütfen tekrar deneyin.",results:null,...empty};
 if(!data||data.length===0)return {error:"Bu takip koduyla eşleşen aktif bir sözleşme bulunamadı.",results:null,...empty};
 /*
   İşin kendi aşamaları — kurum açtıysa. Okunamazsa sayfa genel beş
   aşamayla çalışmaya devam ediyor; bu bölüm için sorgulamayı düşürmek
   müşteriye hiç sonuç göstermemek olurdu.
 */
 let asamalar:TakipAsamalari|null=null;
 try{
  const {data:asamaData}=await supabase.rpc("arvo_tracking_asamalar",{p_tracking_code:code});
  asamalar=(asamaData??null) as TakipAsamalari|null;
 }catch(asamaError){console.error("[durum] aşamalar okunamadı",asamaError);asamalar=null}
 return {error:null,results:data,asamalar};
}

