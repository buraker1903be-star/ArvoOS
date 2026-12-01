import { htmlKacis } from "@/lib/posta-imza";
import { istanbulDateTime } from "@/lib/istanbul-date";

/*
  PLANLI BAKIM MEKTUBU (30.11.2026). Duyuru mektubuyla aynı iskelet
  (lib/platform-duyuru · duyuruPostasi), farkı KESİNTİ ARALIĞI:
  müşterinin bilmesi gereken şey metin değil saat.

  AGENTS.md: HTML'i olan mektubun düz metni de olmalı ve İKİSİNİN
  SIRASI AYNI. HTML'e giren her değer htmlKacis'tan geçiyor — başlığı
  kurucu yazıyor ve kaçırılmayan bir "<" cümlenin kalanını yutuyor.

  SAATLER TÜRKİYE SAATİYLE ve bunu mektup AÇIKÇA yazıyor: alıcı
  yurt dışındaysa "02:00" tek başına hangi saat olduğunu söylemiyor.

  Saf modül; testi tests/unit/konsol-bakim-postasi.test.ts.
*/
export function bakimPostasi(g: {
  baslik: string;
  mesaj: string;
  baslangic: string | Date;
  bitis: string | Date;
  adres: string;
  satici: string;
}): { konu: string; metin: string; html: string } {
  const bicim = (d: string | Date) => istanbulDateTime(d, { dateStyle: "long", timeStyle: "short" });
  const aralik = `${bicim(g.baslangic)} – ${bicim(g.bitis)} (Türkiye saati)`;
  const konu = `Planlı bakım: ${g.baslik}`;
  const metin = [g.baslik, "", `Planlanan kesinti: ${aralik}`, "", g.mesaj, "", `Panelde görüntüleyin: ${g.adres}`, "", g.satici].join("\n");
  const h = htmlKacis;
  const paragraflar = g.mesaj.split(/\n{2,}/).map((p) => `<p style="margin:0 0 12px;line-height:1.55">${h(p).replace(/\n/g, "<br>")}</p>`).join("");
  const html = `<!doctype html><html lang="tr"><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1d2433">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px" cellpadding="0" cellspacing="0"><tr><td>
<p style="margin:0 0 4px;color:#5b6472;font-size:12px;letter-spacing:.06em">PLANLI BAKIM</p>
<h1 style="margin:0 0 8px;font-size:20px">${h(g.baslik)}</h1>
<p style="margin:0 0 16px;padding:10px 12px;border-radius:8px;background:#f4f5f7;font-weight:600">${h(aralik)}</p>
${paragraflar}
<p style="margin:8px 0 20px"><a href="${h(g.adres)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#1f3a5f;color:#ffffff;text-decoration:none;font-weight:600">Panelde görüntüle</a></p>
<p style="margin:0;color:#5b6472">${h(g.satici)}</p>
</td></tr></table></body></html>`;
  return { konu, metin, html };
}
