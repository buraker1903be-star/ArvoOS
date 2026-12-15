import { TembelBaglanti as Link } from "./tembel-baglanti";
import { DugmeBaglanti, DurumEtiketi } from "./ui";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { donemAdi } from "@/lib/docentlik/beyan";
import { puanYazisi, type OnPuan } from "@/lib/docentlik/puan";
import { sonucDurumu } from "@/lib/docentlik/on-hesap";
import { DocentlikDayanak, HesapDurumEtiketi } from "./docentlik-dayanak";
import "./docentlik-ozeti.css";

export type DocentlikOzetVerisi = {
  id: string;
  aday_ad: string;
  temel_alan: string | null;
  donem: string | null;
  teslim_at: string | null;
  kriter_durumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor" | null;
  on_puan: OnPuan | null;
  uzman_puan: number | string | null;
  uzman_ad: string | null;
  deneme?: boolean;
};

/*
  DOÇENTLİK ÖN DEĞERLENDİRME ÖZETİ (13.12.2026). Talep detayında ve
  Operasyona aktar çekmecesinde aynı cümle: beyana dayalı ön puan, uzman
  onaylı puan (AYRI), kriter durumu ve ilk eksikler. Ön puan ile uzman
  puanı yan yana ama ayrı etiketlerle — biri ötekinin yerine okunmasın.
*/
export function DocentlikOzeti({ veri, baglanti = true }: { veri: DocentlikOzetVerisi; baglanti?: boolean }) {
  const p = veri.on_puan;
  // Demo puan (yalnızca deneme formu) gösterilir ama resmî ön puan gibi değil: etiketi ayrı.
  const demo = veri.kriter_durumu === "demo";
  /* 15.12.2026: PDF taslağıyla otomatik ön hesaplama ('on_hesap') da puan gösterir; durumu ve dayanağı ayrı (DocentlikDayanak). */
  const dogrulandi = (veri.kriter_durumu === "dogrulandi" || veri.kriter_durumu === "on_hesap" || demo) && p;
  const durum = sonucDurumu(veri.kriter_durumu, p);
  return (
    <div className="dozet" data-durum={veri.kriter_durumu ?? "bekliyor"}>
      <p className="dozet-bas">
        <b>{veri.aday_ad}</b>
        {veri.deneme ? <DurumEtiketi ton="neutral">Deneme</DurumEtiketi> : null}
        <span>{veri.temel_alan ?? "Temel alan seçilmedi"} · {donemAdi(veri.donem)}</span>
        {veri.teslim_at ? <time dateTime={veri.teslim_at}>Teslim {istanbulDateTime(veri.teslim_at, { dateStyle: "medium", timeStyle: "short" })}</time> : null}
      </p>
      <dl className="dozet-puanlar">
        <div>
          <dt>{demo ? "Demo puan · Resmî doğrulama bekliyor" : "Beyana dayalı ön puan"}</dt>
          <dd className="dozet-puan">{dogrulandi ? puanYazisi(p.toplam) : <DurumEtiketi ton="warning">Kriter doğrulaması bekleniyor</DurumEtiketi>}{durum ? <HesapDurumEtiketi durum={durum} /> : null}</dd>
        </div>
        {dogrulandi ? <div><dt>Doktora sonrası</dt><dd>{puanYazisi(p.doktoraSonrasi)}</dd></div> : null}
        <div>
          <dt>Uzman onaylı puan</dt>
          <dd>{veri.uzman_puan != null ? puanYazisi(Number(veri.uzman_puan)) : <span className="dozet-yok">Henüz yok</span>}</dd>
        </div>
      </dl>
      {dogrulandi ? (
        p.eksikler.length ? (
          <>
          {/* Başlıksız liste "Toplam puan: 49 puan"ı mevcut puan gibi okutuyordu: satırlar EKSİK miktarı. */}
          <p className="dozet-eksik-bas">Eksik kalanlar</p>
          <ul className="dozet-eksikler" aria-label="Eksikler">
            {p.eksikler.slice(0, 4).map((e) => <li key={e}>{e}</li>)}
            {p.eksikler.length > 4 ? <li>+{p.eksikler.length - 4} eksik daha</li> : null}
          </ul>
          </>
        ) : <p className="dozet-tamam">Ön değerlendirmede eksik görünmüyor.</p>
      ) : null}
      {dogrulandi && durum && p.hesap ? <DocentlikDayanak p={p} durum={durum} /> : null}
      {dogrulandi && !(durum && p.hesap) ? <p className="dozet-kriter">{p.kriter.ad} · sürüm {p.kriter.surum}</p> : null}
      {dogrulandi && durum && p.hesap && durum !== "dogrulandi" ? <p className="dozet-kriter">Kriter: {p.kriter.ad} · sürüm {p.kriter.surum} · {p.hesap.setDurumu === "dogrulandi" ? "onaylı (başka dönem)" : "taslak, uzman onayı bekliyor"}</p> : null}
      {/* Rapor (14.12.2026): teslim edilmiş formda, kriter beklense de açılır — rapor "Kriter doğrulaması
          bekleniyor" ve ek soruları gösterir; satışçı eksikleri doğrulamayı beklemeden sorabilir. */}
      {baglanti ? (
        <div className="dozet-eylem">
          {veri.teslim_at ? <DugmeBaglanti href={`/panel/docentlik/${veri.id}/rapor`} boyut="sik">Raporu aç</DugmeBaglanti> : null}
          {veri.teslim_at ? <DugmeBaglanti href={`/panel/docentlik/${veri.id}/rapor/pdf`} tur="ikincil" boyut="sik" download>PDF indir</DugmeBaglanti> : null}
          <Link href={`/panel/docentlik/${veri.id}`} className="dozet-ac">Ön değerlendirmeyi aç</Link>
        </div>
      ) : null}
    </div>
  );
}
