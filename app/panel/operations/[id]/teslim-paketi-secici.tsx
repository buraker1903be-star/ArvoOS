"use client";

import { useState } from "react";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { TESLIM_DOSYALARI } from "@/lib/teslim-paketi/dosyalar";
import { VazgecDugmesi } from "../../components/vazgec-dugmesi";

/*
  TESLİM PAKETİ ÇEKMECESİNİN SEÇİCİSİ (14.12.2026). Uzman teslim edilecek
  sürümü seçer, pakete girecek dosyaları görür ve "ZIP'i indir" ile o
  sürümün paketini alır. İndirme düz bir bağlantı (GET rotası): paket
  istek anında üretilir, hiçbir şey kaydedilmez, müşteriye gönderilmez,
  iş tamamlanmaz. Varsayılan seçim en yeni sürüm.
*/

export type SeciciSurumu = { id: string; created_at: string; etiket: string | null; kelime: number; paylasimda: boolean; ayarli: boolean };

const zaman = (d: string) => istanbulDateTime(d, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function TeslimPaketiSecici({ isId, surumler }: { isId: string; surumler: SeciciSurumu[] }) {
  const [secili, setSecili] = useState(surumler[0]?.id ?? "");
  const surum = surumler.find((s) => s.id === secili);
  return (
    <div className="tpk-secici">
      <div className="tpk-govde">
        <fieldset className="tpk-surumler">
          <legend className="kayit-formu-bolum">Teslim edilecek sürüm</legend>
          <ul>
            {surumler.map((s, i) => (
              <li key={s.id}>
                <label className="tpk-surum" data-secili={s.id === secili ? "1" : "0"}>
                  <input type="radio" name="teslim_surumu" value={s.id} checked={s.id === secili} onChange={() => setSecili(s.id)} />
                  <span>
                    <b>{zaman(s.created_at)}</b>
                    <small>
                      {s.etiket ?? (i === 0 ? "En yeni sürüm" : "ArvoLab sürümü")} · {s.kelime.toLocaleString("tr-TR")} kelime
                      {s.paylasimda ? " · müşteriyle paylaşılan ara sürüm" : ""}
                      {s.ayarli ? "" : " · sayfa ayarı yok (A4, 2,5 cm)"}
                    </small>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <section className="tpk-dosyalar" aria-labelledby="tpk-dosyalar-baslik">
          <h3 id="tpk-dosyalar-baslik" className="kayit-formu-bolum">Pakete dahil dosyalar</h3>
          <ul>
            {TESLIM_DOSYALARI.map((d) => (
              <li key={d.ad}><b>{d.ad}</b><small>{d.tur}</small></li>
            ))}
          </ul>
          <p className="tpk-not">
            {surum ? <>Dosyaların hepsi <b>{zaman(surum.created_at)}</b> sürümünden üretilir. </> : null}
            Paket hazırlamak ya da indirmek müşteriye bir şey göndermez ve işi tamamlamaz.
          </p>
        </section>
      </div>
      <div className="panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        {surum ? (
          <a className={dugmeSinifi({})} href={`/panel/operations/${isId}/teslim-paketi?surum=${encodeURIComponent(surum.id)}`} download data-surum={surum.id}>
            ZIP&apos;i indir
          </a>
        ) : null}
      </div>
    </div>
  );
}
