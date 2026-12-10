import { NextResponse, type NextRequest } from "next/server";
import { eskiIkAdresi } from "@/lib/ik-sekmeleri";

/*
  ESKİ ADRES (10.12.2026). İK menüsü dört bölüme indi; bu sayfa artık bir
  sekme (lib/ik-sekmeleri → eskiIkAdresi). Yer imleri, bildirimler ve
  kayıtlı bağlantılar aynı görünümü açsın diye sorgu (ay, durum) korunarak
  yönlendiriliyor. Sayfa değil route handler: vinext sayfayı önce boş arama
  parametreleriyle deniyor ve o denemedeki yönlendirme sorguyu düşürüyordu
  (prim-hesabi/route.ts'teki notun aynısı). Yetki hedef sayfada.
*/
export function GET(request: NextRequest) {
  const hedef = new URL(eskiIkAdresi("departmanlar", Object.fromEntries(request.nextUrl.searchParams)), request.nextUrl);
  return NextResponse.redirect(hedef, 307);
}
