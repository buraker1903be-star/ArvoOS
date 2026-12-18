import { getPanelContext } from "@/lib/panel-context";
import { tarayiciAdi } from "@/lib/hesap-guvenligi/totp";
import { C } from "../../os/dil-baglami";
import { GuvenlikEkrani, type OturumSatiri } from "./guvenlik-ekrani";
import "../hesap.css";

/*
  AYARLAR → GÜVENLİK (17.12.2026): iki adımlı doğrulama ve açık oturumlar.
  Herkese açık; kişinin kendi hesabı. Okunamayan bölüm "kapalı" ya da
  "oturum yok" diye çizilmez, okunamadı diye yazılır (AGENTS.md: engelin
  sorgusu hata yutmaz).
*/
export default async function GuvenlikSayfasi({ searchParams }: { searchParams: Promise<{ kurtarma?: string }> }) {
  const { supabase } = await getPanelContext();
  const [durum, oturumlar, sp] = await Promise.all([
    supabase.rpc("iki_adim_durumu"),
    supabase.rpc("hesap_oturumlarim"),
    searchParams,
  ]);
  if (durum.error) console.error("[guvenlik] 2FA durumu okunamadı", durum.error.code ?? "", durum.error.message);
  if (oturumlar.error) console.error("[guvenlik] oturumlar okunamadı", oturumlar.error.code ?? "", oturumlar.error.message);
  const d = (durum.data ?? null) as { etkin?: boolean; etkin_at?: string | null; kurtarma_kalan?: number } | null;
  const liste: OturumSatiri[] = ((oturumlar.data ?? []) as { id: string; olusturuldu_at: string; son_gorulme_at: string; tarayici: string | null; bu_oturum: boolean }[])
    .map((o) => ({ id: o.id, acildi: o.olusturuldu_at, sonGorulme: o.son_gorulme_at, tarayici: tarayiciAdi(o.tarayici), buOturum: o.bu_oturum }));
  // Kurtarma koduyla girişten sonra buraya yönlenilir (?kurtarma=<kalan>).
  const kurtarmaKalan = sp.kurtarma !== undefined && /^\d{1,2}$/.test(sp.kurtarma) ? Number(sp.kurtarma) : null;

  return (
    <div className="hsp" data-testid="guvenlik">
      <div className="hsp-bas">
        <h2><C tr="Güvenlik" en="Security" /></h2>
        <p><C tr="İki adımlı doğrulama ve hesabınızın açık oturumları." en="Two-step verification and your account's open sessions." /></p>
      </div>
      <GuvenlikEkrani
        durumOkunamadi={Boolean(durum.error) || !d}
        etkin={Boolean(d?.etkin)}
        etkinAt={d?.etkin_at ?? null}
        kurtarmaKalan={Number(d?.kurtarma_kalan ?? 0)}
        kurtarmaGirisi={kurtarmaKalan}
        oturumlarOkunamadi={Boolean(oturumlar.error)}
        oturumlar={liste}
      />
    </div>
  );
}
