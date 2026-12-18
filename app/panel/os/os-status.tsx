"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { basHarfler, CANLI_GUNCELLEME_OLAYI, etkinUygulama, type OsUygulama } from "./os-apps";
import { OsCevrimiciEkip } from "./os-cevrimici";

/* Durum çubuğunda kurum adının altında açık uygulamanın adı. */
export function OsUygulamaAdi({ uygulamalar }: { uygulamalar: OsUygulama[] }) {
  const yol = usePathname();
  return <small className="os-brand-app">{etkinUygulama(uygulamalar, yol)?.label ?? "Panel"}</small>;
}

/*
  Saat Türkiye saatiyle (AGENTS.md: tarih Türkiye saatiyle). Sunucu UTC'de;
  ilk çizim boş, saat hidrasyondan sonra yazılır ki sunucu ile istemci
  farklı metin çizip uyuşmazlık vermesin.
*/
const saatBicimi = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
/* "8 Ekim Perşembe" — saatin üstünde. Eskiden ana ekranın başlığındaydı;
   durum çubuğuna taşındı (kurum sahibinin isteği), ana ekranda yer açıldı. */
const tarihBicimi = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "Europe/Istanbul" });

export function OsSaat() {
  const [an, setAn] = useState<{ saat: string; tarih: string } | null>(null);
  useEffect(() => {
    const yaz = () => { const simdi = new Date(); setAn({ saat: saatBicimi.format(simdi), tarih: tarihBicimi.format(simdi) }); };
    yaz();
    const zamanlayici = window.setInterval(yaz, 15_000);
    return () => window.clearInterval(zamanlayici);
  }, []);
  return (
    <span className="os-clock" suppressHydrationWarning>
      <small className="os-clock-date">{an?.tarih ?? ""}</small>
      <time>{an?.saat ?? ""}</time>
    </span>
  );
}

export type EkipUyesi = { userId: string; ad: string };

/* user_presence'ı PresenceHeartbeat dakikada bir yazıyor; 3 dakika pay. */
const CEVRIMICI_ESIGI_MS = 3 * 60_000;

