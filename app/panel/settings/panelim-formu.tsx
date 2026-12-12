"use client";

import { useMemo, useState, useSyncExternalStore, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dugme, OnayKutusu, Secim } from "../components/ui";
import { ANA_KARTLAR, SABIT_MENU, VARSAYILAN_TERCIHLER, VURGU_RENKLERI, YOGUNLUKLAR, menuSirala, type AnaKartKodu, type PanelTercihleri } from "@/lib/panel-tercihleri";
import type { TemaTercihi } from "@/lib/konsol-giris/tema";
import { temaAbone, temaDurumu, temaTercihiniUygula } from "@/app/_components/tema-istemci";
import { temaEsitlemesiniAtla } from "../os/tema-esitle-durum";
import { panelimKaydet, panelimVarsayilan } from "./panelim-actions";
import type { PanelimSecenegi } from "@/lib/panel-tercihleri-sunucu";
import { StgIcon } from "./settings-ui";
import "./panelim.css";

type Durum = Required<Pick<PanelTercihleri, "vurgu" | "yogunluk" | "baslangic" | "menuSirasi" | "menuGizli" | "anaKartlarGizli" | "postaUyarisi">> & { tema: TemaTercihi | null };

const TEMALAR: { kod: TemaTercihi; ad: string }[] = [
  { kod: "light", ad: "Açık" },
  { kod: "dark", ad: "Koyu" },
  { kod: "system", ad: "Sistem" },
];
const KOYU = "(prefers-color-scheme: dark)";
function sistemAbone(degisti: () => void) {
  const m = window.matchMedia(KOYU);
  m.addEventListener("change", degisti);
  return () => m.removeEventListener("change", degisti);
}
const sabitMi = (k: string) => (SABIT_MENU as readonly string[]).includes(k);
const ayni = (a: Durum, b: Durum) => JSON.stringify(a) === JSON.stringify(b);

