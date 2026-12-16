import "server-only";
import { FAALIYET_ALANLARI, INDEKSLER, TEMEL_ALANLAR, YAYIN_DURUMLARI, YAYIN_TURLERI } from "./beyan";
import type { SayfaOkumasi } from "./puan";
import { sayfaRaporuOku } from "./sayfa-kapsami";
import { sayfaSusunuAyikla, temelAlanAdi } from "./uak-belge";

/*
  ArvoAI · ÜAK PDF'İNDEN KRİTER TASLAĞI (14.12.2026). Yüklenen ÜAK
  belgelerinin SAYFA SAYFA metni modele verilir; model kriter setini
  (lib/docentlik/puan.ts → KriterKurallari) her kural için
  {url, sayfa, bent, alıntı} kaynağıyla döndürür. Modelin söylediğine
  güvenilmez: çağıran taslağı kaynak denetiminden geçirir
  (lib/docentlik/kaynak-denetimi.ts), alıntısı gösterilen sayfada
  geçmeyen ya da sayısı alıntıda olmayan kural ekranda işaretlenir ve set
  bu hâlde onaylanamaz. Taslak HER ZAMAN taslaktır; puanlamaya yalnızca
  atanmış kriter onay uzmanının onayından sonra girer.

  Model çağrısı Anthropic Messages API'sine doğrudan HTTP ile: depoda SDK
  yok ve bu ortamda paket kurulumu kapalı (SDK eklenince buradaki fetch
  onunla değiştirilmeli). Yapılandırılmış çıktı (output_config.format)
  KULLANILMIYOR: koşul ölçütü (Olcut) özyinelemeli ve JSON şeması
  özyinelemeyi desteklemiyor; yanıt JSON metni olarak alınır ve
  ayrıştırılır, şekli kurallariDenetle ile denetlenir.

  Ortam: ARVOAI_ANTHROPIC_API_KEY (yoksa ANTHROPIC_API_KEY). Anahtar
  yoksa özellik KAPALI görünür ve nedeni ekranda yazar (AGENTS.md: eksik
  değişken uygulamayı düşürmez). Önizlemede bu modül
  scripts/onizleme/docentlik-arvoai.ts ile değişir (kayıtlı yanıt).
*/

export type ArvoaiBelgesi = { url: string; ad: string; sha256: string; sayfalar: string[] };
/*
  `kimlik` (15.12.2026): modelin belgeden okuduğu temel alan, tablo no ve
  dönem önerisi. Çağıran bunu PDF metninden deterministik okunanla
  (lib/docentlik/uak-belge.ts) karşılaştırır; farklıysa çelişki gösterir,
  dönemi ise modelden ASLA kesin almaz (kanıt alıntısı sayfada yoksa yok sayar).
*/
export type ArvoaiKimligi = { temel_alan: string | null; tablo_no: number | null; donem: string | null; donem_alinti: string | null };
/* `sayfalar` (15.12.2026): modelin sayfa sayfa raporu (ne okudu, neyi okuyamadı); lib/docentlik/sayfa-kapsami.ts. */
export type ArvoaiSonucu = { kurallar: unknown; kimlik: ArvoaiKimligi | null; saglayici: string; model: string | null; sayfalar: SayfaOkumasi[] };

const MODEL = "claude-opus-5-5";
const anahtar = () => process.env.ARVOAI_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || "";

export function arvoaiDurumu(): { acik: boolean; saglayici: string; neden: string | null } {
  return anahtar()
    ? { acik: true, saglayici: `ArvoAI · ${MODEL}`, neden: null }
    : { acik: false, saglayici: "ArvoAI", neden: "ArvoAI yapılandırılmadı (ARVOAI_ANTHROPIC_API_KEY tanımlı değil); taslak elle JSON olarak girilebilir." };
}

const liste = (l: readonly (readonly [string, string])[]) => l.map(([k, a]) => `${k} (${a})`).join(", ");

