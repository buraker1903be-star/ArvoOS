"use client";

import { PanelDrawer } from "../components/panel-drawer";
import { CekmeceFormEylemi } from "../components/cekmece-form-eylemi";
import { MetinAlani, Secim, TarihAlani } from "../components/ui";
import { ACIKLAMA_SINIRI, IHTIYAC_TURLERI, TEKLIF_URUNLERI } from "@/lib/abonelik/teklif-talebi";
import { teklifTalebiGonder } from "./teklif-actions";
import "./abonelik.css";

/*
  TEKLİF AL ÇEKMECESİ (13.12.2026). Sağdan açılan çekmece (Talep Girişi
  ile aynı yerleşim; telefonda alttan sayfa). Kurum, mevcut paket ve
  iletişim SALT OKUNUR özet olarak üstte: sunucu onları oturumdan yeniden
  okuyor (teklif-actions.ts), burada yalnızca kullanıcı neyin gideceğini
  görsün diye. Formdan yalnızca ürün, ihtiyaç türü, açıklama ve isteğe
  bağlı tarih gidiyor. Gönderim ücret ya da abonelik değiştirmez; bu
  cümle düğmenin yanında da yazıyor, çünkü "Teklif al" bir satın alma
  düğmesine benziyor.
*/
export function TeklifCekmecesi({ kurum, paketler, iletisim, varsayilanUrun = "arvoos" }: {
  kurum: string;
  /** Ürün başına mevcut paket yazısı (ör. ArvoOS → "Özel kurum · ₺4.500 / ay"). */
  paketler: Record<string, string>;
  iletisim: string;
  varsayilanUrun?: string;
}) {
  return (
    <PanelDrawer triggerLabel="Teklif al" triggerClassName="panel-primary abk-teklif-dugme" yerlesim="sag" kicker="ÖZEL UYARLAMA" title="Teklif al"
      description="İhtiyacınızı yazın; ekibimiz inceleyip teklifi bu kurum için hazırlar.">
      <form action={teklifTalebiGonder} className="panel-form kayit-formu abk-teklif-formu">
        <dl className="wide abk-teklif-baglam" aria-label="Talebe eklenecek bilgiler">
          <div><dt>Kurum</dt><dd>{kurum}</dd></div>
          <div><dt>Mevcut paketler</dt><dd>{TEKLIF_URUNLERI.map((u) => <span key={u.kod}>{u.ad}: {paketler[u.kod] ?? "Abonelik yok"}</span>)}</dd></div>
          <div><dt>İletişim</dt><dd>{iletisim}</dd></div>
        </dl>
        <Secim etiket="Ürün" name="urun" required defaultValue={varsayilanUrun}>
          {TEKLIF_URUNLERI.map((u) => <option key={u.kod} value={u.kod}>{u.ad}</option>)}
        </Secim>
        <Secim etiket="İhtiyaç türü" name="ihtiyac" required defaultValue="">
          <option value="" disabled>Seçin</option>
          {IHTIYAC_TURLERI.map((i) => <option key={i.kod} value={i.kod}>{i.ad}</option>)}
        </Secim>
        <div className="wide">
          <MetinAlani etiket="Açıklama" name="aciklama" required minLength={10} maxLength={ACIKLAMA_SINIRI} rows={6}
            placeholder="Ne istiyorsunuz, hangi süreçte kullanılacak, bağlanacak sistemler, veri hacmi…" />
        </div>
        <TarihAlani etiket="İstenen tarih" name="istenen_tarih" aciklama="İsteğe bağlı" />
        {/* Not eylem satırının DIŞINDA: Eskiden CekmeceFormEylemi'nin not alanındaydı; masaüstünde "Talebi gönder"i alt satıra itiyor, 390 px'te notu sıkıştırıyordu. */}
        <p className="abk-teklif-not">Gönderim ücret ya da abonelik değişikliği yapmaz; ekibimiz talebi inceleyip teklif hazırlar.</p>
        <CekmeceFormEylemi bekleyen="Gönderiliyor…">Talebi gönder</CekmeceFormEylemi>
      </form>
    </PanelDrawer>
  );
}
