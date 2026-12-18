"use client";

import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { PanelDrawer } from "@/app/panel/components/panel-drawer";
import { useKendiGonderimi } from "@/app/panel/components/kendi-gonderimi";
import { Dugme } from "@/app/panel/components/ui";
import { DetaySimgesi } from "./simgeler";
import "../../../components/kayit-formu.css";
import "../../../components/ui/os5-bilesenler.css";
import "./detay.css";

/*
  BÖLÜM ÇEKMECESİ (02.12.2026, CRM detay standardı — docs/musteri-paneli-tasarim.md).

  Bölüm başlığının sağındaki TEK kalem (os5-kalem, 32 × 32) Talep Girişi
  ile aynı sağ çekmeceyi açıyor; çekmecede yalnızca o bölümün alanları,
  değerler dolu, altta sabit Vazgeç · Değişiklikleri kaydet.

  • Vazgeç YAZMAZ: formu ilk değerlerine döndürüp çekmeceyi kapatır.
  • Başarılı kayıtta (runPanelAction → "arvo:action-success") çekmece
    kapanır, sunucu sayfayı yeniden çizer; adres değişmediği için açık
    sekme ve kaydırma yerinde kalır (panel-drawer kaydırmayı geri yazıyor),
    odak kaleme döner ve yalnızca kaydedilen bölüm kısa bir vurguyla
    işaretlenir.
  • Form `surum` ile anahtarlı: kayıttan sonra yeni değerler gelince form
    yeniden kurulur ve bir sonraki açılışta güncel değerlerle gelir.
*/

/*
  Gönderim onSubmit + geçişle, `action` prop'uyla DEĞİL: React form
  eylemi bittiğinde (hata verse de) formu ilk değerlerine sıfırlıyor;
  sunucu "kaydedilemedi" deyince kullanıcının yazdığı da silinirdi.
*/

/*
  Bölüm çekmecesi kaleme basmadan da açılabilir (02.12.2026): sözleşmenin
  gönderim kontrollerindeki "Düzenle" yalnızca seçilen bölümün
  çekmecesini bu olayla açıyor. Kalem yerinde; odak kapanışta, açılışta
  odakta olan öğeye döner.
*/
export const bolumAcmaOlayi = (bolumId: string) => `crm-bolum-ac:${bolumId}`;

export function BolumCekmecesi({ bolumId, baslik, kicker, aciklama, action, kayitId, bolum, surum, children }: {
  /** Sayfadaki bölüm kartının kimliği (data-bolum-kart): kayıttan sonra vurgu ve odak için. */
  bolumId: string;
  baslik: string;
  kicker: string;
  aciklama?: string;
  action: (veri: FormData) => Promise<unknown>;
  kayitId: string;
  bolum: string;
  /** Değerlerin sürümü (ör. updated_at); değişince form yeniden kurulur. */
  surum: string;
  children: ReactNode;
}) {
  const gonderildi = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const basari = () => {
      if (!gonderildi.current) return;
      gonderildi.current = false;
      const kart = document.querySelector<HTMLElement>(`[data-bolum-kart="${bolumId}"]`);
      /* Odak tuzağı odağı açan düğmeye döndürüyor; sunucu çizimi bitince bir kez daha garanti. */
      window.setTimeout(() => kart?.querySelector<HTMLButtonElement>(".os5-kalem")?.focus(), 120);
      if (kart) {
        kart.dataset.kaydedildi = "";
        window.setTimeout(() => { delete kart.dataset.kaydedildi; }, 1600);
      }
    };
    window.addEventListener("arvo:action-success", basari);
    return () => window.removeEventListener("arvo:action-success", basari);
  }, [bolumId]);

  const vazgec = (olay: React.MouseEvent<HTMLButtonElement>) => {
    formRef.current?.reset();
    olay.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }));
  };

  return (
    <PanelDrawer
      triggerLabel={`${baslik}: düzenle`}
      triggerClassName="os5-kalem"
      tetik={<DetaySimgesi ad="kalem" className="" />}
      acmaOlayi={bolumAcmaOlayi(bolumId)}
      yerlesim="sag"
      kicker={kicker}
      title={baslik}
      description={aciklama}
    >
      <BolumFormu key={surum} formRef={formRef} action={action} kayitId={kayitId} bolum={bolum} gonderildiRef={gonderildi} vazgec={vazgec}>
        {children}
      </BolumFormu>
    </PanelDrawer>
  );
}

/*
  Form çekmecenin İÇİNDE ayrı bileşen: çekmece bağlamına (kapatma kuralları)
  yalnızca içerik erişebiliyor. Gönderim useKendiGonderimi'nden geçer
  (components/kendi-gonderimi.ts): eskiden çekmece yalnızca başarı
  bildirimiyle kapanıyordu; bildirim kaybolunca ya da gecikince kayıt
  yapılmış olduğu hâlde çekmece açık ve düğme etkin kalıyordu, ikinci
  tıklama ya da Enter aynı bölümü yeniden kaydediyordu (her biri ayrı bir
  etkinlik satırı). Hata durumunda form sıfırlanmaz, yazılanlar yerinde kalır.
*/
function BolumFormu({ formRef, action, kayitId, bolum, gonderildiRef, vazgec, children }: {
  formRef: React.RefObject<HTMLFormElement | null>;
  action: (veri: FormData) => Promise<unknown>;
  kayitId: string;
  bolum: string;
  gonderildiRef: React.RefObject<boolean>;
  vazgec: (olay: React.MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  const [kaydediliyor, baslat] = useTransition();
  const { gonder, kilitli } = useKendiGonderimi();
  return (
    <form
      ref={formRef}
      className="panel-form kayit-formu bolum-formu"
      aria-busy={kaydediliyor || undefined}
      onSubmit={(olay) => {
        olay.preventDefault();
        if (kilitli()) return;
        const veri = new FormData(olay.currentTarget);
        gonderildiRef.current = true;
        baslat(async () => { await gonder(() => action(veri)); });
      }}
    >
      <input type="hidden" name="kayit_id" value={kayitId} />
      <input type="hidden" name="bolum" value={bolum} />
      {children}
      <div className="wide panel-form-actions kayit-formu-eylem bolum-formu-eylem">
        <Dugme tur="ikincil" onClick={vazgec}>Vazgeç</Dugme>
        <Dugme type="submit" yukleniyor={kaydediliyor} disabled={kaydediliyor}>{kaydediliyor ? "Kaydediliyor…" : "Değişiklikleri kaydet"}</Dugme>
      </div>
    </form>
  );
}
