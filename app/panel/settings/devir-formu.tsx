import { getPanelContext } from "@/lib/panel-context";
import { DEVIR_ALAN_EN_COK, DEVIR_ALAN_TURLERI, DEVIR_ALAN_TURU_ADLARI, DEVIR_ETIKET_EN_UZUN, devirAlanTuruMu } from "@/lib/operasyon-devri";
import { Dugme, Girdi, OnayKutusu, Secim } from "../components/ui";
import { devirAlaniEkle, devirAlaniGuncelle, devirAlaniSil, devirAlaniTasi } from "./devir-formu-actions";
import "./adim-sablonlari.css";
import "./devir-formu.css";

/*
  AYARLAR → OPERASYON → DEVİR FORMU (08.12.2026). Satış temsilcisinin
  imzalı sözleşmeyi operasyona aktarırken dolduracağı sorular. Her satır
  kendi formu (Kaydet etiket ve zorunluluğu yazar, oklar sırayı değiştirir,
  Sil kaldırır). Alan türü eklendikten sonra değişmez: türü değişen bir
  soru eski yanıtlarla karışırdı; yeni tür için yeni alan eklenir.
  Kurum özelindeki örnek alanlar (AkademikMerkez: etik kurul, sunum
  tarihi) kodda değil, burada kurumun kendi kaydı olarak tanımlanır.
*/
type Alan = { id: string; etiket: string; tur: string; zorunlu: boolean; sira: number };

export async function DevirFormu() {
  const { supabase, membership, izin } = await getPanelContext();
  const duzenler = izin("operations.sablon.yonet");
  const { data, error } = await supabase.from("operasyon_devir_alanlari").select("id,etiket,tur,zorunlu,sira").eq("organization_id", membership.organization_id).order("sira").order("created_at");
  if (error) throw new Error("Devir formu okunamadı: " + error.message);
  const alanlar = (data ?? []) as Alan[];
  const zorunluSayisi = alanlar.filter((a) => a.zorunlu).length;

  return (
    <div className="devir-formu">
      <header className="ayar-bolum-bas">
        <h2>Devir formu</h2>
        <p>İmzalı sözleşme operasyona aktarılırken satış ekibinin dolduracağı sorular. Operasyon sorumlusu, öncelik ve devir notu her formda vardır; buradaki alanlar onlara eklenir.</p>
      </header>

      <nav className="kayit-serit talep-serit" aria-label="Devir formu özeti">
        <dl>
          <div><dt>Alan</dt><dd>{alanlar.length} / {DEVIR_ALAN_EN_COK}</dd></div>
          <div><dt>Zorunlu</dt><dd>{zorunluSayisi}</dd></div>
        </dl>
      </nav>

      <section className="panel-card talep-bilgi devir-alanlari" aria-labelledby="devir-alanlari-baslik">
        <header className="sablon-card-head">
          <h3 id="devir-alanlari-baslik">Alanlar</h3>
          <p className="sablon-hint">Değişiklik yalnızca yeni devirleri etkiler; geçmiş devirler yanıtları o günkü soruyla birlikte saklar.</p>
        </header>
        {alanlar.length ? (
          <ol className="devir-alan-listesi">
            {alanlar.map((alan, sira) => (
              <li key={alan.id} className="devir-alan-satiri" data-alan={alan.id}>
                <span className="devir-alan-sira" aria-hidden="true">{sira + 1}</span>
                {duzenler ? (
                  <form action={devirAlaniGuncelle} className="devir-alan-formu">
                    <input type="hidden" name="alan_id" value={alan.id} />
                    <Girdi etiket="Alan adı" etiketGizli name="etiket" defaultValue={alan.etiket} required minLength={2} maxLength={DEVIR_ETIKET_EN_UZUN} />
                    <span className="devir-alan-tur">{devirAlanTuruMu(alan.tur) ? DEVIR_ALAN_TURU_ADLARI[alan.tur] : alan.tur}</span>
                    <label className="devir-alan-zorunlu"><OnayKutusu name="zorunlu" defaultChecked={alan.zorunlu} /><span>Zorunlu</span></label>
                    <Dugme tur="ikincil" boyut="sik" type="submit">Kaydet</Dugme>
                  </form>
                ) : (
                  <span className="devir-alan-formu">
                    <b>{alan.etiket}</b>
                    <span className="devir-alan-tur">{devirAlanTuruMu(alan.tur) ? DEVIR_ALAN_TURU_ADLARI[alan.tur] : alan.tur}</span>
                    <span className="devir-alan-tur">{alan.zorunlu ? "Zorunlu" : "İsteğe bağlı"}</span>
                  </span>
                )}
                {duzenler ? (
                  <span className="devir-alan-islem">
                    <form action={devirAlaniTasi}><input type="hidden" name="alan_id" value={alan.id} /><input type="hidden" name="yon" value="yukari" />
                      <button type="submit" className="os5-ikon-dugme" aria-label={`${alan.etiket}: yukarı taşı`} disabled={sira === 0}>↑</button></form>
                    <form action={devirAlaniTasi}><input type="hidden" name="alan_id" value={alan.id} /><input type="hidden" name="yon" value="asagi" />
                      <button type="submit" className="os5-ikon-dugme" aria-label={`${alan.etiket}: aşağı taşı`} disabled={sira === alanlar.length - 1}>↓</button></form>
                    <form action={devirAlaniSil}><input type="hidden" name="alan_id" value={alan.id} />
                      <Dugme tur="sessiz" boyut="sik" type="submit" aria-label={`${alan.etiket}: sil`}>Sil</Dugme></form>
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="sablon-hint">Henüz alan yok. Devir çekmecesinde yalnızca operasyon sorumlusu, öncelik ve devir notu sorulur.</p>
        )}
        {duzenler ? (
          alanlar.length < DEVIR_ALAN_EN_COK ? (
            <form action={devirAlaniEkle} className="devir-alan-ekle">
              <Girdi etiket="Yeni alan adı" name="etiket" required minLength={2} maxLength={DEVIR_ETIKET_EN_UZUN} placeholder="Örn. Müşteri etik kurul sürecini kendisi yürüttü" />
              <Secim etiket="Tür" name="tur" defaultValue="onay" required>
                {DEVIR_ALAN_TURLERI.map((tur) => <option key={tur} value={tur}>{DEVIR_ALAN_TURU_ADLARI[tur]}</option>)}
              </Secim>
              <label className="devir-alan-zorunlu"><OnayKutusu name="zorunlu" /><span>Zorunlu</span></label>
              <Dugme type="submit">Alan ekle</Dugme>
            </form>
          ) : null
        ) : <p className="sablon-hint">Devir formunu kurum sahibi ve yöneticiler düzenler.</p>}
      </section>
    </div>
  );
}
