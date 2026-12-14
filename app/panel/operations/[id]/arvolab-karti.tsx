import "./arvolab-karti.css";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { DugmeBaglanti } from "../../components/ui";
import { SimgeGoz, SimgeKalem } from "../../components/konsol-simgeler";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { araSurumPersonel, arvolabLisansiAcik } from "@/lib/arvolab-ara-surum";
import { arvolabYazmaAdresi } from "@/lib/arvolab-ara-istemci";
import { araSurumPaylasiminiKaldir, araSurumuPaylas, arvolabCalismasiAc } from "../arvolab-actions";

/*
  ARVOLAB ÇALIŞMASI VE ARA PAYLAŞIM (14.12.2026).

  Uzman metni ArvoLab'da yazar; müşteri takip portalında yalnızca
  PAYLAŞILAN sürümü görür ve seçtiği metne yorum bırakır. Kart üç şeyi
  gösterir: çalışma var mı (yoksa "Çalışma aç"), müşteri şu an hangi
  sürümü görüyor ve ArvoLab'daki metin o sürümden sonra değişti mi
  (canlı metin buraya da gelmez; yalnızca değişti bilgisi), müşteri
  yorumları alıntılarıyla.

  Kart Suspense içinde çiziliyor: ArvoLab'a gidiş sayfanın geri kalanını
  bekletmesin. Lisans kapalıysa kart hiç çizilmez; ArvoLab okunamazsa
  "okunamadı" der (boş "çalışma yok" demez — o, ikinci çalışma açtırmaya
  davet olurdu).
*/

const zaman = (d: string) => istanbulDateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export async function ArvolabKarti({ organizationId, isId, takip, portalVar }: {
  organizationId: string;
  isId: string;
  /** İşi yalnızca takip eden (satış temsilcisi) okur, düğme görmez. */
  takip: boolean;
  /** Müşteriye paylaşım ancak işin takip kodlu bir sözleşmesi varsa anlamlı. */
  portalVar: boolean;
}) {
  /* Lisans okunamazsa sayfanın tamamı düşmesin: kart nedeniyle birlikte "okunamadı" der. */
  let lisansAcik: boolean;
  try {
    lisansAcik = await arvolabLisansiAcik(organizationId);
  } catch (hata) {
    console.error("[arvolab] iş kartı: lisans okunamadı", hata);
    return <p className="opd-empty" role="alert">ArvoLab lisansı okunamadı; ArvoLab kartı gösterilemiyor.</p>;
  }
  if (!lisansAcik) return null;
  const sonuc = await araSurumPersonel(organizationId, isId);

  return (
    <section id="opd-kart-arvolab" className="panel-card opd-kart5" aria-labelledby="opd-arvolab-baslik">
      <header className="opd-kart5-bas">
        <span className="opd-kart5-simge" aria-hidden="true"><SimgeKalem boyut={16} /></span>
        <h2 id="opd-arvolab-baslik">ArvoLab çalışması</h2>
        {sonuc.ok && sonuc.veri?.paylasim ? <span className="opd-cip5"><SimgeGoz boyut={13} />Müşteri ara sürümü görür</span> : null}
        {sonuc.ok && sonuc.veri ? (
          <div className="opd-kart5-eylem">
            <DugmeBaglanti href={arvolabYazmaAdresi(sonuc.veri.calisma_id)} tur="ikincil" boyut="sik">ArvoLab’da yaz</DugmeBaglanti>
          </div>
        ) : null}
      </header>
      <div className="opd-kart5-govde alk-govde">
        {!sonuc.ok ? (
          <p className="opd-empty" role="alert">ArvoLab çalışması okunamadı: {sonuc.hata}</p>
        ) : !sonuc.veri ? (
          <>
            <p className="opd-empty">Bu iş için ArvoLab çalışması yok. Çalışma bir kez açılır; metin ArvoLab’da yazılır, müşteriye yalnızca sizin paylaştığınız sürüm gider.</p>
            {!takip ? (
              <form action={arvolabCalismasiAc} className="alk-eylem">
                <input type="hidden" name="workflow_id" value={isId} />
                <GonderDugmesi className="panel-primary" bekleyenEtiket="Açılıyor…">ArvoLab çalışması aç</GonderDugmesi>
              </form>
            ) : null}
          </>
        ) : (
          <>
            <dl className="alk-durum">
              <div>
                <dt>Müşterinin gördüğü</dt>
                <dd data-alk="paylasim">
                  {sonuc.veri.paylasim
                    ? `${zaman(sonuc.veri.paylasim.created_at)} sürümü · ${sonuc.veri.paylasim.kelime.toLocaleString("tr-TR")} kelime${sonuc.veri.paylasim.paylasan ? ` · paylaşan ${sonuc.veri.paylasim.paylasan}` : ""}`
                    : "Henüz paylaşılmadı"}
                </dd>
              </div>
              <div>
                <dt>ArvoLab’daki metin</dt>
                <dd data-alk="canli">
                  {sonuc.veri.canli_kelime.toLocaleString("tr-TR")} kelime
                  {sonuc.veri.canli_degisti ? <strong className="alk-uyari"> · paylaşılandan sonra değişti</strong> : null}
                </dd>
              </div>
            </dl>
            {!takip ? (
              portalVar ? (
                <div className="alk-eylem">
                  <form action={araSurumuPaylas}>
                    <input type="hidden" name="workflow_id" value={isId} />
                    <GonderDugmesi className="panel-primary" bekleyenEtiket="Paylaşılıyor…">
                      {sonuc.veri.paylasim ? "Güncel sürümü paylaş" : "Ara sürümü müşteriyle paylaş"}
                    </GonderDugmesi>
                  </form>
                  {sonuc.veri.paylasim ? (
                    <form action={araSurumPaylasiminiKaldir}>
                      <input type="hidden" name="workflow_id" value={isId} />
                      <GonderDugmesi className="panel-secondary" bekleyenEtiket="Kaldırılıyor…">Paylaşımı kaldır</GonderDugmesi>
                    </form>
                  ) : null}
                </div>
              ) : (
                <p className="opd-empty">Müşteriyle paylaşmak için işin takip kodlu bir sözleşmesi olmalı.</p>
              )
            ) : null}
            <h3 className="alk-alt-baslik">Müşteri yorumları{sonuc.veri.yorumlar.length ? ` · ${sonuc.veri.yorumlar.length}` : ""}</h3>
            {sonuc.veri.yorumlar.length ? (
              <ol className="alk-yorumlar">
                {sonuc.veri.yorumlar.map((y) => (
                  <li key={y.id} data-etkin={y.etkin ? "1" : "0"}>
                    <blockquote>“{y.alinti}”</blockquote>
                    <p>{y.metin}</p>
                    <small>
                      {y.yazan || "Müşteri"} · <time dateTime={y.created_at}>{zaman(y.created_at)}</time>
                      {y.etkin ? null : " · önceki sürüme"}
                    </small>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="opd-empty">Müşteri henüz yorum yazmadı. Müşteri, takip ekranında paylaşılan metinden bir bölüm seçip yorum bırakabilir.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
