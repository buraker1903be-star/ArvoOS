import type { Metadata } from "next";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { WORKSPACE_COOKIE } from "@/lib/panel-context";
import { supabaseAyarlari } from "@/lib/supabase/yapilandirma";
import { getLoginBrand } from "@/lib/login-branding";
import { setInitialPassword } from "./actions";
import { KimlikBildirimi, KimlikKabugu, kimlikMarkasi } from "@/app/login/kimlik-kabugu";
import { GonderDugmesi, SifreAlani } from "@/app/login/giris-formu";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";

/*
  Sekme başlığı ve simgesi kurumun: kendi alan adında açılan bu ekran
  kurumun logosunu ve rengini zaten gösteriyordu ama sekmede hâlâ genel
  bir başlık vardı. Paylaşılan adreste genel başlık kalıyor.
*/
export async function generateMetadata(): Promise<Metadata> {
  const marka = await getLoginBrand();
  if (!marka) return { title: "Şifre Oluştur", description: "Hesabınız için yeni bir şifre belirleyin." };
  return {
    title: `${marka.name} | Şifre Oluştur`,
    description: `${marka.name} hesabınız için şifre belirleyin.`,
    // Bağlantı önizlemesi de kurumun (lib/kurum-onizleme): yoksa kökteki ArvoOS logosu çıkıyordu.
    ...kurumOnizlemesi({ kurumAdi: marka.name, logoUrl: marka.logo_url, baslik: `${marka.name} | Şifre Oluştur`, aciklama: `${marka.name} hesabınız için şifre belirleyin.`, koken: await requestOrigin(), yol: "/auth/set-password" }),
    // Sekme simgesi logo değil: yatay logo 16×16 kareye sıkışıyordu (lib/kurum-simgesi).
    icons: kurumSimgeleri(marka),
  };
}

const errorMessages: Record<string, string> = {
  short: "Şifre en az 8 karakter olmalı.",
  mismatch: "Girdiğiniz şifreler birbiriyle uyuşmuyor.",
  failed: "Şifre kaydedilemedi, lütfen tekrar deneyin.",
  ayni: "Yeni şifreniz eskisiyle aynı olamaz. Farklı bir şifre belirleyin.",
  zayif: "Bu şifre çok zayıf ya da sızdırılmış şifreler listesinde. Harf, rakam ve işaret karıştırarak daha uzun bir şifre seçin.",
  cok_deneme: "Çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin.",
  oturum: "Bağlantınızın oturumu sona erdi. “Şifremi unuttum” ile yeni bir bağlantı isteyin.",
};

type WorkspaceRow = { name: string; display_name: string | null; logo_url: string | null; brand_color?: string | null };

