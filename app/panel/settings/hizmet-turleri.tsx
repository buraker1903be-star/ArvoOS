import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { DIGER, HIZMET_ADI_SINIRI, HIZMET_TURU_SINIRI, varsayilanMi } from "@/lib/hizmet-turleri";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { PanelDrawer } from "../components/panel-drawer";
import { ConfirmDeleteButton } from "../accounts/confirm-delete-button";
import { StgIcon, StgReadOnly, StgSection } from "./settings-ui";
import { hizmetBelgeSablonuSec } from "./belge-sablonu-actions";
import type { SablonTuru } from "@/lib/belge-sablonu";
import { hizmetAkisiSec, hizmetAlaniEkle, hizmetAlaniSil, hizmetTuruAdlandir, hizmetTuruEkle, hizmetTuruSil, hizmetTuruTasi, hizmetTurleriniSifirla } from "./hizmet-turu-actions";
import { DurumEtiketi } from "@/app/panel/components/ui/durum-etiketi";
import { HIZMET_ALANI_EN_COK, HIZMET_ALAN_TURLERI, hizmetAlanTuruAdi, type HizmetAlani } from "@/lib/is-akisi";
import { adimSablonlariAdresi } from "@/lib/adim-sablonlari-adresi";
import "../components/kayit-formu.css";
// Satır düzeni (bm-liste, bm-madde, bm-eylem) belge metinleriyle ortak.
import "./belge-metinleri.css";
import "./hizmet-turleri.css";

/*
  AYARLAR → HİZMET TÜRLERİ (12.10.2026). Talep formundaki "Hizmet türü"
  listesi. Kural lib/hizmet-turleri'de; kayıt yoksa eski sabit liste
  geçerli. Talep hizmetin adını tuttuğu için silmek/yeniden adlandırmak
  geçmiş kayıtları değiştirmez — ekranda bunu açıkça söylüyoruz, yoksa
  "sildim, eski taleplerim ne olacak" sorusu doğar.
*/

const req = <b className="req" aria-hidden="true">*</b>;

