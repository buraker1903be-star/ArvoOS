import { notFound } from "next/navigation";

/*
  ÖNİZLEME TARAYICI KÖPRÜSÜ (13.12.2026). Veritabanı kipinde tarayıcının
  Supabase istemcisi (scripts/onizleme/client.ts) sorgu zincirini buraya
  gönderir; zincir sunucuda oturumdaki personanın kimliğiyle, RLS
  altında PGlite'ta yeniden kurulur. Eskiden tarayıcı her kipte örnek
  veriden okuyan sahte istemciyi kullanıyordu: kurum içi mesajlar gibi
  doğrudan tarayıcıdan yazan ekranlar önizlemede hiçbir şey kaydetmiyor,
  iki kullanıcı arasında gönderim ve kurumlar arası erişim sınanamıyordu.
  Yalnızca önizlemede; üretimde bu rota 404.
*/
export const dynamic = "force-dynamic";

type Cagri = { ad: string; args: unknown[] };
type Govde = { tur: "from" | "rpc" | "kimlik"; ad?: string; args?: unknown[]; cagrilar?: Cagri[] };

const AD = /^[a-z_][a-z0-9_]*$/;

export async function POST(istek: Request) {
  if (process.env.ARVOOS_ONIZLEME !== "1" || process.env.ARVOOS_ONIZLEME_DB !== "1") notFound();
  const govde = (await istek.json()) as Govde;
  const { dbIstemcisi } = await import("@/scripts/onizleme/db-istemci");
  const istemci = dbIstemcisi() as unknown as {
    from: (t: string) => Record<string, unknown>;
    rpc: (a: string, args?: unknown, s?: unknown) => Record<string, unknown>;
    auth: { getUser: () => Promise<{ data: { user: { id: string } } }> };
  };
  if (govde.tur === "kimlik") {
    const { data } = await istemci.auth.getUser();
    return Response.json({ id: data.user.id });
  }
  if (!govde.ad || !AD.test(govde.ad)) return Response.json({ hata: "geçersiz ad" }, { status: 400 });
  let zincir = govde.tur === "rpc" ? istemci.rpc(govde.ad, ...(govde.args ?? [])) : istemci.from(govde.ad);
  for (const c of govde.cagrilar ?? []) {
    if (!AD.test(c.ad) || c.ad === "then") return Response.json({ hata: `geçersiz çağrı ${c.ad}` }, { status: 400 });
    zincir = (zincir[c.ad] as (...a: unknown[]) => Record<string, unknown>)(...c.args);
  }
  const sonuc = await (zincir as unknown as Promise<unknown>);
  return Response.json(sonuc);
}
