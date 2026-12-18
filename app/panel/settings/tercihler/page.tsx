import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { panelTercihleriniOku } from "@/lib/panel-tercihleri-sunucu";
import { hesapTercihSatiri, hesapTercihleriniOku } from "@/lib/hesap-tercihleri-sunucu";
import { kapaliTurler } from "@/lib/bildirim-turleri";
import { C } from "../../os/dil-baglami";
import { TercihFormu } from "./tercih-formu";
import "../hesap.css";

/*
  AYARLAR → TERCİHLER (17.12.2026): tema, dil, tablo görünümü ve
  bildirimler. Tema/dil/tablo hesabın (hesap_tercihleri; yeni oturumda ve
  başka cihazda aynısı), bildirim kanalı ve türleri kurum + kişi
  (push_tercihleri; kurumun bildirimi kuruma özgü). Herkese açık,
  kişinin kendi tercihi. Okunamayan bölüm varsayılanla çizilmez; okunamadı
  diye yazılır ve kaydetme kapatılır (yanlış bir varsayılanı yazmasın).
*/
export default async function TercihlerSayfasi() {
  const { userId, membership, izin } = await getPanelContext();
  const panelim = await panelTercihleriniOku();
  const eski = { tema: panelim.tercihler.tema, yogunluk: panelim.tercihler.yogunluk };
  const [hesap, satir] = await Promise.all([hesapTercihleriniOku(eski), hesapTercihSatiri()]);

  const admin = createAdminClient();
  const push = admin
    ? await admin.from("push_tercihleri").select("acik,posta,kapali_kategoriler").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle()
    : null;
  if (push?.error) console.error("[tercihler] bildirim tercihleri okunamadı", push.error.code ?? "", push.error.message);
  const p = (push?.data ?? null) as { acik: boolean; posta: boolean; kapali_kategoriler: string[] | null } | null;
  const postaGorur = izin("posta.gor");

  return (
    <div className="hsp" data-testid="tercihler">
      <div className="hsp-bas">
        <h2><C tr="Tercihler" en="Preferences" /></h2>
        <p><C tr="Hesabınızda saklanır: yeni oturumda ve başka cihazda da aynı tercihler uygulanır." en="Saved on your account: the same preferences apply in new sessions and on other devices." /></p>
      </div>
      <TercihFormu
        hesapOkunamadi={satir.okunamadi}
        tema={hesap.tema ?? null}
        dil={hesap.dil}
        tablo={hesap.tablo}
        bildirimOkunamadi={!admin || Boolean(push?.error)}
        // Satırı olmayan kişi: anlık açık, gelen posta kapalı (20261013090223).
        anlik={p ? Boolean(p.acik) : true}
        posta={postaGorur && Boolean(p?.posta)}
        postaUyarisi={panelim.tercihler.postaUyarisi}
        postaGorur={postaGorur}
        kapali={kapaliTurler(p?.kapali_kategoriler)}
      />
    </div>
  );
}