export async function HizmetTurleri() {
  const { supabase, membership, izin } = await getPanelContext();
  const { liste, kayitli, hata } = await kurumHizmetTurleri(supabase, membership.organization_id);
  const duzenler = izin("settings.hizmet_turu.yonet") && !hata;
  const ozel = kayitli && !varsayilanMi(liste);

  /*
    HİZMET KATALOĞU (12.12.2026, 20261212235711): her hizmetin varsayılan
    iş akışı (çalışma türündeki hizmet listesi) ve özel alanları. Akış
    okunamazsa hata fırlatılır (Ayarlar'ın hata sınırı gösterir); alan
    tablosu henüz yoksa (migration uygulanmadı) yalnızca alan bölümü kapanır.
  */
  const [{ data: setData, error: setHatasi }, { data: alanData, error: alanHatasi }, sablonlar, sablonBaglari, sablonSurumleri] = await Promise.all([
    supabase.from("organization_step_template_sets").select("*").eq("organization_id", membership.organization_id).eq("is_active", true).order("sort_order").order("code"),
    supabase.from("organization_hizmet_alanlari").select("id,hizmet_adi,etiket,tur,secenekler,zorunlu,sira").eq("organization_id", membership.organization_id).order("sira"),
    // Varsayılan belge şablonları (20261213131748); tablolar yoksa yalnızca o bölüm kapanır.
    supabase.from("organization_belge_sablonlari").select("id,tur,ad").eq("organization_id", membership.organization_id).order("created_at"),
    supabase.from("organization_hizmet_belge_sablonlari").select("hizmet_adi,tur,sablon_id").eq("organization_id", membership.organization_id),
    supabase.from("organization_belge_sablon_surumleri").select("sablon_id").eq("organization_id", membership.organization_id),
  ]);
  const sablonHatasi = sablonlar.error ?? sablonBaglari.error ?? sablonSurumleri.error;
  if (sablonHatasi) console.error("[hizmet-katalogu] belge şablonları okunamadı", sablonHatasi.message);
  const sablonListesi = (sablonlar.data ?? []) as { id: string; tur: SablonTuru; ad: string }[];
  const yayimlanan = new Set(((sablonSurumleri.data ?? []) as { sablon_id: string }[]).map((v) => v.sablon_id));
  const sablonu = (hizmet: string, tur: SablonTuru) => {
    const bag = ((sablonBaglari.data ?? []) as { hizmet_adi: string; tur: SablonTuru; sablon_id: string }[])
      .find((b) => b.tur === tur && b.hizmet_adi.toLocaleLowerCase("tr") === hizmet.toLocaleLowerCase("tr"));
    return bag ? sablonListesi.find((s) => s.id === bag.sablon_id) ?? null : null;
  };
  const sablonEtiketi = (hizmet: string, tur: SablonTuru) => {
    const s = sablonu(hizmet, tur);
    const ad = tur === "proposal" ? "Teklif" : "Sözleşme";
    if (!s) return <DurumEtiketi ton="neutral">{ad}: bugünkü düzen</DurumEtiketi>;
    return <DurumEtiketi ton={yayimlanan.has(s.id) ? "info" : "gold"} title={yayimlanan.has(s.id) ? undefined : "Şablon yayımlanana kadar bugünkü düzen kullanılır"}>{ad}: {s.ad}{yayimlanan.has(s.id) ? "" : " (yayımlanmadı)"}</DurumEtiketi>;
  };
  if (setHatasi) throw new Error("İş akışları okunamadı: " + setHatasi.message);
  if (alanHatasi) console.error("[hizmet-katalogu] özel alanlar okunamadı", alanHatasi.message);
  const akislar = (setData ?? []) as { code: string; name: string; is_default: boolean; hizmet_turleri?: string[] | null }[];
  const akisi = (hizmet: string) => akislar.find((a) => (a.hizmet_turleri ?? []).some((h) => h.toLocaleLowerCase("tr") === hizmet.toLocaleLowerCase("tr"))) ?? null;
  const ontanimli = akislar.find((a) => a.is_default) ?? null;
  const alanlari = (hizmet: string) => ((alanData ?? []) as (HizmetAlani & { hizmet_adi: string })[]).filter((a) => a.hizmet_adi === hizmet);

  return <StgSection
    id="hizmet-turleri" wide icon="briefcase" tone="info"
    kicker="HİZMET TÜRLERİ" title="Sunduğunuz hizmetler"
    description="Talep ve yeni iş formlarındaki hizmet listesi. Her hizmetin varsayılan iş akışı ve özel alanları Düzenle'den bağlanır."
    aside={izin("settings.hizmet_turu.yonet") ? <span className="status-pill" data-tone={ozel ? "gold" : "neutral"}>{ozel ? "Kuruma özel" : "Varsayılan liste"}</span> : <StgReadOnly />}
  >
    {hata ? <p className="stg-muted"><StgIcon name="lock" size={16} />Hizmet türleri için veritabanı güncellemesi (20261012110702_hizmet_turleri) henüz uygulanmadı. Uygulanınca bu bölüm açılır; o zamana kadar talep formu varsayılan listeyi gösteriyor.</p> : <>
      <p className="bm-not">
        Değişiklik yeni talep formunda hemen görünür. Talepler hizmetin adını saklar: bir hizmeti silmek ya da adını değiştirmek eski talepleri değiştirmez, onlar yazıldıkları adla kalır.
      </p>

      {liste.length ? <ol className="bm-liste">
        {liste.map((ad, i) => {
          const gizli = <><input type="hidden" name="sira" value={i} /><input type="hidden" name="eski" value={ad} /></>;
          return <li key={ad} className="bm-madde">
            <span className="bm-no">{String(i + 1).padStart(2, "0")}</span>
            <div className="bm-govde"><b>{ad}</b><small>
              {akisi(ad) ? <DurumEtiketi ton="info">Akış: {akisi(ad)!.name}</DurumEtiketi> : <DurumEtiketi ton="neutral">Akış: öntanımlı{ontanimli ? ` (${ontanimli.name})` : ""}</DurumEtiketi>}
              {alanHatasi ? null : <DurumEtiketi ton={alanlari(ad).length ? "gold" : "neutral"}>{alanlari(ad).length ? `${alanlari(ad).length} özel alan` : "Özel alan yok"}</DurumEtiketi>}
              {sablonHatasi ? null : <>{sablonEtiketi(ad, "proposal")}{sablonEtiketi(ad, "contract")}</>}
            </small></div>
            {duzenler ? <div className="bm-eylem">
              <form action={hizmetTuruTasi}>{gizli}<input type="hidden" name="yon" value="yukari" /><button className="panel-secondary bm-ok" type="submit" disabled={i === 0} aria-label={`${ad}: yukarı taşı`}>↑</button></form>
              <form action={hizmetTuruTasi}>{gizli}<input type="hidden" name="yon" value="asagi" /><button className="panel-secondary bm-ok" type="submit" disabled={i === liste.length - 1} aria-label={`${ad}: aşağı taşı`}>↓</button></form>
              <PanelDrawer triggerLabel="Düzenle" triggerClassName="panel-secondary" kicker="HİZMET" title={ad} description="Ad, varsayılan iş akışı ve bu hizmetten iş açılırken doldurulan özel alanlar.">
                <form className="panel-form kayit-formu" action={hizmetTuruAdlandir}>
                  {gizli}
                  <p className="wide kayit-formu-bolum">Ad</p>
                  <label className="wide"><span>Hizmet adı{req}</span><input name="ad" required minLength={2} maxLength={HIZMET_ADI_SINIRI} defaultValue={ad} /></label>
                  <p className="wide kayit-formu-not">“{ad}” olarak kaydedilmiş eski talepler bu adla kalır; iş akışı ve özel alanlar yeni ada taşınır.</p>
                  <div className="wide panel-form-actions kayit-formu-eylem">
                    <p>{req} işaretli alanlar zorunlu.</p>
                    <button className="panel-primary" type="submit">Adı kaydet</button>
                  </div>
                </form>
                <form className="panel-form kayit-formu ht-akis-formu" action={hizmetAkisiSec}>
                  <input type="hidden" name="hizmet" value={ad} />
                  <p className="wide kayit-formu-bolum">Varsayılan iş akışı</p>
                  <label className="wide">İş akışı
                    <select name="set_code" defaultValue={akisi(ad)?.code ?? ""}>
                      <option value="">Öntanımlı akış{ontanimli ? ` (${ontanimli.name})` : ""}</option>
                      {akislar.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
                    </select>
                  </label>
                  <p className="wide kayit-formu-not">Bu hizmetten açılan iş, akışın son yayımlanan sürümünün görevleriyle başlar. {akisi(ad) ? <a href={adimSablonlariAdresi(akisi(ad)!.code)}>Akışı düzenle</a> : null}</p>
                  <div className="wide panel-form-actions kayit-formu-eylem"><p /><button className="panel-primary" type="submit">Akışı kaydet</button></div>
                </form>
                {sablonHatasi ? <p className="kayit-formu-not">Belge şablonları için veritabanı güncellemesi (20261213131748) henüz uygulanmadı.</p> : <div className="ht-sablonlar">
                  <p className="kayit-formu-bolum">Varsayılan belge şablonları</p>
                  {(["proposal", "contract"] as const).map((tur) => <form key={tur} className="panel-form kayit-formu ht-sablon-formu" action={hizmetBelgeSablonuSec}>
                    <input type="hidden" name="hizmet" value={ad} />
                    <input type="hidden" name="tur" value={tur} />
                    <label className="wide">{tur === "proposal" ? "Teklif şablonu" : "Sözleşme şablonu"}
                      <select name="sablon_id" defaultValue={sablonu(ad, tur)?.id ?? ""}>
                        <option value="">Şablon yok (bugünkü düzen)</option>
                        {sablonListesi.filter((s) => s.tur === tur).map((s) => <option key={s.id} value={s.id}>{s.ad}{yayimlanan.has(s.id) ? "" : " · yayımlanmadı"}</option>)}
                      </select>
                    </label>
                    <div className="wide panel-form-actions kayit-formu-eylem"><p /><button className="panel-primary" type="submit">{tur === "proposal" ? "Teklif şablonunu kaydet" : "Sözleşme şablonunu kaydet"}</button></div>
                  </form>)}
                  <p className="kayit-formu-not">Bu hizmetin yeni teklifi ve sözleşmesi seçilen şablonun son yayımlanan sürümüyle oluşur; şablon seçilmezse ya da hiç yayımlanmadıysa bugünkü düzen kullanılır. Gönderilmiş ve imzalanmış belgeler değişmez. <Link href="/panel/settings?bolum=belge-sablonlari">Şablonları düzenle</Link></p>
                </div>}
                {alanHatasi ? <p className="kayit-formu-not">Özel alanlar için veritabanı güncellemesi (20261212235711) henüz uygulanmadı.</p> : <div className="ht-alanlar">
                  <p className="kayit-formu-bolum">Özel alanlar</p>
                  {alanlari(ad).length ? <ul className="ht-alan-listesi">
                    {alanlari(ad).map((alan) => <li key={alan.id}>
                      <span><b>{alan.etiket}</b><small>{hizmetAlanTuruAdi(alan.tur)}{alan.zorunlu ? " · zorunlu" : ""}{alan.secenekler.length ? ` · ${alan.secenekler.join(", ")}` : ""}</small></span>
                      <form action={hizmetAlaniSil}><input type="hidden" name="alan_id" value={alan.id} /><ConfirmDeleteButton label="Sil" confirmMessage={`“${alan.etiket}” alanı silinsin mi? Daha önce açılan işlerdeki değerler kalır.`} /></form>
                    </li>)}
                  </ul> : <p className="kayit-formu-not">Bu hizmetin özel alanı yok. Eklenen alanlar Yeni iş formunda bu hizmet seçilince sorulur.</p>}
                  {alanlari(ad).length < HIZMET_ALANI_EN_COK ? <form className="panel-form kayit-formu ht-alan-ekle" action={hizmetAlaniEkle}>
                    <input type="hidden" name="hizmet" value={ad} />
                    <label><span>Alan adı{req}</span><input name="etiket" required minLength={2} maxLength={80} placeholder="Örn. Sayfa sayısı" /></label>
                    <label>Tür<select name="tur" defaultValue="metin">{HIZMET_ALAN_TURLERI.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
                    <label className="wide">Seçenekler <small className="ht-ipucu">yalnızca seçim listesi için; virgülle ya da satır satır</small><textarea name="secenekler" rows={2} maxLength={2000} placeholder="Temel, Kurumsal, E-ticaret" /></label>
                    <label>Zorunluluk<select name="zorunlu" defaultValue="0"><option value="0">İsteğe bağlı</option><option value="1">Zorunlu</option></select></label>
                    <div className="wide panel-form-actions kayit-formu-eylem"><p /><button className="panel-primary" type="submit">Alan ekle</button></div>
                  </form> : <p className="kayit-formu-not">Bir hizmete en fazla {HIZMET_ALANI_EN_COK} alan eklenebilir.</p>}
                </div>}
              </PanelDrawer>
              <form action={hizmetTuruSil} className="ht-sil">{gizli}<ConfirmDeleteButton label="Sil" confirmMessage={`“${ad}” listeden çıkarılsın mı? Eski talepler etkilenmez.`} /></form>
            </div> : null}
          </li>;
        })}
      </ol> : <p className="ht-bos">Listede hizmet yok. Talep formunda yalnızca “{DIGER}” görünür ve hizmet elle yazılır.</p>}

      <p className="ht-diger"><span className="bm-no">Son</span>“{DIGER}” formda her zaman en sonda yer alır; listede olmayan bir hizmet seçildiğinde adı elle yazılır.</p>

      {duzenler ? <div className="bm-alt">
        {liste.length < HIZMET_TURU_SINIRI ? <form className="ht-ekle" action={hizmetTuruEkle}>
          <input aria-label="Yeni hizmet türü" name="ad" required minLength={2} maxLength={HIZMET_ADI_SINIRI} placeholder="Yeni hizmet türü, ör. Web Tasarım" />
          <button className="panel-primary" type="submit">+ Ekle</button>
        </form> : <p className="bm-not">En fazla {HIZMET_TURU_SINIRI} hizmet türü eklenebilir.</p>}
        {kayitli ? <form action={hizmetTurleriniSifirla} className="bm-sifirla">
          <ConfirmDeleteButton label="Varsayılan listeye dön" confirmMessage="Kurumunuzun listesi silinip varsayılan liste geri gelsin mi? Eski talepler etkilenmez." />
        </form> : null}
      </div> : null}
    </>}
  </StgSection>;
}
