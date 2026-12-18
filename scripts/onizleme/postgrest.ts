/*
  POSTGREST'İN KÜÇÜK BİR KARŞILIĞI (28.11.2026).

  Uygulama Supabase istemcisiyle konuşuyor; önizlemenin altında ise
  düz bir Postgres (PGlite) var. Bu dosya aradaki çeviriyi yapıyor:
  `from(t).select(...).eq(...).order(...)` zincirini SQL'e çevirip
  çalıştırıyor.

  TAM BİR POSTGREST DEĞİL, bilerek. Desteklenenler: select (gömülü
  ilişkilerle), eq/neq/in/is/gt/gte/lt/lte, order, limit, range,
  single/maybeSingle, count, insert/update/upsert/delete ve rpc.
  Desteklenmeyen bir süzgeç (or, ilike, textSearch…) SESSİZCE
  atlanmıyor: günlüğe yazılıyor, çünkü sessiz bir atlama ekranda
  "hepsi" gösterip doğru sanmaya yol açar.

  GÖMÜLÜ İLİŞKİLER elle tanımlı (ILISKILER). PostgREST bunu yabancı
  anahtarlardan çıkarıyor; burada tahmin etmek yerine kullanılan
  ilişkileri yazmak daha dürüst — tanımsız bir ilişki null döner ve
  günlüğe düşer.
*/

import { olc } from "./sayac";

type Pg = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; fields?: { name: string; dataTypeID: number }[] }> };
type Satir = Record<string, unknown>;

/** tablo → gömülü ad → nasıl bağlanacağı. */
/*
  TAKMA AD ("sorumlu:hr_employees!fk(…)", 08.12.2026). Gerçek PostgREST
  sonucu takma adla döndürüyor. Taklit adı "takma:tablo" diye bütün
  arıyor, bulamıyor ve null veriyordu: önizlemede iş detayının
  "Operasyon sorumlusu" satırı her kullanıcıya "Atanmamış" yazıyordu.
  Önce takma ad, yoksa tablo adı ilişki olarak aranır; sonuç takma
  adla yazılır.
*/
function gomuluAdi(tablo: string, ham: string) {
  const [takma, gercekHam] = ham.includes(":") ? ham.split(":", 2) : [null, ham];
  const gercek = gercekHam.split("!")[0];
  const iliski = (takma ? ILISKILER[tablo]?.[takma] : undefined) ?? ILISKILER[tablo]?.[gercek];
  return { cikti: takma ?? gercek, iliski };
}

const ILISKILER: Record<string, Record<string, { tablo: string; yerel: string; uzak: string; cok?: boolean }>> = {
  /* Doçentlik listesi talebin başlığını ve müşteri adını gömüyor (13.12.2026). */
  docentlik_formlari: {
    crm_opportunities: { tablo: "crm_opportunities", yerel: "opportunity_id", uzak: "id" },
  },
  /* Operasyon Genel Bakış okunmamış müşteri mesajlarını iptal edilmemiş
     işlere göre sayıyor (operation_workflows!inner + .neq süzgeci). */
  customer_file_messages: {
    operation_workflows: { tablo: "operation_workflows", yerel: "workflow_id", uzak: "id" },
  },
  /* Operasyon Genel Bakış "Yeni devredilen işler" ve İşler ?kaynak=devir:
     devir kaydı olan işler, işin durumuyla birlikte (08.12.2026). */
  operasyon_devirleri: {
    operation_workflows: { tablo: "operation_workflows", yerel: "workflow_id", uzak: "id" },
  },
  organization_payment_requests: {
    organizations: { tablo: "organizations", yerel: "organization_id", uzak: "id" },
    platform_bank_accounts: { tablo: "platform_bank_accounts", yerel: "bank_account_id", uzak: "id" },
  },
  support_tickets: {
    organizations: { tablo: "organizations", yerel: "organization_id", uzak: "id" },
    support_messages: { tablo: "support_messages", yerel: "id", uzak: "ticket_id", cok: true },
  },
  payment_provider_events: {
    organizations: { tablo: "organizations", yerel: "organization_id", uzak: "id" },
  },
  organization_modules: {
    arvo_modules: { tablo: "arvo_modules", yerel: "module_code", uzak: "code" },
  },
  /* Otomatik yenileme işi kartı gömülü okuyor; ilişki tanımlı olmayınca
     `kart` null geliyordu ve iş her kaydı sessizce ATLIYORDU — yani
     düzenek işi hiç ölçmüyordu. */
  /* Teklif detayı müşteriyi talep kaydından gömülü okuyor; ilişki tanımsızken
     önizlemede müşteri adı, iletişim ve sorumlu boş ("Müşteri") çiziliyordu
     (02.12.2026). */
  crm_proposals: {
    crm_opportunities: { tablo: "crm_opportunities", yerel: "opportunity_id", uzak: "id" },
  },
  /* Sözleşme detayı müşteriyi ve kaynak teklifi gömülü okuyor (02.12.2026). */
  crm_contracts: {
    crm_opportunities: { tablo: "crm_opportunities", yerel: "opportunity_id", uzak: "id" },
    crm_proposals: { tablo: "crm_proposals", yerel: "proposal_id", uzak: "id" },
  },
  /* Pano işleri adımlarıyla gömülü okuyor (07.12.2026). İlişki tanımsızken
     her işin adım listesi null geliyordu: önizlemede bütün işler "Şablon dışı
     aşama" kolonunda, "Görev üretilmemiş · 0/0" görünüyor ve kartın Tamamla /
     Geri al / Tarih gir işlemleri hiç sınanamıyordu. */
  operation_workflows: {
    operation_steps: { tablo: "operation_steps", yerel: "id", uzak: "workflow_id", cok: true },
    /* İş detayı "sorumlu:hr_employees!operation_workflows_assigned_employee_id_fkey(…)" (takma adla). */
    sorumlu: { tablo: "hr_employees", yerel: "assigned_employee_id", uzak: "id" },
    /* İş detayı açıldığı akış sürümünü okuyor (20261212235711): "akis_surum:organization_akis_surumleri!…(surum)". */
    akis_surum: { tablo: "organization_akis_surumleri", yerel: "akis_surum_id", uzak: "id" },
  },
  /* Finans veri katmanı taksiti planıyla gömülü okuyor (08.12.2026,
     lib/finans/veri.ts). İlişki tanımsızken plan null geliyor ve
     önizlemede her sözleşme "plana girmemiş tutar" diye tek kalem
     görünüyordu; taksite hedeflenen tahsilat da havuza düşüyordu. */
  payment_installments: {
    payment_plans: { tablo: "payment_plans", yerel: "payment_plan_id", uzak: "id" },
  },
  paytr_otomatik_yenileme: {
    paytr_kayitli_kartlar: { tablo: "paytr_kayitli_kartlar", yerel: "kart_id", uzak: "id" },
  },
};

