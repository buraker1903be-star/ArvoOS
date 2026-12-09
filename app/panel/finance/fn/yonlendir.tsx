"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

/*
  PANEL İÇİ YÖNLENDİRME İSTEMCİDE (09.12.2026).

  Panel bir Suspense sınırının içinde (app/panel/loading.tsx): sayfadaki
  redirect() yanıt akmaya başladıktan sonra çalışıyor, HTTP 200 dönüp
  tarayıcıda geç yönlendiriyor ve geride "Rendered more hooks" (React
  #310) bırakıyordu. Eskiden /panel/finance/giderler ve yönü tutmayan
  ?fatura= bağlantısı böyleydi; aday kabulünde ölçüldü. Sabit hedefler
  next.config.ts'te (CRM takvimi gibi), ama bu iki hedef yetkiye ya da
  kaydın kendisine bağlı: karar sunucuda veriliyor, geçiş istemcide
  `replace` ile yapılıyor (geri tuşu ara adrese dönmesin). Betik
  çalışmazsa bağlantı yerinde.
*/
export function Yonlendir({ hedef, metin }: { hedef: string; metin: string }) {
  const router = useRouter();
  useEffect(() => { router.replace(hedef); }, [router, hedef]);
  return <p role="status">{metin} <Link href={hedef}>Devam et</Link></p>;
}
