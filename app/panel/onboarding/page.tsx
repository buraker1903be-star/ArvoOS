import { redirect } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import Link from "next/link";
import { StgIcon, StgReadOnly, StgSahipNotu, StgSection } from "../settings/settings-ui";
import { completeOnboarding } from "./actions";
import "../settings/settings.css";
import "../platform/platform.css";
// Ortak kayıt formu düzeni (zorunlu alan işareti, kaydet çubuğu).
import "../components/kayit-formu.css";

// Kayıtlı renk yoksa panelin kendi vurgusu (Ayarlar'daki varsayılanla aynı)
const DEFAULT_BRAND_COLOR = "#8e6d33";

export default async function OnboardingPage() {
  const { supabase, organization, membership, izin } = await getPanelContext();
  if (!membership || !izin("settings.kurulum.yonet")) redirect("/panel");

  const [{ data: onboarding }, { data: current }] = await Promise.all([
    supabase.from("organization_onboarding").select("legal_name,phone,website,logo_url,primary_color,completed_at").eq("organization_id", organization.id).maybeSingle(),
    // Kurulumu hiç görmemiş, zaten kullanılan kurumlar için mevcut bilgiler
    // önceden doldurulur; aksi halde form marka rengini varsayılana çekerdi.
    supabase.from("organizations").select("legal_name,contact_phone,website_url,logo_url,primary_color").eq("id", organization.id).maybeSingle(),
  ]);

  if (onboarding?.completed_at) redirect("/panel");
  /* Kurum bilgilerini yalnızca Kurum Sahibi kaydeder (settings.kurum.duzenle,
     RLS 20261212202715) — Ayarlar'daki Kurumsal kimlik / Resmî bilgiler ile
     aynı karar. Eskiden Yönetici de formu dolduruyordu; kurum kaydı RLS'e
     takılıp yazılmıyor, kurulum yine de "tamamlandı" görünüyordu. Yönetici
     bilgileri görür, düğme yerine notu ve panele dönüş bağlantısını alır. */
  const kurumDuzenler = izin("settings.kurum.duzenle");

  const brandName = organization.display_name || organization.name;
  const savedColor = onboarding?.primary_color && onboarding.primary_color !== "#111827" ? onboarding.primary_color : null;
  const currentColor = /^#[0-9a-fA-F]{6}$/.test(current?.primary_color ?? "") ? current?.primary_color : null;
  const logoUrl = onboarding?.logo_url || current?.logo_url || "";

  return <div className="stg plt">
    <div className="panel-pagehead">
      <div>
        <small className="panel-kicker">İLK KURULUM</small>
        <h1>{brandName} çalışma alanına hoş geldiniz</h1>
        <p>Birkaç temel bilgiyle panelinizi hazırlayın. Hepsi sonradan Ayarlar’dan değiştirilebilir.</p>
      </div>
    </div>

    <div className="plt-onboard">
      <StgSection id="kurum" wide icon="building" tone="gold" kicker="1 · KURUM VE MARKA" title="Temel bilgiler" description="Teklif ve sözleşmelerinizde, müşteri takip ekranında bu bilgiler kullanılır." aside={kurumDuzenler ? null : <StgReadOnly />}>
        <form className="panel-form kayit-formu" action={completeOnboarding}>
          {kurumDuzenler ? null : <StgSahipNotu />}
          <p className="wide kayit-formu-bolum">Kurum</p>
          <label className="wide"><span>Resmi kurum adı<b className="req" aria-hidden="true">*</b></span>
            <input name="legal_name" defaultValue={onboarding?.legal_name || current?.legal_name || organization.name} minLength={2} maxLength={180} required autoComplete="organization" disabled={!kurumDuzenler} />
          </label>
          <label>Telefon
            <input name="phone" defaultValue={onboarding?.phone || current?.contact_phone || ""} placeholder="+90 212 000 00 00" autoComplete="tel" disabled={!kurumDuzenler} />
          </label>
          <label>Web sitesi
            <input name="website" defaultValue={onboarding?.website || current?.website_url || ""} placeholder="https://firma.com" inputMode="url" disabled={!kurumDuzenler} />
          </label>
          <p className="wide kayit-formu-bolum">Marka</p>
          <label className="wide"><span>Logo <small className="plt-optional">isteğe bağlı</small></span>
            <input name="logo_file" type="file" accept="image/png,image/jpeg,image/webp" disabled={!kurumDuzenler} />
            <small className="plt-field-note">PNG, JPG veya WEBP, en fazla 5 MB. Şeffaf arka planlı yatay logo en iyi sonucu verir.{logoUrl ? " Seçmezseniz mevcut logo kullanılır." : ""}</small>
          </label>
          <input type="hidden" name="logo_url" value={logoUrl} />
          <label>Marka rengi
            <span className="stg-color"><input name="primary_color" type="color" defaultValue={savedColor ?? currentColor ?? DEFAULT_BRAND_COLOR} disabled={!kurumDuzenler} /><small>Belge başlıkları ve vurgular</small></span>
          </label>
          {kurumDuzenler
            ? <div className="wide panel-form-actions kayit-formu-eylem"><p><b className="req" aria-hidden="true">*</b> işaretli alan zorunlu; gerisi sonradan Ayarlar&apos;dan değişir.</p><button className="panel-primary" type="submit">Kurulumu tamamla ve panele geç</button></div>
            : <div className="wide panel-form-actions kayit-formu-eylem"><p>Kurulum, Kurum Sahibi bu bilgileri kaydettiğinde tamamlanır.</p><Link className="panel-secondary" href="/panel">Panele dön</Link></div>}
        </form>
      </StgSection>

      <StgSection id="sonra" wide icon="check" tone="info" kicker="2 · SONRAKİ ADIMLAR" title="Panele girdikten sonra" description="Bu adımları istediğiniz zaman tamamlayabilirsiniz.">
        <ol className="plt-checks">
          <li className="is-todo"><span className="plt-check-dot" aria-hidden="true" /><span><b>Resmi bilgiler ve banka hesabı</b><small>Ayarlar → Resmi bilgiler: adres, vergi bilgileri ve IBAN teklif ve sözleşmelere otomatik yazılır.</small></span></li>
          <li className="is-todo"><span className="plt-check-dot" aria-hidden="true" /><span><b>Kaşe ve imza görseli</b><small>Ayarlar → Kurumsal kimlik: sözleşmelerde hizmet sağlayıcı imzası olarak görünür.</small></span></li>
          <li className="is-todo"><span className="plt-check-dot" aria-hidden="true" /><span><b>Ekibinizi davet edin</b><small>İnsan Kaynakları: satış ve operasyon personelini ekleyin, rollerini seçin.</small></span></li>
          <li className="is-todo"><span className="plt-check-dot" aria-hidden="true" /><span><b>İlk talebinizi girin</b><small>CRM’de talep oluşturun; teklif, sözleşme ve takip süreci oradan başlar.</small></span></li>
        </ol>
        <p className="stg-muted"><StgIcon name="support" size={16} />Takıldığınız bir yer olursa Destek Merkezi’nden bize yazabilirsiniz.</p>
      </StgSection>
    </div>
  </div>;
}
