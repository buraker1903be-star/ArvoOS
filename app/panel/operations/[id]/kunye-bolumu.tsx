"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Dugme } from "../../components/ui/dugme";
import { Girdi } from "../../components/ui/girdi";
import { KUNYE_ALANLARI, KUNYE_EN_UZUN, AKADEMIK_ALANLAR, type Kunye } from "@/lib/musteri-kunyesi";
import { updateKunyeAkademik } from "../actions";
import "./is-bilgileri-cekmecesi.css";

/*
  MÜŞTERİ KÜNYESİ BÖLÜMÜ (08.12.2026, "İş bilgileri" çekmecesi).
  Üniversite, fakülte ve bölüm aynı çekmecenin içinde düzenleniyor;
  Kaydet ve Vazgeç YALNIZCA bu bölüme uygulanıyor, çekmece açık kalıyor
  (PanelDrawer basaridaAcikKal). Eskiden künye ortada açılan pencerenin
  içinde ikinci bir pencereyle düzenleniyordu ve o form iletişim
  bilgilerini de birlikte yazıyordu.

  Kaydetme sunucuda öteki künye alanlarını ve iletişimi güncel kayıttan
  koruyor (actions.ts updateKunyeAkademik). Kayıt başarılıysa düzenleme
  kipi kapanır; hata bildirimle gelir ve form yazılan değerlerle açık
  kalır. Odak: Düzenle → ilk alan; Vazgeç/Kaydet → Düzenle düğmesi.
  Örnek metin (placeholder) yok: boş alanda "Ege Üniversitesi" kayıtlı
  bir değer gibi görünüyordu.
*/
const ALANLAR = KUNYE_ALANLARI.filter((alan) => (AKADEMIK_ALANLAR as readonly string[]).includes(alan.anahtar));

function KaydetDugmesi() {
  const { pending } = useFormStatus();
  return <Dugme type="submit" tur="birincil" boyut="sik" yukleniyor={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</Dugme>;
}

export function KunyeBolumu({ kunye, opportunityId, workflowId, duzenlenebilir }: {
  kunye: Kunye | null;
  /** Fırsat bağlı değilse künye tutulamıyor; düzenleme de yok. */
  opportunityId: string | null;
  workflowId: string;
  duzenlenebilir: boolean;
}) {
  const [duzenle, setDuzenle] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  /* Kip değişince odak bir önceki bağlamda kaybolmasın (Esc ile çekmece
     kapanmadan klavyeyle devam edilebilsin). İlk çizimde odak taşınmaz. */
  const ilk = useRef(true);
  useEffect(() => {
    if (ilk.current) { ilk.current = false; return; }
    if (duzenle) formRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    else document.getElementById("ibc-kunye-duzenle")?.focus();
  }, [duzenle]);

  const kaydet = async (formData: FormData) => {
    const sonuc = await updateKunyeAkademik(formData);
    if (sonuc?.tamam) setDuzenle(false);
  };
  const yetkili = duzenlenebilir && Boolean(opportunityId);

  return (
    <section className="ibc-bolum" aria-labelledby="ibc-kunye-baslik">
      <div className="ibc-bolum-bas">
        <h3 id="ibc-kunye-baslik">Müşteri künyesi</h3>
        {yetkili && !duzenle ? (
          <Dugme id="ibc-kunye-duzenle" tur="ikincil" boyut="sik" onClick={() => setDuzenle(true)} aria-label="Müşteri künyesini düzenle">Düzenle</Dugme>
        ) : null}
      </div>
      {duzenle && opportunityId ? (
        <form ref={formRef} action={kaydet} className="ibc-form">
          <input type="hidden" name="opportunity_id" value={opportunityId} />
          <input type="hidden" name="workflow_id" value={workflowId} />
          {ALANLAR.map((alan) => (
            <Girdi key={alan.anahtar} etiket={alan.etiket} name={alan.anahtar} defaultValue={String(kunye?.[alan.anahtar] ?? "")} maxLength={KUNYE_EN_UZUN} />
          ))}
          <div className="ibc-form-eylem">
            <Dugme tur="ikincil" boyut="sik" onClick={() => setDuzenle(false)}>Vazgeç</Dugme>
            <KaydetDugmesi />
          </div>
        </form>
      ) : (
        <dl className="ibc-satirlar">
          {ALANLAR.map((alan) => {
            const deger = String(kunye?.[alan.anahtar] ?? "").trim();
            return <div key={alan.anahtar}><dt>{alan.etiket}</dt><dd>{deger || <span className="ibc-bos">Belirtilmemiş</span>}</dd></div>;
          })}
        </dl>
      )}
      {!opportunityId ? <p className="ibc-ikincil">Bu iş bir talebe bağlı değil; künye tutulamıyor.</p> : null}
    </section>
  );
}
