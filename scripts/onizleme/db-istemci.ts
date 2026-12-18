/*
  Önizlemenin PGlite destekli Supabase istemcisi (28.11.2026).

  Sahte istemciyle aynı yüzey, ama altında gerçek veritabanı var:
  okumalar SQL'den, yazmalar KALICI, RLS ve tetikleyiciler işliyor.
  Oturum çerezden geliyor (`onizleme_oturum`): tarayıcıda hesap
  değiştirip yetkisiz erişimi aynı turda sınayabiliyoruz.

  Depolama hâlâ taklit: PGlite'ta Supabase Storage yok. İmzalı
  bağlantı YETKİYE BAKARAK üretiliyor — kurucu dışındaki oturum için
  null dönüyor — ama bu, gerçek kova politikasının kanıtı DEĞİL;
  raporda öyle yazıyor.
*/
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { ANON, KURUCU, kilitli, oturumAc, veritabani } from "./pglite";
import { pgRpc, pgSorgu } from "./postgrest";
import { onizlemeBaglantiyiDogrula, onizlemeSifreYenilemePostasi } from "./kimlik-postasi";

export const OTURUM_COOKIE = "onizleme_oturum";
/** Yönetici istemcisi: RLS'siz, veritabanı sahibi olarak. */
export const SAHIP = "sahip";

/*
  ÖNİZLEME GİRİŞİ (17.12.2026, Ayarlar → Güvenlik). Eskiden önizlemede
  çıkış diye bir hâl yoktu: çerez yoksa kurucu sayılıyordu, giriş formu da
  hiçbir şey doğrulamıyordu. 2FA ve "diğer oturumu kapat" kabulü gerçek
  bir giriş istiyor:
  - Giriş formu e-posta + parolayı auth.users'ta (pgcrypto) doğrular,
    oturuma YENİ bir kimlik verir (OTURUM_KIMLIGI_COOKIE → JWT session_id).
  - Çıkış çerezi CIKIS değerine çevirir: anon, korumalı sayfa girişe iner.
  - Kimliksiz eski persona çerezi (kabul betikleri) kişinin kendi
    kimliğini oturum kimliği olarak kullanır; davranış değişmez.
*/
export const OTURUM_KIMLIGI_COOKIE = "onizleme_oturum_kimligi";
export const CIKIS = "cikis";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function oturumKullanicisi(): Promise<string> {
  try {
    const kutu = await cookies();
    const deger = kutu.get(OTURUM_COOKIE)?.value?.trim();
    if (deger === CIKIS) return ANON;
    return deger && /^[0-9a-f-]{36}$/i.test(deger) ? deger : KURUCU;
  } catch {
    /* İstek bağlamı yoksa (derleme anı) kurucu. */
    return KURUCU;
  }
}

async function oturumKimligi(kullanici: string): Promise<string | null> {
  if (kullanici === ANON) return null;
  try {
    const deger = (await cookies()).get(OTURUM_KIMLIGI_COOKIE)?.value?.trim();
    return deger && UUID.test(deger) ? deger : kullanici;
  } catch {
    return kullanici;
  }
}

/** Ara katman için: çerezlerden kişi ve oturum kimliği (istek nesnesinden). */
export function cerezdenOturum(deger: string | undefined, kimlik: string | undefined): { kullanici: string; oturum: string | null } {
  if (deger === CIKIS) return { kullanici: ANON, oturum: null };
  const kullanici = deger && /^[0-9a-f-]{36}$/i.test(deger) ? deger : KURUCU;
  return { kullanici, oturum: kimlik && UUID.test(kimlik) ? kimlik : kullanici };
}

/*
  İSTEK BAŞINA BİLEREK DÜŞEN SORGU (13.12.2026) — çerez `onizleme_bozuk`
  ("mail_threads,arvo_bildirimler"). ARVOOS_ONIZLEME_BOZUK yuvanın
  tamamını etkiliyor; kabul betiği "öteki sunucu hataları"nı aynı yuvada,
  yalnız kendi oturumunda sınayabilsin diye. Üretimde bu dosya yüklenmez.
*/
export const BOZUK_COOKIE = "onizleme_bozuk";
async function istekBozukListesi(): Promise<string[]> {
  try {
    const kutu = await cookies();
    return (kutu.get(BOZUK_COOKIE)?.value ?? "").split(",").map((x) => x.trim()).filter((x) => /^[a-z_]+$/.test(x));
  } catch {
    return [];
  }
}

/** E-posta + parola doğruysa kişinin kimliği (pgcrypto; parola günlüğe yazılmaz). */
export function parolaDogrulaPg(email: string, parola: string): Promise<string | null> {
  return kilitli(async () => {
    const db = await veritabani();
    await oturumAc(db, null);
    const { rows } = (await db.query(
      "select id from auth.users where lower(email) = lower($1) and encrypted_password is not null and encrypted_password = extensions.crypt($2, encrypted_password)",
      [email.trim(), parola])) as { rows: { id: string }[] };
    return rows[0]?.id ?? null;
  });
}