/*
  Genel kuralın kaynağı (15.12.2026): eskiden istem yalnızca "her kural
  bir kaynak taşır" diyordu; gerçek koşuda (Eğitim Bilimleri Tablo 1)
  "tek bölüm" kuralı s. 1'deki genel hüküm yerine Madde 4'ün kendi
  cümlesine bağlandı. İstem artık kapsamı belgenin tamamı olan hükmü
  ister; uymazsa kaynak-denetimi.ts → genelKapsamiDenetle "belirsiz"
  işaretler.
*/
const SISTEM = `Sen ArvoAI'sın: ÜAK (Üniversitelerarası Kurul) doçentlik başvuru şartları belgesini yapılandırılmış bir kriter setine çeviren bir veri çıkarma aracısın.

KESİN KURALLAR
- Yalnızca belgede YAZAN değerleri kullan. Metinde olmayan hiçbir sayı, madde ya da koşul yazma; emin olmadığın satırı atla.
- HER kural bir "kaynak" taşır: {"url": belgenin adresi, "sayfa": sayfa numarası (1'den başlar, "--- SAYFA n ---" işaretine göre), "bent": "Madde 3 a" gibi bent etiketi, "alinti": o sayfadan BİREBİR kopyalanmış 20–300 karakterlik metin}. Alıntı kuralın BÜTÜN sayılarını içermeli: birden çok puan taşıyan kuralda (ör. "atif": a–d bentlerinin dört puanı) bütün bent satırlarını alıntıla, yalnız ilkini değil.
- Alıntı, kuralın sayısını (puan, tavan, asgari) içermeli ve sayfada harfi harfine geçmeli; satır sonlarını tek boşlukla birleştir, başka hiçbir şeyi değiştirme. Sayı başka sayfadaysa (ör. madde tavanı bir sonraki sayfada) o sayfayı göster.
- Değeri metinden kesin okuyamıyorsan (tablo sütunu kaymış, iki okuma mümkün, sayı belirsiz) kuralı yine yaz ama kaynağına "belirsiz": "kısa neden" ekle; uzman bu satırı ayrıca inceler. Tahminini kesinmiş gibi yazma.

- Belgede aynı kural iki farklı değerle geçiyorsa (ör. iki belge farklı puan veriyor) kuralı yaz ve kaynağına "celiski": "iki değer ve yerleri" ekle.
- Belgenin TAMAMINA uygulanan genel kurallar ("genel.tek_bolum", "genel.tez_yayinlari", "ortak_yazarlik"): kaynak, kapsamı belgenin tamamı olarak AÇIKÇA yazan hükümdür; çoğunlukla tablonun başındaki başvuru şartları metnindedir (ör. "Her çalışma, Tablo 1'de sadece bir bölümde puanlandırılır."). Bent etiketi "Genel" ya da "Başvuru Şartları" olsun. Bir maddenin içindeki benzer cümleyi ("Bu madde kapsamında …", "aynı kitaptaki bölümlerden sadece biri") genel kuralın kaynağı YAPMA: o cümle yalnız o maddenin kuralıdır, gerekiyorsa "desteklenmeyen"e kendi kaynağıyla yazılır. Kapsamı belgenin tamamı olarak yazan bir hüküm bulamazsan ya da bulduğun hükmün kuralı doğrudan desteklediğinden emin değilsen, kuralı yine yaz ama kaynağına "belirsiz": "kapsamı belgenin tamamı olarak açıkça yazmıyor" ekle.
- BELGENİN TAMAMINI işle: her sayfayı, her tabloyu, her dipnotu (*, **), kısaltma ve tanım listesini, genel hükümleri. Her sayfa için "sayfalar" listesine bir satır yaz: ne içerdiği ve okuyamadığın ya da anlamını kesinleştiremediğin hükümler ("belirsiz": birebir alıntı + kısa neden + varsa maddesi "m4" + hükmün nitelediği kuralın yeri "yer"). "yer" şunlardan biri: "kosul:<kosul kodu>" (bir başvuru koşulunu niteliyorsa), "genel:<genel kural adı>" (ör. "genel:aday_istisnasi"), "faaliyet:<alan>", "atif", "madde:<kod>"; hangi kurala ait olduğunu bilmiyorsan "yer" yazma. Okuyamadığın bir hükmü atlama, tahminle kurala da çevirme: "belirsiz"e yaz.
- Aşağıdaki kısıt ve istisnalar puan motorunda VAR; belgede geçiyorsa "desteklenmeyen"e DEĞİL buraya, kaynağıyla yaz:
  · "Yabancı uyruklu / yurt dışı denklik adayı için bir koşulun yerine başka ölçüt" → genel.aday_istisnasi {"kosul": koşul kodu, "aday_turleri": ["yabanci","denklik"], "olcut": istisnanın ÖLÇÜTÜ (asıl ölçütün yerine geçen hâli; motor asıl VEYA istisna diye bakar)}
  · "Ders kitabı puanlanmaz" ve/veya "aynı kitaptaki bölümlerden yalnızca biri" → genel.kitap_kisitlari {"maddeler": [hangi maddelerde], "ders_kitabi_haric": true|false, "ayni_kitap_tek_bolum": true|false}
  · "Aynı bilimsel toplantıda sunulan en fazla bir çalışma" → genel.ayni_toplanti_tek {"maddeler": [...]}
  · "Kendi eserlerine atıf sayılmaz", "aynı yayındaki birden çok atıf tek sayılır" → genel.atif_sayimi {"kendi_haric": true, "ayni_yayin_tek": true}
  · "İkinci/eş danışman puanın yarısını alır" → genel.es_danisman {"carpan": 0.5} (asıl danışman faaliyetleri doktora_tez / yl_tez; eş danışman için AYRI faaliyet satırı YAZMA)
  · "Doktora sonrası en az N yıl kadrolu … P puan almış sayılır" → genel.kadro_yili {"madde", "asgari_yil": N, "puan": P}
  · "Doktora eğitimini tamamladıktan sonra" verilen dersler (Eğitim-Öğretim maddesinin başı) → genel.ders_doktora_sonrasi {"madde": "m9"} (aday formu ders sorularını yalnız doktora sonrası için sorar; motor böylece uygular)
  · "Patentlerde puan kişi sayısına bölünür" → genel.patent_kisi_bolme {"alanlar": [bölünen faaliyet alanları]}
  · "Üç veya daha çok ansiklopedi maddesi bir kitap bölümü kabul edilir" → genel.ansiklopedi {"madde": "m4", "adet": 3} (yayın türü "ans" = ansiklopedi maddesi; bölüm, ansiklopedinin indeksine göre bölüm satırıyla puanlanır)
  · "Yıllık programlarda iki farklı yılda ders" → faaliyet {"alan":"ders_yillik","blok":2,…}
  · Bir bendin yalnızca bir şartla kabul edildiği hükümler: "… YÖKSİS'e kayıtlı öğretim üyelerinin editör olduğu kitap kabul edilir" → o yayın satırına "sart": {"beyan":"editor_yoksis","kaynak":{…}}; "düzenleme komitesinde … akademisyen temsilcisi bulunması zorunludur" → "sart": {"beyan":"komite_temsilci","kaynak":{…}}
  · Tanım ve dipnotlar: "Yayımlanmış makale" tanımı → genel.yayimlanmis_tanimi (ve sayilan_durumlar buna göre), Q diliminin dipnotu → genel.q_tanimi {"aciklama": "…"}
- Puanı değiştirmeyen, uzman takdirine bağlı nitel şartlar (eserlerin bilim alanıyla ilgisi, kabul edilen sıralama kuruluşları listesi, patent tanımı gibi) → "nitel_sartlar" listesine kaynağıyla; bunları "desteklenmeyen"e YAZMA.
- Yukarıdakilerin hiçbirine uymayan ve puanı değiştiren kuralları başka bir kurala BENZETME: "desteklenmeyen" listesine kaynağıyla ve kod ön ekinde maddesiyle ("m13_x") yaz.
- Belgenin dönemi: yalnızca metinde açıkça yazıyorsa ("2027 Mart Dönemi") "kimlik.donem" alanına "YYYY-03" ya da "YYYY-10" ve "donem_alinti"ye o ifadeyi birebir yaz; yazmıyorsa ikisi de null. Dönem TAHMİN ETME.

ÇIKTI: yalnızca şu biçimde TEK bir JSON nesnesi, başka hiçbir metin yazma:
{
 "kimlik": {"temel_alan": "${TEMEL_ALANLAR.join(" | ")}" ya da null, "tablo_no": 1, "donem": "2027-03" ya da null, "donem_alinti": "…" ya da null},
 "maddeler": [{"kod":"m1","ad":"1. Uluslararası makale","tavan":null|sayı,"kaynak":{…},"not":"isteğe bağlı kısa not"}],
 "yayin_puanlari": [{"madde":"m1","puan":30,"ad":"SCIE/SSCI Q1 makale","turler":[yayın türleri],"indeksler":[indeksler],"q":["1"] (yalnızca Q dilimli satırlarda),"tezden":true (yalnızca tezden üretilmiş yayın maddesinde),"grup":"m3_gh" (yalnızca alt tavanlı bentlerde),"kaynak":{…}}],
 "grup_tavanlari": {"m3_gh": 5},
 "grup_tavan_kaynaklari": {"m3_gh": {…kaynak}},
 "ortak_yazarlik": {"kural":"esit"} ya da {"kural":"baslica","turler":["mak","der","vaka","not"],"iki_baslica":0.8,"iki_diger":0.5,"cok_baslica":0.5,"cok_diger_toplam":0.5,"kaynak":{…}},
 "sayilan_durumlar": ["yayinlandi"],
 "atif": {"madde":"m5","wos":3,"scopus":3,"bkci":2,"trd":2,"diger":1,"kaynak":{…}},
 "faaliyetler": [{"alan":"doktora_tez","madde":"m6","puan":5,"kaynak":{…}}, {"alan":"ders_yariyil","madde":"m9","puan":2,"blok":4,"kaynak":{…}}],
 "doktora_sonrasi_haric": ["m3"],
 "doktora_sonrasi_haric_kaynak": {…kaynak},
 "genel": {"tez_yayinlari": {"madde":"m3","kaynak":{…}}, "tek_bolum": {"kaynak":{…}}, "aday_istisnasi": {…}, "kitap_kisitlari": {…}, "ayni_toplanti_tek": {…}, "atif_sayimi": {…}, "es_danisman": {…}, "kadro_yili": {…}, "ders_doktora_sonrasi": {"madde":"m9","kaynak":{…}}, "patent_kisi_bolme": {…}, "ansiklopedi": {"madde":"m4","adet":3,"kaynak":{…}}, "yayimlanmis_tanimi": {"kaynak":{…}}, "q_tanimi": {"aciklama":"…","kaynak":{…}}} (yalnızca belgede olanlar),
 "nitel_sartlar": [{"kod":"bilim_alani","ad":"kısa ad","aciklama":"tek cümle","kaynak":{…}}],
 "desteklenmeyen": [{"kod":"m13_x","ad":"kısa ad","aciklama":"neden hesaplanamıyor","kaynak":{…}}],
 "sayfalar": [{"sayfa":1,"icerik":["genel_hukum","kural_tablosu","dipnot","tanim","kisaltma","bos"] (geçenler),"ozet":"bu sayfada ne var, tek cümle","belirsiz":[{"alinti":"birebir","neden":"neden okunamadı","madde":"m4","yer":"kosul:K6"}]}] (belgenin HER sayfası için bir satır),
 "kosullar": [{"kod":"K1","ad":"kısa ad","aciklama":"tek cümle","olcut":ÖLÇÜT,"eylem":"adaya kısa öneri","kaynak":{…}}]
}
ÖLÇÜT biçimleri: {"tur":"toplam","asgari":100} · {"tur":"doktora_sonrasi","asgari":90} · {"tur":"madde","madde":"m5","asgari":5,"donem":"sonra"|"tum"} · {"tur":"yayin_sayisi","asgari":3,"donem":"sonra"|"tum","suzgec":{"maddeler":["m1"],"indeksler":["scie"],"q":["1","2"],"turler":["mak"],"baslica":true}} · {"tur":"yayin_puani","asgari":30,"donem":"sonra","suzgec":{…aynı süzgeç}} (süzülen yayınların puan toplamı) · {"tur":"dil","asgari":55} · {"tur":"doktora_unvani"} · {"tur":"ve"|"veya","olcutler":[ÖLÇÜT,…]}

İZİNLİ DEĞERLER
- Yayın türleri: ${liste(YAYIN_TURLERI)}
- İndeksler: ${liste(INDEKSLER)}
- Yayın durumları: ${liste(YAYIN_DURUMLARI)}
- Faaliyet alanları: ${liste(FAALIYET_ALANLARI.filter(([k]) => !k.endsWith("_es")))}, ders_yariyil (dönemlik programda ders, blok: kaç yarıyıl), ders_yillik (yıllık programda ders, blok: kaç yıl), h5 (h-indeksi en az 5), yurtdisi (yurt dışı araştırma)
- Aday türleri (aday_istisnasi): yabanci (yabancı uyruklu), denklik (yurt dışı doçentlik denkliği)
Madde kodları m1, m2, … belgedeki madde numarasıyla; koşul kodları K1, K2, ….`;

