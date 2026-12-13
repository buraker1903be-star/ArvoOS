import { getPanelContext } from "@/lib/panel-context";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { SABLON_EN_COK, SORU_EN_UZUN, SORU_TURLERI, SORU_TURU_ADLARI, soruTuruMu, type SoruSablonu } from "@/lib/musteri-sorulari";
import { Dugme, Girdi, MetinAlani, OnayKutusu, Secim } from "../components/ui";
import { soruSablonuEkle, soruSablonuGuncelle, soruSablonuSil } from "./musteri-soru-sablonlari-actions";
import "./adim-sablonlari.css";
import "./devir-formu.css";
import "./musteri-soru-sablonlari.css";

/*
  AYARLAR → SATIŞ → MÜŞTERİ SORULARI (13.12.2026). Satış sorumlusunun
  imzalı sözleşmeden müşteriye gönderdiği hazır sorular. Hizmet boşsa
  şablon her sözleşmede, doluysa yalnızca o hizmetin sözleşmesinde
  önerilir. Kurum özelindeki örnekler (AkademikMerkez: verileriniz hazır
  mı, sunum tarihi, etik kurul, analiz yöntemi) kodda değil, burada
  kurumun kendi kaydı. Tür eklendikten sonra değişmez; yeni tür için
  yeni şablon eklenir.
*/
export async function MusteriSoruSablonlari() {
  const { supabase, membership, izin } = await getPanelContext();
  const duzenler = izin("crm.soru_sablonu.yonet");
  const [{ data, error }, hizmetler] = await Promise.all([
    supabase.from("musteri_soru_sablonlari").select("id,hizmet_adi,soru,tur,secenekler,sira,aktif").eq("organization_id", membership.organization_id).order("sira").order("created_at"),
    kurumHizmetTurleri(supabase, membership.organization_id),
  ]);
  if (error) throw new Error("Soru şablonları okunamadı: " + error.message);
  const sablonlar = ((data ?? []) as SoruSablonu[]).filter((s) => soruTuruMu(s.tur));
  const hizmetListesi = [...new Set([...hizmetler.liste, ...sablonlar.map((s) => s.hizmet_adi).filter((h): h is string => Boolean(h))])];
  const hizmetSecimi = (deger: string | null) => (
    <Secim etiket="Hizmet" name="hizmet_adi" defaultValue={deger ?? ""}>
      <option value="">Tüm hizmetler</option>
      {hizmetListesi.map((h) => <option key={h} value={h}>{h}</option>)}
    </Secim>
  );

  return (
    <div className="devir-formu msoru-ayar">
      <header className="ayar-bolum-bas">
        <h2>Müşteri soruları</h2>
        <p>Sözleşme imzalandıktan sonra satış sorumlusunun müşteriye gönderdiği hazır sorular. Müşteri takip ekranında cevaplar; cevaplar sözleşmede, Operasyona aktar çekmecesinde ve işte görünür. Serbest soru her zaman yazılabilir.</p>
      </header>

      <nav className="kayit-serit talep-serit" aria-label="Müşteri soruları özeti">
        <dl>
          <div><dt>Şablon</dt><dd>{sablonlar.length} / {SABLON_EN_COK}</dd></div>
          <div><dt>Etkin</dt><dd>{sablonlar.filter((s) => s.aktif).length}</dd></div>
        </dl>
      </nav>

      <section className="panel-card talep-bilgi" aria-labelledby="msoru-sablon-baslik">
        <header className="sablon-card-head">
          <h3 id="msoru-sablon-baslik">Şablonlar</h3>
          <p className="sablon-hint">Değişiklik yalnızca yeni gönderimleri etkiler; gönderilmiş soru, müşterinin gördüğü metniyle saklanır.</p>
        </header>
        {sablonlar.length ? (
          <ol className="msoru-ayar-liste">
            {sablonlar.map((s) => (
              <li key={s.id} className="msoru-ayar-satir" data-sablon={s.id} data-aktif={s.aktif ? "" : undefined}>
                {duzenler ? (
                  <>
                    <form action={soruSablonuGuncelle} className="msoru-ayar-form">
                      <input type="hidden" name="sablon_id" value={s.id} />
                      <Girdi etiket="Soru" name="soru" defaultValue={s.soru} required minLength={3} maxLength={SORU_EN_UZUN} />
                      <p className="msoru-ayar-tur">{SORU_TURU_ADLARI[s.tur]}</p>
                      {hizmetSecimi(s.hizmet_adi)}
                      {s.tur === "secenek" ? <MetinAlani etiket="Seçenekler" name="secenekler" rows={3} defaultValue={s.secenekler.join("\n")} aciklama="Her satır bir seçenek." /> : null}
                      <label className="devir-alan-zorunlu"><OnayKutusu name="aktif" defaultChecked={s.aktif} /><span>Etkin</span></label>
                      <Dugme tur="ikincil" boyut="sik" type="submit">Kaydet</Dugme>
                    </form>
                    <form action={soruSablonuSil} className="msoru-ayar-sil">
                      <input type="hidden" name="sablon_id" value={s.id} />
                      <Dugme tur="sessiz" boyut="sik" type="submit" aria-label={`${s.soru}: sil`}>Sil</Dugme>
                    </form>
                  </>
                ) : (
                  <span className="msoru-ayar-form">
                    <b>{s.soru}</b>
                    <span className="devir-alan-tur">{SORU_TURU_ADLARI[s.tur]}{s.tur === "secenek" ? ` · ${s.secenekler.join(" / ")}` : ""}</span>
                    <span className="devir-alan-tur">{s.hizmet_adi ?? "Tüm hizmetler"}{s.aktif ? "" : " · Kapalı"}</span>
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="sablon-hint">Henüz şablon yok. Satış sorumlusu sözleşmeden yalnızca serbest soru gönderebilir.</p>
        )}
        {duzenler ? (
          sablonlar.length < SABLON_EN_COK ? (
            <form action={soruSablonuEkle} className="msoru-ayar-ekle">
              <Girdi etiket="Yeni soru" name="soru" required minLength={3} maxLength={SORU_EN_UZUN} placeholder="Örn. Sunum tarihiniz ne zaman?" />
              <Secim etiket="Yanıt türü" name="tur" defaultValue="kisa_metin" required>
                {SORU_TURLERI.map((tur) => <option key={tur} value={tur}>{SORU_TURU_ADLARI[tur]}</option>)}
              </Secim>
              {hizmetSecimi(null)}
              <MetinAlani etiket="Seçenekler (seçenekli soruda)" name="secenekler" rows={3} placeholder={"Her satıra bir seçenek\nEvet\nHayır"} />
              <Dugme type="submit">Şablon ekle</Dugme>
            </form>
          ) : null
        ) : <p className="sablon-hint">Şablonları kurum sahibi ve yöneticiler düzenler.</p>}
      </section>
    </div>
  );
}
