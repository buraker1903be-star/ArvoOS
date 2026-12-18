import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { DurumEtiketi } from "@/app/panel/components/ui/durum-etiketi";
import { Dugme, DugmeBaglanti } from "@/app/panel/components/ui/dugme";
import { SABLON_AD_SINIRI, sablonTuruAdi, type SablonTuru } from "@/lib/belge-sablonu";
import { belgeSablonuAdresi } from "@/lib/belge-sablonu-adresi";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { StgIcon, StgReadOnly, StgSection } from "./settings-ui";
import { sablonOlustur } from "./belge-sablonu-actions";
import "../components/kayit-formu.css";
import "./belge-metinleri.css";
import "../components/ui/os5-bilesenler.css";
import "./belge-sablonlari.css";

/*
  AYARLAR → BELGE ŞABLONLARI (13.12.2026, Teklif ve Sözleşme Tasarımcısı).
  Teklif ve sözleşme için AYRI şablon listeleri. Bir şablon taslak olarak
  düzenlenir, önizlenir ve yayımlanır; yeni belge, hizmetine bağlı
  şablonun son yayımlanan sürümüyle oluşur (Hizmet Kataloğu'nda seçilir).
  Gönderilmiş teklif ve imzalı sözleşme kendi sürümünde kalır.
*/

type SablonSatiri = { id: string; tur: SablonTuru; ad: string; taslak: unknown; taslak_degisti_at: string; onizlendi_at: string | null; updated_at: string };
type SurumSatiri = { sablon_id: string; surum: number; bloklar: unknown; yayinlandi_at: string };

