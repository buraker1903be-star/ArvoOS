import "server-only";
import { FAALIYET_ALANLARI, INDEKSLER, YAYIN_DURUMLARI, YAYIN_TURLERI } from "./beyan";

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
export type ArvoaiSonucu = { kurallar: unknown; saglayici: string; model: string | null };

const MODEL = "claude-opus-5-5";
const anahtar = () => process.env.ARVOAI_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || "";

export function arvoaiDurumu(): { acik: boolean; saglayici: string; neden: string | null } {
  return anahtar()
    ? { acik: true, saglayici: `ArvoAI · ${MODEL}`, neden: null }
    : { acik: false, saglayici: "ArvoAI", neden: "ArvoAI yapılandırılmadı (ARVOAI_ANTHROPIC_API_KEY tanımlı değil); taslak elle JSON olarak girilebilir." };
}

const liste = (l: readonly (readonly [string, string])[]) => l.map(([k, a]) => `${k} (${a})`).join(", ");

const SISTEM = `Sen ArvoAI'sın: ÜAK (Üniversitelerarası Kurul) doçentlik başvuru şartları belgesini yapılandırılmış bir kriter setine çeviren bir veri çıkarma aracısın.

KESİN KURALLAR
- Yalnızca belgede YAZAN değerleri kullan. Metinde olmayan hiçbir sayı, madde ya da koşul yazma; emin olmadığın satırı atla.
- HER kural bir "kaynak" taşır: {"url": belgenin adresi, "sayfa": sayfa numarası (1'den başlar, "--- SAYFA n ---" işaretine göre), "bent": "Madde 3 a" gibi bent etiketi, "alinti": o sayfadan BİREBİR kopyalanmış 20–300 karakterlik metin}.
- Alıntı, kuralın sayısını (puan, tavan, asgari) içermeli ve sayfada harfi harfine geçmeli; satır sonlarını tek boşlukla birleştir, başka hiçbir şeyi değiştirme. Sayı başka sayfadaysa (ör. madde tavanı bir sonraki sayfada) o sayfayı göster.
- Değeri metinden kesin okuyamıyorsan (tablo sütunu kaymış, iki okuma mümkün, sayı belirsiz) kuralı yine yaz ama kaynağına "belirsiz": "kısa neden" ekle; uzman bu satırı ayrıca inceler. Tahminini kesinmiş gibi yazma.

ÇIKTI: yalnızca şu biçimde TEK bir JSON nesnesi, başka hiçbir metin yazma:
{
 "maddeler": [{"kod":"m1","ad":"1. Uluslararası makale","tavan":null|sayı,"kaynak":{…},"not":"isteğe bağlı kısa not"}],
 "yayin_puanlari": [{"madde":"m1","puan":30,"ad":"SCIE/SSCI Q1 makale","turler":[yayın türleri],"indeksler":[indeksler],"q":["1"] (yalnızca Q dilimli satırlarda),"tezden":true (yalnızca tezden üretilmiş yayın maddesinde),"grup":"m3_gh" (yalnızca alt tavanlı bentlerde),"kaynak":{…}}],
 "grup_tavanlari": {"m3_gh": 5},
 "grup_tavan_kaynaklari": {"m3_gh": {…kaynak}},
 "ortak_yazarlik": {"kural":"esit"} ya da {"kural":"baslica","turler":["mak","der","vaka","not"],"iki_baslica":0.8,"iki_diger":0.5,"cok_baslica":0.5,"cok_diger_toplam":0.5,"kaynak":{…}},
 "sayilan_durumlar": ["yayinlandi"],
 "atif": {"madde":"m5","wos":3,"scopus":3,"bkci":2,"trd":2,"diger":1,"kaynak":{…}},
 "faaliyetler": [{"alan":"doktora_tez","madde":"m6","puan":5,"kaynak":{…}}, {"alan":"ders_yariyil","madde":"m9","puan":2,"blok":4,"kaynak":{…}}],
 "doktora_sonrasi_haric": ["m3"],
 "kosullar": [{"kod":"K1","ad":"kısa ad","aciklama":"tek cümle","olcut":ÖLÇÜT,"eylem":"adaya kısa öneri","kaynak":{…}}]
}
ÖLÇÜT biçimleri: {"tur":"toplam","asgari":100} · {"tur":"doktora_sonrasi","asgari":90} · {"tur":"madde","madde":"m5","asgari":5,"donem":"sonra"|"tum"} · {"tur":"yayin_sayisi","asgari":3,"donem":"sonra"|"tum","suzgec":{"maddeler":["m1"],"indeksler":["scie"],"baslica":true}} · {"tur":"dil","asgari":55} · {"tur":"doktora_unvani"} · {"tur":"ve"|"veya","olcutler":[ÖLÇÜT,…]}

İZİNLİ DEĞERLER
- Yayın türleri: ${liste(YAYIN_TURLERI)}
- İndeksler: ${liste(INDEKSLER)}
- Yayın durumları: ${liste(YAYIN_DURUMLARI)}
- Faaliyet alanları: ${liste(FAALIYET_ALANLARI)}, ders_yariyil (dönemlik programda ders, blok: kaç yarıyıl), h5 (h-indeksi en az 5), yurtdisi (yurt dışı araştırma)
Madde kodları m1, m2, … belgedeki madde numarasıyla; koşul kodları K1, K2, ….`;

function kullaniciMetni(temelAlan: string, belgeler: ArvoaiBelgesi[]): string {
  const govde = belgeler.map((b, i) =>
    `=== BELGE ${i + 1}: ${b.ad} · url: ${b.url} ===\n` + b.sayfalar.map((s, j) => `--- SAYFA ${j + 1} ---\n${s}`).join("\n")).join("\n\n");
  return `Temel alan: ${temelAlan}\n\nAşağıdaki belgelerden kriter setini çıkar. Genel başvuru şartları (doktora unvanı, yabancı dil) kılavuzda olabilir; o kuralların kaynağı kılavuzun adresi olsun.\n\n${govde}`;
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

export async function kriterTaslagiCikar(girdi: { temelAlan: string; belgeler: ArvoaiBelgesi[] }): Promise<ArvoaiSonucu> {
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
      max_tokens: 32000,
      fallbacks: "default",
      output_config: { effort: "high" },
      system: SISTEM,
      messages: [{ role: "user", content: kullaniciMetni(girdi.temelAlan, girdi.belgeler) }],
    }),
    // Uzun belge + uzun JSON: dört dakikadan uzun süren çağrı kesilir, kullanıcı yeniden dener.
    signal: AbortSignal.timeout(240_000),
  });
  const govde = (await yanit.json().catch(() => null)) as {
    content?: { type: string; text?: string }[]; stop_reason?: string; model?: string; error?: { message?: string };
  } | null;
  if (!yanit.ok) throw new Error(`ArvoAI çağrısı başarısız (${yanit.status}): ${govde?.error?.message ?? "yanıt okunamadı"}`);
  if (govde?.stop_reason === "refusal") throw new Error("ArvoAI bu belgeyi işlemeyi reddetti; taslağı elle girin.");
  if (govde?.stop_reason === "max_tokens") throw new Error("ArvoAI yanıtı uzunluk sınırında kesildi; belgeyi bölerek yükleyin.");
  const metin = (govde?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  return { kurallar: jsonNesnesi(metin), saglayici: `ArvoAI · ${govde?.model ?? MODEL}`, model: govde?.model ?? MODEL };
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
