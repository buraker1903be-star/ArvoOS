"use client";

import { useEffect, useRef, useState } from "react";
import { PanelDrawer, usePanelCekmece } from "../../components/panel-drawer";
import { kisiOturumGecmisiOku, type GecmisAraligi, type KisiOturumGecmisi } from "./cevrimici-actions";
import { OturumGecmisiGovdesi } from "./oturum-tablosu";
import "../../components/ui/os5-bilesenler.css";
import "./oturumlar.css";

/*
  TEK KİŞİNİN OTURUM GEÇMİŞİ ÇEKMECESİ (16.12.2026).

  Personel Oturumları listesindeki sağ çekmecenin AYNI gövdesi
  (OturumGecmisiGovdesi), ama veri açılışta sunucudan, tek kişi için
  istenir: personel detayı ve üst çubuk listeyi taşımıyor. Kabukta bir
  kez çizilir (yalnız hr.oturum.gor'u olana); iki erişim yolu da bu
  olayla açar. Yetki ve kurum kapsamı her istekte sunucuda
  (cevrimici-actions.ts → kisiOturumGecmisiOku).
*/
export const KISI_OTURUM_OLAYI = "ik:kisi-oturum-gecmisi";
export type KisiOturumAcilisi = { personel?: string; kullanici?: string; ad?: string };

export function kisiOturumGecmisiniAc(detay: KisiOturumAcilisi) {
  window.dispatchEvent(new CustomEvent(KISI_OTURUM_OLAYI, { detail: detay }));
}

const ARALIK_SECENEKLERI: { kod: GecmisAraligi; ad: string }[] = [
  { kod: "bugun", ad: "Bugün" },
  { kod: "7", ad: "Son 7 gün" },
  { kod: "30", ad: "Son 30 gün" },
];

export function KisiOturumCekmecesi() {
  return (
    <PanelDrawer triggerLabel="Oturum geçmişi" title="Oturum geçmişi" kicker="PERSONEL OTURUMU" yerlesim="sag" tetikleyicisiz acmaOlayi={KISI_OTURUM_OLAYI} basaridaAcikKal>
      <KisiOturumIcerigi />
    </PanelDrawer>
  );
}

function KisiOturumIcerigi() {
  const cekmece = usePanelCekmece();
  const detay = (cekmece?.acilis.detay ?? null) as KisiOturumAcilisi | null;
  const sira = cekmece?.acilis.sira ?? 0;
  const baslikAyarla = cekmece?.baslikAyarla;
  const [aralik, setAralik] = useState<GecmisAraligi>("30");
  const [sonuc, setSonuc] = useState<KisiOturumGecmisi | null>(null);
  const [hata, setHata] = useState(false);
  const istek = useRef(0);
  const anahtar = detay?.personel ?? detay?.kullanici ?? "";

  /* Her yeni açılışta varsayılan aralığa dön. */
  useEffect(() => { setAralik("30"); }, [sira]); // eslint-disable-line react-hooks/set-state-in-effect -- açılış olayına bağlı sıfırlama bilerek

  useEffect(() => {
    if (!anahtar) return;
    const no = ++istek.current;
    setSonuc(null); setHata(false); // eslint-disable-line react-hooks/set-state-in-effect -- dış kaynaktan okuma bilerek etkide
    if (detay?.ad) baslikAyarla?.({ title: detay.ad, description: "Oturum geçmişi yükleniyor" });
    kisiOturumGecmisiOku({ personel: detay?.personel, kullanici: detay?.kullanici, aralik })
      .then((r) => {
        if (no !== istek.current) return;
        setSonuc(r);
        if (r.durum === "tamam") baslikAyarla?.({ title: r.kisi.ad, description: `${r.aralikAdi} · ${r.kisi.durumAdi}` });
        else if (r.durum === "hesap-yok") baslikAyarla?.({ title: r.ad, description: "Panel hesabı yok" });
        else baslikAyarla?.({ title: "Oturum geçmişi" });
      })
      .catch(() => { if (no === istek.current) setHata(true); });
  }, [anahtar, aralik, sira]); // eslint-disable-line react-hooks/exhaustive-deps -- detay.ad yalnız ilk başlık için

  if (!anahtar) return <p className="oturum-soluk">Personel seçilmedi.</p>;
  if (hata) return <p className="oturum-uyari" role="alert">Oturum geçmişi okunamadı. Çekmeceyi kapatıp yeniden açın.</p>;
  if (!sonuc) return <p className="oturum-soluk" aria-live="polite">Oturum geçmişi yükleniyor…</p>;
  if (sonuc.durum === "hesap-yok") {
    return (
      <div className="oturum-hesapsiz" data-durum="hesap-yok">
        <p><b>Bu personelin panel hesabı yok.</b></p>
        <p className="oturum-soluk">Panele giriş yapamadığı için oturum kaydı da oluşmaz. Panel daveti personel detayındaki İşlemler kartından gönderilir.</p>
      </div>
    );
  }
  if (sonuc.durum === "yetkisiz") return <p className="oturum-uyari" role="alert">Personel oturumlarını görme yetkiniz yok.</p>;
  if (sonuc.durum === "bulunamadi") return <p className="oturum-uyari" role="alert">Bu kişi bu çalışma alanının ekibinde bulunamadı.</p>;
  return (
    <>
      <div className="os5-sekme-listesi oturum-gecmis-aralik" role="group" aria-label="Tarih aralığı">
        {ARALIK_SECENEKLERI.map((a) => (
          <button key={a.kod} type="button" className="os5-sekme" aria-pressed={aralik === a.kod} onClick={() => setAralik(a.kod)}>{a.ad}</button>
        ))}
      </div>
      <OturumGecmisiGovdesi k={sonuc.kisi} aralikAdi={sonuc.aralikAdi} />
    </>
  );
}