/** "a,b,rel(c,d),e" → { sutunlar: [a,b,e], gomululer: [{ad:rel, alanlar:[c,d]}] } */
function secimiCozumle(secim: string) {
  const sutunlar: string[] = [];
  const gomululer: { ad: string; alanlar: string[] }[] = [];
  let i = 0;
  let parca = "";
  const bitir = () => {
    const s = parca.trim();
    if (s) sutunlar.push(s);
    parca = "";
  };
  while (i < secim.length) {
    const ch = secim[i];
    if (ch === "(") {
      const ad = parca.trim();
      parca = "";
      let derinlik = 1;
      let ic = "";
      i += 1;
      while (i < secim.length && derinlik > 0) {
        if (secim[i] === "(") derinlik += 1;
        if (secim[i] === ")") derinlik -= 1;
        if (derinlik > 0) ic += secim[i];
        i += 1;
      }
      /* "crm_opportunities!inner" → "crm_opportunities": PostgREST de sonucu
         ipucusuz adla döndürüyor. Eskiden ipucu adın parçası sayılıyordu ve
         sözleşme detayı önizlemede müşterisiz ("Müşteri") açılıyordu. */
      gomululer.push({ ad: ad.split("!")[0], alanlar: ic.split(",").map((x) => x.trim()).filter(Boolean) });
      if (secim[i] === ",") i += 1;
      continue;
    }
    if (ch === ",") { bitir(); i += 1; continue; }
    parca += ch;
    i += 1;
  }
  bitir();
  return { sutunlar, gomululer };
}

/*
  PostgREST'in JSON YOLU da desteklenir (28.11.2026):
  `.eq("metadata->>anahtar", x)` canlıda jsonb alanını süzüyor, taklit
  ise adı sütun sanıp `column "metadata->>anahtar" does not exist`
  diyordu — abonelik hatırlatma işi önizlemede HER kurumda düşüyordu
  (yineleme denetimi o süzgeçle yapılıyor). `->` jsonb, `->>` metin
  döndürür; PostgREST'in anlamı da bu.
*/
const alinti = (ad: string) => {
  if (ad.includes("->")) {
    const [kok, ...yol] = ad.split(/->>?/);
    const sonMetin = ad.includes("->>");
    const parcalar = yol.map((p, i) => `${i === yol.length - 1 && sonMetin ? "->>" : "->"}'${p.replace(/'/g, "''")}'`);
    return `"${kok.replace(/"/g, '""')}"${parcalar.join("")}`;
  }
  return `"${ad.replace(/"/g, '""')}"`;
};

/*
  PostgREST JSON DÖNDÜRÜYOR: zaman damgası ISO METİN, bigint sayı.
  PGlite sürücüsü ise Date ve BigInt veriyor; uygulama metin bekleyen
  yerlerde (`a.created_at.localeCompare(...)`, `.slice(0, 10)`)
  düşüyordu. Çeviri burada tek yerde yapılıyor, yoksa her ekranda
  ayrı bir "acaba Date mi" kontrolü gerekirdi.
*/
/*
  `date` SÜTUNLARI "YYYY-AA-GG" DÖNÜYOR (28.11.2026).

  PGlite `date`i JS Date'e çeviriyor, bu taklit de her Date'i tam ISO
  damgaya ("2026-11-28T00:00:00.000Z"). PostgREST ise bir `date`
  sütununu gün dizesi veriyor. Sapma görünmez değil: `${gun}T12:00:00Z`
  kuran sayfalar önizlemede "Invalid time value" ile DÜŞÜYORDU — proforma
  kayıt ekranı böyleydi, canlıda ise sorunsuz. Taklidin canlıdan sapması,
  ölçtüğü şeyi anlamsızlaştırıyor.

  Hangi sütunun `date` olduğu değerden okunamıyor (gece yarısı bir
  `timestamptz` de aynı görünür), bu yüzden şemaya BİR KEZ sorulup
  tablo+sütun adıyla saklanıyor. `timestamptz` yine ISO damga kalıyor;
  PostgREST de öyle veriyor.
*/
let gunSutunlari: Map<string, Set<string>> | null = null;
async function gunSutunlariniOku(db: Pg): Promise<Map<string, Set<string>>> {
  if (gunSutunlari) return gunSutunlari;
  const harita = new Map<string, Set<string>>();
  try {
    const { rows } = await db.query(
      "select table_name, column_name from information_schema.columns where table_schema = 'public' and data_type = 'date'",
    );
    for (const r of rows as { table_name: string; column_name: string }[]) {
      if (!harita.has(r.table_name)) harita.set(r.table_name, new Set());
      harita.get(r.table_name)!.add(r.column_name);
    }
  } catch {
    /* Okunamazsa eski davranış: tarihler ISO damga kalır. Düzenek
       sorunu ekranda görünür, sessiz bir yanlış sonuç üretmez. */
  }
  gunSutunlari = harita;
  return harita;
}

