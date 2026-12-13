import { PanelDrawer } from "../components/panel-drawer";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { VazgecDugmesi } from "../components/vazgec-dugmesi";
import { DurumEtiketi, Girdi, MetinAlani, OnayKutusu, Secim, TarihAlani } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { donemAdi } from "@/lib/docentlik/beyan";
import { kurallariDenetle } from "@/lib/docentlik/puan";
import type { KriterSetiSatiri } from "@/lib/docentlik/erisim";
import { kriterSetiniDogrula, kriterTaslagiKaydet } from "./actions";
import "../components/kayit-formu.css";
import "./docentlik.css";

const DURUM_ADI = { taslak: "Taslak", dogrulandi: "Doğrulandı", geri_cekildi: "Geri çekildi" } as const;
const DURUM_TONU = { taslak: "warning", dogrulandi: "success", geri_cekildi: "neutral" } as const;

/*
  KRİTER SETLERİ (13.12.2026). Ön puan YALNIZCA doğrulanmış setle
  hesaplanır. Doğrulama bir kişinin, resmî metnin adını, adresini ve
  yayım tarihini yazarak "madde madde karşılaştırdım" demesidir; kayıtta
  kim ve ne zaman olduğu kalır. Doğrulanmış set değiştirilemez, yeni
  sürüm açılır (eskisi geri çekilir).

  Eskiden eşikler AkademikMerkez'in HTML formuna gömülüydü ("kontrol
  tarihi 25.11.2026"); o eşikler burada güncel kural sayılmaz, yalnızca
  taslağın başlangıcı olabilir.
*/
export function KriterSetleri({ setler, duzenleyebilir, temelAlanlar, donemler }: {
  setler: KriterSetiSatiri[];
  duzenleyebilir: boolean;
  temelAlanlar: string[];
  donemler: { deger: string; ad: string }[];
}) {
  const ornek = setler.find((s) => s.durum === "dogrulandi") ?? setler[0];
  return (
    <section className="panel-card talep-bilgi dct-kriterler" aria-label="Kriter setleri">
      <div className="dct-kriter-bas">
        <p className="dct-not" data-ton="bilgi">
          Ön puan yalnızca <b>doğrulanmış</b> bir setle hesaplanır. Eşikleri resmî ÜAK metniyle madde madde karşılaştırıp doğrulayın; doğrulanmış set bulunmayan alan ve dönemde teslim “Kriter doğrulaması bekleniyor” olarak kalır.
        </p>
        {duzenleyebilir ? <TaslakCekmecesi baslik="Yeni kriter seti" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={ornek ?? null} yeni /> : null}
      </div>
      {setler.length ? (
        <ul className="dct-set-liste">
          {setler.map((s) => {
            const { kurallar } = kurallariDenetle(s.kurallar);
            return (
              <li key={s.id} className="dct-set" data-durum={s.durum}>
                <div className="dct-set-bas">
                  <div>
                    <b>{s.temel_alan} · {donemAdi(s.donem)}</b>
                    <small>{s.ad} · sürüm {s.surum}</small>
                  </div>
                  <DurumEtiketi ton={DURUM_TONU[s.durum]}>{DURUM_ADI[s.durum]}</DurumEtiketi>
                </div>
                {s.durum !== "taslak" ? (
                  <p className="dct-set-kaynak">
                    Kaynak: {s.kaynak_url ? <a href={s.kaynak_url} target="_blank" rel="noreferrer">{s.kaynak_adi}</a> : s.kaynak_adi}
                    {s.kaynak_tarihi ? ` · yayım ${istanbulDateTime(`${s.kaynak_tarihi}T12:00:00Z`, { dateStyle: "medium" })}` : ""}
                    {s.dogrulama_at ? ` · doğrulayan ${s.dogrulayan_ad ?? "—"}, ${istanbulDateTime(s.dogrulama_at, { dateStyle: "medium", timeStyle: "short" })}` : ""}
                  </p>
                ) : <p className="dct-set-kaynak">Doğrulanmadı: bu set ön puanda kullanılmaz.</p>}
                {kurallar ? (
                  <details className="dct-set-ayrinti">
                    <summary>{kurallar.maddeler.length} madde · {kurallar.kosullar.length} koşul</summary>
                    <ul>
                      {kurallar.kosullar.map((k) => <li key={k.kod}><b>{k.ad}</b> — {k.aciklama}</li>)}
                    </ul>
                  </details>
                ) : <p className="dct-not" data-ton="bekliyor">Kurallar okunamıyor; bu set doğrulanamaz.</p>}
                {duzenleyebilir ? (
                  <div className="dct-set-eylem">
                    {s.durum === "taslak" ? <TaslakCekmecesi baslik="Taslağı düzenle" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} /> : null}
                    {s.durum === "taslak" && kurallar ? <DogrulaCekmecesi set={s} /> : null}
                    {s.durum !== "taslak" ? <TaslakCekmecesi baslik="Yeni sürüm" temelAlanlar={temelAlanlar} donemler={donemler} kaynak={s} yeni /> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : <div className="dct-bos-durum"><b>Kriter seti yok</b><p>Yönetici bir taslak oluşturup resmî kaynakla doğrulayana kadar teslimler “Kriter doğrulaması bekleniyor” olarak kalır.</p></div>}
    </section>
  );
}

function TaslakCekmecesi({ baslik, temelAlanlar, donemler, kaynak, yeni = false }: {
  baslik: string; temelAlanlar: string[]; donemler: { deger: string; ad: string }[]; kaynak: KriterSetiSatiri | null; yeni?: boolean;
}) {
  const donemListesi = kaynak && !donemler.some((d) => d.deger === kaynak.donem) ? [{ deger: kaynak.donem, ad: donemAdi(kaynak.donem) }, ...donemler] : donemler;
  return (
    <PanelDrawer triggerLabel={baslik} triggerClassName={dugmeSinifi({ tur: yeni && !kaynak ? "birincil" : "ikincil", boyut: "sik" })} yerlesim="sag"
      kicker="DOÇENTLİK · KRİTER SETİ" title={baslik}
      description={yeni ? "Taslak olarak kaydedilir; ön puanda kullanılması için resmî kaynakla doğrulanmalı." : "Yalnızca taslak düzenlenebilir."}>
      <form action={kriterTaslagiKaydet} className="panel-form kayit-formu dct-form">
        {!yeni && kaynak ? <input type="hidden" name="set_id" value={kaynak.id} /> : null}
        <div className="dct-form-govde">
          <Secim etiket="Temel alan" name="temel_alan" defaultValue={kaynak?.temel_alan ?? ""} required disabled={!yeni}>
            <option value="">Seçin</option>
            {temelAlanlar.map((a) => <option key={a} value={a}>{a}</option>)}
          </Secim>
          {!yeni && kaynak ? <><input type="hidden" name="temel_alan" value={kaynak.temel_alan} /><input type="hidden" name="donem" value={kaynak.donem} /></> : null}
          <Secim etiket="Başvuru dönemi" name="donem" defaultValue={kaynak?.donem ?? ""} required disabled={!yeni}>
            <option value="">Seçin</option>
            {donemListesi.map((d) => <option key={d.deger} value={d.deger}>{d.ad}</option>)}
          </Secim>
          <Girdi etiket="Set adı" name="ad" required maxLength={200} defaultValue={kaynak?.ad ?? ""} />
          <MetinAlani etiket="Kurallar (JSON)" name="kurallar" required rows={14} className="dct-json" defaultValue={kaynak ? JSON.stringify(kaynak.kurallar, null, 2) : ""}
            aciklama="Maddeler, yayın puanları, ortak yazarlık, atıf, faaliyet puanları ve asgari koşullar. Kaydederken denetlenir." />
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Kaydediliyor…">Taslak olarak kaydet</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}

function DogrulaCekmecesi({ set }: { set: KriterSetiSatiri }) {
  return (
    <PanelDrawer triggerLabel="Resmî kaynakla doğrula" triggerClassName={dugmeSinifi({ boyut: "sik" })} yerlesim="sag" kompakt
      kicker="DOÇENTLİK · DOĞRULAMA" title="Kriter setini doğrula"
      description={`${set.temel_alan} · ${donemAdi(set.donem)} · sürüm ${set.surum}. Doğrulanan set değiştirilemez; bu alan ve dönemin teslimleri bu setle puanlanır.`}>
      <form action={kriterSetiniDogrula} className="panel-form kayit-formu dct-form">
        <input type="hidden" name="set_id" value={set.id} />
        <div className="dct-form-govde">
          <Girdi etiket="Resmî kaynağın adı" name="kaynak_adi" required maxLength={300} placeholder="ÜAK Doçentlik Başvuru Şartları — temel alan tablosu" />
          <Girdi etiket="Resmî kaynağın adresi" name="kaynak_url" type="url" required maxLength={500} placeholder="https://www.uak.gov.tr/…" />
          <TarihAlani etiket="Resmî metnin yayım tarihi" name="kaynak_tarihi" required />
          <MetinAlani etiket="Not (isteğe bağlı)" name="notu" rows={3} maxLength={1000} />
          <label className="dct-onay"><OnayKutusu name="karsilastirdim" required /> <span>Eşikleri resmî metinle madde madde karşılaştırdım.</span></label>
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Doğrulanıyor…">Doğrula</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}
