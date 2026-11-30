import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { arvolabConfigured, arvolabKrediDurumu } from "@/lib/arvolab";
import { PRODUCTS, productName, productLicenseLabels, type ProductCode } from "@/lib/products";
import { paraBirimiCoz } from "@/lib/para";
import { LISANS_TONU, ODEME_DURUMU, PAKET_ADI, para, sayi, tarih, tarihSaat } from "../bicim";
import { konsolKaydiCumlesi } from "@/lib/konsol-degisiklik";
import { KBos, KListe, KNot, KOge } from "../konsol-ui";
import { krediDurumu, type CekmeceSekmesi } from "@/lib/konsol/musteri-cekmecesi";
import { kiraciRolAdi } from "@/lib/konsol/kiraci-uyeligi";
/* Üyeleri okuyan tek yol: müşteri kartı da bunu çağırıyor. */
import { kiraciUyeleriniOku } from "../kiraci-uyeleri-oku";
import { zorunlu } from "../konsol-oku";

/*
  MÜŞTERİ ÇEKMECESİNİN İÇERİĞİ (30.11.2026, referans paket).

  Liste satırı seçilince sağdaki panel bu kaydın çekmecesi oluyor.
  Sekme adreste (`?secili=…&pencere=…`), yani içerik SUNUCUDA
  çiziliyor: geri/ileri, yenileme ve doğrudan bağlantı aynı ekranı
  veriyor ve listenin araması, süzgeci ve kaydırma konumu duruyor
  (adresin geri kalanı değişmiyor).

  OKUMA SEKMEYE BAĞLI. Her sekme yalnızca kendi sorgusunu çalıştırıyor
  ve yalnızca AÇIK olduğunda: liste ekranı otuz satır çizerken her
  satır için ödeme okumak anlamsız olurdu. "Ödemeler" sekmesi finans
  yetkisi yoksa ÇİZİLMİYOR ve sorgusu hiç kurulmuyor — menüde gizlemek
  tek başına yeterli değil (AGENTS.md: yetki üç yerde).

  HAREKETLER = KONSOL ETKİNLİK KÜTÜĞÜ, para hareketi değil. Müşteri
  kartındaki tam zaman çizelgesi (lib/musteri-hareketleri) ödeme,
  proforma ve fatura TUTARLARINI taşıyor; onu çekmeceye koymak finans
  yetkisi olmayan kurucuya tutar göstermek olurdu. Referanstaki
  "Etkinlik Kaydı" da zaten bu kütük.
*/

type Kayit = {
  tur: "kurumsal" | "bireysel" | "grup" | "arvo";
  /** Kurumsal kayıtta kurum kimliği; bireyselde null. */
  kurumId: string | null;
  /** Bireysel abonede abone kimliği; kurumsalda null. */
  aboneId: string | null;
  /** Bireysel abonenin ürünü (liste satırından). */
  aboneUrunu?: string | null;
  /** Tam kartın adresi; "Müşteri kartını aç" ve sekme bağlantıları. */
  href: string;
};

const ADDON = PRODUCTS.filter((p) => p.code !== "arvoos");

/*
  ÇEKMECENİN TEK EYLEMİ PANELİN ALTINDA. Her sekmeye ayrı bir
  "→ yönet" bağlantısı koymuştuk; altındaki "Müşteri kartını aç" ile
  İKİ eylem satırı alt alta düşüyordu ve ikisi de aynı yere gidiyordu
  (ölçüldü). Kart bağlantısı artık AÇIK SEKMEYLE aynı bölümü açıyor
  (page.tsx), yani ikinci bağlantıya gerek yok.
*/
export async function MusteriCekmecesi({ supabase, sekme, kayit, finansAcik }: {
  supabase: SupabaseClient;
  sekme: Exclude<CekmeceSekmesi, "bilgiler">;
  kayit: Kayit;
  finansAcik: boolean;
}) {
  if (sekme === "kullanicilar") return <KullaniciBolumu supabase={supabase} kayit={kayit} />;
  if (sekme === "urunler") return <LisansBolumu supabase={supabase} kayit={kayit} finansAcik={finansAcik} />;
  if (sekme === "odemeler") {
    /*
      İKİNCİ KAPI. Sekme listesi zaten finansı eliyor; burada bir kez
      daha bakılıyor çünkü bu bileşen başka bir çağırandan da
      çizilebilir ve o zaman sorgu yetkisiz çalışırdı.
    */
    if (!finansAcik) return <KNot ton="uyari">Bu bölüm Finans yetkisi gerektiriyor.</KNot>;
    return <OdemeBolumu supabase={supabase} kayit={kayit} />;
  }
  return <HareketBolumu kayit={kayit} />;
}

