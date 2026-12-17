"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Kart, OnayKutusu } from "../../components/ui";
import { useT } from "../../os/dil-baglami";
import { temaAbone, temaDurumu, temaTercihiniUygula } from "@/app/_components/tema-istemci";
import { temaEsitlemesiniAtla } from "../../os/tema-esitle-durum";
import { TEMA_TERCIHLERI, type TemaTercihi } from "@/lib/konsol-giris/tema";
import { TABLO_GORUNUMLERI, type TabloGorunumu } from "@/lib/hesap-tercihleri";
import { BILDIRIM_TURLERI } from "@/lib/bildirim-turleri";
import { PANEL_DIL_ADLARI, type Dil, type Metin } from "@/lib/panel-dil";
import { bildirimTercihKaydet, hesapTercihKaydet, type BildirimDegisikligi, type TercihSonucu } from "./actions";

const TEMA_ADI: Record<TemaTercihi, Metin> = {
  light: { tr: "Açık", en: "Light" },
  dark: { tr: "Koyu", en: "Dark" },
  system: { tr: "Sistem", en: "System" },
};

/*
  Tercihler formu: her seçim ANINDA uygulanır ve kaydedilir (Kaydet
  düğmesi yok) — tema seçince ekran o temaya geçer, dil seçince menüler
  o dile döner. Kayıt düşerse seçim geri alınır ve hata kartta yazılır.
*/
export function TercihFormu(p: {
  hesapOkunamadi: boolean; tema: TemaTercihi | null; dil: Dil; tablo: TabloGorunumu;
  bildirimOkunamadi: boolean; anlik: boolean; posta: boolean; postaUyarisi: boolean; postaGorur: boolean; kapali: string[];
}) {
  const { t } = useT();
  const router = useRouter();
  const [bekliyor, baslat] = useTransition();
  const cihazTema = useSyncExternalStore(temaAbone, () => temaDurumu().tercih, () => "system" as TemaTercihi);
  const [tema, setTema] = useState<TemaTercihi | null>(p.tema);
  const [dil, setDil] = useState<Dil>(p.dil);
  const [tablo, setTablo] = useState<TabloGorunumu>(p.tablo);
  const [bildirim, setBildirim] = useState({ anlik: p.anlik, posta: p.posta, postaUyarisi: p.postaUyarisi, kapali: p.kapali });
  const [mesaj, setMesaj] = useState<{ yer: "gorunum" | "bildirim"; ok: boolean; metin: Metin } | null>(null);
  const etkinTema = tema ?? cihazTema;

  const sonuc = (yer: "gorunum" | "bildirim", r: TercihSonucu) => setMesaj(r.ok ? { yer, ok: true, metin: { tr: "Kaydedildi.", en: "Saved." } } : { yer, ok: false, metin: { tr: r.hata, en: "Could not be saved. Please try again." } });

  const temaSec = (yeni: TemaTercihi) => baslat(async () => {
    const onceki = etkinTema;
    setTema(yeni);
    temaEsitlemesiniAtla();
    temaTercihiniUygula(yeni);
    const r = await hesapTercihKaydet({ tema: yeni });
    if (!r.ok) { temaEsitlemesiniAtla(); temaTercihiniUygula(onceki); setTema(onceki); }
    sonuc("gorunum", r);
  });
  const dilSec = (yeni: Dil) => baslat(async () => {
    const onceki = dil;
    setDil(yeni);
    const r = await hesapTercihKaydet({ dil: yeni });
    if (!r.ok) setDil(onceki);
    sonuc("gorunum", r);
    if (r.ok) router.refresh();
  });
  const tabloSec = (yeni: TabloGorunumu) => baslat(async () => {
    const onceki = tablo;
    setTablo(yeni);
    const r = await hesapTercihKaydet({ tablo: yeni });
    if (!r.ok) setTablo(onceki);
    sonuc("gorunum", r);
    if (r.ok) router.refresh();
  });
  const bildirimDegistir = (d: BildirimDegisikligi, yerel: Partial<typeof bildirim>) => baslat(async () => {
    const onceki = bildirim;
    setBildirim((x) => ({ ...x, ...yerel }));
    const r = await bildirimTercihKaydet(d);
    if (!r.ok) setBildirim(onceki);
    sonuc("bildirim", r);
    if (r.ok && d.postaUyarisi !== undefined) router.refresh();
  });

  const mesajCiz = (yer: "gorunum" | "bildirim") => mesaj?.yer === yer
    ? <p className={mesaj.ok ? "hsp-mesaj is-ok" : "hsp-mesaj is-hata"} role="status" aria-live="polite">{t(mesaj.metin)}</p>
    : null;

  const secenekler = <T extends string>(etiket: string, liste: readonly { kod: T; ad: string }[], secili: T, sec: (k: T) => void, testId: string) => (
    <div className="hsp-satir">
      <div><b id={`${testId}-etiket`}>{etiket}</b></div>
      <div className="hsp-secenekler" role="radiogroup" aria-labelledby={`${testId}-etiket`} data-testid={testId}>
        {liste.map((s) => (
          <button key={s.kod} type="button" role="radio" aria-checked={secili === s.kod} data-kod={s.kod} disabled={p.hesapOkunamadi || bekliyor} onClick={() => secili === s.kod ? undefined : sec(s.kod)}>{s.ad}</button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <Kart id="hsp-gorunum" baslik={t({ tr: "Görünüm ve dil", en: "Appearance and language" })}>
        {p.hesapOkunamadi ? <p className="hsp-mesaj is-hata">{t({ tr: "Kayıtlı tercihleriniz okunamadı; değişiklik şimdilik kaydedilemiyor.", en: "Your saved preferences could not be loaded; changes can't be saved right now." })}</p> : null}
        {secenekler(t({ tr: "Tema", en: "Theme" }), TEMA_TERCIHLERI.map((k) => ({ kod: k, ad: t(TEMA_ADI[k]) })), etkinTema, temaSec, "tercih-tema")}
        <hr className="hsp-ayrac" />
        {secenekler(t({ tr: "Dil", en: "Language" }), (["tr", "en"] as const).map((k) => ({ kod: k, ad: PANEL_DIL_ADLARI[k] })), dil, dilSec, "tercih-dil")}
        <p className="hsp-not">{t({ tr: "Menüler, ortak bileşenler ve Ayarlar ekranları seçtiğiniz dilde gösterilir; modüllerin sayfa içerikleri şimdilik Türkçe.", en: "Menus, shared components and Settings screens use the language you choose; module page content is in Turkish for now." })}</p>
        <hr className="hsp-ayrac" />
        {secenekler(t({ tr: "Tablo görünümü", en: "Table view" }), TABLO_GORUNUMLERI.map((g) => ({ kod: g.kod, ad: t(g.ad) })), tablo, tabloSec, "tercih-tablo")}
        <p className="hsp-not">{t(TABLO_GORUNUMLERI.find((g) => g.kod === tablo)!.aciklama)} {t({ tr: "Sütun seçimi ve sırası her tablonun başlık menüsünde, ayrıca saklanır.", en: "Column choice and order are set in each table's header menu and saved separately." })}</p>
        {mesajCiz("gorunum")}
      </Kart>

      <Kart id="hsp-bildirim" baslik={t({ tr: "Bildirimler", en: "Notifications" })}>
        {p.bildirimOkunamadi ? <p className="hsp-mesaj is-hata">{t({ tr: "Bildirim tercihleri okunamadı; değişiklik şimdilik kaydedilemiyor.", en: "Notification preferences could not be loaded; changes can't be saved right now." })}</p> : null}
        <fieldset className="hsp" disabled={p.bildirimOkunamadi || bekliyor} data-testid="tercih-kanallar">
          <legend className="hsp-not">{t({ tr: "Kanallar", en: "Channels" })}</legend>
          <div className="hsp-kutular">
            <label><OnayKutusu checked disabled readOnly />{t({ tr: "Panel içi bildirimler (her zaman açık)", en: "In-panel notifications (always on)" })}</label>
            <label><OnayKutusu checked={bildirim.anlik} data-kanal="anlik" onChange={(e) => bildirimDegistir({ anlik: e.target.checked }, { anlik: e.target.checked })} />{t({ tr: "Anlık bildirim (telefon ve masaüstü)", en: "Push notifications (phone and desktop)" })}</label>
            {p.postaGorur ? <label><OnayKutusu checked={bildirim.posta} disabled={!bildirim.anlik} data-kanal="posta" onChange={(e) => bildirimDegistir({ posta: e.target.checked }, { posta: e.target.checked })} />{t({ tr: "Gelen postaları anlık bildir", en: "Push incoming mail" })}</label> : null}
            {p.postaGorur ? <label><OnayKutusu checked={bildirim.postaUyarisi} data-kanal="posta-uyarisi" onChange={(e) => bildirimDegistir({ postaUyarisi: e.target.checked }, { postaUyarisi: e.target.checked })} />{t({ tr: "Yeni posta için üst çubukta uyarı", en: "Top bar alert for new mail" })}</label> : null}
          </div>
        </fieldset>
        <hr className="hsp-ayrac" />
        <fieldset className="hsp" disabled={p.bildirimOkunamadi || bekliyor || !bildirim.anlik} data-testid="tercih-turler">
          <legend className="hsp-not">{t({ tr: "Anlık bildirim gönderilecek türler", en: "Types sent as push notifications" })}</legend>
          <div className="hsp-kutular">
            {BILDIRIM_TURLERI.map((tur) => {
              const acik = !bildirim.kapali.includes(tur.key);
              const yeni = (ac: boolean) => ac ? bildirim.kapali.filter((k) => k !== tur.key) : [...bildirim.kapali, tur.key];
              return <label key={tur.key}><OnayKutusu checked={acik} data-tur={tur.key} onChange={(e) => bildirimDegistir({ kapaliTurler: yeni(e.target.checked) }, { kapali: yeni(e.target.checked) })} />{t(tur.ad)}</label>;
            })}
          </div>
          <p className="hsp-not">{t({ tr: "Kapattığınız tür telefonunuza gelmez; panelde ve Bildirimler sayfasında görünmeye devam eder.", en: "Types you turn off won't reach your phone; they still appear in the panel and on the Notifications page." })}</p>
        </fieldset>
        <p className="hsp-not">{t({ tr: "Bu cihazı eklemek ve kayıtlı cihazlarınızı yönetmek için ", en: "To add this device or manage your devices, open " })}<Link href="/panel/notifications">{t({ tr: "Bildirimler sayfasına gidin", en: "the Notifications page" })}</Link>.</p>
        {mesajCiz("bildirim")}
      </Kart>
    </>
  );
}
