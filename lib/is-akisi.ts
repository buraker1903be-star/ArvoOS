import { OPERASYONCU_ROLE, PERMISSION_ROLES } from "./role-permissions";

/*
  İŞ AKIŞI TASLAĞI, SÜRÜMÜ VE HİZMETE ÖZEL ALANLAR (12.12.2026,
  20261212235711). Saf modül: Next/Supabase'e dokunmaz, birim testi
  tests/unit/is-akisi.test.ts.

  Akışın görevi: sıra, aşama, ad, SORUMLU ROL, HEDEF SÜRE ve ZORUNLU.
  Hedef süre görevin kendi süresi (gün); termin günü (day_offset) bunlardan
  türetilir — başlangıç + o göreve kadarki sürelerin toplamı. Eskiden
  ekranda yalnızca "başlangıçtan kaç gün sonra" yazılıyordu: bir görevin
  süresini uzatmak sonraki bütün satırların gününü elle kaydırmayı
  gerektiriyordu. day_offset sütunu kaldı, çünkü işin görevleri hâlâ ondan
  tarih alıyor (add_standard_operation_steps) ve eski kayıtlar onu taşıyor.
*/

export const SORUMLU_ROLLER: readonly { key: string; label: string }[] = [
  { key: "owner", label: "Kurum Sahibi" },
  ...PERMISSION_ROLES.map((r) => ({ key: r.key as string, label: r.label as string })),
];
const ROL_KUMESI = new Set(SORUMLU_ROLLER.map((r) => r.key));
export const sorumluRolMu = (deger: unknown): deger is string => typeof deger === "string" && ROL_KUMESI.has(deger);
export const sorumluRolAdi = (rol: string | null | undefined) => (rol ? SORUMLU_ROLLER.find((r) => r.key === rol)?.label ?? null : null);
/** Seçilmezse görev Operasyon Personeli'ne düşmez; rol boş kalır. Sabit yalnızca öneri için. */
export const ONERILEN_ROL = OPERASYONCU_ROLE;

export const HEDEF_SURE_EN_COK = 365;

/** Sürelerden termin günleri: süresi boş görev tarihsiz kalır ve sırayı ilerletmez. */
export function surelerdenGunler(sureler: readonly (number | null)[]): (number | null)[] {
  let toplam = 0;
  return sureler.map((sure) => {
    if (sure === null) return null;
    toplam += sure;
    return toplam;
  });
}

/**
 * Eski kayıtların (yalnızca termin günü olan) süresi: bir önceki tarihli
 * görevden farkı. Sıra dışı bir gün (öncekinden küçük) 0 sayılır; ekranda
 * görünen süre kaydedildiğinde günler sıralı hâle gelir.
 */
export function gunlerdenSureler(gunler: readonly (number | null)[]): (number | null)[] {
  let onceki = 0;
  return gunler.map((gun) => {
    if (gun === null) return null;
    const sure = Math.max(0, gun - onceki);
    onceki = Math.max(onceki, gun);
    return sure;
  });
}

/** Taslak satırında gösterilecek süre: kayıtlı süre, yoksa günden türetilen. */
export function gosterilecekSureler(satirlar: readonly { day_offset: number | null; hedef_sure_gun: number | null }[]): (number | null)[] {
  const turetilen = gunlerdenSureler(satirlar.map((s) => s.day_offset));
  return satirlar.map((s, i) => s.hedef_sure_gun ?? turetilen[i]);
}

export type AkisAdimi = {
  code: string; title: string; phase_title: string | null; sort_order: number;
  day_offset: number | null; hedef_sure_gun: number | null; sorumlu_rol: string | null; zorunlu: boolean;
};

const normal = (a: Partial<AkisAdimi>) => ({
  code: a.code ?? "", title: a.title ?? "", phase_title: a.phase_title ?? null, sort_order: a.sort_order ?? 0,
  day_offset: a.day_offset ?? null, hedef_sure_gun: a.hedef_sure_gun ?? null, sorumlu_rol: a.sorumlu_rol ?? null, zorunlu: Boolean(a.zorunlu),
});

/**
 * Taslak son yayımlanan sürümden farklı mı? Yayın işlevi aynı alanları
 * karşılaştırıp aynı taslağı reddediyor; ekran "yayımlanmamış değişiklik"
 * rozetini buradan gösterir. Hiç yayın yoksa ve taslak doluysa fark var.
 */
