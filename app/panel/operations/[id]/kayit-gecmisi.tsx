import { getPanelContext } from "@/lib/panel-context";
import { istanbulDateTime, istanbulTime, todayInIstanbul } from "@/lib/istanbul-date";
import { kisiAdlari } from "@/lib/kisi-adlari";
import { formatPersonName } from "@/lib/format-name";
import type { FieldChange } from "@/lib/activity-log";
import { eylemEtiketi } from "@/lib/kayit-etiketleri";
import "./kayit-gecmisi.css";

/*
  İŞİN KAYIT GEÇMİŞİ (08.12.2026; ⋯ → Kayıt geçmişi, sağdan açılan ortak
  çekmece). Tek akış, en yeniden eskiye, Türkiye gününe göre gruplu:
  her satırda işlem, kişi ve saat; alan değişikliğinde eski → yeni.

  Eskiden ortada açılan bir pencerede iki ayrı liste vardı ("Son
  hareketler": oluşturma, tamamlanan görev ve yorumların son onu;
  altında "Alan değişiklikleri": activity_logs, CRM sayfalarıyla ortak
  RecordHistory). Aynı görev tamamlama iki listede iki kez görünüyordu.

  Kaynaklar:
  - activity_logs (işin kimliğiyle yazılan olaylar: durum, sorumlu,
    termin, görev tamamlama, tür değişikliği…). RLS işi görebilene açık.
  - İşin oluşturulması ve operasyona devir (operasyon_devirleri).
  - Görev tamamlama, activity_logs'ta karşılığı yoksa (kayıt tutulmaya
    başlamadan önce tamamlanmış eski görevler) görevin kendi damgasından.
  - Kurum içi yorumlar (sayfa zaten okuyor; kartta da görünüyorlar).

  YETKİ: yalnızca kullanıcının görebildiği alanlar. Tutar alanları
  (sözleşmeden işe yansıyan bir değişiklik olursa) satış kayıtlarını
  göremeyen kullanıcıya hiç gösterilmez; satır kalır, alan düşer.
  Satış zincirinin (talep, teklif, sözleşme) olayları bu akışa
  karışmıyor: onlar CRM sayfalarının geçmişinde.
*/
const PARA_ALANLARI = new Set(["amount", "net_amount", "tax_amount", "gross_amount", "total_amount", "price"]);

type LogSatiri = {
  id: number;
  actor_user_id: string | null;
  action: string;
  created_at: string;
  metadata: { changes?: FieldChange[]; note?: string | null; step_title?: string | null } | null;
};

export type GecmisOlayi = {
  id: string;
  at: string;
  islem: string;
  kisi: string | null;
  ayrinti?: string | null;
  degisiklikler?: { alan: string; eski: string; yeni: string }[];
  tur: "olusturma" | "devir" | "gorev" | "yorum" | "kayit";
};

function paraYazisi(alan: string, deger: string) {
  if (!deger) return "boş";
  if (!PARA_ALANLARI.has(alan)) return deger;
  const kurus = Number(deger);
  return Number.isFinite(kurus) ? new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(kurus / 100) : deger;
}

function gunBasligi(gun: string, bugun: string, dun: string) {
  if (gun === bugun) return "Bugün";
  if (gun === dun) return "Dün";
  /* Gün anahtarı Türkiye günü; öğlen sabitlenmiş an, dilimden bağımsız aynı günü yazar. */
  return istanbulDateTime(`${gun}T12:00:00+03:00`, { day: "numeric", month: "long", year: "numeric", weekday: "long" });
}