export async function BelgeSablonlari() {
  const { supabase, membership, izin } = await getPanelContext();
  const kurum = membership.organization_id;
  const duzenler = izin("settings.belge_metni.yonet");
  const [sablonlar, surumler, baglar] = await Promise.all([
    supabase.from("organization_belge_sablonlari").select("id,tur,ad,taslak,taslak_degisti_at,onizlendi_at,updated_at").eq("organization_id", kurum).order("created_at"),
    supabase.from("organization_belge_sablon_surumleri").select("sablon_id,surum,bloklar,yayinlandi_at").eq("organization_id", kurum).order("surum", { ascending: false }),
    supabase.from("organization_hizmet_belge_sablonlari").select("hizmet_adi,sablon_id").eq("organization_id", kurum),
  ]);
  const hata = sablonlar.error ?? surumler.error ?? baglar.error;
  if (hata) {
    // Tablo yoksa (migration uygulanmadı) bölüm kapanır; başka bir hata Ayarlar'ın hata sınırına gider.
    if (hata.code === "42P01" || hata.code === "PGRST205") {
      console.error("[belge-sablonlari] tablolar yok", hata.message);
      return <StgSection id="belge-sablonlari" wide icon="doc" tone="gold" kicker="BELGE ŞABLONLARI" title="Teklif ve sözleşme şablonları">
        <p className="stg-muted"><StgIcon name="lock" size={16} />Tasarımcı için veritabanı güncellemesi (20261213131748) henüz uygulanmadı. O zamana kadar belgeler bugünkü düzenle oluşur.</p>
      </StgSection>;
    }
    throw new Error("Belge şablonları okunamadı: " + hata.message);
  }
  const sonSurum = new Map<string, SurumSatiri>();
  for (const v of (surumler.data ?? []) as SurumSatiri[]) if (!sonSurum.has(v.sablon_id)) sonSurum.set(v.sablon_id, v);
  const bagli = (id: string) => ((baglar.data ?? []) as { hizmet_adi: string; sablon_id: string }[]).filter((b) => b.sablon_id === id).map((b) => b.hizmet_adi);

  const durum = (s: SablonSatiri) => {
    const v = sonSurum.get(s.id);
    if (!v) return <DurumEtiketi ton="neutral">Taslak · yayımlanmadı</DurumEtiketi>;
    const degisti = JSON.stringify(v.bloklar) !== JSON.stringify(s.taslak);
    return <>
      <DurumEtiketi ton="success">Yayında: {v.surum}. sürüm</DurumEtiketi>
      {degisti ? <DurumEtiketi ton="gold">Taslakta yayımlanmamış değişiklik</DurumEtiketi> : null}
    </>;
  };

  const liste = (tur: SablonTuru) => {
    const kayitlar = ((sablonlar.data ?? []) as SablonSatiri[]).filter((s) => s.tur === tur);
    return <div className="bs-tur" key={tur}>
      <h3 className="bs-tur-baslik">{sablonTuruAdi(tur)} şablonları</h3>
      {kayitlar.length ? <ol className="bm-liste">
        {kayitlar.map((s, i) => {
          const v = sonSurum.get(s.id);
          const hizmetler = bagli(s.id);
          return <li key={s.id} className="bm-madde">
            <span className="bm-no">{String(i + 1).padStart(2, "0")}</span>
            <div className="bm-govde">
              <b>{s.ad}</b>
              <small>
                {durum(s)}
                <DurumEtiketi ton={hizmetler.length ? "info" : "neutral"} title={hizmetler.join(", ") || undefined}>{hizmetler.length ? `${hizmetler.length} hizmete bağlı` : "Hizmete bağlı değil"}</DurumEtiketi>
                {v ? <span className="bs-zaman">Son yayın {istanbulDateTime(v.yayinlandi_at, { dateStyle: "medium", timeStyle: "short" })}</span> : null}
              </small>
            </div>
            <div className="bm-eylem">
              <DugmeBaglanti tur="ikincil" boyut="sik" href={belgeSablonuAdresi(s.id)}>{duzenler ? "Tasarla" : "Görüntüle"}</DugmeBaglanti>
            </div>
          </li>;
        })}
      </ol> : <p className="bs-bos">Henüz {sablonTuruAdi(tur).toLocaleLowerCase("tr")} şablonu yok. Şablonu olmayan hizmetlerin belgeleri bugünkü düzenle oluşur.</p>}
      {duzenler ? <form className="bs-ekle" action={sablonOlustur}>
        <input type="hidden" name="tur" value={tur} />
        <input aria-label={`Yeni ${sablonTuruAdi(tur).toLocaleLowerCase("tr")} şablonunun adı`} className="os5-girdi" name="ad" required minLength={2} maxLength={SABLON_AD_SINIRI} placeholder={tur === "proposal" ? "Yeni teklif şablonu, ör. Kurumsal teklif" : "Yeni sözleşme şablonu, ör. Standart sözleşme"} />
        <Dugme type="submit">+ Şablon oluştur</Dugme>
      </form> : null}
    </div>;
  };

  return <StgSection
    id="belge-sablonlari" wide icon="doc" tone="gold"
    kicker="BELGE ŞABLONLARI" title="Teklif ve sözleşme şablonları"
    description="A4 belgenin düzeni: logo, başlık, metin, hizmet kalemleri, ödeme planı, koşullar ve imza blokları. Taslak → Önizle → Yayımla; yeni belgeler hizmetin şablonunun son yayımlanan sürümüyle oluşur."
    aside={duzenler ? null : <StgReadOnly />}
  >
    <p className="bm-not">
      Maddelerin metni <Link href="/panel/settings?bolum=belge-metinleri">Belge metinleri</Link>&apos;nden gelir; şablonun Koşullar bloğu o metni (zorunlu maddeler dahil) çizer.
      Hizmete şablon <Link href="/panel/settings?bolum=hizmet-turleri">Hizmet türleri</Link>&apos;nden bağlanır. Gönderilmiş teklif ve imzalanmış sözleşme oluştuğu sürümle açılmaya devam eder.
    </p>
    <div className="bs-izgara">
      {liste("proposal")}
      {liste("contract")}
    </div>
  </StgSection>;
}
