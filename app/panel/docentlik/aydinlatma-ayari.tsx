import { GonderDugmesi } from "../components/gonder-dugmesi";
import { DurumEtiketi, MetinAlani } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { AYDINLATMA_BOLUMLERI, BOLUM_EN_UZUN, RIZA_EN_UZUN, aydinlatmaMetniMi, aydinlatmaSablonu } from "@/lib/docentlik/aydinlatma";
import type { AydinlatmaAyari } from "@/lib/docentlik/erisim";
import { aydinlatmaKaydet, aydinlatmaOnayla } from "./actions";
import "../components/kayit-formu.css";
import "./docentlik.css";

/*
  KVKK AYDINLATMA METNİ SEKMESİ (14.12.2026). Kurum metni burada yazar,
  kaydeder ve AYRI bir adımla onaylar; onaylanmadan hiçbir aday formu
  açılmaz ve yeni bağlantı oluşturulamaz. Kayıtlı metin yoksa şablon
  ([yer tutucu]larla) gösterilir: yer tutucu kalan metin kaydedilmez,
  yani kurum kendi unvanını ve başvuru kanalını yazmadan yayımlayamaz.

  Onay düğmesi KAYITLI sürümü onaylar, ekrandaki düzenlenmiş hâli değil:
  önce kaydedilir, sonra kaydedilen metin incelenip onaylanır.
*/
export function AydinlatmaAyariBolumu({ ayar, kurum, duzenleyebilir }: {
  ayar: AydinlatmaAyari; kurum: { ad: string; unvan: string | null }; duzenleyebilir: boolean;
}) {
  const kayitli = aydinlatmaMetniMi(ayar.metin);
  const metin = kayitli ?? aydinlatmaSablonu(kurum);
  const onayli = Boolean(ayar.onayAt) && Boolean(kayitli);
  return (
    <section className="panel-card talep-bilgi dct-kvkk" aria-label="KVKK aydınlatma metni">
      <div className="dct-kvkk-durum">
        <DurumEtiketi ton={onayli ? "success" : "warning"}>{onayli ? "Onaylı · yayında" : kayitli ? "Onay bekliyor" : "Henüz kaydedilmedi"}</DurumEtiketi>
        <p>
          {onayli
            ? `Sürüm ${ayar.surum} · ${ayar.onaylayanAd ?? "Yönetici"} onayladı, ${istanbulDateTime(ayar.onayAt!, { dateStyle: "medium", timeStyle: "short" })}. Aday bu metni veri girmeden önce okur; okuduğu sürüm forma kopyalanır.`
            : kayitli
              ? `Sürüm ${ayar.surum} kaydedildi${ayar.kaydedenAd ? ` (${ayar.kaydedenAd}` : ""}${ayar.kayitAt ? `, ${istanbulDateTime(ayar.kayitAt, { dateStyle: "medium", timeStyle: "short" })})` : ayar.kaydedenAd ? ")" : ""}. Onaylanana kadar aday formları açılmaz ve yeni bağlantı oluşturulamaz.`
              : "Aşağıdaki şablon başlangıç taslağıdır. Köşeli parantezli yerleri kurumun bilgileriyle değiştirip kaydedin, ardından onaylayın."}
        </p>
        {duzenleyebilir && kayitli && !onayli ? (
          <form action={aydinlatmaOnayla}>
            <input type="hidden" name="surum" value={ayar.surum} />
            <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Onaylanıyor…">Kayıtlı metni onayla ve yayımla</GonderDugmesi>
          </form>
        ) : null}
      </div>
      {duzenleyebilir ? (
        <form action={aydinlatmaKaydet} className="panel-form kayit-formu dct-kvkk-form">
          {AYDINLATMA_BOLUMLERI.map(([k, ad]) => (
            <MetinAlani key={k} etiket={ad} name={`aydinlatma_${k}`} defaultValue={metin[k]} required rows={k === "haklar" ? 6 : 4} maxLength={BOLUM_EN_UZUN} />
          ))}
          <MetinAlani etiket="Açık rıza metni (isteğe bağlı)" name="acik_riza" defaultValue={ayar.acikRiza ?? ""} rows={3} maxLength={RIZA_EN_UZUN}
            aciklama="Yalnızca açık rızaya dayanan bir işleme varsa yazın. Aday rızayı ayrı bir düğmeyle verir ya da vermez; formu göndermek için rıza gerekmez." />
          <div className="kayit-formu-eylem">
            <GonderDugmesi className={dugmeSinifi({ tur: onayli ? "ikincil" : "birincil", boyut: "sik" })} bekleyenEtiket="Kaydediliyor…">
              {onayli ? "Değişikliği kaydet (yeniden onay gerekir)" : "Kaydet"}
            </GonderDugmesi>
          </div>
        </form>
      ) : (
        <div className="dct-kvkk-oku">
          {kayitli ? AYDINLATMA_BOLUMLERI.map(([k, ad]) => <div key={k}><b>{ad}</b><p>{kayitli[k]}</p></div>)
            : <p className="dct-not" data-ton="bekliyor">Kurum Sahibi ya da yönetici aydınlatma metnini yazıp onaylayana kadar aday formları açılmaz.</p>}
        </div>
      )}
    </section>
  );
}
