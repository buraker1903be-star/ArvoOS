/*
  GÖRELİ YÖNLENDİRME (10.12.2026). Eski adresleri yeni sekmelere taşıyan
  route handler'lar `NextResponse.redirect(new URL(yol, request.nextUrl))`
  yazıyordu. Önizleme sunucusunda (vinext, vekil arkasında) request.nextUrl
  isteğin geldiği adı değil sürecin kendi adını taşıyor: Location
  "http://localhost:3131/…" çıkıyor, tarayıcı başka bir ada gidiyor,
  oturum çerezi gitmiyor ve kullanıcı "Modül kapalı" ekranına düşüyordu
  (/panel/reporting ve /panel/hr/prim-hesabi b94f3ad7'de de böyleydi;
  İK kabulünde ölçüldü). Göreli Location tarayıcının bulunduğu adda
  çözülür; hangi alan adı ya da vekil olursa olsun aynı kalır.
*/
export function goreliYonlendirme(hedef: string | URL, durum: 307 | 308 = 307): Response {
  const yol = typeof hedef === "string" ? hedef : `${hedef.pathname}${hedef.search}`;
  // Yalnızca site içi yol: "//başka.site" ya da "https://…" açık yönlendirme olurdu.
  if (!yol.startsWith("/") || yol.startsWith("//") || yol.startsWith("/\\")) throw new Error(`Site içi olmayan yönlendirme: ${yol}`);
  return new Response(null, { status: durum, headers: { Location: yol } });
}