/* ---------- Kullanıcılar ---------- */

/*
  ÇEKMECEDEKİ KULLANICILAR SALT OKUNUR (30.11.2026, mockup).

  Müşteri kartındaki aynı bölümde satır başına bir anahtar var
  (erişimi aç/kapat, onay penceresiyle). Çekmeceye onu koymadık:
  panelin tek eylemi altındaki "Müşteri kartını aç" ve bu bilinçli —
  iki tıkla ulaşılan bir yerde, geri alınması kullanıcının kurumunu
  etkileyen bir anahtarı yanlışlıkla çevirmek kolaydır. Çekmece
  "kimler var"ı, kart "ne yapılacak"ı yanıtlıyor.

  OKUMA KARTLA AYNI (kiraciUyeleriniOku): ad üç kaynaktan sırayla
  (profiles → personel → auth üstverisi) çözülüyor ve e-posta yönetim
  API'sinden geliyor. İkinci bir okuma yazsaydık biri ötekinden
  saparadı — kartta adı görünen kişi çekmecede "Adı kayıtlı değil"
  olurdu.

  HATA YUTULMUYOR: üyelik okuması düşerse `zorunlu` fırlatıyor.
  "Kullanıcı yok" ile "kullanıcıları okuyamadım" aynı şey değil ve
  ikincisi erişimin yönetildiği ekranda tehlikeli.
*/
async function KullaniciBolumu({ supabase, kayit }: { supabase: SupabaseClient; kayit: Kayit }) {
  if (kayit.aboneId) return <BireyselHesap supabase={supabase} aboneId={kayit.aboneId} />;
  const admin = createAdminClient();
  const uyelikSonucu = await (admin ?? supabase).from("organization_memberships")
    .select("organization_id,user_id,role,is_active").eq("organization_id", kayit.kurumId!);
  const uyelikler = zorunlu(uyelikSonucu, "Kurumun üyelikleri") as
    { organization_id: string; user_id: string; role: string; is_active: boolean }[] | null;
  const uyeler = await kiraciUyeleriniOku(supabase, admin, kayit.kurumId!, uyelikler ?? []);
  if (!uyeler.length) {
    return <KBos baslik="Panel hesabı yok" aciklama="Kurumun henüz giriş yapabilen bir kullanıcısı yok; davet müşteri kartından gönderilir." />;
  }
  return (
    <div className="talep-tablo mu-cekmece-tablo">
      <table className="crm-data-table" data-cols="konsol-cekmece-kullanici">
        <thead>
          <tr><th>Ad soyad</th><th>Rol</th><th>Durum</th></tr>
        </thead>
        <tbody>
          {uyeler.map((uye) => (
            <tr key={uye.userId}>
              {/* Ad yoksa e-posta BAŞLIK oluyor: "Adı kayıtlı değil"
                  yazan üç satır arasında kimin kim olduğu ayırt
                  edilemiyordu (kiraci-uyeleri.tsx'te aynı karar). */}
              <td data-label="Ad soyad">
                <span className="crm-table-title">{uye.name || uye.email || "Adı kayıtlı değil"}</span>
                {uye.name && uye.email ? <small className="mu-cekmece-ikincil">{uye.email}</small> : null}
              </td>
              <td data-label="Rol"><span className="mu-cekmece-ikincil">{kiraciRolAdi(uye.role)}</span></td>
              <td data-label="Durum">
                <span className="mu-durum" data-tone={uye.active ? "success" : "neutral"}>
                  {uye.active ? "Aktif" : "Kapalı"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/*
  BİREYSEL ABONENİN HESABI. Kurumu yok, yani üyelik tablosunda satırı
  da yok; gösterilecek tek hesap aboneliğin kendisi. Sekmeyi bireysel
  kayıtta gizlemek yerine tek satırla yanıtlıyoruz: kurucunun ilk
  sorduğu şey "bu abonelik kimin hesabında".
*/
async function BireyselHesap({ supabase, aboneId }: { supabase: SupabaseClient; aboneId: string }) {
  const { data, error } = await supabase.from("product_subscribers")
    .select("full_name,email,status,suspended_at").eq("id", aboneId).maybeSingle();
  if (error) return <KNot ton="uyari">Abone hesabı okunamadı ({error.message}) — &quot;hesap yok&quot; demek değil.</KNot>;
  const a = data as { full_name: string | null; email: string | null; status: string; suspended_at: string | null } | null;
  if (!a) return <KBos baslik="Abone kaydı bulunamadı" aciklama="Kayıt silinmiş ya da artık erişilebilir değil." />;
  const acik = !a.suspended_at && a.status !== "canceled" && a.status !== "suspended";
  return (
    <div className="talep-tablo mu-cekmece-tablo">
      <table className="crm-data-table" data-cols="konsol-cekmece-kullanici">
        <thead>
          <tr><th>Ad soyad</th><th>Rol</th><th>Durum</th></tr>
        </thead>
        <tbody>
          <tr>
            <td data-label="Ad soyad">
              <span className="crm-table-title">{a.full_name || a.email || "Adı kayıtlı değil"}</span>
              {a.full_name && a.email ? <small className="mu-cekmece-ikincil">{a.email}</small> : null}
            </td>
            <td data-label="Rol"><span className="mu-cekmece-ikincil">Bireysel abone</span></td>
            <td data-label="Durum">
              <span className="mu-durum" data-tone={acik ? "success" : "neutral"}>
                {acik ? "Aktif" : "Kapalı"}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Lisanslar ---------- */

async function LisansBolumu({ supabase, kayit, finansAcik }: { supabase: SupabaseClient; kayit: Kayit; finansAcik: boolean }) {
  if (kayit.aboneId) return <BireyselLisans supabase={supabase} aboneId={kayit.aboneId} />;
  const kurumId = kayit.kurumId!;
  const [{ data: cekirdek, error: cekirdekHatasi }, { data: ekler, error: ekHatasi }] = await Promise.all([
    supabase.from("organization_licenses").select("license_status,plan_code,monthly_fee,para_birimi,current_period_end,trial_ends_at").eq("organization_id", kurumId).maybeSingle(),
    supabase.from("organization_product_licenses").select("product,status,plan_code,monthly_fee,para_birimi,current_period_end,trial_ends_at").eq("organization_id", kurumId),
  ]);
  if (cekirdekHatasi || ekHatasi) {
    /* Okunamayan lisans "lisans yok" demek değil: sessizce boş bir
       liste çizmek, erişimi açık bir müşteriyi kapalı göstermenin en
       kolay yolu olurdu. */
    return <KNot ton="uyari">Lisanslar okunamadı ({(cekirdekHatasi ?? ekHatasi)!.message}) — &quot;lisans yok&quot; demek değil.</KNot>;
  }
  const c = cekirdek as { license_status: string | null; plan_code: string | null; monthly_fee: number | null; para_birimi: string | null; current_period_end: string | null; trial_ends_at: string | null } | null;
  const ekHarita = new Map(((ekler ?? []) as { product: string; status: string; plan_code: string | null; monthly_fee: number | null; para_birimi: string | null; current_period_end: string | null; trial_ends_at: string | null }[]).map((e) => [e.product, e]));
  /* Rozet ÜRÜNÜN KENDİ KISALTMASI (PRODUCTS.badge): baş harf alıcı
     "ArvoOS" ile "ArvoLab"ın ikisine de "AR" yazıyordu (önizlemede
     ölçüldü) ve iki satır ayırt edilemiyordu. */
  const satirlar = [
    { kod: "arvoos", ad: "ArvoOS", rozet: "OS", durum: c?.license_status ?? "inactive", paket: c?.plan_code ?? null, ucret: c?.monthly_fee ?? null, birim: c?.para_birimi ?? null, donem: c?.current_period_end ?? null, deneme: c?.trial_ends_at ?? null },
    ...ADDON.map((p) => {
      const e = ekHarita.get(p.code);
      return { kod: p.code, ad: p.name, rozet: p.badge, durum: e?.status ?? "inactive", paket: e?.plan_code ?? null, ucret: e?.monthly_fee ?? null, birim: e?.para_birimi ?? null, donem: e?.current_period_end ?? null, deneme: e?.trial_ends_at ?? null };
    }),
  ].filter((s) => s.durum !== "inactive");

  /*
    KALAN AI KREDİSİ YALNIZCA AÇILAN MÜŞTERİ İÇİN ve yalnızca ArvoLab
    lisansı varsa okunuyor: köprü tek kurum alıyor (arvoos_ai_kredi_durumu)
    ve listeyi her açılışta sormak kurum sayısı kadar istek demekti.
  */
  const labVar = satirlar.some((s) => s.kod === "arvolab");
  const kopruAcik = arvolabConfigured();
  const kredi = labVar && kopruAcik ? await arvolabKrediDurumu(kurumId) : null;

  return <>
    {satirlar.length ? (
      <KListe>
        {satirlar.map((s) => (
          <KOge key={s.kod} simge={s.rozet} baslik={s.ad}
            alt={[s.paket ? PAKET_ADI[s.paket] ?? s.paket : null, s.durum === "trialing" ? `deneme ${tarih(s.deneme)}` : s.donem ? `dönem sonu ${tarih(s.donem)}` : null].filter(Boolean).join(" · ")}
            durum={{ etiket: productLicenseLabels[s.durum] ?? s.durum, ton: LISANS_TONU[s.durum] ?? "neutral" }}
            /* ÜCRET FİNANS (30.11.2026): paket adı, lisans durumu ve
               dönem teknik rolde kalıyor, tutar kapanıyor. */
            deger={finansAcik && s.ucret && paraBirimiCoz(s.birim) ? para(Number(s.ucret), paraBirimiCoz(s.birim)!) : undefined} />
        ))}
      </KListe>
    ) : <KBos baslik="Açık lisans yok" aciklama="Lisans müşteri kartındaki Ürünler ve lisans sekmesinden açılıyor." />}

    {labVar ? <KrediSatiri kopruAcik={kopruAcik} kredi={kredi} /> : null}

  </>;
}

/*
  KALAN KREDİ: GERÇEK SIFIR İLE VERİ YOKLUĞU AYRI.

  "0 kredi" yazmak, hiç kullanmamış kurumla köprüsü kopmuş kurumu aynı
  gösterirdi ve ikincisinde müşteri ihtiyacı yokken kredi satın alırdı
  (lib/arvolab.ts ile aynı ilke). Köprü kapalıysa ya da okuma düştüyse
  "—" ve NEDENİ yazıyor.

  "SINIRSIZ" YALNIZCA KAYNAK BÖYLE SÖYLERSE. ArvoLab'ın kendi
  fonksiyonu aylık limiti null döndürüyorsa sınır yok demektir; onu
  pakete bakarak tahmin etmiyoruz — katalogda "sınırsız" diye
  işaretlenmiş bir paket de yok (paket adları kararı ayrı).
*/
function KrediSatiri({ kopruAcik, kredi }: { kopruAcik: boolean; kredi: Awaited<ReturnType<typeof arvolabKrediDurumu>> }) {
  const durum = krediDurumu(kopruAcik, kredi);
  const deger = durum.hal === "kapali"
    ? <span className="crm-table-sub">— · köprü yapılandırılmamış</span>
    : durum.hal === "okunamadi"
    ? <span className="crm-table-sub">— · ArvoLab&apos;dan okunamadı</span>
    : durum.hal === "sinirsiz"
    ? <span className="crm-table-title">Sınırsız</span>
    : <span className="crm-table-title">{sayi(durum.kalan)} / {sayi(durum.limit)}</span>;
  return (
    <dl className="kl-panel-alanlar">
      <div>
        <dt>Kalan AI kredisi</dt>
        <dd>{deger}</dd>
      </div>
      {durum.hal === "sinirsiz" || durum.hal === "sayi" ? (
        <div>
          <dt>Ek bakiye</dt>
          <dd><span className="crm-table-title">{sayi(kredi!.ekBakiye)}</span></dd>
        </div>
      ) : null}
    </dl>
  );
}

async function BireyselLisans({ supabase, aboneId }: { supabase: SupabaseClient; aboneId: string }) {
  const { data, error } = await supabase.from("product_subscribers")
    .select("product,status,current_period_end,trial_ends_at,created_at").eq("id", aboneId).maybeSingle();
  if (error) return <KNot ton="uyari">Abone kaydı okunamadı ({error.message}).</KNot>;
  const a = data as { product: string; status: string; current_period_end: string | null; trial_ends_at: string | null; created_at: string } | null;
  if (!a) return <KBos baslik="Abone kaydı bulunamadı" aciklama="Kayıt silinmiş ya da artık erişilebilir değil." />;
  return <>
    <KListe>
      <KOge simge={PRODUCTS.find((x) => x.code === a.product)?.badge ?? null} baslik={productName(a.product as ProductCode)}
        alt={a.status === "trialing" ? `deneme ${tarih(a.trial_ends_at)}` : a.current_period_end ? `dönem sonu ${tarih(a.current_period_end)}` : "dönem yok"}
        durum={{ etiket: productLicenseLabels[a.status] ?? a.status, ton: LISANS_TONU[a.status] ?? "neutral" }} />
    </KListe>
    {/* Bireysel abonenin ArvoLab bakiyesi KURUM kimliğiyle okunuyor
        (arvoos_ai_kredi_durumu); abonenin kurumu yok, yani köprüden
        okunacak bir bakiye de yok. Boş bir "0" yazmak yanlış olurdu. */}
    {a.product === "arvolab" ? (
      <KNot>Bireysel abonenin kalan AI kredisi köprüden okunamıyor: ArvoLab&apos;ın bakiye işlevi kurum kimliği alıyor.</KNot>
    ) : null}
  </>;
}

/* ---------- Ödemeler (finans) ---------- */

async function OdemeBolumu({ supabase, kayit }: { supabase: SupabaseClient; kayit: Kayit }) {
  if (kayit.aboneId) {
    const { data, error } = await supabase.from("subscriber_payments")
      .select("id,amount,currency,provider,paid_at,created_at,period_start,period_end")
      .eq("subscriber_id", kayit.aboneId).order("created_at", { ascending: false }).limit(10);
    if (error) return <KNot ton="uyari">Abone ödemeleri okunamadı ({error.message}) — &quot;ödeme yok&quot; demek değil.</KNot>;
    const satirlar = (data ?? []) as { id: string; amount: number; currency: string | null; provider: string | null; paid_at: string | null; created_at: string }[];
    if (!satirlar.length) return <KBos baslik="Ödeme kaydı yok" aciklama="Bireysel abonelerin kart ödemeleri burada listelenir." />;
    return <KListe>
      {satirlar.map((o) => (
        <KOge key={o.id} baslik={paraYaz(o.amount, o.currency)}
          alt={[o.provider, tarihSaat(o.paid_at ?? o.created_at)].filter(Boolean).join(" · ")} />
      ))}
    </KListe>;
  }

  /*
    SAYIM SINIRLI LİSTEDEN DEĞİL (AGENTS.md · check:rakamlar). İlk
    sürüm "onay bekleyen"i `.limit(10)` ile çekilmiş listede
    sayıyordu: onuncu ödemeden sonrası sessizce eksilirdi. Sayı artık
    veritabanından (`head: true`), liste yalnızca son ONU gösteriyor.

    ONAYLANAN TOPLAMI ÇEKMECEDE YOK: sınırlı bir listenin toplamı
    "toplam tahsilat" sanılır. Gerçek toplam müşteri kartının
    şeridinde ve o da finans yetkisine bağlı.
  */
  const [{ data, error }, { count: bekleyen, error: sayimHatasi }] = await Promise.all([
    supabase.from("organization_payment_requests")
      .select("id,amount,currency,status,product,created_at,reviewed_at,payment_method")
      .eq("organization_id", kayit.kurumId!).order("created_at", { ascending: false }).limit(10),
    supabase.from("organization_payment_requests")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", kayit.kurumId!).eq("status", "pending"),
  ]);
  if (error) return <KNot ton="uyari">Ödemeler okunamadı ({error.message}) — &quot;ödeme yok&quot; demek değil.</KNot>;
  const odemeler = (data ?? []) as { id: string; amount: number; currency: string | null; status: string; product: string | null; created_at: string; reviewed_at: string | null; payment_method: string | null }[];

  return <>
    {/* Sayım okunamadıysa kutu çizilmiyor: "0 bekliyor" demek, onay
        bekleyen bir dekontu yok saymaktır. */}
    {!sayimHatasi && bekleyen ? (
      <dl className="kl-panel-alanlar">
        <div><dt>Onay bekleyen</dt><dd><span className="k-ios-eksik">{sayi(bekleyen)}</span></dd></div>
      </dl>
    ) : null}
    {odemeler.length ? (
      <KListe>
        {odemeler.map((o) => {
          const d = ODEME_DURUMU[o.status] ?? { ad: o.status, ton: "neutral" as const };
          return (
            /* Avatar YOK: durum sağdaki rozette zaten yazıyor ve
               "Onay bekliyor"un baş harfleri ("OB") hiçbir şey
               söylemiyordu. */
            <KOge key={o.id} baslik={paraYaz(o.amount, o.currency)}
              alt={[o.product ? productName(o.product as ProductCode) : null, tarihSaat(o.reviewed_at ?? o.created_at)].filter(Boolean).join(" · ")}
              durum={{ etiket: d.ad, ton: d.ton }} />
          );
        })}
      </KListe>
    ) : <KBos baslik="Ödeme kaydı yok" aciklama="Dekont bildirimleri ve kart ödemeleri burada listelenir." />}
  </>;
}

/* Birimi çözülemeyen tutar YAZILMIYOR: rakamı ₺ sanmaktansa görünmesin. */
function paraYaz(tutarDegeri: number, birimKodu: string | null): string {
  const birim = paraBirimiCoz(birimKodu ?? "TRY");
  return birim ? para(Number(tutarDegeri ?? 0), birim) : "Birim tanımsız";
}

/* ---------- Hareketler (konsol etkinlik kütüğü) ---------- */

async function HareketBolumu({ kayit }: { kayit: Kayit }) {
  const admin = createAdminClient();
  if (!admin) return <KNot ton="uyari">Sunucu anahtarı tanımlı olmadığı için etkinlik kütüğü okunamıyor — &quot;hareket yok&quot; demek değil.</KNot>;
  const { data, error } = await admin.from("activity_logs")
    .select("id,action,entity_type,created_at,metadata")
    .eq("organization_id", kayit.kurumId!).order("created_at", { ascending: false }).limit(12);
  if (error) return <KNot ton="uyari">Etkinlik kütüğü okunamadı ({error.message}) — &quot;hareket yok&quot; demek değil.</KNot>;
  const satirlar = (data ?? []) as { id: string | number; action: string; entity_type: string; created_at: string; metadata: Record<string, unknown> | null }[];
  if (!satirlar.length) return <KBos baslik="Etkinlik kaydı yok" aciklama="Kurumun panelinde yapılan işlemler burada görünür." />;
  return <>
    <KListe>
      {satirlar.map((h) => {
        /* Cümle KARTTAKİYLE AYNI yerden (lib/konsol-degisiklik): iki
           ekran aynı kaydı iki ayrı cümleyle yazarsa hangisinin doğru
           olduğu belli olmaz. */
        const c = konsolKaydiCumlesi(h);
        return (
          /* Avatar yok: olayın baş harfleri bir kimlik değil. */
          <KOge key={String(h.id)} baslik={c.olay}
            alt={c.ayrinti ?? "konsoldan"}
            deger={tarihSaat(h.created_at)} />
        );
      })}
    </KListe>
  </>;
}
