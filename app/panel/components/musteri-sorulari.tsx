import { PanelDrawer } from "./panel-drawer";
import { GonderDugmesi } from "./gonder-dugmesi";
import { VazgecDugmesi } from "./vazgec-dugmesi";
import { OnayKutusu } from "./ui";
import { SerbestSorular } from "./serbest-sorular";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { bekleyenYanitSayisi, cevapYazisi, SORU_DURUMU_ADLARI, SORU_TURU_ADLARI, type MusteriSorusu, type SoruSablonu } from "@/lib/musteri-sorulari";
import { musteriSorusuGonder } from "../crm/musteri-sorusu-actions";
import "./kayit-formu.css";
import "./musteri-sorulari.css";

/*
  MÜŞTERİ SORULARI (13.12.2026, 20261213191828). Aynı liste üç yerde:
  sözleşme detayı (satışçı gönderir ve cevapları izler), Operasyona aktar
  çekmecesi (salt okunur: soru, cevap, cevap tarihi, bekleyen sayısı) ve
  iş detayı (operasyon aynı cevapları görür, takip sorusu sorar). Üç
  ekranın aynı cümleyi yazması için liste tek bileşen; "Henüz belli değil"
  ve "Yanıt bekleniyor" ayrı tonla çizilir (lib/musteri-sorulari cevapYazisi).
*/
export function SoruListesi({ sorular, bos = "Henüz soru gönderilmedi." }: { sorular: MusteriSorusu[]; bos?: string }) {
  if (!sorular.length) return <p className="msoru-bos">{bos}</p>;
  return (
    <ol className="msoru-liste">
      {sorular.map((s) => (
        <li key={s.id} className="msoru-satir" data-durum={s.durum}>
          <p className="msoru-soru">{s.soru}</p>
          <p className="msoru-cevap" data-durum={s.durum}>
            <span className="msoru-durum">{SORU_DURUMU_ADLARI[s.durum]}</span>
            {s.durum === "yanitlandi" ? <b>{cevapYazisi(s)}</b> : null}
          </p>
          <p className="msoru-meta">
            <span>{SORU_TURU_ADLARI[s.tur]}</span>
            {s.kaynak ? <span>{s.kaynak === "operasyon" ? "Operasyon sorusu" : "Satış sorusu"}{s.soran_ad ? ` · ${s.soran_ad}` : ""}</span> : null}
            {s.yanit_at ? <time dateTime={s.yanit_at}>Cevap {istanbulDateTime(s.yanit_at, { dateStyle: "medium", timeStyle: "short" })}</time> : null}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function SoruOzeti({ sorular }: { sorular: MusteriSorusu[] }) {
  const bekleyen = bekleyenYanitSayisi(sorular);
  return (
    <p className="msoru-ozet" role="status">
      <span>{sorular.length} soru</span>
      <span data-ton={bekleyen ? "bekliyor" : "tamam"}>{bekleyen ? `${bekleyen} yanıt bekleniyor` : "Tümü yanıtlandı"}</span>
    </p>
  );
}

/**
 * Soru gönderme çekmecesi. Şablonlar sözleşmenin hizmetine göre süzülmüş
 * gelir; serbest soru satırları istemcide eklenir. `isId` verilirse soru
 * iş detayından (operasyon) gider.
 */
export function SoruGonderCekmecesi({ sozlesmeId, isId = null, sablonlar, hizmetAdi, musteri, etiket = "Müşteriye soru gönder", baslangicAcik = false }: {
  sozlesmeId: string;
  isId?: string | null;
  sablonlar: SoruSablonu[];
  hizmetAdi: string | null;
  musteri: string;
  etiket?: string;
  baslangicAcik?: boolean;
}) {
  return (
    <PanelDrawer
      triggerLabel={etiket}
      triggerClassName={dugmeSinifi({ tur: "ikincil", boyut: "sik" })}
      yerlesim="sag"
      kompakt
      baslangicAcik={baslangicAcik}
      kicker={isId ? "OPERASYON · TAKİP SORUSU" : "SÖZLEŞME · MÜŞTERİ SORULARI"}
      title={etiket}
      description={`${musteri} · Sorular müşterinin takip ekranında “Sizden beklenenler” altında görünür.`}
    >
      <form action={musteriSorusuGonder} className="panel-form kayit-formu msoru-form">
        <input type="hidden" name="contract_id" value={sozlesmeId} />
        {isId ? <input type="hidden" name="workflow_id" value={isId} /> : null}
        <div className="msoru-form-govde">
          <p className="kayit-formu-bolum">Şablonlar{hizmetAdi ? ` · ${hizmetAdi}` : ""}</p>
          {sablonlar.length ? (
            <ul className="msoru-sablonlar">
              {sablonlar.map((s) => (
                <li key={s.id}>
                  <label className="msoru-sablon">
                    <OnayKutusu name="sablon" value={s.id} />
                    <span>
                      <b>{s.soru}</b>
                      <small>{SORU_TURU_ADLARI[s.tur]}{s.tur === "secenek" ? ` · ${s.secenekler.join(" / ")}` : ""}{s.hizmet_adi ? "" : " · Tüm hizmetler"}</small>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="msoru-bos">Bu hizmet için şablon yok. Şablonları Ayarlar → Müşteri soruları&apos;nda tanımlayabilirsiniz; aşağıya serbest soru da yazabilirsiniz.</p>}
          <p className="kayit-formu-bolum">Serbest soru</p>
          <SerbestSorular />
        </div>
        <div className="panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Gönderiliyor…">Soruları gönder</GonderDugmesi>
        </div>
      </form>
    </PanelDrawer>
  );
}