/** Satırdaki `date` sütunlarını gün dizesine indirir (PostgREST gibi). */
function gunlerIndir(satir: Satir, gunler: Set<string> | undefined): Satir {
  if (!gunler?.size) return satir;
  const sonuc: Satir = { ...satir };
  for (const ad of gunler) {
    const deger = sonuc[ad];
    if (typeof deger === "string" && deger.includes("T")) sonuc[ad] = deger.slice(0, 10);
  }
  return sonuc;
}

/** PostgREST'in verdiği biçim: JSON'a çevir, sonra `date`leri güne indir. */
async function satirlariCevir(db: Pg, tablo: string, rows: Record<string, unknown>[]): Promise<Satir[]> {
  const gunler = (await gunSutunlariniOku(db)).get(tablo);
  return rows.map((r) => gunlerIndir(jsonlastir(r) as Satir, gunler));
}

function jsonlastir(deger: unknown): unknown {
  if (deger instanceof Date) return deger.toISOString();
  if (typeof deger === "bigint") return Number(deger);
  if (Array.isArray(deger)) return deger.map(jsonlastir);
  if (deger && typeof deger === "object") {
    return Object.fromEntries(Object.entries(deger as Satir).map(([k, v]) => [k, jsonlastir(v)]));
  }
  return deger;
}

