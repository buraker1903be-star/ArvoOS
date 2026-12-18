import Link from "next/link";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { DurumEtiketi } from "@/app/panel/components/ui/durum-etiketi";
import { DugmeBaglanti } from "@/app/panel/components/ui/dugme";
import { ConfirmDeleteButton } from "@/app/panel/accounts/confirm-delete-button";
import { sablonTuruAdi } from "@/lib/belge-sablonu";
import { belgeSablonuAdresi } from "@/lib/belge-sablonu-adresi";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { sablonSil } from "../../belge-sablonu-actions";
import { onizlemeBelgesi, onizlemeGuncelMi, sablonVerisi } from "./veri";
import { SablonBelgesi } from "./sablon-belgesi";
import { SablonDuzenleyici } from "./sablon-duzenleyici";
import { KaynakSecici } from "./kaynak-secici";
import "../../../crm/kayit-detay/kayit-detay.css";
import "./tasarimci.css";

/*
  TEKLİF VE SÖZLEŞME TASARIMCISI (13.12.2026). Solda blok düzenleyici,
  sağda KAYDEDİLMİŞ taslağın A4 hâli — belgenin kendi bileşeniyle, seçilen
  kaynak belgenin verisiyle (müşteri adı, numara, tutar). Altta yayımlanan
  sürümler. Düzenleme yetkisi olmayan (settings.belge_metni.yonet) kişi
  aynı ekranı salt okunur görür; sunucu işlemleri ve RLS de yetkiyi ayrıca
  denetler.
*/
export default async function BelgeSablonuTasarimcisi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kaynak?: string }> }) {
  const { id } = await params;
  const { kaynak } = await searchParams;
  const veri = await sablonVerisi(id);
  if (!veri) notFound();
  const { izin } = await getPanelContext();
  const duzenler = izin("settings.belge_metni.yonet");
  const { sablon, surumler, kaynaklar, hizmetler } = veri;
  const onizleme = await onizlemeBelgesi(sablon.tur, kaynak, kaynaklar);
  const son = surumler[0] ?? null;
  const yayindakiAyni = Boolean(son && JSON.stringify(son.bloklar) === JSON.stringify(sablon.taslak));
  const onizlemeGuncel = onizlemeGuncelMi(sablon);

  return <div className="talep bt-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker"><Link href="/panel/settings?bolum=belge-sablonlari">Belge şablonları</Link> · {sablonTuruAdi(sablon.tur).toLocaleUpperCase("tr")} ŞABLONU</small>
        <h1>{sablon.ad}</h1>
      </div>
      <div className="talep-bas-eylem">
        {son ? <DurumEtiketi ton="success">Yayında: {son.surum}. sürüm</DurumEtiketi> : <DurumEtiketi ton="neutral">Yayımlanmadı</DurumEtiketi>}
        {son && !yayindakiAyni ? <DurumEtiketi ton="gold">Taslakta değişiklik var</DurumEtiketi> : null}
        <DugmeBaglanti tur="ikincil" href={belgeSablonuAdresi(sablon.id, "onizleme", { kaynak: onizleme.kaynakId })}>Tam sayfa önizleme</DugmeBaglanti>
      </div>
    </header>
    <p className="bt-bilgi">
      {hizmetler.length ? <>Bağlı hizmetler: <b>{hizmetler.join(", ")}</b>. </> : <>Henüz bir hizmete bağlı değil; <Link href="/panel/settings?bolum=hizmet-turleri">Hizmet türleri</Link>&apos;nden bağlanır. </>}
      Yeni {sablon.tur === "proposal" ? "teklif" : "sözleşme"}, hizmetin şablonunun son yayımlanan sürümüyle oluşur.
    </p>

    <div className="bt-izgara">
      <SablonDuzenleyici key={sablon.taslakDegistiAt + sablon.ad} sablonId={sablon.id} tur={sablon.tur} ad={sablon.ad} bloklar={sablon.taslak} duzenler={duzenler} onizlemeGuncel={onizlemeGuncel} yayindakiAyni={yayindakiAyni} kaynakId={onizleme.kaynakId} />
      <section className="bt-onizleme" aria-label="Taslağın A4 önizlemesi">
        <div className="bt-onizleme-bas">
          <b>Kaydedilmiş taslak</b>
          <KaynakSecici kaynaklar={kaynaklar} secili={onizleme.kaynakId} tur={sablon.tur} />
        </div>
        {onizleme.ornek ? <p className="bt-not">Kurumda henüz {sablon.tur === "proposal" ? "teklif" : "sözleşme"} yok; önizleme örnek veriyle çiziliyor.</p> : null}
        <div className="bt-kagit belge-onizleme-kagit">
          <SablonBelgesi belge={onizleme.belge} bloklar={sablon.taslak} />
        </div>
      </section>
    </div>

    <section className="panel-card bt-surumler">
      <h2>Yayımlanan sürümler</h2>
      {surumler.length ? <ol>
        {surumler.map((v) => <li key={v.id}>
          <span><b>{v.surum}. sürüm</b><small>{istanbulDateTime(v.yayinlandiAt, { dateStyle: "medium", timeStyle: "short" })}{v.yayinlayanAdi ? ` · ${v.yayinlayanAdi}` : ""}{v.yayinNotu ? ` · ${v.yayinNotu}` : ""}</small></span>
          <DugmeBaglanti tur="sessiz" boyut="sik" href={belgeSablonuAdresi(sablon.id, "onizleme", { surum: v.id, kaynak: onizleme.kaynakId })}>Görüntüle</DugmeBaglanti>
        </li>)}
      </ol> : <p className="bt-not">Henüz yayın yok. Yayımlanana kadar bu şablon hiçbir belgede kullanılmaz.</p>}
      {duzenler && !surumler.length ? <form action={sablonSil} className="bt-sil">
        <input type="hidden" name="sablon_id" value={sablon.id} />
        <ConfirmDeleteButton label="Şablonu sil" confirmMessage={`“${sablon.ad}” silinsin mi? Hiç yayımlanmadığı için hiçbir belge etkilenmez.`} />
      </form> : null}
    </section>
  </div>;
}