/* Oturum + sorgu tek kilit altında: gerekçe pglite.ts → kilitli. */
export function dbIstemcisi(kullanici?: string, oturumVerilen?: string | null) {
  /* Her zincirde YENİDEN kuruluyor (önbellek yok): oturum bağlantı durumu. */
  const hazirla = async () => {
    const db = await veritabani();
    /* SAHIP: rol kurulmuyor, politikalar uygulanmıyor (service_role). */
    if (kullanici === SAHIP) await oturumAc(db, null);
    else {
      const kim = kullanici ?? (await oturumKullanicisi());
      await oturumAc(db, kim, oturumVerilen !== undefined ? oturumVerilen : await oturumKimligi(kim));
    }
    return db;
  };

  /* Zincir kurulurken db hazır olmayabilir: vekil, `then` anında
     gerçek zinciri kurup devreye alıyor. */
  const ertelenmisZincir = (kur: (db: Awaited<ReturnType<typeof hazirla>>, bozuk: string[]) => Record<string, unknown>) => {
    const cagrilar: { ad: string; args: unknown[] }[] = [];
    const vekil: Record<string, unknown> = new Proxy({}, {
      get: (_h, ad) => {
        if (ad === "then") {
          /*
            ZİNCİR BİR THENABLE: bir `.then` geri çağrısından
            DÖNDÜRÜLEMEZ, çünkü söz onu kendiliğinden çözer ve geri
            çağrıya kurucu yerine SONUÇ gelir ("zincir.then is not a
            function"). Bu yüzden zincir açıkça bir Promise içinde
            sürülüyor.
          */
          return (coz: (s: unknown) => unknown, red?: (h: unknown) => unknown) =>
            kilitli(async () => {
              const db = await hazirla();
              /* Yönetici istemcisi (SAHIP) bilerek düşürülmez: kapı ve yetki okumaları sağlam kalsın. */
              let zincir = kur(db, kullanici === SAHIP ? [] : await istekBozukListesi());
              for (const c of cagrilar) {
                /*
                  ZİNCİRDE OLMAYAN ÇAĞRI SAYFAYI DÜŞÜRMESİN (30.11.2026).

                  Eskiden doğrudan çağrılıyordu; eksik bir yöntem
                  "zincir[c.ad] is not a function" ile bütün sayfayı
                  hata ekranına düşürüyordu. /panel/notifications
                  önizlemede hiç açılmıyor, 30.11.2026 taramasında bu
                  ÜRÜNÜN çökmesi sanıldı — oysa eksik olan rpc
                  zincirinin `range`iydi (postgrest.ts'te kapatıldı).
                  İki zincir de artık tanımadığı çağrıyı kendi içinde
                  günlüğe yazıp atlıyor; bu satır son durak.
                */
                if (typeof zincir[c.ad] !== "function") {
                  console.warn(`[onizleme] zincirde yok, atlandı: ${c.ad}()`);
                  continue;
                }
                zincir = (zincir[c.ad] as (...a: unknown[]) => Record<string, unknown>)(...c.args);
              }
              const sur = zincir as unknown as { then: (c: (v: unknown) => void, r: (h: unknown) => void) => void };
              return await new Promise((coz2, red2) => sur.then(coz2, red2));
            }).then(coz, red);
        }
        return (...args: unknown[]) => { cagrilar.push({ ad: String(ad), args }); return vekil; };
      },
    });
    return vekil;
  };

  const kimlik = async () => (kullanici && kullanici !== SAHIP ? kullanici : kullanici === SAHIP ? KURUCU : await oturumKullanicisi());

  return {
    from: (tablo: string) => ertelenmisZincir((db, bozuk) => pgSorgu(db, tablo, bozuk)),
    rpc: (ad: string, args?: Record<string, unknown>, secenek?: { count?: string; head?: boolean }) => ertelenmisZincir((db, bozuk) => pgRpc(db, ad, args, secenek, bozuk)),
    auth: {
      getClaims: async () => {
        const kim = await kimlik();
        if (kim === ANON) return { data: { claims: null }, error: null };
        return { data: { claims: { sub: kim, session_id: await oturumKimligi(kim) } }, error: null };
      },
      getUser: async () => {
        const kim = await kimlik();
        if (kim === ANON) return { data: { user: null }, error: { message: "Auth session missing!" } };
        const e = await kilitli(async () => { const db = await veritabani(); await oturumAc(db, null); return ((await db.query("select email from auth.users where id = $1", [kim])) as { rows: { email: string }[] }).rows[0]?.email ?? null; });
        return { data: { user: { id: kim, email: e } }, error: null };
      },
      getSession: async () => { const kim = await kimlik(); return { data: { session: kim === ANON ? null : { user: { id: kim } } }, error: null }; },
      signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
        const k = await parolaDogrulaPg(email, password);
        if (!k) return { data: { user: null, session: null }, error: { message: "Invalid login credentials", code: "invalid_credentials", status: 400 } };
        const kutu = await cookies();
        const secenek = { path: "/", httpOnly: false, sameSite: "lax" as const };
        kutu.set(OTURUM_COOKIE, k, secenek);
        kutu.set(OTURUM_KIMLIGI_COOKIE, randomUUID(), secenek);
        return { data: { user: { id: k, email }, session: { user: { id: k } } }, error: null };
      },
      signOut: async () => {
        try {
          const kutu = await cookies();
          kutu.set(OTURUM_COOKIE, CIKIS, { path: "/", httpOnly: false, sameSite: "lax" });
          kutu.delete(OTURUM_KIMLIGI_COOKIE);
        } catch { /* Sunucu bileşeninde çerez yazılamaz; çıkış işlemden çağrılır. */ }
        return { error: null };
      },
      updateUser: async ({ password }: { password?: string }) => {
        const kim = await kimlik();
        if (kim === ANON) return { data: { user: null }, error: { message: "Auth session missing!", code: "session_not_found" } };
        if (password) await kilitli(async () => {
          const db = await veritabani(); await oturumAc(db, null);
          await db.query("update auth.users set encrypted_password = extensions.crypt($1, extensions.gen_salt('bf', 4)) where id = $2", [password, kim]);
        });
        return { data: { user: { id: kim } }, error: null };
      },
      /* Şifre yenileme postası ve bağlantının doğrulanması (kimlik-postasi.ts, 18.12.2026). */
      resetPasswordForEmail: (email: string, secenek?: { redirectTo?: string }) => onizlemeSifreYenilemePostasi(email, secenek?.redirectTo),
      verifyOtp: ({ token_hash, type }: { token_hash: string; type: string }) => onizlemeBaglantiyiDogrula(token_hash, type, OTURUM_COOKIE, OTURUM_KIMLIGI_COOKIE),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      admin: {
        listUsers: () => kilitli(async () => {
          const db = await veritabani();
          await oturumAc(db, null);
          const { rows } = await db.query("select id, email from auth.users");
          return { data: { users: rows.map((r) => ({ ...r, user_metadata: {} })) }, error: null };
        }),
        /*
          GERÇEKTEN OKUYOR (30.11.2026). Eskiden her zaman null
          dönüyordu ve kuruma giden postanın alıcısı
          (lib/konsol/kurum-yetkilileri → Kurum Sahibinin adresi)
          önizlemede HİÇ bulunamıyordu: posta yalnızca bireysel
          aboneye gidiyor, ekran da "1 adres" diyordu. Düzenek
          sessizce az ölçüyordu; ölçülen akış doğruydu.
          Oturum + sorgu kilit altında: gerekçe pglite.ts → kilitli.
        */
        getUserById: (id: string) => kilitli(async () => {
          const db = await veritabani();
          await oturumAc(db, null);
          const { rows } = await db.query("select id, email from auth.users where id = $1", [id]);
          const k = rows[0];
          return { data: { user: k ? { ...k, user_metadata: {} } : null }, error: null };
        }),
        inviteUserByEmail: async () => ({ data: { user: null }, error: null }),
        generateLink: async () => ({ data: { properties: { action_link: "#" } }, error: null }),
        updateUserById: async () => ({ data: { user: null }, error: null }),
        deleteUser: async () => ({ data: null, error: null }),
      },
    },
    storage: {
      from: () => ({
        /*
          Dekont bağlantısı YETKİYE bakıyor: oturum kurucu değilse
          bağlantı üretilmiyor. Gerçek kova politikasının yerine
          geçmez — Storage yok — ama "yetkisiz hesap dekonta
          ulaşamıyor" kuralının arayüzdeki karşılığını sınatıyor.
        */
        createSignedUrls: async (yollar: string[]) => {
          const kim = kullanici === SAHIP ? KURUCU : kullanici ?? (await oturumKullanicisi());
          if (kim !== KURUCU) return { data: [], error: { message: "yetkisiz" } };
          return { data: yollar.map((p) => ({ path: p, signedUrl: `/onizleme-dekont?yol=${encodeURIComponent(p)}` })), error: null };
        },
        createSignedUrl: async (yol: string) => {
          const kim = kullanici === SAHIP ? KURUCU : kullanici ?? (await oturumKullanicisi());
          if (kim !== KURUCU) return { data: null, error: { message: "yetkisiz" } };
          return { data: { signedUrl: `/onizleme-dekont?yol=${encodeURIComponent(yol)}` }, error: null };
        },
        download: async () => ({ data: null, error: { message: "önizleme" } }),
        upload: async () => ({ data: null, error: null }),
        remove: async () => ({ data: null, error: null }),
        list: async () => ({ data: [], error: null }),
      }),
    },
    channel: () => {
      const kanal = { on: () => kanal, subscribe: () => kanal, unsubscribe: () => undefined };
      return kanal;
    },
    removeChannel: () => undefined,
  };
}