export function pgSorgu(db: Pg, tablo: string, istekBozuk: readonly string[] = []) {
  let secim = "*";
  let gomuluSecim: { ad: string; alanlar: string[] }[] = [];
  const kosullar: { sql: string; deger?: unknown; degerler?: unknown[] }[] = [];
  const siralama: string[] = [];
  let sinir: number | null = null;
  let baslangic = 0;
  let tek: "single" | "maybe" | null = null;
  let sayim = false;
  let yalnizSayim = false;
  /** insert/update/upsert/delete: null ise okuma. */
  let yazma: { tur: "insert" | "update" | "upsert" | "delete"; veri?: Satir[]; cakisma?: string } | null = null;
  /** Yazmadan sonra .select() çağrıldı mı (yalnızca insert/upsert'te RETURNING'i belirler). */
  let donus = false;

  const ham: Record<string, unknown> = {};
  const kurucu: Record<string, unknown> = new Proxy(ham, {
    get: (h, ad) => {
      if (ad in h) return h[ad as string];
      return (...args: unknown[]) => {
        if (typeof ad === "string" && !["then", "catch", "finally"].includes(ad)) {
          console.warn(`[onizleme] desteklenmeyen süzgeç atlandı: ${tablo}.${ad}(${args.map(String).join(", ").slice(0, 60)})`);
        }
        return kurucu;
      };
    },
  });

  const kosul = (sql: string, deger?: unknown) => {
    kosullar.push({ sql, deger });
    return kurucu;
  };
  /*
    GÖMÜLÜ İLİŞKİNİN SÜTUNUNA SÜZGEÇ (07.12.2026): `.neq("operation_workflows.status",
    "cancelled")`. PostgREST bunu `!inner` gömülü satıra uygulayıp ana
    satırı eliyor; taklit adı sütun sanıp `column "operation_workflows.status"
    does not exist` diyordu ve Operasyon → Genel Bakış önizlemede HER açılışta
    düşüyordu (canlıda sorunsuz). İlişki ILISKILER'de tanımlıysa koşul
    `exists (...)` olarak yazılıyor; tanımsızsa eski davranış (hata görünür).
  */
  const kosulS = (c: string, sablon: (sutun: string) => string, deger?: unknown) => {
    const nokta = c.includes("->") ? -1 : c.indexOf(".");
    const iliski = nokta > 0 ? ILISKILER[tablo]?.[c.slice(0, nokta)] : undefined;
    if (!iliski || iliski.cok) return kosul(sablon(alinti(c)), deger);
    const ic = sablon(`g.${alinti(c.slice(nokta + 1))}`);
    return kosul(`exists (select 1 from public.${alinti(iliski.tablo)} g where g.${alinti(iliski.uzak)} = public.${alinti(tablo)}.${alinti(iliski.yerel)} and ${ic})`, deger);
  };

  /*
    YAZMA SONUCU DA `single()` UYGULUYOR (30.11.2026). Eskiden
    insert/update/delete her zaman DİZİ döndürüyordu: gerçek Supabase
    `insert(...).select(...).single()` çağrısına TEK NESNE veriyor,
    yani önizlemede `kayit.urunler` undefined kalıyordu ve ekran
    "duyuru kaydedilemedi" diyordu. Hata önizlemenin kendisindeydi;
    kod doğruydu. Bu sınıf hatada ürün kodunu "düzeltmek" en kötü
    sonuç olurdu — düzenek yanlış ölçerken kod bozulur.
  */
  const yazmaSonucu = (cevrili: Satir[]) => ({
    data: tek ? (cevrili[0] ?? null) : cevrili,
    error: null,
    count: cevrili.length,
  });

  async function calistir() {
    if (bozukMu(tablo, istekBozuk)) throw new Error("önizleme: ARVOOS_ONIZLEME_BOZUK ile bilerek düşürüldü");
    const parametreler: unknown[] = [];
    const nerede = kosullar.map((k) => {
      /* Çok değerli koşul (or): her "?" sırayla kendi parametresi. */
      if (k.degerler) {
        const liste = [...k.degerler];
        return k.sql.replace(/\?/g, () => { parametreler.push(liste.shift()); return `$${parametreler.length}`; });
      }
      if (k.deger === undefined) return k.sql;
      parametreler.push(k.deger);
      return k.sql.replace("?", `$${parametreler.length}`);
    });
    const where = nerede.length ? ` where ${nerede.join(" and ")}` : "";

    if (yazma) {
      if (yazma.tur === "delete") {
        const { rows } = await db.query(`delete from public.${alinti(tablo)}${where} returning *`, parametreler);
        return yazmaSonucu(await satirlariCevir(db, tablo, rows));
      }
      if (yazma.tur === "update") {
        const veri = yazma.veri![0];
        const setler = Object.keys(veri).map((k, i) => `${alinti(k)} = $${parametreler.length + i + 1}`);
        const degerler = Object.values(veri);
        const sql = `update public.${alinti(tablo)} set ${setler.join(", ")}${where} returning *`;
        const { rows } = await db.query(sql, [...parametreler, ...degerler]);
        return yazmaSonucu(await satirlariCevir(db, tablo, rows));
      }
      /* insert / upsert */
      const satirlar = yazma.veri!;
      const sutunlar = [...new Set(satirlar.flatMap((s) => Object.keys(s)))];
      const degerler: unknown[] = [];
      const gruplar = satirlar.map((s) => `(${sutunlar.map((c) => { degerler.push(s[c] ?? null); return `$${degerler.length}`; }).join(", ")})`);
      let sql = `insert into public.${alinti(tablo)} (${sutunlar.map(alinti).join(", ")}) values ${gruplar.join(", ")}`;
      if (yazma.tur === "upsert") {
        const anahtar = (yazma.cakisma ?? "id").split(",").map((x) => alinti(x.trim())).join(", ");
        const guncel = sutunlar.filter((c) => !(yazma!.cakisma ?? "id").split(",").map((x) => x.trim()).includes(c));
        sql += ` on conflict (${anahtar}) do update set ${guncel.map((c) => `${alinti(c)} = excluded.${alinti(c)}`).join(", ")}`;
      }
      /*
        RETURNING YALNIZCA .select() İSTENDİYSE (30.11.2026). Gerçek
        PostgREST select'siz insert'te satırı geri istemiyor
        (return=minimal); RETURNING olunca PostgreSQL yeni satırın SELECT
        politikasından da geçmesini şart koşuyor. Taklit her insert'e
        "returning *" ekliyordu ve satışçının görme kuralı dar olan
        tablolarda (crm_opportunities) meşru bir kayıt "new row violates
        row-level security policy" ile düşüyordu — canlıda olmayan bir
        hata. crm/actions.ts kaydı bu yüzden zaten ayrı bir sorguyla okuyor.
      */
      if (donus) sql += " returning *";
      const { rows } = await db.query(sql, degerler);
      /* RETURNING yoksa (select'siz insert) dönen veri de yok; varsa
         single() uygulanarak (yazmaSonucu). İki kural iki ayrı turdan. */
      return donus
        ? yazmaSonucu(await satirlariCevir(db, tablo, rows))
        : { data: null, error: null, count: null };
    }

    /* Okuma */
    const { sutunlar, gomululer } = secim === "*" ? { sutunlar: ["*"], gomululer: [] } : secimiCozumle(secim);
    gomuluSecim = gomululer;
    const secilen = sutunlar.includes("*") ? "*" : [...new Set([...sutunlar, ...gomululer.map((g) => gomuluAdi(tablo, g.ad).iliski?.yerel ?? "")])]
      .filter(Boolean).map(alinti).join(", ");
    if (yalnizSayim) {
      const { rows } = await db.query(`select count(*)::int as n from public.${alinti(tablo)}${where}`, parametreler);
      return { data: null, error: null, count: Number(rows[0]?.n ?? 0) };
    }
    /*
      SAYIM TOPLAMDIR (13.12.2026). `select(..., { count: "exact" })` ile
      satır da istenince PostgREST süzgece uyan TOPLAM satır sayısını
      veriyor. Taklit eskiden dönen satırları sayıyordu (sayfanın boyu):
      sayfalanan listelerde son sayfa önizlemede yanlış hesaplanıyordu ve
      aralık dışı sayfa (PGRST103) hiç üretilemiyordu.
    */
    let toplam: number | null = null;
    if (sayim) {
      const { rows: sayi } = await db.query(`select count(*)::int as n from public.${alinti(tablo)}${where}`, parametreler);
      toplam = Number(sayi[0]?.n ?? 0);
      if (baslangic > toplam) return aralikDisiHatasi(baslangic, toplam);
    }
    let sql = `select ${secilen || "*"} from public.${alinti(tablo)}${where}`;
    if (siralama.length) sql += ` order by ${siralama.join(", ")}`;
    if (sinir !== null) sql += ` limit ${sinir}`;
    if (baslangic) sql += ` offset ${baslangic}`;
    const { rows } = await db.query(sql, parametreler);

    for (const gHam of gomuluSecim) {
      /* "tablo!inner" / "tablo!fk_adi": gerçek PostgREST sonucu ünlemden ÖNCEKİ adla döndürüyor;
         eskiden önizleme ilişkiyi tam metinle arayıp bulamıyor ve null veriyordu. */
      const { cikti, iliski } = gomuluAdi(tablo, gHam.ad);
      const g = { ...gHam, ad: cikti };
      if (!iliski) {
        console.warn(`[onizleme] tanımsız gömülü ilişki: ${tablo}.${gHam.ad} — null döndü`);
        for (const satir of rows) satir[g.ad] = null;
        continue;
      }
      const anahtarlar = [...new Set(rows.map((r) => r[iliski.yerel]).filter((v) => v !== null && v !== undefined))];
      if (!anahtarlar.length) { for (const satir of rows) satir[g.ad] = iliski.cok ? [] : null; continue; }
      const alanlar = [...new Set([...g.alanlar, iliski.uzak])].map(alinti).join(", ");
      const { rows: iliskili } = await db.query(
        `select ${alanlar} from public.${alinti(iliski.tablo)} where ${alinti(iliski.uzak)} = any($1)`,
        [anahtarlar],
      );
      /*
        Gömülü satırların `date` sütunları da güne iner (07.12.2026). Eskiden
        yalnızca ANA tablonun satırları gunlerIndir'den geçiyordu; işin
        içine gömülü görevlerin due_date'i "2026-12-05T00:00:00.000Z"
        kalıyordu ve iş detayı (tarihleriDagit → `${gun}T00:00:00Z`)
        önizlemede bir görev tarihi girilince "Invalid time value" ile
        düşüyordu. Canlıda PostgREST gömülü satırda da gün dizesi veriyor.
      */
      const gomuluGunler = (await gunSutunlariniOku(db)).get(iliski.tablo);
      const iliskiliCevrili = iliskili.map((x) => gunlerIndir(jsonlastir(x) as Satir, gomuluGunler));
      for (const satir of rows) {
        const eslesen = iliskiliCevrili.filter((x) => x[iliski.uzak] === satir[iliski.yerel]);
        satir[g.ad] = iliski.cok ? eslesen : (eslesen[0] ?? null);
      }
    }

    const cevrili = await satirlariCevir(db, tablo, rows);
    const veri = tek ? (cevrili[0] ?? null) : cevrili;
    return { data: veri, error: null, count: toplam };
  }

  Object.assign(ham, {
    select: (s?: string, o?: { count?: string; head?: boolean }) => {
      if (yazma) { donus = true; return kurucu; } /* insert(...).select() → returning * */
      if (s) secim = s;
      if (o?.count) sayim = true;
      if (o?.head) yalnizSayim = true;
      return kurucu;
    },
    eq: (c: string, v: unknown) => kosulS(c, (s) => `${s} = ?`, v),
    neq: (c: string, v: unknown) => kosulS(c, (s) => `${s} is distinct from ?`, v),
    gt: (c: string, v: unknown) => kosulS(c, (s) => `${s} > ?`, v),
    gte: (c: string, v: unknown) => kosulS(c, (s) => `${s} >= ?`, v),
    lt: (c: string, v: unknown) => kosulS(c, (s) => `${s} < ?`, v),
    lte: (c: string, v: unknown) => kosulS(c, (s) => `${s} <= ?`, v),
    in: (c: string, v: unknown[]) => kosulS(c, (s) => `${s} = any(?)`, v),
    /* Dizi sütununda kapsama: PostgREST `cs` süzgeci → `@>`.
       Desteklenmediği sürece bakım geçmişinin ürün süzgeci
       önizlemede SESSİZCE her kaydı gösteriyordu (uyarı yazıyordu
       ama sonuç yanlıştı). */
    contains: (c: string, v: unknown) => kosul(`${alinti(c)} @> ?`, v),
    /*
      ilike ve or (02.12.2026, müşteri sorgula ve liste aramaları). İkisi de
      yoktu: Teklifler/Sözleşmeler araması ve Talepler çekmecesindeki
      müşteri sorgusu önizlemede SÜZGEÇSİZ koşuyor, her aramada bütün
      müşterileri gösteriyordu (günlüğe "atlandı" yazıyordu). `or` yalnızca
      uygulamanın kullandığı biçimi çözüyor: "sutun.ilike.*metin*" ve
      "sutun.eq.deger" parçaları, virgülle (desen aramaDeseni'nden geçtiği
      için virgül ve parantez içermiyor). Değerler parametre olarak gidiyor.
    */
    ilike: (c: string, v: unknown) => kosul(`${alinti(c)} ilike ?`, String(v)),
    or: (ifade: string) => {
      const degerler: unknown[] = [];
      /*
        Karşılaştırma işleçleri (08.12.2026): raporların dönem penceresi
        "paid_at.gte.<an>,created_at.gte.<an>" biçiminde. Taklit yalnızca
        ilike/eq tanıyordu ve sekiz raporun altısı önizlemede "Bir sorun
        oluştu" veriyordu.
      */
      const ISLEC: Record<string, string> = { ilike: "ilike", like: "like", eq: "=", gte: ">=", gt: ">", lte: "<=", lt: "<" };
      // Parantez içindeki virgül bölünmez: "status.in.(a,b),x.eq.y".
      const bolunmus: string[] = [];
      let derinlik = 0, bas = 0;
      const metin = String(ifade);
      for (let i = 0; i < metin.length; i++) {
        if (metin[i] === "(") derinlik++;
        else if (metin[i] === ")") derinlik--;
        else if (metin[i] === "," && derinlik === 0) { bolunmus.push(metin.slice(bas, i)); bas = i + 1; }
      }
      bolunmus.push(metin.slice(bas));
      const parcalar = bolunmus.map((parca) => {
        // Doçentlik "Kapalı" sekmesi (13.12.2026): "iptal_at.not.is.null,son_gecerlilik.lte.<an>". "is.null"
        // deseninden ÖNCE: sütun adı noktaya izin verdiği için o desen "iptal_at.not" diye yakalıyordu.
        const dolu = parca.trim().match(/^([\w.>-]+?)\.not\.is\.null$/);
        if (dolu) return `${alinti(dolu[1])} is not null`;
        const bos = parca.trim().match(/^([\w.>-]+?)\.is\.null$/);
        if (bos) return `${alinti(bos[1])} is null`;
        const liste = parca.trim().match(/^([\w.>-]+?)\.in\.\(([^)]*)\)$/);
        if (liste) {
          degerler.push(liste[2].split(",").map((x) => x.trim().replace(/^"|"$/g, "")).filter(Boolean));
          return `${alinti(liste[1])} = any(?)`;
        }
        // like (14.12.2026): Abonelik "Taleplerim" teklif VE satın alma taleplerini konu önekiyle
        // birlikte okuyor (subject.like.Teklif talebi · *). Eskiden yalnız ilike vardı; sayfa
        // "taklit edilmiyor" ile düşüyordu.
        const m = parca.trim().match(/^([\w.>-]+?)\.(ilike|like|eq|gte|gt|lte|lt)\.([\s\S]*)$/);
        if (!m) throw new Error(`[onizleme] or(${parca}) taklit edilmiyor`);
        degerler.push(m[2] === "ilike" || m[2] === "like" ? m[3].replace(/\*/g, "%") : m[3]);
        return `${alinti(m[1])} ${ISLEC[m[2]]} ?`;
      });
      kosullar.push({ sql: `(${parcalar.join(" or ")})`, degerler });
      return kurucu;
    },
    overlaps: (c: string, v: unknown) => kosul(`${alinti(c)} && ?`, v),
    is: (c: string, v: unknown) => kosulS(c, (s) => (v === null ? `${s} is null` : `${s} is ${v ? "true" : "false"}`)),
    /*
      not(sütun, işleç, değer): is, eq ve in (30.11.2026). Taklitte
      HİÇ yoktu; bilinmeyen yöntem sessizce yutulup sorgu süzgeçsiz
      koşuyordu. CRM Genel Bakış'taki "atanmış yeni talepler"
      (.not("assigned_employee_id", "is", null)) bu yüzden atanmamışları
      da döndürüyor, liste aynı kaydı iki kez çiziyordu.
    */
    not: (c: string, islec: string, v: unknown) => {
      if (islec === "is") return kosul(v === null ? `${alinti(c)} is not null` : `${alinti(c)} is not ${v ? "true" : "false"}`);
      if (islec === "eq") return kosul(`${alinti(c)} is distinct from ?`, v);
      /* PostgREST biçimi: "(a,b,\"c d\")". SQL'deki NOT IN gibi NULL satırı da dışarıda bırakır. */
      if (islec === "in") {
        const liste = String(v).replace(/^\(|\)$/g, "").split(",").map((x) => x.trim().replace(/^"|"$/g, "")).filter(Boolean);
        return kosul(`${alinti(c)} <> all(?)`, liste);
      }
      throw new Error(`[onizleme] not(${c}, ${islec}) taklit edilmiyor`);
    },
    order: (c: string, o?: { ascending?: boolean }) => {
      siralama.push(`${alinti(c)} ${o?.ascending === false ? "desc" : "asc"} nulls last`);
      return kurucu;
    },
    limit: (n: number) => { sinir = n; return kurucu; },
    range: (a: number, b: number) => { baslangic = a; sinir = b - a + 1; return kurucu; },
    single: () => { tek = "single"; return kurucu; },
    maybeSingle: () => { tek = "maybe"; return kurucu; },
    insert: (v: Satir | Satir[]) => { yazma = { tur: "insert", veri: Array.isArray(v) ? v : [v] }; return kurucu; },
    upsert: (v: Satir | Satir[], o?: { onConflict?: string }) => {
      yazma = { tur: "upsert", veri: Array.isArray(v) ? v : [v], cakisma: o?.onConflict };
      return kurucu;
    },
    update: (v: Satir) => { yazma = { tur: "update", veri: [v] }; return kurucu; },
    delete: () => { yazma = { tur: "delete" }; return kurucu; },
    then: (coz: (s: unknown) => unknown, red?: (h: unknown) => unknown) =>
      olc("tablo", tablo, calistir).then(coz, (hata) => {
        /* Supabase hata FIRLATMIYOR, `error` alanına yazıyor:
           uygulamanın hata yolları ancak böyle sınanır. */
        const mesaj = hata instanceof Error ? hata.message : String(hata);
        console.warn(`[onizleme] sorgu hatası (${tablo}): ${mesaj}`);
        /* Postgres'in kendi kodu korunur (13.12.2026): "aynı kimlikle
           ikinci ekleme" (23505) gibi durumları ayırt eden istemci yolları
           ancak böyle sınanır; eskiden her hata P0001'di. */
        const kod = (hata as { code?: unknown })?.code;
        return coz({ data: tek ? null : [], error: { message: mesaj, code: typeof kod === "string" ? kod : "P0001", details: "", hint: "" }, count: null });
      }).catch(red),
  });
  return kurucu;
}

