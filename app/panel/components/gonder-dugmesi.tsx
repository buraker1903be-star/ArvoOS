"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { usePanelCekmece } from "./cekmece-baglami";
import { formBasaridaKapanir, formGoruntusuAl, formGoruntusunuGeriYaz, formSonucunuBekle, formSonucunuOku, formSonucunuUnut, islemSonucunuOku, type FormGoruntusu, type IslemSonucu } from "./islem-sonucu";
import "./gonder-dugmesi.css";

/*
  ORTAK GÖNDERİM DÜĞMESİ (10.11.2026).

  Neden: işlem sürerken düğmeye ikinci kez basmak aynı sunucu işlemini
  ikinci kez çalıştırıyordu. PR #314'ün bir ara sürümü bunu sayfa genelinde
  bir dinleyiciyle ve en geç 6 sn sonra kalkan bir kilitle çözmeye
  çalıştı; ama dışarıdan bakan bir dinleyici işlemin GERÇEKTEN bitip
  bitmediğini bilemez — 6 sn'den uzun süren işlemde kilit kalkıp ikinci
  gönderime izin veriyordu. O kilit kaldırıldı.

  Bu düğme durumu React'ten okuyor (useFormStatus): `pending` yalnızca
  formun işlemi sonuçlanınca (başarı ya da hata) biter. Bu yüzden:
  - işlem sürdükçe düğme devre dışı (aynı formdaki diğer ortak düğmeler de);
    süre dolduğu için yeniden açılmaz;
  - 8 sn'yi aşarsa "Hâlâ işleniyor" der (CSS gecikmesi, gonder-dugmesi.css):
    sonuç henüz bilinmiyor, yeni işlem başlatılmamalı;
  - hata ya da başarıdan sonra hemen yeniden kullanılabilir (yeniden deneme);
  - kilit FORM başına: başka bir formun işlemi bu düğmeyi etkilemez.
  Devre dışı varsayılan düğme, Enter ile örtük gönderimi de engeller (HTML).

  ÇEKMECEDE BAŞARIDAN SONRA KAPANANA KADAR KİLİTLİ (11.12.2026). Eskiden
  `pending` bitince düğme açılıyor, çekmece ise başarı bildirimi çerezden
  okununca (400 ms'lik yoklama) kapanıyordu; aradaki tıklama ya da Enter
  aynı kaydı ikinci kez gönderiyordu. Artık işlem bittiği çizimde sonuç
  hemen okunuyor (islem-sonucu.ts): başarı çekmeceyi kapatıyorsa düğme o
  açılış boyunca kilitli kalır (çekmece yeniden açılınca, `acilis.sira`
  değişince, kendiliğinden açılır). Hata ya da sonucu bildirilmeyen işlem
  düğmeyi hemen açar; hatada formdaki değerler geri yazılır (React formu
  her sonuçta sıfırlıyor, islem-sonucu.ts'teki not).

  Arayüz kilidi veri bütünlüğünün garantisi DEĞİLDİR; kritik işlemlerde
  sunucu tarafı koşul/tekillik ayrıca gerekir (ör. operations/actions.ts ·
  toggleWorkflowStep'in koşullu güncellemesi).

  Tarayıcı düzeyi sınaması: scripts/gonder-dugmesi-tarayici.mjs.
*/
export function GonderDugmesi({ children, className = "panel-primary", bekleyenEtiket = "İşleniyor…", uzunEtiket = "Hâlâ işleniyor — sonucu bekleyin", ariaLabel, kapali = false }: {
  children: ReactNode;
  className?: string;
  bekleyenEtiket?: ReactNode;
  uzunEtiket?: ReactNode;
  ariaLabel?: string;
  /** İşlem baştan yapılamıyorsa (ör. hizmetin akışı yayımlanmamış): nedeni formda yazılı olmalı. */
  kapali?: boolean;
}) {
  const { pending } = useFormStatus();
  const cekmece = usePanelCekmece();
  const dugmeRef = useRef<HTMLButtonElement>(null);
  const goruntu = useRef<FormGoruntusu | null>(null);
  const isleniyordu = useRef(false);
  /* Bağlam nesnesi çekmecenin her çiziminde yeniden kuruluyor; etkinin bağımlılığı olursa
     temizlik bekleyen sonucu iptal ediyordu (kilit hiç kalkmıyordu). Ref'ten okunur. */
  const cekmeceRef = useRef(cekmece);
  useEffect(() => { cekmeceRef.current = cekmece; });
  const bagli = useRef(true);
  useEffect(() => { bagli.current = true; return () => { bagli.current = false; }; }, []);
  /* Başarı çekmeceyi kapatırken düğmenin kilitlendiği açılış. */
  const [kilitAcilisi, setKilitAcilisi] = useState<number | null>(null);
  /* Sonuç işlem bittiği anda okunamadı, bekleniyor (islem-sonucu.ts → formSonucunuBekle). */
  const [sonucBekleniyor, setSonucBekleniyor] = useState(false);

  /* Gönderim anındaki değerler (hatada geri yazılır). Form gönderildiğinde
     React sıfırlamayı işlem bitince uyguladığı için o ana kadar DOM'daki
     değerler kullanıcının yazdıklarıdır. */
  useEffect(() => {
    const form = dugmeRef.current?.form;
    if (!form) return;
    /* Çekmece kilidinin durdurduğu gönderim (cekmece-gonderim-kilidi.ts) buraya hiç ulaşmaz. */
    const al = () => {
      formSonucunuUnut(form);
      goruntu.current = formGoruntusuAl(form);
    };
    form.addEventListener("submit", al);
    return () => form.removeEventListener("submit", al);
  }, []);

  /*
    useLayoutEffect: işlem bittiği çizim boyamadan ÖNCE işlenir. Etki
    useEffect olsaydı düğme bir kare açık boyanıp tıklama alabilirdi. Durum
    yalnızca `pending` bittikten SONRA değiştiriliyor; işlem sürerken
    bileşende durum güncellemek `pending`i düşürüyordu (aşağıdaki not).
  */
  useLayoutEffect(() => {
    if (pending) { isleniyordu.current = true; return; }
    if (!isleniyordu.current) return;
    isleniyordu.current = false;
    const form = dugmeRef.current?.form;
    const alanlar = goruntu.current;
    goruntu.current = null;
    const uygula = (sonuc: IslemSonucu) => {
      if (sonuc === "hata") { if (alanlar) formGoruntusunuGeriYaz(alanlar); return; }
      const c = cekmeceRef.current;
      /* Mesajlı başarı: bildirim gecikse ya da kaybolsa da çekmece kapanacak (çekmece kilidi kapatır). */
      if (sonuc === "basari" && c && (c.basaridaKapaniyor() || (form && formBasaridaKapanir(form)))) setKilitAcilisi(c.acilis.sira);
    };
    if (!form) { uygula(islemSonucunuOku()); return; }
    const sonuc = formSonucunuOku(form);
    /* Çekmece dışındaki formda bekleme yok: kapanacak bir pencere yok, düğme eskisi gibi hemen açılır. */
    if (sonuc || !cekmeceRef.current) { uygula(sonuc); return; }
    setSonucBekleniyor(true);
    void formSonucunuBekle(form).then((gec) => {
      if (!bagli.current) return;
      uygula(gec);
      setSonucBekleniyor(false);
    });
  }, [pending]);

  const kapanisBekleniyor = kilitAcilisi !== null && cekmece !== null && kilitAcilisi === cekmece.acilis.sira;
  const kilitli = pending || kapanisBekleniyor || sonucBekleniyor;
  return (
    <button ref={dugmeRef} type="submit" className={className} disabled={kilitli || kapali} aria-busy={kilitli || undefined} aria-label={kilitli ? undefined : ariaLabel}>
      {kilitli ? <BeklemeEtiketi kisa={bekleyenEtiket} uzun={uzunEtiket} /> : children}
    </button>
  );
}

/*
  "Hâlâ işleniyor" etiketi CSS ile gelir, React state'iyle DEĞİL.

  Gerçek Chromium sınamasında (scripts/gonder-dugmesi-tarayici.mjs) form
  işlemi sürerken formun içindeki bir bileşende state güncellemek
  useFormStatus'un `pending`ini işlem BİTMEDEN false'a düşürdü: 8 sn'de
  zamanlayıcı etiketi değiştirince düğme yeniden açıldı (işlem 9 sn'de
  bitiyordu). İlk denemede state'i effect temizliğinde sıfırlamak da her
  ikinci gönderimde kilidi hiç kurmuyordu. Bu yüzden bekleme süresince
  hiçbir React güncellemesi yok: iki metin aynı yerde, uzun olan CSS
  animasyonunun gecikmesiyle (8 sn) görünür (gonder-dugmesi.css).
*/
function BeklemeEtiketi({ kisa, uzun }: { kisa: ReactNode; uzun: ReactNode }) {
  return (
    <span className="gonder-bekleme" role="status">
      <span className="gonder-bekleme-kisa">{kisa}</span>
      <span className="gonder-bekleme-uzun">{uzun}</span>
    </span>
  );
}