export function taslakFarkliMi(taslak: readonly Partial<AkisAdimi>[], yayimlanan: readonly Partial<AkisAdimi>[] | null): boolean {
  if (!yayimlanan) return taslak.length > 0;
  if (taslak.length !== yayimlanan.length) return true;
  const sirali = (l: readonly Partial<AkisAdimi>[]) => [...l].map(normal).sort((x, y) => x.sort_order - y.sort_order || x.code.localeCompare(y.code));
  return JSON.stringify(sirali(taslak)) !== JSON.stringify(sirali(yayimlanan));
}

/* ---- Hizmete özel alanlar ---- */

export const HIZMET_ALAN_TURLERI: readonly { key: string; label: string }[] = [
  { key: "metin", label: "Metin" },
  { key: "sayi", label: "Sayı" },
  { key: "tarih", label: "Tarih" },
  { key: "secim", label: "Seçim listesi" },
  { key: "onay", label: "Onay kutusu" },
];
export const hizmetAlanTuruAdi = (tur: string) => HIZMET_ALAN_TURLERI.find((t) => t.key === tur)?.label ?? tur;
export const HIZMET_ALANI_EN_COK = 20;
export const SECENEK_EN_COK = 20;

export type HizmetAlani = { id: string; etiket: string; tur: string; secenekler: string[]; zorunlu: boolean; sira: number };

const temiz = (s: string) => s.replace(/\s+/g, " ").trim();

/** Ayarlar'daki "alan ekle" formu: tanımı denetler, seçenekleri satır satır ya da virgülle ayırır. */
export function alanTanimiDenetle(ham: { etiket: string; tur: string; secenekler: string; zorunlu: boolean }, mevcut: readonly { etiket: string }[]):
  { etiket: string; tur: string; secenekler: string[]; zorunlu: boolean } | { hata: string } {
  const etiket = temiz(ham.etiket);
  if (etiket.length < 2 || etiket.length > 80) return { hata: "Alan adı 2–80 karakter olmalı." };
  if (!HIZMET_ALAN_TURLERI.some((t) => t.key === ham.tur)) return { hata: "Geçersiz alan türü." };
  if (mevcut.length >= HIZMET_ALANI_EN_COK) return { hata: `Bir hizmete en fazla ${HIZMET_ALANI_EN_COK} alan eklenebilir.` };
  const k = etiket.toLocaleLowerCase("tr-TR");
  if (mevcut.some((m) => m.etiket.toLocaleLowerCase("tr-TR") === k)) return { hata: `“${etiket}” alanı bu hizmette zaten var.` };
  let secenekler: string[] = [];
  if (ham.tur === "secim") {
    const gorulen = new Set<string>();
    for (const parca of ham.secenekler.split(/[\n,]/)) {
      const s = temiz(parca).slice(0, 80);
      if (s && !gorulen.has(s.toLocaleLowerCase("tr-TR"))) { gorulen.add(s.toLocaleLowerCase("tr-TR")); secenekler.push(s); }
    }
    if (secenekler.length < 2) return { hata: "Seçim listesi en az iki seçenek ister." };
    if (secenekler.length > SECENEK_EN_COK) return { hata: `En fazla ${SECENEK_EN_COK} seçenek yazılabilir.` };
  } else secenekler = [];
  return { etiket, tur: ham.tur, secenekler, zorunlu: ham.zorunlu };
}

export type AlanYaniti = { alan_id: string; etiket: string; tur: string; zorunlu: boolean; deger: string | number | boolean | null };

/**
 * Yeni iş formunda girilen değerler → işe yazılacak anlık görüntü.
 * `oku(id)` formdan ham değeri verir. Zorunluluk ve tür burada (sunucuda)
 * denetlenir; ekrandaki `required` yalnızca kolaylık.
 */
export function alanYanitlariniOku(alanlar: readonly HizmetAlani[], oku: (id: string) => string | null): { yanitlar: AlanYaniti[] } | { hata: string } {
  const yanitlar: AlanYaniti[] = [];
  const eksik: string[] = [];
  for (const alan of [...alanlar].sort((a, b) => a.sira - b.sira)) {
    const ham = temiz(oku(alan.id) ?? "");
    let deger: AlanYaniti["deger"] = null;
    if (alan.tur === "onay") {
      deger = ["on", "true", "1"].includes(ham);
      if (alan.zorunlu && !deger) eksik.push(alan.etiket);
    } else if (!ham) {
      if (alan.zorunlu) eksik.push(alan.etiket);
    } else if (alan.tur === "sayi") {
      const n = Number(ham.replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n)) return { hata: `“${alan.etiket}” bir sayı olmalı.` };
      deger = n;
    } else if (alan.tur === "tarih") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ham)) return { hata: `“${alan.etiket}” geçerli bir tarih olmalı.` };
      deger = ham;
    } else if (alan.tur === "secim") {
      if (!alan.secenekler.includes(ham)) return { hata: `“${alan.etiket}” için listedeki seçeneklerden birini seçin.` };
      deger = ham;
    } else {
      if (ham.length > 300) return { hata: `“${alan.etiket}” en çok 300 karakter olabilir.` };
      deger = ham;
    }
    yanitlar.push({ alan_id: alan.id, etiket: alan.etiket, tur: alan.tur, zorunlu: alan.zorunlu, deger });
  }
  if (eksik.length) return { hata: `Zorunlu alanlar eksik: ${eksik.join(", ")}` };
  return { yanitlar };
}