export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; tur?: string }>;
}) {
  const { error, next, tur } = await searchParams;
  const yenileme = tur === "yenile";

  // Davet ya da şifre bağlantısı açıldıysa oturum vardır. Yoksa bağlantının
  // süresi dolmuş veya kullanılmıştır; form doldurtmadan baştan söylenir.
  /*
    Supabase ayarlı değilse oturum SORULAMAZ; sayfa "bağlantı geçersiz"
    hâliyle ayakta kalır (15.10.2026). Bu ekran /panel altında değil, davet
    postasındaki bağlantıdan açılıyor — yani ara katmanın /login'e indirdiği
    yollardan biri değil, kendi başına ayakta kalması gerekiyor.
  */
  /* Önizlemenin PGlite istemcisi Supabase değişkenleri olmadan da oturum taşıyor (app/login/actions.ts ile aynı istisna); yoksa önizlemede bu ekran hep "bağlantı geçersiz" diyordu. */
  const onizlemeDb = process.env.ARVOOS_ONIZLEME === "1" && process.env.ARVOOS_ONIZLEME_DB === "1";
  const supabase = supabaseAyarlari() || onizlemeDb ? await createClient() : null;
  const auth = supabase ? (await supabase.auth.getClaims()).data : null;
  const signedIn = Boolean(auth?.claims?.sub);
  const email = typeof auth?.claims?.email === "string" ? auth.claims.email : null;

  // Katılınan kurum: davet edilen kişi hangi ekibe girdiğini görsün.
  /*
    HANGİ KURUM (16.10.2026). Eskiden kişinin kurum listesinin İLKİ
    alınıyordu: birden çok kurumdaki biri, seçili kurumu başka olsa da
    "AkademikMerkez ekibine hoş geldiniz" görüyordu. Sıra: kurumun kendi
    alan adı → seçili çalışma alanı (çerez) → tek kurumu varsa o. Birden
    çok kurumu olup hangisi olduğu belli değilse kurum adı YAZILMAZ —
    yanlış kurumu söylemektense genel karşılama.
  */
  let organization: { name: string; logo_url: string | null; color: string | null } | null = null;
  const hostBrand = await getLoginBrand();
  if (hostBrand) organization = { name: hostBrand.name, logo_url: hostBrand.logo_url, color: hostBrand.primary_color };
  if (!organization && signedIn && supabase) {
    const { data: rows } = await supabase.rpc("get_my_workspaces");
    const satirlar = (Array.isArray(rows) ? rows : []) as (WorkspaceRow & { organization_id?: string })[];
    const secili = (await cookies()).get(WORKSPACE_COOKIE)?.value;
    const row = satirlar.find((satir) => secili && satir.organization_id === secili) ?? (satirlar.length === 1 ? satirlar[0] : undefined);
    if (row) organization = { name: row.display_name || row.name, logo_url: row.logo_url ?? null, color: row.brand_color ?? null };
  }

  /* Kabuk ve logo seçimi giriş ekranıyla aynı (app/login/kimlik-kabugu.tsx); marka kurumun alan adından. */
  const marka = await kimlikMarkasi(hostBrand);
  const baslik = !signedIn ? "Bu bağlantı artık kullanılamıyor" : yenileme ? "Yeni şifrenizi belirleyin" : organization ? `${organization.name} ekibine hoş geldiniz` : "Kendi şifrenizi belirleyin";

  return (
    <KimlikKabugu marka={marka} markaBasligi={yenileme ? "Şifrenizi birkaç adımda güvenle yenileyin." : undefined}
      markaMetni={signedIn ? undefined : "Güvenliğiniz için davet ve şifre bağlantıları tek kullanımlıktır ve kısa süre içinde geçerliliğini yitirir."}>
      <header className="kg-baslik">
        <h1>{baslik}</h1>
        <p>{signedIn
          ? yenileme
            ? "Eski şifreniz bu adımla geçersiz olur; sonraki girişlerinizde e-posta adresiniz ve yeni şifrenizi kullanırsınız."
            : "Panelinize girmeden önce kendi şifrenizi belirleyin. Bu adım yalnızca bir kez yapılır."
          : "Davet veya şifre bağlantınızın süresi dolmuş ya da daha önce kullanılmış olabilir. Yeni bir bağlantı isteyebilir ya da sizi davet eden yöneticiden yeni bir giriş bağlantısı isteyebilirsiniz."}</p>
      </header>
      {signedIn ? (
        <>
          {email ? (
            <div className="kg-hesap">
              <small>Giriş e-postanız</small>
              <b>{email}</b>
            </div>
          ) : null}
          {error ? <KimlikBildirimi ton="hata">{errorMessages[error] ?? "Bir hata oluştu, lütfen tekrar deneyin."}</KimlikBildirimi> : null}
          <form action={setInitialPassword} className="kg-formu">
            <input type="hidden" name="next" value={next ?? "/panel"} />
            {yenileme ? <input type="hidden" name="tur" value="yenile" /> : null}
            {/* Parola yöneticileri şifreyi doğru hesapla eşleştirsin diye */}
            {email ? <input type="hidden" name="username" autoComplete="username" value={email} /> : null}
            <SifreAlani ad="password" etiket="Yeni şifre" autoComplete="new-password" placeholder="En az 8 karakter" minLength={8} hataVar={Boolean(error)} />
            <SifreAlani ad="confirm_password" etiket="Şifreyi doğrula" autoComplete="new-password" placeholder="Şifreyi tekrar girin" minLength={8} hataVar={error === "mismatch"} />
            <GonderDugmesi metin={yenileme ? "Yeni şifreyi kaydet" : "Şifreyi kaydet ve panele gir"} bekleyen="Kaydediliyor…" />
          </form>
        </>
      ) : (
        <div className="kg-yollar">
          <Link className="kg-dugme kg-dugme--birincil kg-dugme--tam" href="/auth/forgot-password">Yeni bağlantı iste</Link>
          <Link className="kg-baglanti" href="/login">← Giriş ekranına dön</Link>
        </div>
      )}
    </KimlikKabugu>
  );
}