/*
  BİLEREK DÜŞEN SORGU (03.12.2026) — `ARVOOS_ONIZLEME_BOZUK="crm_teklif_liste,operasyon_is_suz"`.
  Okunamayan verinin ekrandaki hâli ("Yüklenemedi", uyarı satırı) ancak
  sorgu gerçekten düşünce görülebiliyor. Adı listede olan tablo/işlev
  hata döner; üretimde bu dosya hiç yüklenmiyor.
*/
function bozukMu(ad: string, istekBozuk: readonly string[] = []) {
  return istekBozuk.includes(ad)
    || (process.env.ARVOOS_ONIZLEME_BOZUK ?? "").split(",").map((x) => x.trim()).filter(Boolean).includes(ad);
}

/*
  ARALIK DIŞI SAYFA (13.12.2026) — PostgREST'in 416 / PGRST103 yanıtı.
  Gerçek PostgREST, sayım istenmiş (`count: "exact"`) bir okumada aralığın
  başı toplam satır sayısını AŞIYORSA satır değil bu hatayı döndürüyor
  (`lower > total` → 416). Taklit eskiden boş liste veriyordu; bu yüzden
  beş listenin "aralık dışı → ilk sayfaya yönlendir" yolu (ve o yolun
  doğrudan açılışta bıraktığı React #310) önizlemede HİÇ görülemiyordu.
  Başı tam toplama eşit olan aralık (son sayfanın hemen ardı) 416 değil,
  boş liste — PostgREST'te de öyle.
*/
export function aralikDisiHatasi(baslangic: number, toplam: number) {
  return {
    data: null,
    error: { code: "PGRST103", message: "Requested range not satisfiable", details: `An offset of ${baslangic} was requested, but there are only ${toplam} rows.`, hint: null },
    count: null,
  };
}