function kullaniciMetni(temelAlan: string | null, belgeler: ArvoaiBelgesi[]): string {
  const govde = belgeler.map((b, i) =>
    `=== BELGE ${i + 1}: ${b.ad} · url: ${b.url} ===\n` + b.sayfalar.map((s, j) => `--- SAYFA ${j + 1} ---\n${sayfaSusunuAyikla(s)}`).join("\n")).join("\n\n");
  return `${temelAlan ? `Temel alan (PDF başlığından okundu): ${temelAlan}` : "Temel alan: belgeden oku"}\n\nAşağıdaki belgelerden kriter setini çıkar. Genel başvuru şartları (doktora unvanı, yabancı dil) kılavuzda olabilir; o kuralların kaynağı kılavuzun adresi olsun.\n\n${govde}`;
}

/* Yanıttaki ilk JSON nesnesi: model talimata rağmen başa/sona cümle eklerse diye. */
export function jsonNesnesi(metin: string): unknown {
  const bas = metin.indexOf("{"), son = metin.lastIndexOf("}");
  if (bas < 0 || son <= bas) throw new Error("ArvoAI yanıtında JSON bulunamadı.");
  try {
    return JSON.parse(metin.slice(bas, son + 1));
  } catch (e) {
    throw new Error("ArvoAI yanıtı geçerli bir JSON değil: " + (e instanceof Error ? e.message : String(e)));
  }
}

