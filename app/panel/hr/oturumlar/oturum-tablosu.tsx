"use client";

import { useEffect } from "react";
import { PanelDrawer, usePanelCekmece } from "../../components/panel-drawer";
import { DurumEtiketi } from "../../components/ui";
import "./oturumlar.css";

/*
  PERSONEL LİSTESİ + OTURUM GEÇMİŞİ ÇEKMECESİ (16.12.2026).

  Liste başına TEK sağ çekmece (tetikleyicisiz + acmaOlayi, CRM listelerinin
  düzeni): satıra basınca o kişinin kimliğiyle açılır, içerik açılıştaki
  kişiyi gösterir. Satır klavyeyle de açılır (adın düğmesi).

  Bütün metinler sunucuda Türkiye saatiyle yazılmış gelir; burada saat
  biçimlenmez (tarayıcının dilimi farklı olsa da aynı saat).
*/
export const OTURUM_CEKMECESI_OLAYI = "ik:oturum-gecmisi";

export type OturumSatiriGorunumu = {
  id: string;
  giris: string;
  kapanis: { tur: "acik" | "cikis" | "alan_degisti" | "kesildi"; ad: string; saat: string | null; sonGorulme: string | null; tahmini: string | null };
  sure: string;
  cihaz: string;
  /** Görüntüleme: oturumun son gördüğü panel sayfası; kayıtsa açılabilir (16.12.2026). */
  sonSayfa?: { ad: string; kayit: string | null } | null;
};

export type KisiSatiri = {
  id: string;
  ad: string;
  unvan: string | null;
  durum: "acik" | "kapali" | "girmedi";
  durumAdi: string;
  durumTonu: string;
  sonGiris: string;
  sonEtkinlik: string;
  cikis: OturumSatiriGorunumu["kapanis"] | null;
  sureMs: number;
  sure: string;
  hamSure: string;
  ortusmeVar: boolean;
  oturumlar: OturumSatiriGorunumu[];
};

const ac = (id: string) => window.dispatchEvent(new CustomEvent(OTURUM_CEKMECESI_OLAYI, { detail: { kisi: id } }));

/** Listede "Çıkış" hücresi: kesin saat, açıkken "—", kopmuşsa ayrı iki satır. */
function CikisHucresi({ k }: { k: KisiSatiri["cikis"] }) {
  if (!k) return <span className="oturum-soluk">—</span>;
  if (k.tur === "acik") return <span className="oturum-soluk">Oturum açık</span>;
  if (k.tur === "kesildi") {
    return (
      <span className="oturum-kesik">
        <span>Son görülme {k.sonGorulme}</span>
        <small>Tahmini kapanış {k.tahmini}</small>
      </span>
    );
  }
  return <span className="oturum-kesin"><span>{k.saat}</span>{k.tur === "alan_degisti" ? <small>Çalışma alanı değişti</small> : null}</span>;
}

