import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { donemAdi, donemSecenekleri, type AdayBeyani } from "@/lib/docentlik/beyan";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import { aydinlatmaMetniMi } from "@/lib/docentlik/aydinlatma";
import { acikRizaIslemi, aydinlatmaOkundu, belgeIslemi, formuTeslimEt, taslakKaydet } from "../actions";
import { AdayFormu } from "./aday-formu";
import { AydinlatmaOnayi } from "./aydinlatma-onayi";
import "../../durum/[slug]/status-lookup.css";
import "./aday.css";

export const metadata: Metadata = { title: "Doçentlik Ön Değerlendirme Formu", robots: { index: false, follow: false } };

type AdayFormuVerisi = {
  id: string; kurum: string; aday_ad: string; aday_eposta: string | null; temel_alan: string | null; donem: string | null;
  son_gecerlilik: string; teslim_at: string | null; durum: "acik" | "teslim" | "iptal" | "suresi_doldu" | "yayimlanmadi";
  kurum_logo: string | null; aydinlatma: unknown; aydinlatma_surum: number | null; aydinlatma_okundu_at: string | null;
  acik_riza_metni: string | null; acik_riza: boolean; acik_riza_geri?: boolean;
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
  const aydinlatma = aydinlatmaMetniMi(f.aydinlatma);
  // Logo yalnızca https adresinden (kurum ayarındaki adres); başka bir şey çizilmez.
  const logo = f.kurum_logo && /^https:\/\//.test(f.kurum_logo) ? f.kurum_logo : null;
  const sonGun = istanbulDateTime(f.son_gecerlilik, { dateStyle: "long", timeStyle: "short" });
  const donemler = donemSecenekleri(todayInIstanbul());
  if (f.donem && !donemler.includes(f.donem)) donemler.unshift(f.donem);

  return (
    <div className="status-lookup-shell dfa">
      <header className="trk-topbar">
        <div className="trk-topbar-inner">
          <div className="trk-topbar-title dfa-kurum">
            {logo ? <img src={logo} alt={`${f.kurum} logosu`} className="dfa-logo" /> : <span className="dfa-logo dfa-logo-harf" aria-hidden="true">{f.kurum.slice(0, 1).toLocaleUpperCase("tr-TR")}</span>}
            <span><strong>{f.kurum}</strong><span>Doçentlik Ön Değerlendirme Formu</span></span>
          </div>
        </div>
      </header>
      <main className="dfa-ekran">
        {f.durum === "acik" && aydinlatma ? (
          <>
            <div className="dfa-bas">
              <h1>Doçentlik Ön Değerlendirme Formu</h1>
              <p className="dfa-son-gun">Bağlantının son günü: <b>{sonGun}</b></p>
              <p>Sayın {f.aday_ad}, bilgilerinizi adım adım girin. İstediğiniz an <b>Taslağı kaydet</b> ile ayrılıp aynı bağlantıyla devam edebilirsiniz.</p>
            </div>
            {!f.aydinlatma_okundu_at ? (
              <AydinlatmaOnayi kurum={f.kurum} metin={aydinlatma} eylem={aydinlatmaOkundu.bind(null, anahtar, f.aydinlatma_surum ?? 0)} />
            ) : (
            <AdayFormu
              taslakEylemi={taslakKaydet.bind(null, anahtar)}
              teslimEylemi={formuTeslimEt.bind(null, anahtar)}
              belgeEylemi={belgeIslemi.bind(null, anahtar)}
              rizaEylemi={acikRizaIslemi.bind(null, anahtar)}
              kvkk={{ okunduAt: f.aydinlatma_okundu_at, metin: aydinlatma, acikRizaMetni: f.acik_riza_metni, acikRiza: f.acik_riza, acikRizaGeri: f.acik_riza_geri === true }}
              taslak={f.taslak}
              varsayilan={{ ad: f.aday_ad, eposta: f.aday_eposta ?? "", temel_alan: f.temel_alan ?? "", donem: f.donem ?? "" }}
              donemler={donemler.map((d) => ({ deger: d, ad: donemAdi(d) }))}
              ilkBelgeler={f.belgeler}
              taslakAn={f.taslak_at}
            />
            )}
          </>
        ) : f.durum === "acik" || f.durum === "yayimlanmadi" ? (
          <section className="dfa-durum" data-durum="yayimlanmadi" role="status">
            <h1>Form henüz yayımlanmadı</h1>
            <p>{f.kurum}, kişisel verilerinizin işlenmesine ilişkin aydınlatma metnini henüz onaylamadı. Metin onaylanmadan formda bilgi toplanmaz. Bağlantınız {sonGun} tarihine kadar geçerli; lütfen danışmanınızla iletişime geçin.</p>
          </section>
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
