import { notFound } from "next/navigation";

/*
  ÖNİZLEME · ARVOLAB EDİTÖRÜ TAKLİDİ (14.12.2026, ara paylaşım).

  Canlıda "ArvoLab'da yaz" uzmanı ArvoLab'ın editörüne götürür. Önizlemede
  ArvoLab uygulaması yok, yalnızca veritabanı var
  (scripts/onizleme/arvolab-ara-istemci.ts). "Müşteri yalnızca paylaşılan
  sürümü görür" kuralını göstermek için uzmanın paylaşımdan SONRA metni
  değiştirebilmesi gerekiyor; bu sayfa o tek işi yapar: çalışmanın canlı
  metnini (project_manuscripts) düz paragraflarla yeniden yazar. Editörün
  kendisi değil, ekranda da öyle yazıyor. Yalnızca önizlemede ve ArvoLab
  dizini verilmişse; aksi hâlde 404.
*/
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kac = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function kapali() {
  return process.env.ARVOOS_ONIZLEME !== "1" || !process.env.ARVOOS_ONIZLEME_ARVOLAB_DIZIN;
}

async function calismaOku(id: string) {
  const { arvolabKilitli, arvolabVeritabani } = await import("@/scripts/onizleme/arvolab-ara-istemci");
  return arvolabKilitli(async () => {
    const db = await arvolabVeritabani();
    await db.exec("reset role");
    const { rows } = await db.query(
      `select p.title, m.plain_text, m.word_count, m.updated_at from public.academic_projects p
         join public.project_manuscripts m on m.project_id = p.id where p.id = $1`, [id]);
    return rows[0] as { title: string; plain_text: string | null; word_count: number; updated_at: string } | undefined;
  });
}

export async function GET(istek: Request) {
  if (kapali()) notFound();
  const adres = new URL(istek.url);
  const id = adres.searchParams.get("calisma") ?? "";
  if (!UUID.test(id)) notFound();
  const c = await calismaOku(id);
  if (!c) notFound();
  const kaydedildi = adres.searchParams.get("kaydedildi") === "1";
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ArvoLab editörü (önizleme taklidi)</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#1d1d1f}
.serit{padding:8px 12px;border-radius:8px;background:#faf0dc;color:#6b4a10;font-size:14px}
textarea{width:100%;min-height:320px;font:16px/1.6 Georgia,serif;padding:12px;border:1px solid #c7c7cc;border-radius:8px;box-sizing:border-box}
button{min-height:44px;padding:0 18px;border:0;border-radius:10px;background:#0b1b2e;color:#fff;font-weight:600;font-size:15px}
.tamam{color:#2f7d57;font-weight:600}</style></head><body>
<p class="serit">ÖNİZLEME · ArvoLab editörünün TAKLİDİ. Yalnızca çalışmanın canlı metnini yazar; müşteri bu metni paylaşılmadan görmez.</p>
<h1 id="calisma-baslik">${kac(c.title)}</h1>
<p>${c.word_count} kelime · son kayıt ${kac(new Date(c.updated_at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }))}</p>
${kaydedildi ? '<p class="tamam" role="status" id="kaydedildi">Kaydedildi.</p>' : ""}
<form method="post">
<input type="hidden" name="calisma" value="${id}">
<label for="metin">Metin (boş satır yeni paragraf)</label>
<textarea id="metin" name="metin">${kac((c.plain_text ?? "").replace(/\n{3,}/g, "\n\n"))}</textarea>
<p><button type="submit">Kaydet</button></p>
</form></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export async function POST(istek: Request) {
  if (kapali()) notFound();
  const form = await istek.formData();
  const id = String(form.get("calisma") ?? "");
  if (!UUID.test(id)) notFound();
  const metin = String(form.get("metin") ?? "").replace(/\r\n/g, "\n").slice(0, 200_000);
  const paragraflar = metin.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const icerik = { type: "doc", content: paragraflar.map((p) => ({ type: "paragraph", content: [{ type: "text", text: p.replace(/\s*\n\s*/g, " ") }] })) };
  const duz = paragraflar.join("\n\n");
  const kelime = duz.split(/\s+/).filter(Boolean).length;
  const { arvolabKilitli, arvolabVeritabani } = await import("@/scripts/onizleme/arvolab-ara-istemci");
  await arvolabKilitli(async () => {
    const db = await arvolabVeritabani();
    await db.exec("reset role");
    await db.query(
      `update public.project_manuscripts set content = $2::jsonb, plain_text = $3, word_count = $4, updated_at = now() where project_id = $1`,
      [id, JSON.stringify(icerik), duz, kelime]);
  });
  /* Göreli adres: önizleme Caddy arkasında, istek adresi iç adres (127.0.0.1) olabilir. */
  return new Response(null, { status: 303, headers: { location: `/onizleme-arvolab?calisma=${id}&kaydedildi=1` } });
}
