/*
  PLATFORMUN KENDİ E-POSTASI (29.10.2026, otomatik proforma).

  ArvoOS uygulamasında bugüne kadar platformdan müşteriye giden bir posta
  yoktu: giriş ve davet postaları Supabase'in kenar fonksiyonundan
  (supabase/functions/send-auth-email) Resend ile gidiyor, panelin posta
  ekranı kurumun KENDİ kutusunu kullanıyor. Proforma Arvo'nun müşterisine
  gidiyor; aynı Resend hesabı ve aynı gönderen (noreply@arvo-os.com,
  alan adı orada doğrulanmış) kullanılıyor.

  Anahtar (RESEND_API_KEY) yoksa gönderim DÜŞMÜYOR, nedenini döndürüyor:
  proforma yine kesiliyor ve müşterinin panelinde görünüyor, kurucu
  konsolda "e-posta gitmedi: anahtar tanımlı değil" okuyor ve iş anahtar
  girildiği gün kalanları gönderiyor. Eksik ortam değişkeni özelliği kapalı
  gösterir, uygulamayı düşürmez (AGENTS.md).

  Sağlayıcıya doğrudan fetch: tek bir uç için paket eklemeye değmez.
*/

export const epostaAyarli = () => Boolean(process.env.RESEND_API_KEY);

const GONDEREN = "ArvoOS <noreply@arvo-os.com>";

/*
  SAĞLAYICI ADRESİ YAPILANDIRILABİLİR (30.11.2026).

  Varsayılan Resend'in kendisi; `RESEND_API_URL` yalnızca SINAMA için
  var. Planlı bakım duyurusunun iki kanalı ayrı izleniyor ve "bir kanal
  düşerse öteki yeniden gönderilmesin" kuralı ancak gerçekten DÜŞEN bir
  gönderimle ölçülebiliyor; gerçek müşteriye posta atmadan bunu
  yapmanın yolu sahte bir sağlayıcı (scripts/sahte-posta-sunucusu.mjs).

  Üretimde bu değişken tanımlı değil ve adres sabit kalıyor.
*/
const TABAN = () => (process.env.RESEND_API_URL ?? "https://api.resend.com").replace(/\/$/, "");

export type EpostaSonucu = { ok: true; kimlik: string | null } | { ok: false; hata: string };

export async function epostaGonder(girdi: {
  kime: string[];
  konu: string;
  metin: string;
  html: string;
  yanitAdresi?: string | null;
  /*
    EKLER (17.12.2026, iş raporu PDF'i). Resend eki base64 içerikle alır.
    Ek içeriği günlüğe ya da hata metnine yazılmaz; hata yalnızca
    sağlayıcının mesajını taşır.
  */
  ekler?: readonly { ad: string; tur: string; veri: Buffer }[];
}): Promise<EpostaSonucu> {
  const anahtar = process.env.RESEND_API_KEY;
  if (!anahtar) return { ok: false, hata: "E-posta gönderimi ayarlı değil (RESEND_API_KEY tanımlı değil)." };
  if (!girdi.kime.length) return { ok: false, hata: "Alıcı yok: yetkilinin e-posta adresi bulunamadı." };
  try {
    const yanit = await fetch(`${TABAN()}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${anahtar}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: GONDEREN,
        to: girdi.kime,
        subject: girdi.konu,
        text: girdi.metin,
        html: girdi.html,
        ...(girdi.yanitAdresi ? { reply_to: girdi.yanitAdresi } : {}),
        ...(girdi.ekler?.length ? { attachments: girdi.ekler.map((e) => ({ filename: e.ad, content: e.veri.toString("base64"), content_type: e.tur })) } : {}),
      }),
      signal: AbortSignal.timeout(girdi.ekler?.length ? 30_000 : 15_000),
    });
    const govde = (await yanit.json().catch(() => null)) as { id?: string; message?: string } | null;
    if (!yanit.ok) return { ok: false, hata: `E-posta gönderilemedi (${yanit.status}): ${govde?.message ?? "sağlayıcı yanıtı okunamadı"}`.slice(0, 500) };
    return { ok: true, kimlik: govde?.id ?? null };
  } catch (hata) {
    return { ok: false, hata: `E-posta sağlayıcısına ulaşılamadı: ${hata instanceof Error ? hata.message : String(hata)}`.slice(0, 500) };
  }
}

/*
  TOPLU GÖNDERİM (02.11.2026, konsol duyurusu). Yüzlerce kuruma tek tek
  istek atmak sağlayıcının hız sınırına (saniyede birkaç istek) takılıyor
  ve sunucu işlemi zaman aşımına düşebiliyordu. Resend'in toplu ucu tek
  istekte 100 mektup kabul ediyor; liste 100'lük dilimlerle gönderiliyor.
  Bir dilim düşerse ötekiler devam ediyor; sonuç kaç mektubun gittiğini
  ve düşen dilimlerin hatasını söylüyor.
*/
export const TOPLU_DILIM = 100;

export async function epostaTopluGonder(mektuplar: { kime: string[]; konu: string; metin: string; html: string }[]): Promise<{ gonderilen: number; hatalar: string[] }> {
  const anahtar = process.env.RESEND_API_KEY;
  if (!anahtar) return { gonderilen: 0, hatalar: ["E-posta gönderimi ayarlı değil (RESEND_API_KEY tanımlı değil)."] };
  const gecerli = mektuplar.filter((m) => m.kime.length);
  let gonderilen = 0;
  const hatalar: string[] = [];
  for (let i = 0; i < gecerli.length; i += TOPLU_DILIM) {
    const dilim = gecerli.slice(i, i + TOPLU_DILIM);
    try {
      const yanit = await fetch(`${TABAN()}/emails/batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${anahtar}`, "Content-Type": "application/json" },
        body: JSON.stringify(dilim.map((m) => ({ from: GONDEREN, to: m.kime, subject: m.konu, text: m.metin, html: m.html }))),
        signal: AbortSignal.timeout(30_000),
      });
      const govde = (await yanit.json().catch(() => null)) as { message?: string } | null;
      if (yanit.ok) gonderilen += dilim.length;
      else hatalar.push(`E-posta gönderilemedi (${yanit.status}): ${govde?.message ?? "sağlayıcı yanıtı okunamadı"}`.slice(0, 300));
    } catch (hata) {
      hatalar.push(`E-posta sağlayıcısına ulaşılamadı: ${hata instanceof Error ? hata.message : String(hata)}`.slice(0, 300));
    }
  }
  return { gonderilen, hatalar };
}
