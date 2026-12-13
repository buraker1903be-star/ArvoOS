import Link from "next/link";
import { notFound } from "next/navigation";
import { kimlikMi } from "@/lib/kimlik";
import { getPanelContext } from "@/lib/panel-context";
import { DurumEtiketi } from "@/app/panel/components/ui/durum-etiketi";
import { Dugme, DugmeBaglanti } from "@/app/panel/components/ui/dugme";
import { PrintDocumentButton } from "@/app/_components/print-document-button";
import { bloklariDenetle, sablonTuruAdi } from "@/lib/belge-sablonu";
import { belgeSablonuAdresi } from "@/lib/belge-sablonu-adresi";
import { sablonYayinla } from "../../../belge-sablonu-actions";
import { onizlemeBelgesi, onizlemeGuncelMi, sablonVerisi } from "../veri";
import { SablonBelgesi } from "../sablon-belgesi";
import "../../../../crm/kayit-detay/kayit-detay.css";
import "../../../../components/ui/os5-bilesenler.css";
import "../tasarimci.css";

/*
  TAM SAYFA ÖNİZLEME (Taslak → ÖNİZLE → Yayımla). "Önizle" düğmesi
  veritabanına önizleme damgasını yazıp buraya getirir; yayın düğmesi de
  burada. ?surum= verilirse yayımlanmış bir sürüm salt okunur gösterilir.
  "PDF" aynı bileşeni yazdırma kipinde açar: önizleme ile PDF aynı düzen.
*/
export default async function SablonOnizleme({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ kaynak?: string; surum?: string }> }) {
  const { id } = await params;
  const { kaynak, surum } = await searchParams;
  const veri = await sablonVerisi(id);
  if (!veri) notFound();
  const { izin } = await getPanelContext();
  const { sablon, surumler, kaynaklar } = veri;
  const secilenSurum = kimlikMi(surum) ? surumler.find((v) => v.id === surum) ?? null : null;
  if (surum && !secilenSurum) notFound();
  const bloklar = secilenSurum ? secilenSurum.bloklar ?? [] : sablon.taslak;
  const onizleme = await onizlemeBelgesi(sablon.tur, kaynak, kaynaklar);
  const son = surumler[0] ?? null;
  const yayindakiAyni = Boolean(son && JSON.stringify(son.bloklar) === JSON.stringify(sablon.taslak));
  const yayinEngeli = secilenSurum || !izin("settings.belge_metni.yonet") ? "gizli"
    : bloklariDenetle(sablon.tur, sablon.taslak, true) ?? (!onizlemeGuncelMi(sablon) ? "Taslağın son hâli önizlenmedi; tasarımcıdan yeniden önizleyin." : yayindakiAyni ? "Taslak yayımlanan sürümle aynı." : null);
  const pdfHref = belgeSablonuAdresi(sablon.id, "pdf", { kaynak: onizleme.kaynakId, surum: secilenSurum?.id });

  return <div className="talep cari belge-onizleme">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker"><Link href={belgeSablonuAdresi(sablon.id, undefined, { kaynak: onizleme.kaynakId })}>← Tasarımcı</Link> · {sablonTuruAdi(sablon.tur).toLocaleUpperCase("tr")} ŞABLONU · ÖNİZLEME</small>
        <h1>{sablon.ad}</h1>
      </div>
      <div className="talep-bas-eylem">
        {secilenSurum ? <DurumEtiketi ton="success">Yayımlanan {secilenSurum.surum}. sürüm</DurumEtiketi> : <DurumEtiketi ton="gold">Taslak</DurumEtiketi>}
        <PrintDocumentButton href={pdfHref} label="PDF" className="panel-primary" />
      </div>
    </header>
    <p className="belge-onizleme-not">
      {onizleme.ornek ? "Kurumda henüz belge yok; örnek veriyle çiziliyor. " : `Veriler ${onizleme.belge.number} numaralı belgeden. `}
      Belge bu şablonla oluştuğunda müşteri sayfası, panel önizlemesi ve PDF bu düzeni kullanır.
    </p>
    {yayinEngeli !== "gizli" ? <div className="panel-card bt-onizleme-ust">
      {yayinEngeli ? <p className="bt-not">{yayinEngeli}</p> : <form action={sablonYayinla}>
        <input type="hidden" name="sablon_id" value={sablon.id} />
        <input className="os5-girdi" name="yayin_notu" maxLength={300} aria-label="Yayın notu (isteğe bağlı)" placeholder="Yayın notu (isteğe bağlı)" />
        <Dugme type="submit">Yayımla</Dugme>
      </form>}
      <DugmeBaglanti tur="ikincil" href={belgeSablonuAdresi(sablon.id, undefined, { kaynak: onizleme.kaynakId })}>Düzenlemeye dön</DugmeBaglanti>
    </div> : null}
    <div className="belge-onizleme-kagit">
      <SablonBelgesi belge={onizleme.belge} bloklar={bloklar} />
    </div>
  </div>;
}
