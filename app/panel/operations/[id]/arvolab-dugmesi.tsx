import "./arvolab-dugmesi.css";
import "./arvolab-karti.css";
import "../../components/kayit-formu.css";
import { PanelDrawer } from "../../components/panel-drawer";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { DurumEtiketi } from "../../components/ui";
import { KopyalaDugmesi } from "../../accounts/kopyala-dugmesi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { araSurumPersonel, arvolabLisansiAcik, teslimSurumleri } from "@/lib/arvolab-ara-surum";
import { arvolabYazmaAdresi } from "@/lib/arvolab-ara-istemci";
import { araSurumPaylasiminiKaldir, araSurumuPaylas, arvolabIleYaz, teslimIcinSurumKaydet } from "../arvolab-actions";
import { TeslimPaketiSecici } from "./teslim-paketi-secici";

/*
  "ARVOLAB İLE YAZ ▾" (14.12.2026, iş detayı başlığı; kurum sahibinin
  7f397dce önizlemesindeki İŞ-1004 çizimi). Eskiden işin ArvoLab'ı ayrı
  bir kartta duruyordu ("ArvoLab çalışması": çalışma aç, ArvoLab'da yaz,
  paylaş, yorumlar) ve iş detayının dört kartlı düzenini beşe çıkarıyordu.
  Şimdi başlıkta, "Yeni termin tarihi belirle"nin yanında bölünmüş bir
  düğme:

    Ana düğme   İşe bağlı çalışmayı açar. Çalışma varsa düz bağlantı (hiçbir
                şey yazmaz); yoksa çalışmayı açıp ArvoLab'a götürür. Çift
                tık ya da yeniden deneme ikinci çalışma açmaz (ArvoLab'da
                arvoos_is_id tekil + kilit; GonderDugmesi bekleme sırasında
                kapalı).
    ▾ menüsü    Panelin standart açılır menüsü (details.os-menu, ⋯ ile
                aynı): Teslim Paketi ve Ara paylaşım çekmeceleri.

  Renk ArvoLab logosundaki "Lab" yeşili (panel-tokens.css
  --os5-arvolab-*). Takipçiye (satış temsilcisi) düğme çizilmez: çalışma,
  paylaşım ve teslim işi yürütenin; işlemler de sunucuda reddediyor
  (arvolab-is-kapisi.ts). Lisans kapalıysa düğme yok.

  Bileşen Suspense içinde (yedeği boş) çiziliyor: ArvoLab'a gidiş başlığın
  geri kalanını bekletmesin; lisansı olmayan kurumda bir an görünüp
  kaybolan sahte düğme de çizilmesin. ArvoLab okunamazsa düğme nedeniyle birlikte kapalı
  çizilir; "çalışma yok" demez — o, ikinci çalışma açtırmaya davet olurdu.
*/

