// Önizleme: @/lib/supabase/client yerine.
import { sahteIstemci } from "./sahte-istemci";

/*
  İKİ KİP (13.12.2026). Veritabanı kipinde (ARVOOS_ONIZLEME_DB=1, derleme
  anında next.config.ts → env ile istemci paketine geçer) tarayıcı
  sorguları /onizleme-istemci köprüsüne gider ve sunucuda oturumdaki
  personanın kimliğiyle, RLS altında PGlite'ta koşar. Eskiden tarayıcı her
  kipte sahte istemciyi kullanıyordu: kurum içi mesajlar gibi tarayıcıdan
  yazan ekranlar önizlemede yazdığını sanıp hiçbir şey kaydetmiyordu.

  Anlık güncelleme (Realtime) PGlite'ta yok. Yalnızca kurum içi mesajların
  INSERT olayı yoklamayla taklit edilir (2,5 sn): ikinci kullanıcının
  mesajı, okunmamış sayacı ve bildirim önizlemede böyle sınanır. Öteki
  tabloların aboneliği eskisi gibi sessizdir. Depolama hâlâ taklit.
*/
const DB = process.env.ARVOOS_ONIZLEME_DB_ISTEMCI === "1";

type Cagri = { ad: string; args: unknown[] };

export async function kopru(govde: unknown) {
  /* Ağ hatası FIRLATILMAZ, `error` alanına yazılır: gerçek Supabase
     istemcisi de böyle yapıyor; uygulamanın hata yolları ancak böyle sınanır. */
  let yanit: Response;
  try {
    yanit = await fetch("/onizleme-istemci", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(govde),
      credentials: "same-origin",
    });
  } catch (hata) {
    return { data: null, error: { message: hata instanceof Error ? hata.message : "Failed to fetch", code: "" }, count: null };
  }
  if (!yanit.ok) return { data: null, error: { message: `önizleme köprüsü ${yanit.status}`, code: String(yanit.status) }, count: null };
  /* Gövde okuması da ağ hatasıdır (14.12.2026). Eskiden yalnız fetch sarılıydı; sayfa geçişinde
     yanıt başlığı gelip gövde iptal edilince yanit.json() WebKit'te "TypeError: Load failed" fırlatıyor,
     2,5 sn'lik mesaj yoklaması (void yokla()) bunu yakalamadığı için sayfaya "Unhandled Promise
     Rejection" düşüyordu — WebKit/https kabulündeki tek kalan madde buydu. */
  try {
    return await yanit.json();
  } catch (hata) {
    return { data: null, error: { message: hata instanceof Error ? hata.message : "Load failed", code: "" }, count: null };
  }
}

function zincir(tur: "from" | "rpc", ad: string, args: unknown[] = []) {
  const cagrilar: Cagri[] = [];
  const vekil: Record<string, unknown> = new Proxy({}, {
    get: (_h, yontem) => {
      if (yontem === "then") {
        return (coz: (s: unknown) => unknown, red?: (h: unknown) => unknown) => kopru({ tur, ad, args, cagrilar }).then(coz, red);
      }
      return (...a: unknown[]) => { cagrilar.push({ ad: String(yontem), args: a }); return vekil; };
    },
  });
  return vekil;
}

type Dinleyici = { tablo: string; olay: string; filtre?: string; geri: (p: unknown) => void };

/* Yalnızca internal_messages INSERT; her kanal kendi yoklamasını kurar. */
function kanal() {
  const dinleyiciler: Dinleyici[] = [];
  let zamanlayici: ReturnType<typeof setInterval> | null = null;
  let son = new Date().toISOString();
  const gorulen = new Set<string>();
  const yokla = async () => {
    for (const d of dinleyiciler) {
      if (d.tablo !== "internal_messages" || !(d.olay === "INSERT" || d.olay === "*")) continue;
      const esit = /^organization_id=eq\.([0-9a-f-]{36})$/i.exec(d.filtre ?? "")?.[1];
      let q = zincir("from", "internal_messages") as Record<string, (...a: unknown[]) => Record<string, unknown>>;
      q = q.select("*") as typeof q;
      if (esit) q = q.eq("organization_id", esit) as typeof q;
      q = q.gt("created_at", son) as typeof q;
      q = q.order("created_at", { ascending: true }) as typeof q;
      const { data } = (await (q as unknown as Promise<{ data: { id: string; created_at: string }[] | null }>)) ?? { data: null };
      for (const satir of data ?? []) {
        if (gorulen.has(satir.id)) continue;
        gorulen.add(satir.id);
        if (satir.created_at > son) son = satir.created_at;
        d.geri({ eventType: "INSERT", new: satir, old: {}, schema: "public", table: "internal_messages" });
      }
    }
  };
  const k: Record<string, unknown> = {
    on: (_tur: string, secim: { event: string; table: string; filter?: string }, geri: (p: unknown) => void) => {
      dinleyiciler.push({ tablo: secim.table, olay: secim.event, filtre: secim.filter, geri });
      return k;
    },
    subscribe: (durum?: (s: string) => void) => {
      if (dinleyiciler.some((d) => d.tablo === "internal_messages") && !zamanlayici) zamanlayici = setInterval(() => { yokla().catch(() => {}); }, 2500);
      durum?.("SUBSCRIBED");
      return k;
    },
    unsubscribe: () => { if (zamanlayici) clearInterval(zamanlayici); zamanlayici = null; },
    /* "Yazıyor" yayını (broadcast) önizlemede kimseye ulaşmaz; çağrı sessizce başarılı. */
    send: async () => "ok",
    track: async () => "ok",
  };
  return k;
}

function dbIstemcisi() {
  const sahte = sahteIstemci();
  let kimlik: Promise<string> | null = null;
  const ben = () => (kimlik ??= kopru({ tur: "kimlik" }).then((s: { id: string }) => s.id));
  return {
    from: (tablo: string) => zincir("from", tablo),
    rpc: (ad: string, args?: unknown, secenek?: unknown) => zincir("rpc", ad, [args, secenek]),
    auth: {
      ...sahte.auth,
      getClaims: async () => ({ data: { claims: { sub: await ben() } }, error: null }),
      getUser: async () => ({ data: { user: { id: await ben() } }, error: null }),
      getSession: async () => ({ data: { session: { user: { id: await ben() } } }, error: null }),
    },
    storage: sahte.storage,
    channel: () => kanal(),
    removeChannel: (k: { unsubscribe?: () => void }) => k?.unsubscribe?.(),
  };
}

export function createClient() {
  return (DB ? dbIstemcisi() : sahteIstemci()) as never;
}