/*
  RPC sonucunda `or` (13.12.2026): "sutun.ilike.*metin*", "sutun.eq.deger"
  ve "sutun.in.(a,b)" parçaları; sütun JSON yolu olabilir
  ("metadata->>opportunity_id"). Parametreler $n olarak eklenir.
  Tanınmayan parça sessizce atlanmaz, hata fırlatır.
*/
function rpcVeya(ifade: string, params: unknown[]): string {
  const bolunmus: string[] = [];
  let derinlik = 0, bas = 0;
  for (let i = 0; i < ifade.length; i++) {
    if (ifade[i] === "(") derinlik++;
    else if (ifade[i] === ")") derinlik--;
    else if (ifade[i] === "," && derinlik === 0) { bolunmus.push(ifade.slice(bas, i)); bas = i + 1; }
  }
  bolunmus.push(ifade.slice(bas));
  const parcalar = bolunmus.map((ham) => {
    const parca = ham.trim();
    const liste = parca.match(/^([\w.>-]+?)\.in\.\(([^)]*)\)$/);
    if (liste) {
      params.push(liste[2].split(",").map((x) => x.trim().replace(/^"|"$/g, "")).filter(Boolean));
      return `r.${alinti(liste[1])} = any($${params.length})`;
    }
    const m = parca.match(/^([\w.>-]+?)\.(ilike|eq)\.([\s\S]*)$/);
    if (!m) throw new Error(`[onizleme] rpc or(${parca}) taklit edilmiyor`);
    params.push(m[2] === "ilike" ? m[3].replace(/\*/g, "%") : m[3]);
    return `r.${alinti(m[1])} ${m[2] === "ilike" ? "ilike" : "="} $${params.length}`;
  });
  return `(${parcalar.join(" or ")})`;
}

