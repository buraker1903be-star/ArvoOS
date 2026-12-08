import { NextResponse } from "next/server";
import { finansBaglami } from "@/lib/finans/veri";
import { kimlikMi } from "@/lib/kimlik";
import { createAdminClient } from "@/lib/supabase/admin";

/*
  FATURA PDF'İ (08.12.2026). Kova özel ('finans-faturalari'); bağlantı
  yalnızca bu rotadan, YETKİ ve KURUM denetiminden sonra 60 saniyelik
  imzalı adres olarak verilir. Fatura satırı oturumun RLS'li istemcisiyle
  okunur: başka kurumun ya da yetkisiz kullanıcının faturası "yok" döner
  ve admin istemcisi hiç çağrılmaz (service_role RLS'i atlar, kararı
  burada veriyoruz).

  Önizlemede Storage yok: denetimlerden SONRA yer tutucu bir PDF döner,
  böylece yetki yolu önizlemede de sınanır.
*/
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!kimlikMi(id)) return new NextResponse("Bulunamadı", { status: 404 });
  let ctx;
  try { ctx = await finansBaglami(); } catch { return new NextResponse("Bu belge için finans yetkisi gerekli.", { status: 403 }); }
  const { data, error } = await ctx.supabase.from("finans_faturalari").select("id,fatura_no,pdf_yolu")
    .eq("id", id).eq("organization_id", ctx.membership.organization_id).maybeSingle();
  if (error) return new NextResponse("Fatura okunamadı.", { status: 500 });
  if (!data) return new NextResponse("Bulunamadı", { status: 404 });
  if (!data.pdf_yolu) return new NextResponse("Bu faturaya PDF eklenmemiş.", { status: 404 });
  if (process.env.ARVOOS_ONIZLEME === "1" && process.env.ARVOOS_ONIZLEME_DB === "1") {
    return new NextResponse(yerTutucuPdf(`Onizleme belgesi - ${data.fatura_no.replace(/[^\x20-\x7E]/g, "?")}`), {
      headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="fatura.pdf"`, "cache-control": "private, no-store" },
    });
  }
  const admin = createAdminClient();
  if (!admin) return new NextResponse("Belge deposu yapılandırılmamış.", { status: 503 });
  const { data: imzali, error: ie } = await admin.storage.from("finans-faturalari").createSignedUrl(data.pdf_yolu, 60);
  if (ie || !imzali?.signedUrl) return new NextResponse("Belge bağlantısı üretilemedi.", { status: 502 });
  return NextResponse.redirect(imzali.signedUrl, { headers: { "cache-control": "private, no-store" } });
}

/** Tek sayfalık, tek satırlık geçerli PDF (yalnızca önizleme). */
function yerTutucuPdf(metin: string) {
  const akis = `BT /F1 18 Tf 72 720 Td (${metin.replace(/[()\\]/g, "")}) Tj ET`;
  const nesneler = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${akis.length} >>\nstream\n${akis}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let govde = "%PDF-1.4\n";
  const konumlar: number[] = [];
  nesneler.forEach((n, i) => { konumlar.push(govde.length); govde += `${i + 1} 0 obj\n${n}\nendobj\n`; });
  const xref = govde.length;
  govde += `xref\n0 ${nesneler.length + 1}\n0000000000 65535 f \n${konumlar.map((k) => `${String(k).padStart(10, "0")} 00000 n \n`).join("")}`;
  govde += `trailer\n<< /Size ${nesneler.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return govde;
}