/** İş detayında gösterim. */
export function alanDegeriYazisi(y: Pick<AlanYaniti, "tur" | "deger">): string {
  if (y.deger === null || y.deger === "") return "—";
  if (y.tur === "onay") return y.deger ? "Evet" : "Hayır";
  if (y.tur === "sayi" && typeof y.deger === "number") return y.deger.toLocaleString("tr-TR");
  if (y.tur === "tarih" && typeof y.deger === "string") {
    const [yil, ay, gun] = y.deger.split("-");
    return `${gun}.${ay}.${yil}`;
  }
  return String(y.deger);
}

/*
  TEK AKIŞ SEÇME KURALI (13.12.2026, 20261213102346). Yeni iş formu, CRM
  talep formu ve operasyona devir aynı kuralı kullanır; asıl uygulayan
  veritabanı (private.arvo_workflow_turu_devral → public.is_akisi_secimi),
  bu ikizi yalnızca ekranın önceden doğru şeyi söylemesi için. İki tarafı
  aynı örnek tablosu sınar: tests/fixtures/akis-secimi.json (birim testi +
  tests/db/hizmet-devri.test.mjs).

  - Hizmete bağlı aktif akış varsa iş O akışla açılır; seçilmiş tür bunu
    ezmez. Akışın yayımlanmış sürümü yoksa iş açılmaz (`engel`): eskiden
    iş taslaktan açılıyordu ve yayımlanmamış bir düzenleme işe iniyordu.
  - Bağlı akış yoksa seçilen tür (boşsa öntanımlı) ve eski davranış.
  - Eşleşme calismaTuruBul ile aynı (Türkçe büyük/küçük harf, baş/son
    boşluk duyarsız); birden çok akış aynı hizmeti taşırsa kodu alfabetik
    ilk olan — veritabanı da öyle sıralıyor, liste sırası değil.
*/
export type AkisTuru = { code: string; name: string; is_default?: boolean | null; is_active?: boolean | null; hizmet_turleri?: readonly string[] | null };
export type AkisSecimi = { tur: string | null; hizmetAkisi: boolean; yayinda: boolean; akisAdi: string | null; engel: string | null };

const hizmetAnahtari = (deger: string | null | undefined) => (deger ?? "").trim().toLocaleLowerCase("tr");

export function akisYayimlanmadiMesaji(hizmet: string, akis: string): string {
  return `“${hizmet}” hizmetinin iş akışı (“${akis}”) henüz yayımlanmadı. Taslaktan görev üretilmez; Kurum Sahibi ya da Yönetici akışı Ayarlar → İş Akışları'ndan yayımlamalı.`;
}

export function akisSec(girdi: { hizmet: string | null | undefined; secilenTur: string | null | undefined; turler: readonly AkisTuru[]; yayimlananlar: Iterable<string> }): AkisSecimi {
  const yayinda = new Set(girdi.yayimlananlar);
  const ara = hizmetAnahtari(girdi.hizmet);
  const bagli = ara
    ? [...girdi.turler]
        .filter((t) => t.is_active !== false && (t.hizmet_turleri ?? []).some((h) => hizmetAnahtari(h) === ara))
        .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))[0] ?? null
    : null;
  const tur = bagli?.code ?? ((girdi.secilenTur ?? "").trim() || null);
  const akisAdi = tur ? girdi.turler.find((t) => t.code === tur)?.name ?? null : null;
  const yayindaMi = tur !== null && yayinda.has(tur);
  return {
    tur,
    hizmetAkisi: Boolean(bagli),
    yayinda: yayindaMi,
    akisAdi,
    engel: bagli && !yayindaMi ? akisYayimlanmadiMesaji((girdi.hizmet ?? "").trim(), bagli.name) : null,
  };
}