/*
  Modelin kimlik önerisi: tanınmayan değer null'a düşer (sessizce başka
  alana eşlenmez). Yazım farkı (şapka, büyük harf) tanınmama sayılmaz:
  model PDF'teki "Beşeri" yazımını aktarırsa eskiden null oluyor ve
  belgeyle "çelişki" gibi görünüyordu (16.12.2026).
*/
export function kimlikOku(v: unknown): ArvoaiKimligi | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const alan = typeof o.temel_alan === "string" ? temelAlanAdi(o.temel_alan) : null;
  const tablo = typeof o.tablo_no === "number" && Number.isInteger(o.tablo_no) && o.tablo_no > 0 && o.tablo_no < 40 ? o.tablo_no : null;
  const donem = typeof o.donem === "string" && /^\d{4}-(03|10)$/.test(o.donem) ? o.donem : null;
  const alinti = typeof o.donem_alinti === "string" && o.donem_alinti.trim() ? o.donem_alinti.trim().slice(0, 200) : null;
  return { temel_alan: alan, tablo_no: tablo, donem: donem && alinti ? donem : null, donem_alinti: donem ? alinti : null };
}

export async function kriterTaslagiCikar(girdi: { temelAlan: string | null; belgeler: ArvoaiBelgesi[] }): Promise<ArvoaiSonucu> {
  const key = anahtar();
  if (!key) throw new Error(arvoaiDurumu().neden!);
  const yanit = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      // Güvenlik sınıflandırıcısı reddederse aynı istek sunucu tarafında yedek modelle yeniden çalışır.
      "anthropic-beta": "server-side-fallback-2026-07-01",
    },
    body: JSON.stringify({
      model: MODEL,
      // 15.12.2026: sayfa raporu ve yeni kural türleriyle yanıt uzadı (32 000 sınırına yaklaşıyordu).
      max_tokens: 48000,
      fallbacks: "default",
      output_config: { effort: "high" },
      system: SISTEM,
      messages: [{ role: "user", content: kullaniciMetni(girdi.temelAlan, girdi.belgeler) }],
    }),
    // Uzun belge + uzun JSON: dört dakikadan uzun süren çağrı kesilir, kullanıcı yeniden dener.
    signal: AbortSignal.timeout(420_000),
  });
  const govde = (await yanit.json().catch(() => null)) as {
    content?: { type: string; text?: string }[]; stop_reason?: string; model?: string; error?: { message?: string };
  } | null;
  if (!yanit.ok) throw new Error(`ArvoAI çağrısı başarısız (${yanit.status}): ${govde?.error?.message ?? "yanıt okunamadı"}`);
  if (govde?.stop_reason === "refusal") throw new Error("ArvoAI bu belgeyi işlemeyi reddetti; taslağı elle girin.");
  if (govde?.stop_reason === "max_tokens") throw new Error("ArvoAI yanıtı uzunluk sınırında kesildi; belgeyi bölerek yükleyin.");
  const metin = (govde?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  const json = jsonNesnesi(metin) as Record<string, unknown>;
  const { kimlik, sayfalar, ...kurallar } = json;
  const belge = girdi.belgeler[0];
  return { kurallar, kimlik: kimlikOku(kimlik), saglayici: `ArvoAI · ${govde?.model ?? MODEL}`, model: govde?.model ?? MODEL, sayfalar: belge ? sayfaRaporuOku(sayfalar, belge.url, belge.sayfalar.length) : [] };
}

