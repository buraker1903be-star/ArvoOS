import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { donemAdi, donemSecenekleri, type AdayBeyani } from "@/lib/docentlik/beyan";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import { belgeIslemi, formuTeslimEt, taslakKaydet } from "../actions";
import { AdayFormu } from "./aday-formu";
import "../../durum/[slug]/status-lookup.css";
import "./aday.css";

export const metadata: Metadata = { title: "Doçentlik Ön Değerlendirme Formu", robots: { index: false, follow: false } };

type AdayFormuVerisi = {
  id: string; kurum: string; aday_ad: string; aday_eposta: string | null; temel_alan: string | null; donem: string | null;
  son_gecerlilik: string; teslim_at: string | null; durum: "acik" | "teslim" | "iptal" | "suresi_doldu";
  taslak: AdayBeyani | null; taslak_at: string | null; belgeler: { id: string; tur: string; ad: string; boyut: number }[];
};

/*
  DOÇENTLİK ÖN DEĞERLENDİRME FORMU · ADAY (13.12.2026). Oturumsuz; kimlik
  bağlantıdaki anahtar. Aday puanı, uzman ekranını ya da CRM kaydını
  görmez: kapı işlevi (arvo_docentlik_aday_formu) bunları hiç döndürmüyor.
*/
export default async function DocentlikFormuSayfasi({ params }: { params: Promise<{ anahtar: string }> }) {
  const { anahtar } = await params;
  const admin = createAdminClient();
  if (!admin) {
    // AGENTS.md: eksik ortam değişkeni uygulamayı düşürmez, özelliği kapalı gösterir ve nedenini yazar.
    console.error("[docentlik-aday] SUPABASE_SERVICE_ROLE_KEY tanımlı değil; aday formu açılamıyor.");
    return (
      <div className="status-lookup-shell dfa">
        <main className="dfa-ekran">
          <section className="dfa-durum" role="status">
            <h1>Form şu anda açılamıyor</h1>
            <p>Sunucu yapılandırması tamamlanmadığı için form geçici olarak kullanılamıyor. Lütfen danışmanınızla iletişime geçin.</p>
          </section>
        </main>
      </div>
    );
  }
  const { data, error } = await admin.rpc("arvo_docentlik_aday_formu", { p_anahtar: anahtar });
  if (error) throw new Error("Form okunamadı: " + error.message);
  if (!data) notFound();
  const f = data as AdayFormuVerisi;
  const donemler = donemSecenekleri(todayInIstanbul());
  if (f.donem && !donemler.includes(f.donem)) donemler.unshift(f.donem);

  return (
    <div className="status-lookup-shell dfa">
      <header className="trk-topbar">
        <div className="trk-topbar-inner">
          <div className="trk-topbar-title">
            <strong>{f.kurum}</strong>
            <span>Doçentlik Ön Değerlendirme Formu</span>
          </div>
        </div>
      </header>
      <main className="dfa-ekran">
        {f.durum === "acik" ? (
          <>
            <div className="dfa-bas">
              <h1>Doçentlik Ön Değerlendirme Formu</h1>
              <p>Sayın {f.aday_ad}, bilgilerinizi adım adım girin. İstediğiniz an <b>Taslağı kaydet</b> ile ayrılıp aynı bağlantıyla devam edebilirsiniz. Bağlantının son günü: {istanbulDateTime(f.son_gecerlilik, { dateStyle: "long", timeStyle: "short" })}.</p>
            </div>
            <AdayFormu
              taslakEylemi={taslakKaydet.bind(null, anahtar)}
              teslimEylemi={formuTeslimEt.bind(null, anahtar)}
              belgeEylemi={belgeIslemi.bind(null, anahtar)}
              taslak={f.taslak}
              varsayilan={{ ad: f.aday_ad, eposta: f.aday_eposta ?? "", temel_alan: f.temel_alan ?? "", donem: f.donem ?? "" }}
              donemler={donemler.map((d) => ({ deger: d, ad: donemAdi(d) }))}
              ilkBelgeler={f.belgeler}
              taslakAn={f.taslak_at}
            />
          </>
        ) : (
          <section className="dfa-durum" data-durum={f.durum} role="status">
            <h1>{f.durum === "teslim" ? "Formunuz teslim edildi" : f.durum === "iptal" ? "Bu bağlantı iptal edildi" : "Bu bağlantının süresi doldu"}</h1>
            <p>
              {f.durum === "teslim"
                ? `Teşekkürler. Bilgileriniz ${istanbulDateTime(f.teslim_at!, { dateStyle: "long", timeStyle: "short" })} tarihinde ${f.kurum} danışmanınıza iletildi. Ön değerlendirme ve uzman incelemesinin sonucu size danışmanınız tarafından bildirilecek.`
                : f.durum === "iptal"
                  ? `Bu form bağlantısı ${f.kurum} tarafından iptal edildi. Yeni bir bağlantı için danışmanınızla iletişime geçin.`
                  : `Bağlantının son günü ${istanbulDateTime(f.son_gecerlilik, { dateStyle: "long", timeStyle: "short" })} idi. Kaydettiğiniz bilgiler saklanıyor; yeni bir bağlantı için danışmanınızla iletişime geçin.`}
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
