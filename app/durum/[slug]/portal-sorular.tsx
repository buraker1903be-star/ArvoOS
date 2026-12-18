"use client";

import { useActionState, useState } from "react";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "@/app/panel/components/ui/os5-bilesenler.css";
import { useFormStatus } from "react-dom";
import { soruYanitla, type SoruYanitState } from "../../takip/actions";
import { cevapYazisi, CEVAP_EN_UZUN, type MusteriSorusu } from "@/lib/musteri-sorulari";
import { formatDateTime, IconCheck } from "./status-view";

/*
  SİZDEN BEKLENENLER · SORULAR (13.12.2026, 20261213191828). Ekibin
  imzalı sözleşmeden gönderdiği sorular. Tarih, seçenek ve kısa metin
  cevabı; her soruda ayrıca "Henüz belli değil" — boş bırakmaktan farklı:
  ekip müşterinin soruyu gördüğünü ve henüz bilmediğini öğrenir, müşteri
  netleşince aynı yerden cevaplar. Yanıtlanan soru kilitlenir (ekip
  cevaba göre planlama yapıyor; değişiklik mesajla bildirilir).
*/
const bos: SoruYanitState = { error: null, success: null, sorular: null };

export function PortalSorular({ kod, sorular, onGuncel }: { kod: string; sorular: MusteriSorusu[]; onGuncel: (s: MusteriSorusu[]) => void }) {
  const acik = sorular.filter((s) => s.durum !== "yanitlandi");
  const yanitlanan = sorular.filter((s) => s.durum === "yanitlandi");
  /* Başarı bildirimi listede: yanıtlanan soru açık listeden çıktığı için formunun kendi satırı kayboluyor. */
  const [bildirim, setBildirim] = useState<string | null>(null);
  const sonuc = (yeni: MusteriSorusu[], mesaj: string | null) => { onGuncel(yeni); setBildirim(mesaj); };
  return (
    <div className="prt-sorular">
      {bildirim ? <p className="prt-basari" role="status">{bildirim}</p> : null}
      {acik.length ? (
        <ol className="prt-soru-liste">
          {acik.map((s) => <SoruFormu key={s.id} kod={kod} soru={s} onSonuc={sonuc} />)}
        </ol>
      ) : (
        <p className="prt-bos"><IconCheck size={14} />Tüm soruları yanıtladınız. Teşekkür ederiz.</p>
      )}
      {yanitlanan.length ? (
        <details className="prt-yanitlanan">
          <summary>Yanıtladığınız sorular · {yanitlanan.length}</summary>
          <ul>
            {yanitlanan.map((s) => (
              <li key={s.id}>
                <span>{s.soru}</span>
                <b>{cevapYazisi(s)}</b>
                {s.yanit_at ? <small>{formatDateTime(s.yanit_at)}</small> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function SoruFormu({ kod, soru, onSonuc }: { kod: string; soru: MusteriSorusu; onSonuc: (s: MusteriSorusu[], mesaj: string | null) => void }) {
  const [state, action] = useActionState(async (onceki: SoruYanitState, formData: FormData) => {
    const sonuc = await soruYanitla(onceki, formData);
    if (sonuc.sorular) onSonuc(sonuc.sorular, sonuc.success);
    return sonuc;
  }, bos);
  const [secim, setSecim] = useState("");
  const kimlik = `prt-soru-${soru.id}`;
  return (
    <li className="prt-soru" data-durum={soru.durum}>
      <form action={action} className="prt-soru-form" aria-labelledby={`${kimlik}-baslik`}>
        <input type="hidden" name="tracking_code" value={kod} />
        <input type="hidden" name="soru_id" value={soru.id} />
        <p id={`${kimlik}-baslik`} className="prt-soru-metin">{soru.soru}</p>
        {soru.durum === "belli_degil" ? <p className="prt-soru-durum">“Henüz belli değil” dediniz · netleşince cevaplayın</p> : null}
        {soru.tur === "secenek" ? (
          <fieldset className="prt-secenekler">
            <legend className="prt-gizli">{soru.soru}</legend>
            {soru.secenekler.map((s) => (
              <label key={s} className="prt-secenek" data-secili={secim === s ? "" : undefined}>
                <input type="radio" name="cevap" value={s} checked={secim === s} onChange={() => setSecim(s)} />
                <span>{s}</span>
              </label>
            ))}
          </fieldset>
        ) : soru.tur === "tarih" ? (
          <label className="prt-alan">
            <span className="prt-gizli">Tarih</span>
            {/* Kamusal sayfa: panelin TarihSecici bileşeni burada yok; telefonun kendi tarih seçicisi açılır. */}
            <input type="date" name="cevap" className="os5-girdi prt-girdi" />
          </label>
        ) : (
          <label className="prt-alan">
            <span className="prt-gizli">Cevabınız</span>
            <textarea name="cevap" rows={2} maxLength={CEVAP_EN_UZUN} className="os5-metin prt-girdi" placeholder="Cevabınızı yazın" />
          </label>
        )}
        <div className="prt-soru-eylem">
          <GonderDugmesi />
          {soru.durum !== "belli_degil" ? (
            <button type="submit" name="belli_degil" value="1" className={dugmeSinifi({ tur: "ikincil" })} formNoValidate>Henüz belli değil</button>
          ) : null}
        </div>
        {state.error ? <p className="prt-hata" role="alert">{state.error}</p> : null}
      </form>
    </li>
  );
}

function GonderDugmesi() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={dugmeSinifi()} disabled={pending} aria-busy={pending || undefined}>
      {pending ? <span className="os5-dugme-donen" aria-hidden="true" /> : null}
      <span>{pending ? "Gönderiliyor…" : "Cevabı gönder"}</span>
    </button>
  );
}
