// Önizleme: @/lib/arvolab-ara-istemci yerine.
import { pgRpc } from "./postgrest";

/*
  ÖNİZLEMEDE ARVOLAB (14.12.2026, ara paylaşım).

  Ara paylaşımın üç kuralı (bir işten tek çalışma, müşteriye yalnızca
  paylaşılan sürüm, yorum yalnızca o sürümdeki alıntıya) ArvoLab'ın
  veritabanında uygulanıyor. Önizlemede ArvoLab yok; sahte bir istemci
  "başarılı" deyip hiçbir kuralı sınamazdı. Bu yüzden ARVOOS_ONIZLEME_ARVOLAB_DIZIN
  ile verilen ArvoLab kopyasının KENDİ test düzeneği (tests/db/ortam.mjs:
  schema.sql + bütün migration'lar) ikinci bir PGlite'a kurulur ve köprü
  çağrıları oraya, service_role olarak gider — canlıdaki gibi.

  Dizin bir ArvoLab COMMIT'inin donmuş kopyası olmalı (git archive), çalışan
  bir çalışma ağacı değil: önizleme hangi ArvoLab sürümünü sınadığını
  söyleyebilmeli. Dizin verilmezse modül canlıdaki gibi davranır (önizlemede
  anahtar yok → "yapılandırılmamış").

  Yalnızca ara paylaşımın kullandığı parçalar taklit edilir: rpc ve
  auth.admin.createUser. Uzmanın ArvoLab editöründe yazması
  /onizleme-arvolab rotasıyla taklit ediliyor (arvolabYazmaAdresi oraya
  gider).
*/

type Pg = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; fields?: { name: string; dataTypeID: number }[] }>;
  exec: (sql: string) => Promise<unknown>;
};

const DIZIN = process.env.ARVOOS_ONIZLEME_ARVOLAB_DIZIN ?? "";
const AKADEMIK = "abab0000-0000-4000-8000-000000000001";
const KUTU = globalThis as unknown as { __onizlemeArvolab?: Promise<Pg>; __onizlemeArvolabKuyruk?: Promise<unknown> };

async function kur(): Promise<Pg> {
  const { pathToFileURL } = await import("node:url");
  const { join } = await import("node:path");
  /* Paketleyici bu dosyayı İÇERİ ALMAMALI (pglite.ts'teki gerekçe). */
  const yol = pathToFileURL(join(DIZIN, "tests/db/ortam.mjs")).href;
  const ortam = (await import(/* turbopackIgnore: true */ yol)) as { veritabani: () => Promise<Pg> };
  const db = await ortam.veritabani();
  /* Kurum kimliği iki tarafta aynı (lib/arvolab.ts); lisans köprünün yansıttığı hâlde. */
  await db.exec(`insert into public.organizations (id, name) values ('${AKADEMIK}', 'Akademik Merkez') on conflict (id) do nothing;`);
  console.warn(`[onizleme] ArvoLab PGlite hazır (${DIZIN}).`);
  return db;
}

export function arvolabVeritabani(): Promise<Pg> {
  KUTU.__onizlemeArvolab ??= kur();
  return KUTU.__onizlemeArvolab;
}

/* Tek bağlantı: rol ayarı ile sorgu arasına başka bir çağrı girmesin (pglite.ts → kilitli ile aynı gerekçe). */
export function arvolabKilitli<T>(is: () => Promise<T>): Promise<T> {
  const onceki = KUTU.__onizlemeArvolabKuyruk ?? Promise.resolve();
  const sonuc = onceki.then(is, is);
  KUTU.__onizlemeArvolabKuyruk = sonuc.catch(() => undefined);
  return sonuc;
}

async function servisRolu(db: Pg) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claims', '', false)");
  await db.exec("set role service_role");
}

function istemci() {
  return {
    rpc: (ad: string, args?: Record<string, unknown>) => ({
      then: (coz: (s: unknown) => unknown, red?: (h: unknown) => unknown) =>
        arvolabKilitli(async () => {
          const db = await arvolabVeritabani();
          await servisRolu(db);
          try {
            const zincir = pgRpc(db, ad, args) as unknown as PromiseLike<unknown>;
            return await zincir;
          } finally {
            await db.exec("reset role");
          }
        }).then(coz, red),
    }),
    auth: {
      admin: {
        createUser: ({ email }: { email: string }) =>
          arvolabKilitli(async () => {
            const db = await arvolabVeritabani();
            await db.exec("reset role");
            const { rows } = await db.query("select id from auth.users where lower(email) = lower($1)", [email]);
            if (rows.length) return { data: { user: rows[0] }, error: { message: "A user with this email address has already been registered" } };
            const yeni = await db.query("insert into auth.users (email) values ($1) returning id", [email]);
            return { data: { user: yeni.rows[0] }, error: null };
          }),
      },
    },
  };
}

export const araPaylasimIstemcisi = () => (DIZIN ? istemci() : null) as never;

export const arvolabYazmaAdresi = (calismaId: string) =>
  DIZIN ? `/onizleme-arvolab?calisma=${calismaId}` : `/panel/uygulama/arvolab?calisma=${calismaId}`;