/*
  Panelim formu: değişiklik önizlemede ANINDA görünür (masaüstü ve telefon
  çerçevesi), panele Kaydet ile uygulanır. Böylece kişi bir rengi ya da
  menü sırasını denerken çalıştığı ekran altından değişmez; Kaydet'ten
  sonra sayfa sunucudan yenilenir ve tercih kabukta (menü, vurgu,
  yoğunluk) görünür. Varsayılana dön kaydı siler.
*/
export function PanelimFormu({ baslangicTercihleri, kayitli, okunamadi, moduller, baslangiclar, kurumRengi, kurumAdi, anlikBildirim }: {
  baslangicTercihleri: PanelTercihleri;
  kayitli: boolean;
  okunamadi: boolean;
  moduller: PanelimSecenegi[];
  baslangiclar: PanelimSecenegi[];
  kurumRengi: string | null;
  kurumAdi: string;
  anlikBildirim: ReactNode;
}) {
  const router = useRouter();
  const ilk: Durum = useMemo(() => ({
    // null: kayıtlı tema yok, cihazın seçimi geçerli (sunucu onu bilemez).
    tema: baslangicTercihleri.tema ?? null,
    vurgu: baslangicTercihleri.vurgu,
    yogunluk: baslangicTercihleri.yogunluk,
    baslangic: baslangicTercihleri.baslangic,
    menuSirasi: baslangicTercihleri.menuSirasi,
    menuGizli: baslangicTercihleri.menuGizli,
    anaKartlarGizli: baslangicTercihleri.anaKartlarGizli,
    postaUyarisi: baslangicTercihleri.postaUyarisi,
  }), [baslangicTercihleri]);
  const [kayitliDurum, setKayitliDurum] = useState<Durum>(ilk);
  const [d, setD] = useState<Durum>(ilk);
  const [mesaj, setMesaj] = useState<{ tur: "ok" | "hata"; metin: string } | null>(null);
  const [onizleme, setOnizleme] = useState<"masaustu" | "mobil">("masaustu");
  const [bekliyor, baslat] = useTransition();
  /* Cihazın tema seçimi ve sistem teması tarayıcıdan okunur; sunucu çiziminde "sistem/açık" (hidrasyon uyuşsun). */
  const cihazTema = useSyncExternalStore(temaAbone, () => temaDurumu().tercih, () => "system" as TemaTercihi);
  const sistemKoyu = useSyncExternalStore(sistemAbone, () => window.matchMedia(KOYU).matches, () => false);
  const etkinTema: TemaTercihi = d.tema ?? cihazTema;

  const anahtarlar = moduller.map((m) => m.kod);
  const sira = menuSirala(anahtarlar, d.menuSirasi);
  const ad = (k: string) => moduller.find((m) => m.kod === k)?.ad ?? k;
  const degisti = !ayni({ ...d, tema: etkinTema }, { ...kayitliDurum, tema: kayitliDurum.tema ?? cihazTema });
  const vurguHexi = VURGU_RENKLERI.find((v) => v.kod === d.vurgu)?.hex ?? kurumRengi ?? "#8e6d33";

  const guncelle = (parca: Partial<Durum>) => { setMesaj(null); setD((x) => ({ ...x, ...parca })); };
  const tasi = (k: string, yon: -1 | 1) => {
    const orta = sira.filter((x) => !sabitMi(x));
    const i = orta.indexOf(k);
    const j = i + yon;
    if (i < 0 || j < 0 || j >= orta.length) return;
    [orta[i], orta[j]] = [orta[j], orta[i]];
    guncelle({ menuSirasi: orta });
  };
  const gizleAc = (k: string, gorunur: boolean) => guncelle({ menuGizli: gorunur ? d.menuGizli.filter((x) => x !== k) : [...d.menuGizli, k] });
  const kartAc = (k: AnaKartKodu, gorunur: boolean) => guncelle({ anaKartlarGizli: gorunur ? d.anaKartlarGizli.filter((x) => x !== k) : [...d.anaKartlarGizli, k] });

  const kaydet = () => baslat(async () => {
    const kayit = { ...d, tema: etkinTema };
    const sonuc = await panelimKaydet(kayit);
    if (!sonuc.ok) { setMesaj({ tur: "hata", metin: sonuc.hata }); return; }
    temaEsitlemesiniAtla();
    if (temaDurumu().tercih !== etkinTema) temaTercihiniUygula(etkinTema);
    setD(kayit);
    setKayitliDurum(kayit);
    setMesaj({ tur: "ok", metin: "Tercihleriniz kaydedildi." });
    router.refresh();
  });
  const varsayilan = () => baslat(async () => {
    const sonuc = await panelimVarsayilan();
    if (!sonuc.ok) { setMesaj({ tur: "hata", metin: sonuc.hata }); return; }
    temaEsitlemesiniAtla();
    temaTercihiniUygula("system");
    const sifir: Durum = { ...VARSAYILAN_TERCIHLER, tema: null } as Durum;
    setD(sifir);
    setKayitliDurum(sifir);
    setMesaj({ tur: "ok", metin: "Varsayılan görünüme dönüldü." });
    router.refresh();
  });

  const gorunurMenu = sira.filter((k) => !d.menuGizli.includes(k));
  const onizlemeTemasi = etkinTema === "system" ? (sistemKoyu ? "dark" : "light") : etkinTema;
  const stil = { "--pnl-vurgu": vurguHexi } as CSSProperties;

  return (
    <div className="pnl">
      <div className="pnl-form">
        <section className="panel-card pnl-kart" aria-labelledby="pnl-gorunum">
          <header><h2 id="pnl-gorunum">Görünüm</h2><p>Yalnızca sizin ekranınız; kurumdaki diğer kişileri etkilemez.</p></header>
          <fieldset className="pnl-grup">
            <legend>Tema</legend>
            <div className="pnl-secenekler" role="radiogroup" aria-label="Tema">
              {TEMALAR.map((t) => (
                <button key={t.kod} type="button" role="radio" aria-checked={etkinTema === t.kod} className={etkinTema === t.kod ? "is-active" : undefined} onClick={() => guncelle({ tema: t.kod })}>{t.ad}</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="pnl-grup">
            <legend>Vurgu rengi</legend>
            <div className="pnl-renkler" role="radiogroup" aria-label="Vurgu rengi">
              {VURGU_RENKLERI.map((v) => (
                <button key={v.kod} type="button" role="radio" aria-checked={d.vurgu === v.kod} aria-label={v.ad} title={v.ad}
                  className={d.vurgu === v.kod ? "is-active" : undefined}
                  style={{ "--pnl-renk": v.hex ?? kurumRengi ?? "#8e6d33" } as CSSProperties}
                  onClick={() => guncelle({ vurgu: v.kod })}>
                  {v.kod === "kurum" ? <small>K</small> : null}
                </button>
              ))}
            </div>
            <small className="pnl-not">{VURGU_RENKLERI.find((v) => v.kod === d.vurgu)?.ad}{d.vurgu === "kurum" ? ` · ${kurumAdi} marka rengi` : ""}</small>
          </fieldset>
          <fieldset className="pnl-grup">
            <legend>Tablo yoğunluğu</legend>
            <div className="pnl-secenekler" role="radiogroup" aria-label="Tablo yoğunluğu">
              {YOGUNLUKLAR.map((y) => (
                <button key={y.kod} type="button" role="radio" aria-checked={d.yogunluk === y.kod} className={d.yogunluk === y.kod ? "is-active" : undefined} onClick={() => guncelle({ yogunluk: y.kod })}>{y.ad}</button>
              ))}
            </div>
          </fieldset>
          <div className="pnl-grup">
            <Secim etiket="Başlangıç sayfası" aciklama="Girişten ve ana ekrana eklenen uygulamadan sonra açılan sayfa." value={d.baslangic} onChange={(e) => guncelle({ baslangic: e.target.value })}>
              {baslangiclar.map((b) => <option key={b.kod} value={b.kod}>{b.ad}</option>)}
            </Secim>
          </div>
        </section>

        <section className="panel-card pnl-kart" aria-labelledby="pnl-menu">
          <header><h2 id="pnl-menu">Menü</h2><p>Sıra ve görünürlük yalnızca menüyü değiştirir; gizlenen modül adresinden ve Ctrl+K ile açılmaya devam eder.</p></header>
          <ol className="pnl-menu">
            {sira.map((k) => {
              const sabit = sabitMi(k);
              const orta = sira.filter((x) => !sabitMi(x));
              const i = orta.indexOf(k);
              const gorunur = !d.menuGizli.includes(k);
              return (
                <li key={k} className={gorunur ? undefined : "is-gizli"}>
                  <label>
                    <OnayKutusu checked={gorunur} disabled={sabit} onChange={(e) => gizleAc(k, e.target.checked)} aria-label={`${ad(k)} menüde görünsün`} />
                    <span>{ad(k)}</span>
                    {sabit ? <small>Sabit</small> : gorunur ? null : <small>Menüde gizli</small>}
                  </label>
                  {sabit ? null : (
                    <span className="pnl-tasi">
                      <button type="button" aria-label={`${ad(k)} yukarı`} disabled={i <= 0} onClick={() => tasi(k, -1)}><StgIcon name="chevron" size={14} /></button>
                      <button type="button" aria-label={`${ad(k)} aşağı`} disabled={i >= orta.length - 1} onClick={() => tasi(k, 1)}><StgIcon name="chevron" size={14} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="panel-card pnl-kart" aria-labelledby="pnl-kartlar">
          <header><h2 id="pnl-kartlar">Ana ekran kartları</h2><p>Gizlenen kart ana ekranda çizilmez; yetkiniz olmayan kart zaten görünmez.</p></header>
          <div className="pnl-kutular">
            {ANA_KARTLAR.map((k) => (
              <label key={k.kod}><OnayKutusu checked={!d.anaKartlarGizli.includes(k.kod)} onChange={(e) => kartAc(k.kod, e.target.checked)} />{k.ad}</label>
            ))}
          </div>
        </section>

        <section className="panel-card pnl-kart" aria-labelledby="pnl-bildirim">
          <header><h2 id="pnl-bildirim">Bildirim tercihleri</h2></header>
          <div className="pnl-kutular">
            <label><OnayKutusu checked={d.postaUyarisi} onChange={(e) => guncelle({ postaUyarisi: e.target.checked })} />Yeni posta geldiğinde üst çubukta uyarı göster</label>
          </div>
          <div className="pnl-anlik">{anlikBildirim}</div>
        </section>

        <div className="pnl-eylem kayit-formu-eylem">
          <p className={mesaj?.tur === "hata" ? "pnl-mesaj is-hata" : "pnl-mesaj"} role="status" aria-live="polite">
            {mesaj ? mesaj.metin : okunamadi ? "Kayıtlı tercihler okunamadı; varsayılanlar gösteriliyor." : degisti ? "Kaydedilmemiş değişiklikler var." : kayitli ? "Kayıtlı tercihleriniz uygulanıyor." : "Varsayılan görünüm."}
          </p>
          <Dugme tur="ikincil" onClick={varsayilan} disabled={bekliyor}>Varsayılana dön</Dugme>
          <Dugme tur="birincil" onClick={kaydet} yukleniyor={bekliyor} disabled={!degisti && !okunamadi}>Kaydet</Dugme>
        </div>
      </div>

      <aside className="pnl-onizleme" aria-label="Canlı önizleme">
        <div className="pnl-onizleme-bas">
          <b>Önizleme</b>
          <div className="pnl-secenekler pnl-secenekler-kucuk" role="radiogroup" aria-label="Önizleme cihazı">
            <button type="button" role="radio" aria-checked={onizleme === "masaustu"} className={onizleme === "masaustu" ? "is-active" : undefined} onClick={() => setOnizleme("masaustu")}>Masaüstü</button>
            <button type="button" role="radio" aria-checked={onizleme === "mobil"} className={onizleme === "mobil" ? "is-active" : undefined} onClick={() => setOnizleme("mobil")}>Mobil</button>
          </div>
        </div>
        <div className={`pnl-cihaz pnl-${onizleme}`} data-pnl-tema={onizlemeTemasi} data-pnl-yogunluk={d.yogunluk} style={stil} data-testid="panelim-onizleme">
          {onizleme === "masaustu" ? (
            <div className="pnl-ekran">
              <nav className="pnl-yan" aria-label="Önizleme menüsü">
                <i className="pnl-logo" />
                {gorunurMenu.map((k, i) => <span key={k} className={i === 0 ? "is-active" : undefined}>{ad(k)}</span>)}
              </nav>
              <div className="pnl-icerik">
                <AnaKartlarOnizleme gizli={d.anaKartlarGizli} />
                <TabloOnizleme />
              </div>
            </div>
          ) : (
            <div className="pnl-ekran">
              <div className="pnl-icerik">
                <AnaKartlarOnizleme gizli={d.anaKartlarGizli} />
                <TabloOnizleme />
              </div>
              <nav className="pnl-alt" aria-label="Önizleme alt çubuğu">
                {gorunurMenu.filter((k) => k !== "settings").slice(0, 4).map((k, i) => <span key={k} className={i === 0 ? "is-active" : undefined}><i />{ad(k)}</span>)}
                <span><i />Daha fazla</span>
              </nav>
            </div>
          )}
        </div>
        <small className="pnl-not">Açılış: {baslangiclar.find((b) => b.kod === d.baslangic)?.ad ?? "Ana ekran"}</small>
      </aside>
    </div>
  );
}

function AnaKartlarOnizleme({ gizli }: { gizli: AnaKartKodu[] }) {
  const acik = (k: AnaKartKodu) => !gizli.includes(k);
  return (
    <div className="pnl-kartlar">
      {acik("sayilar") ? <div className="pnl-sayilar"><span /><span /><span /></div> : null}
      <div className="pnl-kutucuklar">
        {ANA_KARTLAR.filter((k) => k.kod !== "sayilar" && acik(k.kod)).map((k) => <div key={k.kod} className="pnl-kutucuk"><b>{k.ad}</b><i /><i /></div>)}
      </div>
    </div>
  );
}

function TabloOnizleme() {
  return (
    <div className="pnl-tablo" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => <div key={i}><i /><i /><b /></div>)}
    </div>
  );
}