/*
  "CANLI" GÖSTERGESİ VE ÇEVRİMİÇİ EKİP.

  Gösterge gerçek bağlantıyı söyler: Supabase anlık kanalı abone olunca
  "Canlı", koparsa "Bağlantı yok". Süs değil — kopukken ekrandaki
  sayıların bayatlayabileceğini kullanıcı buradan görür.

  Çevrimiçi kişiler user_presence tablosundan, RLS'in izin verdiği kadar
  (yalnızca kendi kurumu). Herkese açık bir Realtime presence kanalı
  bilerek kullanılmadı: kanal adını bilen başka bir kurumun kullanıcısı
  da katılıp çalışan adlarını görebilirdi; tablo RLS ile korunuyor.
*/
export function OsCanli({
  organizationId,
  benimId,
  ekip,
  baslangic,
  sunucuAni,
  oturumGorunumu = false,
  musteriGorunumu = false,
}: {
  organizationId: string;
  benimId: string;
  ekip: EkipUyesi[];
  baslangic: Record<string, string>;
  /** Sayfanın sunucuda çizildiği an (ms). */
  sunucuAni: number;
  /**
    Personel Oturumları'nı görebilen kişi (hr.oturum.gor + İK modülü):
    çevrimiçi ekip oturum kayıtlarından, ayrıntılı listeyle
    (os-cevrimici.tsx). Diğerleri eski adsız avatar şeridini görür.
  */
  oturumGorunumu?: boolean;
  /**
    CRM modülü açık kişi (16.12.2026): "Müşteri · N" sayacı, portalda
    dosyası açık müşteriler. Yalnızca İSTEK kararı; kapsam ve yetki
    sunucuda (portal-cevrimici-actions.ts, RLS).
  */
  musteriGorunumu?: boolean;
}) {
  const [durum, setDurum] = useState<"baglaniyor" | "canli" | "kopuk">("baglaniyor");
  const [gorulme, setGorulme] = useState<Record<string, string>>(baslangic);
  /* Her varlık değişikliğinde artar; oturum görünümü buna bakıp yeniden okur. */
  const [varlikTetik, setVarlikTetik] = useState(0);
  /*
    İLK ÇİZİMDE "ŞİMDİ" SUNUCUNUN ANI (12.12.2026). Eskiden useState(() => Date.now())
    sunucuda ve tarayıcıda AYRI ayrı hesaplanıyordu: son görülmesi 3 dakikalık eşiğe denk
    gelen bir ekip üyesi sunucuda çevrimiçi (avatar çizildi), hidrasyonda çevrimdışı
    sayılıyordu ve React #418 (hydration uyuşmazlığı) veriyordu — nadir, zamana bağlı ve
    yalnızca başka biri kısa süre önce paneldeyken (İK kabul koşularında iki kez görüldü).
    İlk çizim sunucuyla aynı andan yapılır, gerçek saat bağlandıktan hemen sonra gelir.
  */
  const [simdi, setSimdi] = useState(sunucuAni);
  useEffect(() => { setSimdi(Date.now()); }, []); // eslint-disable-line react-hooks/set-state-in-effect -- bağlandıktan sonra gerçek saate geçiş bilerek
  /* Anlık bir değişiklik ekranı tazeleyince kısa süre "Güncellendi":
     kullanıcı sayıların neden değiştiğini görür. */
  const [taze, setTaze] = useState(false);
  useEffect(() => {
    let zamanlayici = 0;
    const isaretle = () => {
      setTaze(true);
      window.clearTimeout(zamanlayici);
      zamanlayici = window.setTimeout(() => setTaze(false), 2500);
    };
    window.addEventListener(CANLI_GUNCELLEME_OLAYI, isaretle);
    return () => { window.removeEventListener(CANLI_GUNCELLEME_OLAYI, isaretle); window.clearTimeout(zamanlayici); };
  }, []);

  useEffect(() => {
    const istemci = createClient();
    const kanal = istemci
      .channel(`os-durum:${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "user_presence", filter: `organization_id=eq.${organizationId}` }, (olay) => {
        const satir = (olay.new ?? olay.old) as { user_id?: string; last_seen_at?: string; gizli?: boolean };
        if (!satir?.user_id) return;
        setVarlikTetik((n) => n + 1);
        /* Kendini ekibe çevrimdışı gösteren kişi listeden düşüyor:
           sunucudaki ilk liste onu zaten elemiş, anlık güncelleme
           elemeseydi tercih bir sonraki satır yazımında bozulurdu. */
        if (satir.gizli) {
          setGorulme((onceki) => {
            if (!(satir.user_id! in onceki)) return onceki;
            const kalan = { ...onceki };
            delete kalan[satir.user_id!];
            return kalan;
          });
          return;
        }
        if (satir.last_seen_at) setGorulme((onceki) => ({ ...onceki, [satir.user_id!]: satir.last_seen_at! }));
      })
      .subscribe((s) => setDurum(s === "SUBSCRIBED" ? "canli" : s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED" ? "kopuk" : "baglaniyor"));
    const saat = window.setInterval(() => setSimdi(Date.now()), 30_000);
    return () => {
      window.clearInterval(saat);
      void istemci.removeChannel(kanal);
    };
  }, [organizationId]);

  const adlar = useMemo(() => new Map(ekip.map((uye) => [uye.userId, uye.ad])), [ekip]);
  const cevrimici = Object.entries(gorulme)
    .filter(([id, zaman]) => id !== benimId && simdi - new Date(zaman).getTime() < CEVRIMICI_ESIGI_MS)
    .map(([id]) => ({ id, ad: adlar.get(id) ?? "Ekip üyesi" }));
  const gorunen = cevrimici.slice(0, 3);
  const kalan = cevrimici.length - gorunen.length;

  const eskiSerit = cevrimici.length ? (
    <span className="os-online" title={`Şu an çevrimiçi: ${cevrimici.map((k) => k.ad).join(", ")}`} aria-label={`${cevrimici.length} ekip üyesi çevrimiçi`}>
      {gorunen.map((kisi) => <span key={kisi.id} className="os-avatar os-avatar--sm">{basHarfler(kisi.ad)}</span>)}
      {kalan > 0 ? <span className="os-avatar os-avatar--sm os-avatar--more">+{kalan}</span> : null}
    </span>
  ) : null;

  return (
    <div className="os-live">
      <span className={`os-live-pill is-${durum}${taze ? " is-taze" : ""}`} role="status" title={durum === "canli" ? "Değişiklikler anında geliyor" : durum === "kopuk" ? "Anlık bağlantı koptu; sayfayı yenileyin" : "Bağlanıyor"}>
        <i aria-hidden="true" />
        {durum === "canli" ? (taze ? "Güncellendi" : "Canlı") : durum === "kopuk" ? "Bağlantı yok" : "Bağlanıyor"}
      </span>
      {oturumGorunumu || musteriGorunumu ? <OsCevrimiciEkip tetik={varlikTetik} yetkisizse={eskiSerit} personelGorur={oturumGorunumu} musteriGorur={musteriGorunumu} /> : eskiSerit}
    </div>
  );
}
