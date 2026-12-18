/*
  ÖNİZLEMEDE ŞİFRE YENİLEME POSTASI (18.12.2026).

  Önizlemede Supabase Auth yok; "Şifremi unuttum" bugüne kadar önizlemede
  uçtan uca sınanamıyordu (istemcide resetPasswordForEmail ve verifyOtp
  yoktu). Bu modül ikisinin taklidi:

   • resetPasswordForEmail: e-posta auth.users'ta varsa tek kullanımlık
     bir jeton üretir, bağlantıyı KANCANIN kuralıyla kurar (kişinin
     kurumunun doğrulanmış alan adına yöneltme → lib/kimlik-baglantisi)
     ve postayı RESEND_API_URL'deki sahte sağlayıcıya gönderir
     (scripts/sahte-posta.mjs; gövde /__kayit'ta okunur). Hesap yoksa
     Supabase gibi sessizce başarı döner.
   • verifyOtp: jeton bilinmiyorsa, kullanılmışsa ya da süresi geçmişse
     hata; değilse kişiye yeni bir önizleme oturumu açar.

  Farklar (raporda yazılı): platform konağı olarak önizlemenin kendi
  konakları (localhost, 127.0.0.1) sayılır ve önizleme http'de çalıştığı
  için "yalnızca https" kuralı burada uygulanmaz. Jetonların ömrü
  ARVOOS_ONIZLEME_BAGLANTI_OMRU_SN (varsayılan 3600 sn); süresi geçmiş
  bağlantı kabulü bunu kısaltarak ölçülür. Jetonlar süreç belleğinde:
  sunucu yeniden başlarsa eski bağlantılar geçersizdir.
*/
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { kurumAlanAdinaYonelt } from "@/lib/kimlik-baglantisi";
import { kilitli, oturumAc, veritabani } from "./pglite";

type Jeton = { kullanici: string; eposta: string; tur: string; bitis: number; kullanildi: boolean };
const kasa = ((globalThis as { __onizlemeKimlikJetonlari?: Map<string, Jeton> }).__onizlemeKimlikJetonlari ??= new Map());

const omurMs = () => Math.max(1, Number(process.env.ARVOOS_ONIZLEME_BAGLANTI_OMRU_SN ?? 3600)) * 1000;
const ONIZLEME_PLATFORM_KONAKLARI = ["localhost", "127.0.0.1"];

export async function onizlemeSifreYenilemePostasi(eposta: string, redirectTo?: string) {
  const satir = await kilitli(async () => {
    const db = await veritabani();
    await oturumAc(db, null);
    const kisi = ((await db.query("select id, email from auth.users where lower(email) = lower($1)", [eposta.trim()])) as { rows: { id: string; email: string }[] }).rows[0];
    if (!kisi) return null;
    const alan = ((await db.query(
      `select o.custom_domain from public.organization_memberships m join public.organizations o on o.id = m.organization_id
        where m.user_id = $1 and m.is_active = true and o.custom_domain_status = 'verified' and o.custom_domain is not null
        order by m.joined_at nulls last limit 1`, [kisi.id])) as { rows: { custom_domain: string }[] }).rows[0]?.custom_domain ?? null;
    return { ...kisi, alan };
  });
  if (!satir) return { data: {}, error: null };

  const jeton = randomBytes(24).toString("hex");
  const tokenHash = createHash("sha256").update(jeton).digest("hex");
  kasa.set(tokenHash, { kullanici: satir.id, eposta: satir.email, tur: "recovery", bitis: Date.now() + omurMs(), kullanildi: false });

  const donus = kurumAlanAdinaYonelt(redirectTo ?? "http://localhost/auth/callback?next=/panel", satir.alan, ONIZLEME_PLATFORM_KONAKLARI) ?? "";
  let baglanti: string;
  try {
    const hedef = new URL(donus);
    hedef.searchParams.set("token_hash", tokenHash);
    hedef.searchParams.set("type", "recovery");
    baglanti = hedef.toString();
  } catch {
    return { data: null, error: { message: "redirect_to çözülemedi", status: 400 } };
  }

  const taban = (process.env.RESEND_API_URL ?? "").replace(/\/$/, "");
  if (!taban) {
    console.warn("[onizleme] RESEND_API_URL yok: şifre yenileme postası gönderilmedi");
    return { data: {}, error: null };
  }
  const yanit = await fetch(`${taban}/emails`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      to: [satir.email],
      subject: "Şifre yenileme bağlantınız",
      text: `Şifrenizi yenilemek için bağlantıyı açın:\n${baglanti}\n`,
      html: `<p>Şifrenizi yenilemek için <a href="${baglanti.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">bağlantıyı açın</a>.</p>`,
    }),
  }).catch(() => null);
  if (!yanit?.ok) return { data: null, error: { message: "Error sending recovery email", status: 500 } };
  return { data: {}, error: null };
}

export async function onizlemeBaglantiyiDogrula(tokenHash: string, tur: string, oturumCerezi: string, oturumKimligiCerezi: string) {
  const kayit = kasa.get(tokenHash);
  if (!kayit || kayit.kullanildi || kayit.tur !== tur || kayit.bitis < Date.now()) {
    return { data: { user: null, session: null }, error: { message: "Email link is invalid or has expired", code: "otp_expired", status: 403 } };
  }
  kayit.kullanildi = true;
  const kutu = await cookies();
  const secenek = { path: "/", httpOnly: false, sameSite: "lax" as const };
  kutu.set(oturumCerezi, kayit.kullanici, secenek);
  kutu.set(oturumKimligiCerezi, randomUUID(), secenek);
  return { data: { user: { id: kayit.kullanici, email: kayit.eposta }, session: { user: { id: kayit.kullanici } } }, error: null };
}