/*
  EK SORU TASLAĞI (14.12.2026). Girdi YALNIZCA {madde, eksik}: adayın adı,
  iletişim bilgisi, beyanı ve belgeleri GÖNDERİLMEZ (ekSoruGirdisi bunu
  sabitliyor, testli). Model her eksik için tek bir kibar soru yazar;
  puanlamaya karışmaz. Yanıt sayısı girdiyle eşleşmezse reddedilir — kayan
  bir dizi soruyu yanlış maddenin altına yazardı.
*/
const EK_SORU_SISTEMI = `Sen ArvoAI'sın. Doçentlik ön değerlendirmesinde eksik kalan bilgiler için adaya gönderilecek kısa, kibar Türkçe sorular yazıyorsun.
KURALLAR: Her girdi için TEK soru yaz; en çok 300 karakter. Soru eksik bilgiyi sorsun ve uygunsa onu gösteren belgeyi/sayfayı paylaşmayı rica etsin. Puan, sonuç ya da taahhüt yazma. Kişisel veri isteme (yalnızca eksik bilgi).
ÇIKTI: yalnızca {"sorular": ["…", "…"]} biçiminde, girdiyle AYNI sırada ve AYNI sayıda TEK bir JSON nesnesi.`;

export async function ekSorulariTaslakla(girdiler: { madde: string; eksik: string }[]): Promise<{ sorular: string[]; saglayici: string }> {
  const key = anahtar();
  if (!key) throw new Error("ArvoAI yapılandırılmadı (ARVOAI_ANTHROPIC_API_KEY tanımlı değil); hazır soruları düzenleyip gönderebilirsiniz.");
  const yanit = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01" },
    body: JSON.stringify({
      model: MODEL, max_tokens: 4000, fallbacks: "default", output_config: { effort: "low" },
      system: EK_SORU_SISTEMI,
      messages: [{ role: "user", content: JSON.stringify(girdiler.map((g) => ({ madde: g.madde, eksik: g.eksik }))) }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  const govde = (await yanit.json().catch(() => null)) as { content?: { type: string; text?: string }[]; stop_reason?: string; model?: string; error?: { message?: string } } | null;
  if (!yanit.ok) throw new Error(`ArvoAI çağrısı başarısız (${yanit.status}): ${govde?.error?.message ?? "yanıt okunamadı"}`);
  if (govde?.stop_reason === "refusal") throw new Error("ArvoAI soruları yazmayı reddetti; hazır soruları kullanın.");
  const metin = (govde?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  const sorular = (jsonNesnesi(metin) as { sorular?: unknown }).sorular;
  if (!Array.isArray(sorular) || sorular.length !== girdiler.length || sorular.some((s) => typeof s !== "string" || !s.trim())) {
    throw new Error("ArvoAI yanıtı eksik ya da sırası tutmuyor; hazır sorular korunuyor.");
  }
  return { sorular: (sorular as string[]).map((s) => s.trim().slice(0, 300)), saglayici: `ArvoAI · ${govde?.model ?? MODEL}` };
}
