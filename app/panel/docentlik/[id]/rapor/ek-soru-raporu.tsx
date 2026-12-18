"use client";

import { useActionState } from "react";
import { GonderDugmesi } from "../../../components/gonder-dugmesi";
import { MetinAlani } from "../../../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import type { EkSoru } from "@/lib/docentlik/rapor";
import { musteriSorusuGonder } from "../../../crm/musteri-sorusu-actions";
import { ekSoruTaslagi, type EkSoruTaslagi } from "../../actions";
import "../../../components/kayit-formu.css";
import "../../docentlik.css";

/*
  EK SORU RAPORU (14.12.2026). Her eksik için ÜAK maddesi, eksik bilgi/
  belge, hazır soru ve cevabın neden önemli olduğu. Satışçı soruyu
  düzenler (boş bırakılan gönderilmez) ve MEVCUT müşteri soru akışıyla
  gönderir (musteriSorusuGonder → müşterinin takip ekranı): ayrı bir
  kanal açılmadı, yanıt aynı yerde döner. "Neden önemli" adaya GİTMEZ.

  Gönderim imzalı ve işi henüz açılmamış bir sözleşme ister (akışın
  kuralı); yoksa düğme kapalı ve nedeni yazılı.
*/
const SORU_EN_COK = 20;

export function EkSoruRaporu({ formId, sorular, sozlesme, engel, arvoaiAcik }: {
  formId: string; sorular: EkSoru[]; sozlesme: { id: string; no: string | null } | null; engel: string | null; arvoaiAcik: boolean;
}) {
  const [taslak, taslakIste, bekliyor] = useActionState<EkSoruTaslagi, FormData>(ekSoruTaslagi.bind(null, formId), { kimlik: 0 });
  const liste = sorular.slice(0, SORU_EN_COK);
  const yeni = taslak.sorular && taslak.sorular.length === sorular.length ? taslak.sorular : null;
  return (
    <section className="panel-card dct-kart dct-eksoru" aria-labelledby="dct-eksoru-baslik">
      <div className="dct-eksoru-bas">
        <h2 id="dct-eksoru-baslik">Ek soru raporu</h2>
        {liste.length ? (
          <form action={taslakIste}>
            <button type="submit" className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} disabled={bekliyor}
              title={arvoaiAcik ? undefined : "ArvoAI yapılandırılmadı"}>{bekliyor ? "ArvoAI yazıyor…" : "ArvoAI ile yeniden yaz"}</button>
          </form>
        ) : null}
      </div>
      <p className="dct-alt">ArvoAI&apos;a yalnızca ÜAK maddesi ve eksik alanın adı gider; adayın adı, iletişim bilgisi ve belgeleri gönderilmez.</p>
      {taslak.hata ? <p className="dct-not" data-ton="bekliyor" role="status">{taslak.hata}</p> : null}
      {yeni ? <p className="dct-not" data-ton="tamam" role="status">{taslak.saglayici} soruları yeniden yazdı; göndermeden önce okuyun.</p> : null}
      {sorular.length > SORU_EN_COK ? <p className="dct-not" data-ton="bekliyor">Müşteri soru akışı tek seferde en çok {SORU_EN_COK} soru alır; ilk {SORU_EN_COK} soru listelendi.</p> : null}
      {liste.length ? (
        <form action={musteriSorusuGonder} className="panel-form kayit-formu">
          <input type="hidden" name="contract_id" value={sozlesme?.id ?? ""} />
          <ol className="dct-eksoru-liste">
            {liste.map((s, i) => (
              <li key={s.anahtar}>
                <dl>
                  <div><dt>ÜAK maddesi</dt><dd>{s.madde}</dd></div>
                  <div><dt>Eksik bilgi / belge</dt><dd>{s.eksik}</dd></div>
                  <div><dt>Neden önemli</dt><dd>{s.neden}</dd></div>
                </dl>
                <MetinAlani key={`${taslak.kimlik}-${s.anahtar}`} etiket={`Adaya sorulacak (${i + 1})`} name={`serbest_soru_${i}`}
                  defaultValue={yeni?.[i] ?? s.soru} rows={2} maxLength={300} aciklama="Boş bırakılan soru gönderilmez." />
                <input type="hidden" name={`serbest_tur_${i}`} value="kisa_metin" />
              </li>
            ))}
          </ol>
          <div className="kayit-formu-eylem dct-eksoru-eylem">
            {engel ? <p className="dct-not" data-ton="bekliyor">{engel}</p> : null}
            <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Gönderiliyor…" kapali={Boolean(engel)}>
              {sozlesme?.no ? `${sozlesme.no} takip ekranına gönder` : "Müşteriye gönder"}
            </GonderDugmesi>
          </div>
        </form>
      ) : <p className="dct-not" data-ton="tamam">Eksik bilgi yok: bu teslim için ek soru gerekmiyor.</p>}
    </section>
  );
}