export async function KayitGecmisi({ workflowId, ekOlaylar, paraGorunur }: {
  workflowId: string;
  /** Sayfanın zaten okuduğu olaylar (oluşturma, devir, görev tamamlama, yorum). */
  ekOlaylar: GecmisOlayi[];
  /** Satış kayıtlarını görebilen (temsilci ya da yetkili yönetici): tutar alanları da yazılır. */
  paraGorunur: boolean;
}) {
  const { supabase, membership } = await getPanelContext();
  const { data, error } = await supabase
    .from("activity_logs")
    .select("id,actor_user_id,action,created_at,metadata")
    .eq("organization_id", membership.organization_id)
    .eq("entity_type", "operation_workflow")
    .eq("entity_id", workflowId)
    .order("created_at", { ascending: false })
    .limit(200);
  /* Okunamadı, "değişiklik yok" değil (RecordHistory'deki aynı ders): boş liste basılmaz. */
  if (error) {
    console.error("[is-kayit-gecmisi] olaylar okunamadı", { workflowId, hata: error.message });
    return <p className="kg-bos" role="status">Kayıt geçmişi şu anda okunamıyor. Sayfayı yenileyin; sürerse destek kaydı açın. Geçmiş silinmedi.</p>;
  }
  const loglar = (data ?? []) as LogSatiri[];
  const adlar = await kisiAdlari(supabase, membership.organization_id, loglar.map((l) => l.actor_user_id));

  /* activity_logs'ta tamamlanması yazılı görevler: görevin kendi damgasından ikinci kez eklenmesin. */
  const logluGorevler = new Set(loglar.filter((l) => l.action === "step_done" && l.metadata?.step_title).map((l) => l.metadata!.step_title!));
  const logOlusturmaVar = loglar.some((l) => l.action === "create");

  const olaylar: GecmisOlayi[] = [
    ...loglar.map((log): GecmisOlayi => {
      const degisiklikler = (log.metadata?.changes ?? [])
        .filter((d) => paraGorunur || !PARA_ALANLARI.has(d.field))
        .map((d) => ({ alan: d.label, eski: paraYazisi(d.field, d.from), yeni: paraYazisi(d.field, d.to) }));
      return {
        id: `log-${log.id}`,
        at: log.created_at,
        islem: eylemEtiketi(log.action, "edilgen"),
        kisi: log.actor_user_id ? formatPersonName(adlar.get(log.actor_user_id) ?? "Bilinmeyen kullanıcı") : null,
        ayrinti: [log.metadata?.step_title, log.metadata?.note].filter(Boolean).join(" · ") || null,
        degisiklikler,
        tur: log.action.startsWith("step_") ? "gorev" : "kayit",
      };
    }),
    ...ekOlaylar.filter((o) => !(o.tur === "gorev" && o.ayrinti && logluGorevler.has(o.ayrinti)) && !(o.tur === "olusturma" && logOlusturmaVar)),
  ].sort((a, b) => b.at.localeCompare(a.at));

  if (!olaylar.length) return <p className="kg-bos">Bu işte henüz kayıtlı bir hareket yok.</p>;

  const bugun = todayInIstanbul();
  const dun = todayInIstanbul(new Date(new Date(`${bugun}T12:00:00+03:00`).getTime() - 86_400_000));
  const gunler: { gun: string; olaylar: GecmisOlayi[] }[] = [];
  for (const olay of olaylar) {
    const gun = todayInIstanbul(new Date(olay.at));
    const son = gunler.at(-1);
    if (son && son.gun === gun) son.olaylar.push(olay);
    else gunler.push({ gun, olaylar: [olay] });
  }

  return (
    <div className="kg">
      {gunler.map(({ gun, olaylar: gunOlaylari }) => (
        <section key={gun} className="kg-gun" aria-label={gunBasligi(gun, bugun, dun)}>
          <h3 className="kg-gun-bas">{gunBasligi(gun, bugun, dun)}<small>{gunOlaylari.length}</small></h3>
          <ol className="kg-liste">
            {gunOlaylari.map((olay) => (
              <li key={olay.id} className="kg-satir" data-tur={olay.tur}>
                <i className="kg-nokta" aria-hidden="true" />
                <div className="kg-govde">
                  <p className="kg-ust">
                    <b>{olay.islem}</b>
                    <time dateTime={olay.at}>{istanbulTime(new Date(olay.at))}</time>
                  </p>
                  <p className="kg-alt">
                    <span>{olay.kisi ?? "Sistem"}</span>
                    {olay.ayrinti ? <span className="kg-ayrinti"> · {olay.ayrinti}</span> : null}
                  </p>
                  {olay.degisiklikler?.length ? (
                    <ul className="kg-degisiklik">
                      {olay.degisiklikler.map((d, i) => (
                        <li key={`${i}-${d.alan}`}>
                          <span className="kg-alan">{d.alan}</span>
                          <span className="kg-eski">{d.eski}</span>
                          <span aria-label="yeni değer">→</span>
                          <span className="kg-yeni">{d.yeni}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
