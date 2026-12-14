/*
  DOÇENTLİK ADAY FORMU · KVKK AYDINLATMA METNİ (14.12.2026, 20261214175317).

  KVKK m.10'un saydığı başlıklar: veri sorumlusu, işleme amacı, hukuki
  sebep, toplama yöntemi, aktarım (kime, hangi amaçla) ve ilgili kişinin
  m.11 hakları. Metni KURUM yazar ve onaylar; buradaki şablon yalnızca
  başlangıç taslağıdır ve onaylanmadan adaya gösterilmez. Veritabanı her
  bölüm için 10–4000 karakter ister (docentlik_aydinlatma_kaydet).

  Açık rıza AYRI: aydınlatmayı okumak rıza vermek değildir ve rıza başka
  bir beyana (doğruluk beyanı) bağlanmaz. Kurum açık rıza metni yazmazsa
  formda rıza istenmez (işleme sözleşmenin ifasına dayanıyorsa rıza
  gerekmez).

  Saf modül: tests/unit/docentlik-aydinlatma.test.ts.
*/

export const AYDINLATMA_BOLUMLERI = [
  ["veri_sorumlusu", "Veri sorumlusu"],
  ["amac", "Kişisel verilerinizin işlenme amacı"],
  ["hukuki_sebep", "Hukuki sebep"],
  ["toplama_yontemi", "Toplama yöntemi"],
  ["aktarim", "Aktarım"],
  ["haklar", "Haklarınız"],
] as const;
export type AydinlatmaBolumu = (typeof AYDINLATMA_BOLUMLERI)[number][0];
export type AydinlatmaMetni = Record<AydinlatmaBolumu, string>;

export const BOLUM_EN_KISA = 10;
export const BOLUM_EN_UZUN = 4000;
export const RIZA_EN_UZUN = 2000;

/** Kurumun ilk taslağı. Kurum kendi unvanı, adresi ve başvuru kanalıyla düzenleyip onaylar. */
export function aydinlatmaSablonu(kurum: { ad: string; unvan?: string | null }): AydinlatmaMetni {
  const unvan = (kurum.unvan ?? "").trim() || kurum.ad;
  return {
    veri_sorumlusu: `${unvan} (“Kurum”), 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında veri sorumlusudur. Adres ve iletişim: [kurumun adresi ve KVKK başvuru e-postası].`,
    amac: "Doçentlik başvurunuzun ön değerlendirmesini yapmak, ÜAK kriterlerine göre beyana dayalı ön puan ve uzman değerlendirmesi hazırlamak, eksik bilgi ve belgeler için sizinle iletişim kurmak ve danışmanlık hizmetini yürütmek.",
    hukuki_sebep: "KVKK m.5/2-c: bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olması (danışmanlık hizmeti); m.5/2-f: veri sorumlusunun meşru menfaati (değerlendirme kaydının saklanması). Açık rıza gerektiren bir işleme varsa formda ayrıca sorulur.",
    toplama_yontemi: "Bu çevrim içi formda yazdığınız bilgiler ve yüklediğiniz belgeler; elektronik ortamda, otomatik olmayan yollarla (uzmanın incelemesi) ve kısmen otomatik yollarla (ön puan hesabı) toplanır. Ad ve e-posta, danışmanınızın açtığı talep kaydından gelir ve formda yeniden sorulmaz.",
    aktarim: "Bilgileriniz yalnızca Kurum içinde danışmanınız ve değerlendirmeyi yapan uzmanlarla paylaşılır. Yapay zekâ hizmetine kişisel verileriniz ve belgeleriniz GÖNDERİLMEZ; yalnızca ÜAK'ın yayımladığı kriter belgesi işlenir. Kanunen yetkili kurumlara talep hâlinde aktarım yapılabilir.",
    haklar: "KVKK m.11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, amacına uygun kullanılıp kullanılmadığını öğrenme, aktarıldığı üçüncü kişileri bilme, eksik/yanlış işlenmişse düzeltilmesini, silinmesini ya da yok edilmesini isteme, itiraz etme ve zararın giderilmesini talep etme haklarına sahipsiniz. Başvurularınızı [KVKK başvuru e-postası] adresine iletebilirsiniz.",
  };
}

export type AydinlatmaOkuma = { metin: AydinlatmaMetni; acikRiza: string | null; sorunlar: string[] };

/** Panel formu: `aydinlatma_<bölüm>` ve `acik_riza` alanları. */
export function aydinlatmaFormunuOku(al: (ad: string) => string | null): AydinlatmaOkuma {
  const sorunlar: string[] = [];
  const metin = Object.fromEntries(AYDINLATMA_BOLUMLERI.map(([k, ad]) => {
    const v = (al(`aydinlatma_${k}`) ?? "").replace(/\r\n/g, "\n").trim();
    if (v.length < BOLUM_EN_KISA) sorunlar.push(`“${ad}” bölümünü yazın (en az ${BOLUM_EN_KISA} karakter).`);
    if (v.length > BOLUM_EN_UZUN) sorunlar.push(`“${ad}” en çok ${BOLUM_EN_UZUN} karakter olabilir.`);
    if (/\[[^\]]+\]/.test(v)) sorunlar.push(`“${ad}” bölümündeki köşeli parantezli yer tutucuyu kurumun bilgisiyle değiştirin.`);
    return [k, v];
  })) as AydinlatmaMetni;
  const riza = (al("acik_riza") ?? "").replace(/\r\n/g, "\n").trim();
  if (riza.length > RIZA_EN_UZUN) sorunlar.push(`Açık rıza metni en çok ${RIZA_EN_UZUN} karakter olabilir.`);
  return { metin, acikRiza: riza || null, sorunlar };
}

/** Veritabanından gelen jsonb'yi okur; eksik bölüm varsa null (adaya yarım metin gösterilmez). */
export function aydinlatmaMetniMi(x: unknown): AydinlatmaMetni | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  for (const [k] of AYDINLATMA_BOLUMLERI) if (typeof o[k] !== "string" || !(o[k] as string).trim()) return null;
  return Object.fromEntries(AYDINLATMA_BOLUMLERI.map(([k]) => [k, (o[k] as string).trim()])) as AydinlatmaMetni;
}
