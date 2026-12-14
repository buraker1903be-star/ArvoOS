import { notFound } from "next/navigation";

/*
  ÖNİZLEME TEŞHİS UCU (28.11.2026). Veritabanı kipinde bir SELECT
  çalıştırıp sonucunu döndürür: "ekranda neden bu yazıyor" sorusunu
  tahminle değil ölçümle yanıtlamak için. Yalnızca önizlemede ve
  yalnızca SELECT.
*/
export const dynamic = "force-dynamic";

export async function GET(istek: Request) {
  if (process.env.ARVOOS_ONIZLEME !== "1" || process.env.ARVOOS_ONIZLEME_DB !== "1") notFound();
  const adres = new URL(istek.url);
  const sql = adres.searchParams.get("sql") ?? "";
  /* `olarak=oturum` (09.12.2026, cari hareket RLS'i): sorgu oturumdaki
     personanın kimliğiyle, `authenticated` rolüyle koşar — PostgREST'in
     tarayıcıdan gelen doğrudan isteğe yaptığının aynısı. "Yetkisiz kullanıcı
     tabloyu doğrudan okuyamıyor" önizlemede böyle ölçülüyor. Eskiden uç
     yalnızca sahip rolüyle (RLS'siz) çalışıyordu. */
  const cerez = /(?:^|;\s*)onizleme_oturum=([0-9a-f-]{36})/i.exec(istek.headers.get("cookie") ?? "")?.[1] ?? null;
  const olarak = adres.searchParams.get("olarak") === "oturum" ? cerez : null;
  if (adres.searchParams.get("olarak") === "oturum" && !olarak) return Response.json({ hata: "oturum çerezi yok" }, { status: 400 });
  if (!/^\s*select\s/i.test(sql)) return Response.json({ hata: "yalnızca select" }, { status: 400 });
  /* `veritabani=arvolab` (14.12.2026, ara paylaşım): ArvoLab kopyasının PGlite'ı, sahip rolüyle.
     "Aynı işten ikinci çalışma açılmadı" ArvoLab'daki satır sayısıyla ölçülüyor. */
  if (adres.searchParams.get("veritabani") === "arvolab") {
    if (!process.env.ARVOOS_ONIZLEME_ARVOLAB_DIZIN) return Response.json({ hata: "ArvoLab kopyası yok" }, { status: 400 });
    const { arvolabKilitli, arvolabVeritabani } = await import("@/scripts/onizleme/arvolab-ara-istemci");
    return arvolabKilitli(async () => {
      const db = await arvolabVeritabani();
      await db.exec("reset role");
      try {
        return Response.json({ rows: (await db.query(sql)).rows });
      } catch (hata) {
        return Response.json({ hata: hata instanceof Error ? hata.message : String(hata) }, { status: 500 });
      }
    });
  }
  const { veritabani, oturumAc, kilitli } = await import("@/scripts/onizleme/pglite");
  /* Oturum + sorgu tek kilit altında (pglite.ts → kilitli): tek bağlantı. */
  return kilitli(async () => {
    const db = await veritabani();
    await oturumAc(db, olarak);
    try {
      const { rows } = await db.query(sql);
      return Response.json({ rows });
    } catch (hata) {
      return Response.json({ hata: hata instanceof Error ? hata.message : String(hata) }, { status: 500 });
    } finally {
      if (olarak) await oturumAc(db, null);
    }
  });
}
