import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SekmeBaglantilari } from "@/app/panel/components/ui/sekme-baglantilari";
import { DurumEtiketi } from "@/app/panel/components/ui";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { panelSayfaAdi } from "@/lib/panel-sayfa-adi";
import { personelOzeti, sureYazisi } from "@/lib/personel-oturumlari";
import { oturumlariOku, tarihSaatYaz } from "./oturumlar/oturum-verisi";
import { OturumGecmisiIslemi } from "./[id]/oturum-gecmisi-islemi";

/*
  PANEL HAREKETLERİ KARTI (personel detayı → Erişim ve Yetkiler).

  16.12.2026: kart ÖZET oldu. Eskiden kartın içinde gün gün bütün giriş
  ve çıkış kayıtları, sayfalamasıyla birlikte duruyordu; sekme Yetkiler
  düzenleyicisiyle birlikte binlerce piksel uzuyordu ve aynı kayıtlar
  üst çubuktan ve İşlemler'den açılan oturum çekmecesinde ikinci kez,
  BAŞKA bir hesapla (örtüşme iki kez) gösteriliyordu. Artık kartta:
  çevrimiçi durum (+ şu anki sayfa), son görülme, son giriş ve seçili
  dönemin açık oturum süresi (Personel Oturumları hesabı: örtüşen
  oturumlar bir kez). Ayrıntı "Oturum geçmişini aç" ile ortak sağ
  çekmecede (oturum-gecmisi-cekmecesi.tsx) — her oturumun son sayfası
  (görüntüleme) orada; işlem kayıtları Ayarlar → Denetim'de kişiye
  süzülü.

  Yetki: kart hr.hareket.gor ile (eskisi gibi: durum, son görülme, son
  giriş). Oturum süresi, dönem seçimi ve çekmece hr.oturum.gor ister —
  Personel Oturumları'nın kuralı; çekmecenin sunucu işlemi de aynı
  yetkiyi yeniden denetliyor. İşlem kayıtları bağlantısı
  settings.denetim.gor ile.

  Dönem adreste (?hareket=1|7|30): yenilenince seçim kalsın.
*/

export const HAREKET_ARALIKLARI = [
  { value: "1", label: "Bugün", gun: 1 },
  { value: "7", label: "Son 7 gün", gun: 7 },
  { value: "30", label: "Son 30 gün", gun: 30 },
] as const;
const VARSAYILAN = "7";
const CEVRIMICI_MS = 2 * 60 * 1000;

// Saate bağlı değerler bileşen gövdesinde okunmaz (react-hooks/purity).
function saatler() {
  const simdi = new Date();
  const bugun = todayInIstanbul(simdi);
  return { simdi, bugun, bugunBas: istanbulMidnight(bugun) };
}

export async function PersonelHareketleri({ supabase, orgId, userId, personelId, ad, temelAdres, aralik, oturumGorur, denetimGorur }: {
  supabase: SupabaseClient; orgId: string; userId: string | null; personelId: string; ad: string; temelAdres: string; aralik?: string;
  oturumGorur: boolean; denetimGorur: boolean;
}) {
  if (!userId) return <p className="ik-not phr-hesapsiz">Bu personelin panel hesabı yok; giriş ve çıkış kaydı tutulmuyor.</p>;
  const secilen = HAREKET_ARALIKLARI.find((x) => x.value === aralik) ?? HAREKET_ARALIKLARI.find((x) => x.value === VARSAYILAN)!;
  const { simdi, bugun, bugunBas } = saatler();
  const alt = new Date(bugunBas.getTime() - (secilen.gun - 1) * 86_400_000);

  const [varlikSonuc, sonOturumSonuc, donemOturumlari] = await Promise.all([
    supabase.from("user_presence").select("last_seen_at").eq("organization_id", orgId).eq("user_id", userId).maybeSingle(),
    supabase.from("user_session_logs").select("login_at,last_seen_at,logout_at,current_path").eq("organization_id", orgId).eq("user_id", userId).order("login_at", { ascending: false }).limit(1).maybeSingle(),
    oturumGorur ? oturumlariOku(supabase as never, orgId, alt, simdi, userId) : Promise.resolve(null),
  ]);
  if (varlikSonuc.error || sonOturumSonuc.error) {
    return <p className="ik-not" data-tone="danger">Panel hareketleri okunamadı. Sayfayı yenileyin.</p>;
  }
  const sonGorulme = (varlikSonuc.data as { last_seen_at: string } | null)?.last_seen_at ?? null;
  const son = sonOturumSonuc.data as { login_at: string; last_seen_at: string; logout_at: string | null; current_path: string | null } | null;
  const cevrimici = !!sonGorulme && simdi.getTime() - Date.parse(sonGorulme) <= CEVRIMICI_MS;
  const sayfa = cevrimici && son && !son.logout_at ? panelSayfaAdi(son.current_path) : null;
  const ozet = donemOturumlari ? personelOzeti(donemOturumlari, { alt, ust: simdi }, bugunBas, simdi) : null;

  const adres = (deger: string) => `${temelAdres}?sekme=erisim&hareket=${deger}`;

  return (
    <div className="phr-kart">
      <div className="phr-kart-durum" data-cevrimici={cevrimici ? "evet" : "hayir"}>
        <DurumEtiketi ton={cevrimici ? "success" : "neutral"}>{cevrimici ? "Çevrimiçi" : "Çevrimdışı"}</DurumEtiketi>
        {sayfa ? <small>Şu an {sayfa.kayit ? <Link href={sayfa.kayit}>{sayfa.ad}</Link> : sayfa.ad} sayfasında</small> : null}
      </div>
      {oturumGorur ? (
        <SekmeBaglantilari etiket="Dönem" kaydirmasiz sekmeler={HAREKET_ARALIKLARI.map((x) => ({ kimlik: x.value, etiket: x.label, href: adres(x.value), secili: secilen.value === x.value }))} />
      ) : null}
      <dl className="phr-kart-ozet">
        <div><dt>Son görülme</dt><dd>{sonGorulme ? tarihSaatYaz(new Date(sonGorulme), bugun) : "—"}</dd></div>
        <div><dt>Son giriş</dt><dd>{son ? tarihSaatYaz(new Date(son.login_at), bugun) : "Henüz giriş yok"}</dd></div>
        {ozet ? (
          <div data-alan="sure">
            <dt>Açık oturum süresi · {secilen.label}</dt>
            <dd>{sureYazisi(ozet.acikOturumSuresiMs)}{ozet.hamToplamMs > ozet.acikOturumSuresiMs ? <small> örtüşme bir kez sayıldı</small> : null}</dd>
          </div>
        ) : null}
      </dl>
      {oturumGorur || denetimGorur ? (
        <div className="ik-eylemler phr-kart-eylem">
          {oturumGorur ? <OturumGecmisiIslemi personel={personelId} ad={ad} bicim="dugme">Oturum geçmişini aç</OturumGecmisiIslemi> : null}
          {denetimGorur ? <Link className="panel-secondary" href={`/panel/settings/denetim?kullanici=${userId}`}>İşlem kayıtları</Link> : null}
        </div>
      ) : null}
      {oturumGorur ? <p className="ik-not phr-kart-not">Giriş, çıkış ve her oturumun son görüntülediği sayfa oturum geçmişinde.</p> : null}
    </div>
  );
}