const zaman = (d: string) => istanbulDateTime(d, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function OkSimgesi() {
  return <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" /></svg>;
}

export async function ArvolabDugmesi({ organizationId, isId, takip, musteriBaglantisi, isAdi }: {
  organizationId: string;
  isId: string;
  takip: boolean;
  /** Takip portalının müşteri bağlantısı (kod dahil); işin takip kodlu sözleşmesi yoksa null. */
  musteriBaglantisi: string | null;
  isAdi: string;
}) {
  if (takip) return null;
  let lisansAcik: boolean;
  try {
    lisansAcik = await arvolabLisansiAcik(organizationId);
  } catch (hata) {
    console.error("[arvolab] iş başlığı: lisans okunamadı", hata);
    return <span className="opd-alb-hata" role="alert" title="ArvoLab lisansı okunamadı">ArvoLab okunamadı</span>;
  }
  if (!lisansAcik) return null;

  const [durum, surumler] = await Promise.all([araSurumPersonel(organizationId, isId), teslimSurumleri(organizationId, isId)]);
  if (!durum.ok || !surumler.ok) {
    const hata = !durum.ok ? durum.hata : !surumler.ok ? surumler.hata : "";
    return (
      <div className="opd-alb" title={`ArvoLab okunamadı: ${hata}`}>
        <span className="opd-alb-ana is-kapali" role="alert">ArvoLab okunamadı</span>
      </div>
    );
  }
  const calisma = durum.veri;
  const sv = surumler.veri;
  const kicker = `İŞ · ${isAdi}`;

  const calismaYok = (
    <div className="tpk-bos">
      <p className="opd-empty">Bu iş için ArvoLab çalışması yok. Çalışma bir kez açılır; metin ArvoLab’da yazılır.</p>
      <form action={arvolabIleYaz}>
        <input type="hidden" name="workflow_id" value={isId} />
        <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Açılıyor…">ArvoLab ile yaz</GonderDugmesi>
      </form>
    </div>
  );

  return (
    <div className="opd-alb">
      {calisma ? (
        <a className="opd-alb-ana" href={arvolabYazmaAdresi(calisma.calisma_id)} data-calisma={calisma.calisma_id}>ArvoLab ile yaz</a>
      ) : (
        <form action={arvolabIleYaz} className="opd-alb-form">
          <input type="hidden" name="workflow_id" value={isId} />
          <GonderDugmesi className="opd-alb-ana" bekleyenEtiket="Açılıyor…">ArvoLab ile yaz</GonderDugmesi>
        </form>
      )}
      <details className="os-menu opd-alb-menu">
        <summary className="opd-alb-ok" aria-label="ArvoLab seçenekleri"><OkSimgesi /></summary>
        <div className="os-menu-list" role="menu">
          {/*
            TESLİM PAKETİ. Seçilen sürümün Word, PDF ve erişilebilir
            kaynakları tek ZIP; indirme rotası teslim-paketi/route.ts.
            ArvoLab'daki metin son sürümden sonra değiştiyse önce "Güncel
            metni sürüm olarak kaydet" önerilir (aynı metne ikinci sürüm
            açılmaz).
          */}
          <PanelDrawer triggerLabel="Teslim Paketi" triggerClassName="os-menu-item" yerlesim="sag" kompakt kicker={kicker} title="Teslim Paketi" description="Seçtiğiniz sürümün Word, PDF ve erişilebilir kaynak dosyaları tek ZIP olarak hazırlanır.">
            {!calisma || !sv ? calismaYok : (
              <div className="tpk">
                {sv.canli_kaydedilmedi && !sv.canli_bos ? (
                  <div className="tpk-uyari" role="status">
                    <p><b>ArvoLab’daki metin son sürümden sonra değişti.</b> Güncel metni teslim etmek için önce sürüm olarak kaydedin.</p>
                    <form action={teslimIcinSurumKaydet}>
                      <input type="hidden" name="workflow_id" value={isId} />
                      <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Kaydediliyor…">Güncel metni sürüm olarak kaydet</GonderDugmesi>
                    </form>
                  </div>
                ) : null}
                {sv.surumler.length ? (
                  <TeslimPaketiSecici isId={isId} surumler={sv.surumler} />
                ) : (
                  <p className="opd-empty">{sv.canli_bos ? "Çalışma henüz boş; teslim edilecek bir sürüm yok." : "Henüz sürüm yok. Güncel metni sürüm olarak kaydedince paket hazırlanabilir."}</p>
                )}
              </div>
            )}
          </PanelDrawer>
          {/*
            ARA PAYLAŞIM. Eskiden "ArvoLab çalışması" kartının gövdesiydi.
            Müşteri takip portalında yalnızca YAYIMLANAN (paylaşılan) sürümü
            görür ve seçtiği metne yorum bırakır; canlı metin müşteriye
            gitmez (ArvoLab arvoos_ara_surum, müşteri kipi).
          */}
          <PanelDrawer triggerLabel="Ara paylaşım" triggerClassName="os-menu-item" yerlesim="sag" kompakt kicker={kicker} title="Ara paylaşım" description="Müşteri takip ekranında yalnızca paylaştığınız sürümü görür ve seçtiği metne yorum bırakır."
            baslikEki={calisma?.paylasim ? <DurumEtiketi ton="info">Müşteri görüyor</DurumEtiketi> : undefined}>
            {!calisma ? calismaYok : (
              <div className="alk-govde">
                <dl className="alk-durum">
                  <div>
                    <dt>Paylaşılan sürüm</dt>
                    <dd data-alk="paylasim">
                      {calisma.paylasim
                        ? `${zaman(calisma.paylasim.created_at)} sürümü · ${calisma.paylasim.kelime.toLocaleString("tr-TR")} kelime${calisma.paylasim.paylasan ? ` · paylaşan ${calisma.paylasim.paylasan}` : ""}`
                        : "Henüz paylaşılmadı"}
                    </dd>
                  </div>
                  <div>
                    <dt>ArvoLab’daki metin</dt>
                    <dd data-alk="canli">
                      {calisma.canli_kelime.toLocaleString("tr-TR")} kelime
                      {calisma.canli_degisti ? <strong className="alk-uyari"> · paylaşılandan sonra değişti</strong> : null}
                    </dd>
                  </div>
                </dl>
                {musteriBaglantisi ? (
                  <>
                    {calisma.paylasim ? (
                      <div className="alk-baglanti">
                        <label htmlFor={`alk-baglanti-${isId}`}>Müşteri bağlantısı</label>
                        <div>
                          <input id={`alk-baglanti-${isId}`} className="alk-baglanti-girdi" readOnly value={musteriBaglantisi} />
                          <KopyalaDugmesi metin={musteriBaglantisi} etiket="Bağlantıyı kopyala" sinif={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} />
                        </div>
                        <small>Bağlantı işin takip ekranını açar; müşteri ara sürümü “Ara sürüm” bölümünde görür.</small>
                      </div>
                    ) : null}
                    <div className="alk-eylem">
                      <form action={araSurumuPaylas}>
                        <input type="hidden" name="workflow_id" value={isId} />
                        <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Paylaşılıyor…">
                          {calisma.paylasim ? "Güncel sürümü paylaş" : "Ara sürümü müşteriyle paylaş"}
                        </GonderDugmesi>
                      </form>
                      {calisma.paylasim ? (
                        <form action={araSurumPaylasiminiKaldir}>
                          <input type="hidden" name="workflow_id" value={isId} />
                          <GonderDugmesi className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} bekleyenEtiket="Kaldırılıyor…">Paylaşımı kaldır</GonderDugmesi>
                        </form>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="opd-empty">Müşteriyle paylaşmak için işin takip kodlu bir sözleşmesi olmalı.</p>
                )}
                <h3 className="alk-alt-baslik">Müşteri yorumları{calisma.yorumlar.length ? ` · ${calisma.yorumlar.length}` : ""}</h3>
                {calisma.yorumlar.length ? (
                  <ol className="alk-yorumlar">
                    {calisma.yorumlar.map((y) => (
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
              </div>
            )}
          </PanelDrawer>
        </div>
      </details>
    </div>
  );
}