export function OturumTablosu({ kisiler, aralikAdi }: { kisiler: KisiSatiri[]; aralikAdi: string }) {
  return (
    <>
      <div className="talep-tablo">
        <table className="crm-data-table oturum-tablo">
          <thead>
            <tr>
              <th scope="col">Personel</th>
              <th scope="col">Durum</th>
              <th scope="col">Son giriş</th>
              <th scope="col">Son etkinlik</th>
              <th scope="col">Çıkış</th>
              <th scope="col">Açık oturum süresi <small>{aralikAdi}</small></th>
            </tr>
          </thead>
          <tbody>
            {kisiler.length ? kisiler.map((k) => (
              <tr key={k.id} className="oturum-satir" data-durum={k.durum} data-kisi={k.id} onClick={() => ac(k.id)}>
                <td data-label="Personel">
                  <button type="button" className="oturum-kisi" onClick={(e) => { e.stopPropagation(); ac(k.id); }} aria-haspopup="dialog"
                    aria-label={`${k.ad}: oturum geçmişini aç`}>
                    <b>{k.ad}</b>
                    {k.unvan ? <small>{k.unvan}</small> : null}
                  </button>
                </td>
                <td data-label="Durum"><DurumEtiketi ton={k.durumTonu}>{k.durumAdi}</DurumEtiketi></td>
                <td data-label="Son giriş">{k.sonGiris}</td>
                <td data-label="Son etkinlik">{k.sonEtkinlik}</td>
                <td data-label="Çıkış"><CikisHucresi k={k.cikis} /></td>
                <td data-label="Açık oturum süresi" className="oturum-sure">
                  <b>{k.sure}</b>
                  {k.ortusmeVar ? <small title="Aynı anda açık oturumlar bir kez sayıldı">Örtüşme bir kez sayıldı</small> : null}
                </td>
              </tr>
            )) : (
              <tr><td colSpan={6} className="oturum-bos">Panele erişimi olan personel yok.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <PanelDrawer triggerLabel="Oturum geçmişi" title="Oturum geçmişi" kicker="PERSONEL OTURUMU" yerlesim="sag" tetikleyicisiz acmaOlayi={OTURUM_CEKMECESI_OLAYI} basaridaAcikKal>
        <OturumGecmisi kisiler={kisiler} aralikAdi={aralikAdi} />
      </PanelDrawer>
    </>
  );
}

function OturumGecmisi({ kisiler, aralikAdi }: { kisiler: KisiSatiri[]; aralikAdi: string }) {
  const cekmece = usePanelCekmece();
  const detay = cekmece?.acilis.detay as { kisi?: string } | null | undefined;
  const k = kisiler.find((x) => x.id === detay?.kisi) ?? null;
  const baslikAyarla = cekmece?.baslikAyarla;
  useEffect(() => {
    if (k) baslikAyarla?.({ title: k.ad, description: `${aralikAdi} · ${k.durumAdi}` });
  }, [k, aralikAdi, baslikAyarla]);
  if (!k) return <p className="oturum-soluk">Personel seçilmedi.</p>;
  return <OturumGecmisiGovdesi k={k} aralikAdi={aralikAdi} />;
}

/*
  Çekmecenin gövdesi; liste çekmecesi ve tek kişilik geçmiş çekmecesi
  (oturum-gecmisi-cekmecesi.tsx: personel detayı, üst çubuk) aynı çizimi
  kullanır.
*/
export function OturumGecmisiGovdesi({ k, aralikAdi }: { k: KisiSatiri; aralikAdi: string }) {
  return (
    <div className="oturum-gecmis">
      <dl className="oturum-gecmis-ozet">
        <div><dt>Açık oturum süresi</dt><dd>{k.sure}</dd></div>
        <div><dt>Oturum sayısı</dt><dd>{k.oturumlar.length}</dd></div>
        <div><dt>Son giriş</dt><dd>{k.sonGiris}</dd></div>
      </dl>
      {k.ortusmeVar ? (
        <p className="oturum-not">Bu dönemde aynı anda açık oturumlar var (iki cihaz ya da tarayıcı). Örtüşen süre toplamda bir kez sayıldı: oturumların tek tek toplamı {k.hamSure}, açık oturum süresi {k.sure}.</p>
      ) : null}
      {k.oturumlar.length ? (
        <ol className="oturum-liste" aria-label={`${k.ad} oturumları`}>
          {k.oturumlar.map((o) => (
            <li key={o.id} className="oturum-oge" data-tur={o.kapanis.tur}>
              <div className="oturum-oge-bas">
                <DurumEtiketi ton={o.kapanis.tur === "acik" ? "success" : o.kapanis.tur === "kesildi" ? "warning" : "neutral"}>{o.kapanis.ad}</DurumEtiketi>
                <span className="oturum-cihaz">{o.cihaz}</span>
              </div>
              <dl className="oturum-oge-alanlar">
                <div><dt>Giriş</dt><dd>{o.giris}</dd></div>
                {o.kapanis.tur === "kesildi" ? (
                  <>
                    <div><dt>Son görülme</dt><dd>{o.kapanis.sonGorulme}</dd></div>
                    <div><dt>Tahmini kapanış</dt><dd>{o.kapanis.tahmini} <small>kesin çıkış kaydı yok</small></dd></div>
                  </>
                ) : (
                  <div><dt>Kapanış</dt><dd>{o.kapanis.tur === "acik" ? "Oturum açık" : o.kapanis.saat}{o.kapanis.tur === "alan_degisti" ? <small> çalışma alanı değişti</small> : o.kapanis.tur === "cikis" ? <small> Çıkış yap</small> : null}</dd></div>
                )}
                <div><dt>Süre</dt><dd>{o.sure}{o.kapanis.tur === "acik" ? <small> sürüyor</small> : o.kapanis.tur === "kesildi" ? <small> son görülmeye kadar</small> : null}</dd></div>
                {o.sonSayfa ? <div><dt>Son sayfa</dt><dd>{o.sonSayfa.kayit ? <a href={o.sonSayfa.kayit}>{o.sonSayfa.ad}</a> : o.sonSayfa.ad}</dd></div> : null}
              </dl>
            </li>
          ))}
        </ol>
      ) : (
        <p className="oturum-soluk">{aralikAdi} içinde oturum yok.</p>
      )}
    </div>
  );
}