/** `rpc(ad, args)` → `select * from public.ad(named := $n)` */
/*
  RPC. Set döndüren işlevlerde PostgREST, sonucun üstüne tablo gibi
  süzgeç, sıralama, aralık ve sayım uygular. Talep listesi tam olarak
  bunu yapıyor: rpc("crm_talep_suz", …, { count: "exact" })
  .in("stage", …).order(…).range(…). Taklit eskiden select/eq/order'ı
  zincirde kabul edip YOK sayıyordu, `in` ve `range` hiç yoktu ve liste
  "zincir[c.ad] is not a function" ile düşüyordu (30.11.2026). Şimdi
  süzgeç, sıralama ve aralık SQL'e yazılıyor; sayım aralıktan önceki
  kümeden.
*/
export function pgRpc(db: Pg, ad: string, args?: Record<string, unknown>, secenek?: { count?: string; head?: boolean }, istekBozuk: readonly string[] = []) {
  let tek = false;
  /*
    SÜTUN SEÇİMİ VE head (14.12.2026, performans turu). Eskiden RPC'de
    select() hiçbir şey yapmıyordu (her zaman `select *`) ve head:true
    sayımı yine bütün satırları okuyordu. PostgREST ikisini de uyguluyor:
    istenmeyen sütunun yan sorgusu hiç işlemiyor, head'de satır gelmiyor.
    Önizleme bu yüzden sütun sayan bir listeyi canlıdan YAVAŞ ölçüyordu
    (İşler: görünümün sıralama yan sorguları her işte). Yalnızca düz sütun
    listesi çevriliyor; gömme ya da takma ad içeren seçim eskisi gibi `*`.
  */
  let secilen: string | null = null;
  /*
    RPC SONUCUNA UYGULANAN İŞLEMLER (30.11.2026, iki dalda ayrı ayrı).

    Zincir DÜZ BİR NESNEYDİ ve `select/eq/order` hiçbir şey yapmayan
    boş işlemlerdi: nesnede olmayan bir yöntem (`range`) TypeError
    fırlatıp sayfayı "Bir sorun oluştu"ya düşürüyor, `order` ve `eq`
    sessizce atlanıp önizleme üretimden başka bir sıra ya da fazla
    satır gösteriyordu.

    Süzgeç, sıra ve aralık PostgREST'teki gibi SQL'e çevriliyor
    (liste süzgeç işlevleri `count: "exact"` ve `in` ile sayfalanıyor;
    sayıyı dönen satırlardan saymak sayfanın boyunu verirdi).
    Tanınmayan bir çağrı sayfayı çökertmiyor ama sessiz de kalmıyor.
  */
  /* neq/lt/lte/gt/gte/not.is (03.12.2026): işler listesinin termin süzgeçleri ve
     ana ekranın "Bu hafta teslim" sayısı bunlarla. Eskiden atlanıyordu, yani
     önizlemede "Geciken"/"7 gün içinde" süzülmemiş listeyi gösteriyordu. */
  const kosullar: { sutun: string; islec: "eq" | "in" | "neq" | "lt" | "lte" | "gt" | "gte" | "null" | "notnull" | "or"; deger: unknown }[] = [];
  const siralar: string[] = [];
  let aralik: [number, number] | null = null;
  let sinirSayi: number | null = null;
  const calistir = async () => {
    if (bozukMu(ad, istekBozuk)) {
      console.warn(`[onizleme] rpc hatası (${ad}): ARVOOS_ONIZLEME_BOZUK ile bilerek düşürüldü`);
      return { data: null, error: { message: "önizleme: bilerek düşürüldü", code: "P0001", details: "", hint: "" }, count: null };
    }
    const girdiler = Object.entries(args ?? {});
    const params: unknown[] = girdiler.map(([, v]) => v);
    const cagri = `public.${alinti(ad)}(${girdiler.map(([k], i) => `${alinti(k)} => $${i + 1}`).join(", ")})`;
    const parcalar = kosullar.map((k) => {
      if (k.islec === "or") return rpcVeya(String(k.deger), params);
      const c = `r.${alinti(k.sutun)}`;
      if (k.islec === "null" || k.islec === "notnull") return `${c} is ${k.islec === "null" ? "" : "not "}null`;
      params.push(k.deger);
      if (k.islec === "in") return `${c} = any($${params.length})`;
      const islec = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" }[k.islec];
      return `${c} ${islec} $${params.length}`;
    });
    const nerede = parcalar.length ? ` where ${parcalar.join(" and ")}` : "";
    /* Boşlar sonda: `from(...)` zinciri de öyle; iki zincir aynı sırayı
       vermezse önizlemedeki liste üretimdekinden farklı dizilir. */
    const sira = siralar.length ? ` order by ${siralar.join(", ")}` : "";
    const sinir = aralik
      ? ` limit ${aralik[1] - aralik[0] + 1} offset ${aralik[0]}`
      : sinirSayi != null ? ` limit ${sinirSayi}` : "";
    try {
      /* Takma ad YALNIZCA süzgeç/sıralama/sınır varken: skaler dönüşlü
         işlevde "as r" sütunun adını da "r" yapıyor ve tek değer
         algılanmıyordu. */
      const kaynak = parcalar.length || siralar.length || sinir || secilen ? `${cagri} as r` : cagri;
      const { rows, fields } = secenek?.head
        ? { rows: [] as Record<string, unknown>[], fields: [] as { name: string; dataTypeID: number }[] }
        : await db.query(`select ${secilen ?? "*"} from ${kaynak}${nerede}${sira}${sinir}`, params);
      let count: number | null = null;
      if (secenek?.count === "exact") {
        const say = await db.query(`select count(*)::int as n from ${kaynak}${nerede}`, params);
        count = Number(say.rows[0]?.n ?? 0);
        /* Aralık dışı sayfa: tablo okumasındaki kuralla aynı (aralikDisiHatasi). */
        if (aralik && aralik[0] > count) return aralikDisiHatasi(aralik[0], count);
      }
      /* Tek sütunlu dönüş (scalar) PostgREST'te doğrudan değer olur. */
      const tekSutun = rows.length && Object.keys(rows[0]).length === 1 && Object.keys(rows[0])[0] === ad;
      /* İşlevin `date` sütunları da güne iner (tablo okumasındaki gunlerIndir gibi; tip kimliği 1082).
         Eskiden rpc dönüşünde ISO damga kalıyordu: İşler listesi operasyon_is_suz'dan okuduğu için
         termin rozeti önizlemede "NaN gün kaldı" yazıyordu (03.12.2026). Canlıda PostgREST zaten gün verir. */
      const gunler = new Set((fields ?? []).filter((f) => f.dataTypeID === 1082).map((f) => f.name));
      const cevrili = rows.map((r) => gunlerIndir(jsonlastir(r) as Satir, gunler) as Record<string, unknown>);
      const veri = secenek?.head ? null : tekSutun ? cevrili[0][ad] : tek ? (cevrili[0] ?? null) : cevrili;
      return { data: veri, error: null, count };
    } catch (hata) {
      const mesaj = hata instanceof Error ? hata.message : String(hata);
      console.warn(`[onizleme] rpc hatası (${ad}): ${mesaj}`);
      return { data: null, error: { message: mesaj, code: "P0001", details: "", hint: "" }, count: null };
    }
  };
  const yontemler: Record<string, unknown> = {
    single: () => { tek = true; return kurucu; },
    maybeSingle: () => { tek = true; return kurucu; },
    select: (liste?: string) => {
      const ham = (liste ?? "*").trim();
      if (ham !== "*" && /^[a-z_][a-z0-9_]*(\s*,\s*[a-z_][a-z0-9_]*)*$/i.test(ham)) secilen = ham.split(",").map((c) => `r.${alinti(c.trim())}`).join(", ");
      return kurucu;
    },
    eq: (sutun: string, deger: unknown) => { kosullar.push({ sutun, islec: "eq", deger }); return kurucu; },
    in: (sutun: string, liste: unknown[]) => { kosullar.push({ sutun, islec: "in", deger: liste }); return kurucu; },
    neq: (sutun: string, deger: unknown) => { kosullar.push({ sutun, islec: "neq", deger }); return kurucu; },
    lt: (sutun: string, deger: unknown) => { kosullar.push({ sutun, islec: "lt", deger }); return kurucu; },
    lte: (sutun: string, deger: unknown) => { kosullar.push({ sutun, islec: "lte", deger }); return kurucu; },
    gt: (sutun: string, deger: unknown) => { kosullar.push({ sutun, islec: "gt", deger }); return kurucu; },
    gte: (sutun: string, deger: unknown) => { kosullar.push({ sutun, islec: "gte", deger }); return kurucu; },
    is: (sutun: string, deger: unknown) => {
      if (deger !== null) throw new Error(`[onizleme] rpc is(${sutun}, ${String(deger)}) taklit edilmiyor`);
      kosullar.push({ sutun, islec: "null", deger: null }); return kurucu;
    },
    not: (sutun: string, islec: string, deger: unknown) => {
      if (islec !== "is" || deger !== null) throw new Error(`[onizleme] rpc not(${sutun}, ${islec}) taklit edilmiyor`);
      kosullar.push({ sutun, islec: "notnull", deger: null }); return kurucu;
    },
    /* or (13.12.2026, Bildirimler araması): rpc sonucunda başlık/metin
       ilike ve metadata->>anahtar in (…). Eskiden zincirde yoktu; arama
       önizlemede süzgeçsiz koşup bütün bildirimleri gösterirdi. */
    or: (ifade: string) => { kosullar.push({ sutun: "", islec: "or", deger: ifade }); return kurucu; },
    order: (sutun: string, ayar?: { ascending?: boolean }) => {
      siralar.push(`r.${alinti(sutun)} ${ayar?.ascending === false ? "desc" : "asc"} nulls last`);
      return kurucu;
    },
    limit: (n: number) => { sinirSayi = Math.max(0, Math.floor(Number(n))); return kurucu; },
    range: (bas: number, son: number) => { aralik = [bas, son]; return kurucu; },
    then: (coz: (s: unknown) => unknown, red?: (h: unknown) => unknown) => olc("rpc", ad, calistir).then(coz).catch(red),
  };
  const kurucu: Record<string, unknown> = new Proxy(yontemler, {
    get: (h, a) => {
      if (a in h) return h[a as string];
      return (...x: unknown[]) => {
        console.warn(`[onizleme] rpc zincirinde desteklenmeyen çağrı atlandı: ${ad}.${String(a)}(${x.map(String).join(", ").slice(0, 60)})`);
        return kurucu;
      };
    },
  });
  return kurucu;
}
