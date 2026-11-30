import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { getPanelContext } from "@/lib/panel-context";
import { konsolAlaniniAc } from "../konsol-alani";
import { istanbulDateTime } from "@/lib/istanbul-date";
import {
  BAKIM_URUNLERI, DURUM_ADI, DURUM_TONU, KANAL_ADI,
  bakimDurumu, kanalOzeti, kutuDegeri, type Sayim,
} from "@/lib/konsol/bakim-duyurusu";
import { epostaAyarli } from "@/lib/eposta-gonder";
import { sayi } from "../bicim";
import { KBos, KNot } from "../konsol-ui";
import { KDugme } from "../../components/konsol-kontrol";
import { bakimYayimla, bakimYenidenDene } from "./actions";
import "../platform.css";
import "../konsol-ui.css";
import "../konsol-liste.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../hr/hr.css";
import "../../components/kayit-formu.css";
import "../finans.css";
import "./bakim.css";

export const metadata: Metadata = { title: "Planlı bakım", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/*
  PLANLI BAKIM (30.11.2026, referans paket: Planlı Bakım ekranı).

  Kurumlara duyuru ekranı (platform/duyuru) serbest duyuru için:
  tek hedef, zaman aralığı yok. Bakımın söylemesi gereken şey METİN
  DEĞİL SAAT — "ArvoLab 3 Aralık 02:00–04:00 arası kapalı" — ve birden
  fazla ürünü birden ilgilendirebiliyor. Altyapı ortak: panel bildirimi
  (lib/panel-bildirimi), e-posta (lib/eposta-gonder), alıcı kuralı
  (lib/platform-duyuru · duyuruAlicilari) yeniden kullanılıyor.

  TESLİM DURUMU KANAL BAZINDA ve gerçek sonuçtan: her alıcı × kanal
  için bir gönderim satırı var (20261130130628) ve rozet onlardan
  hesaplanıyor. "Herhalde gitmiştir" yazan bir ekran, düşen bir kanalı
  gizler.

  Saatler Europe/Istanbul; girdi de öyle okunuyor (bakimDogrula).
*/
/* Şimdiki zaman bileşen DIŞINDA okunuyor (react-hooks/purity): sunucu
   bileşeninin gövdesinde Date.now() çağırmak saf olmayan bir çağrı. */
const simdiOku = () => Date.now();

type Duyuru = {
  id: string; baslik: string; mesaj: string; baslangic: string; bitis: string;
  urunler: string[]; olusturuldu: string; yayimlandi: string | null;
};

export default async function BakimSayfasi({ searchParams }: { searchParams: Promise<{ urun?: string }> }) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "sistem");
  const { urun } = await searchParams;
  const suzgec = BAKIM_URUNLERI.some((u) => u.kod === urun) ? urun! : null;

  /*
    SÜZGEÇ VE SAYIM SUNUCUDA. Liste `.limit(30)` ile sınırlı; o listeyi
    bellekte süzüp saymak, sınıra ulaşıldığı gün rozetleri sessizce
    eksiltirdi (AGENTS.md · rakam denetimi). Süzgeç adreste:
    paylaşılabilir ve geri tuşu çalışıyor.
  */
  const liste = supabase.from("platform_bakim_duyurulari")
    .select("id,baslik,mesaj,baslangic,bitis,urunler,olusturuldu,yayimlandi")
    .order("baslangic", { ascending: false }).limit(30);
  const { data, error } = await (suzgec ? liste.contains("urunler", [suzgec]) : liste);
  if (error) throw new Error("Bakım geçmişi okunamadı: " + error.message);
  const gecmis = (data ?? []) as Duyuru[];

  /* Rozet sayıları head sorgularından: ekrandaki her sayı bir sonuç,
     "son 30 kaydın içindeki" değil. */
  const sayimlar = await Promise.all([
    supabase.from("platform_bakim_duyurulari").select("id", { count: "exact", head: true }),
    ...BAKIM_URUNLERI.map((u) => supabase.from("platform_bakim_duyurulari").select("id", { count: "exact", head: true }).contains("urunler", [u.kod])),
  ]);
  const sayimHatasi = sayimlar.find((s) => s.error)?.error ?? null;
  const toplam = sayimlar[0].count;
  const urunSayilari = new Map(BAKIM_URUNLERI.map((u, i) => [u.kod, sayimlar[i + 1].count]));

  /*
    TESLİM ÖZETİ GÖRÜNÜMDEN (platform_bakim_ozeti): duyuru × kanal
    başına tek satır. Gönderim satırlarının kendisi alıcı sayısı
    kadar — hepsini çekmek satır tavanı sorusunu geri getirirdi.
  */
  const ozetSonucu = gecmis.length
    ? await supabase.from("platform_bakim_ozeti").select("duyuru_id,kanal,tamam,hata,suruyor").in("duyuru_id", gecmis.map((d) => d.id))
    : { data: [], error: null };
  const ozetler = new Map<string, Sayim>();
  for (const satir of ((ozetSonucu.data ?? []) as ({ duyuru_id: string; kanal: string } & Sayim)[])) {
    ozetler.set(`${satir.duyuru_id}:${satir.kanal}`, { tamam: satir.tamam, hata: satir.hata, suruyor: satir.suruyor });
  }

  const simdi = simdiOku();
  const varsayilanBaslangic = kutuDegeri(new Date(simdi + 24 * 3_600_000));
  const varsayilanBitis = kutuDegeri(new Date(simdi + 26 * 3_600_000));
  const adres = (kod: string | null) => (kod ? `/panel/platform/bakim?urun=${kod}` : "/panel/platform/bakim");

  return <main className="plt talep cari ekip finans-sayfa bakim-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker"><Link href="/panel/platform/kurulumlar">SİSTEM</Link></small>
        <h1>Planlı bakım</h1>
      </div>
    </header>

    <section className="panel-card talep-bilgi" aria-label="Yeni bakım duyurusu">
      <form action={bakimYayimla} className="panel-form kayit-formu">
        {/* ÇİFT TIKLAMA İKİNCİ DUYURU AÇMASIN: anahtar formla birlikte
            gidiyor ve tabloda benzersiz (20261130130628). */}
        <input type="hidden" name="istek_anahtari" value={randomUUID()} />
        <label className="wide">Başlık
          <input name="baslik" required minLength={3} maxLength={120} placeholder="Ör. ArvoLab planlı bakım" />
        </label>
        <label className="wide">Mesaj
          <textarea name="mesaj" required minLength={3} maxLength={2000} rows={4} placeholder="Kesintide neyin etkileneceğini yazın" />
        </label>
        <label>Başlangıç (Türkiye saati)
          <input type="datetime-local" name="baslangic" required defaultValue={varsayilanBaslangic} />
        </label>
        <label>Bitiş (Türkiye saati)
          <input type="datetime-local" name="bitis" required defaultValue={varsayilanBitis} />
        </label>
        <fieldset className="wide bakim-urunler">
          <legend>Hedef ürünler</legend>
          {BAKIM_URUNLERI.map((u) => (
            <label key={u.kod} className="bakim-urun">
              <input type="checkbox" name="urun" value={u.kod} />
              <span>{u.ad}</span>
            </label>
          ))}
        </fieldset>
        <div className="wide panel-form-actions kayit-formu-eylem">
          <p>
            Duyuru, seçilen ürünlerin <b>lisansı açık</b> kurumlarının panel bildirimlerine düşer ve aynı kurumların
            yetkililerine e-posta gider; hedef ürünlerin bireysel aboneleri de e-postayı alır. Birden fazla hedef
            üründe bulunan alıcı <b>her kanalda yalnızca bir kez</b> alır. <b>Başlangıç, planlanan kesintinin saatidir</b>;
            gönderim yayımlandığı anda başlar.
            {epostaAyarli() ? null : " E-posta gönderimi şu an ayarlı değil (RESEND_API_KEY); yalnızca panel bildirimi gider."}
          </p>
          <KDugme type="submit">Bakımı yayımla</KDugme>
        </div>
      </form>
    </section>

    <section className="panel-card talep-bilgi" aria-label="Bakım geçmişi">
      <header className="phr-bas fn-alt-bas">
        <h2>Geçmiş <span className="pu-sayi">{toplam === null ? "—" : sayi(toplam)}</span></h2>
        <small>Son 30 kayıt</small>
      </header>
      {sayimHatasi ? <KNot ton="uyari">Ürün sayıları okunamadı ({sayimHatasi.message}).</KNot> : null}
      <nav className="kl-sekme" aria-label="Ürün süzgeci">
        <Link href={adres(null)} className={!suzgec ? "is-active" : undefined} aria-current={!suzgec ? "page" : undefined}>
          Tümü <small>{toplam === null ? "—" : sayi(toplam)}</small>
        </Link>
        {BAKIM_URUNLERI.map((u) => (
          <Link key={u.kod} href={adres(u.kod)} className={suzgec === u.kod ? "is-active" : undefined} aria-current={suzgec === u.kod ? "page" : undefined}>
            {u.ad} <small>{urunSayilari.get(u.kod) === null || urunSayilari.get(u.kod) === undefined ? "—" : sayi(urunSayilari.get(u.kod)!)}</small>
          </Link>
        ))}
      </nav>

      {ozetSonucu.error ? (
        <KNot ton="uyari">Teslim durumları okunamadı ({ozetSonucu.error.message}) — &quot;gitmedi&quot; demek değil.</KNot>
      ) : null}

      {gecmis.length ? (
        <ul className="bakim-liste">
          {gecmis.map((d) => {
            const durum = bakimDurumu(d.baslangic, d.bitis, simdi);
            return (
              <li key={d.id} className="bakim-kayit">
                <div className="bakim-kayit-bas">
                  <div>
                    <b>{d.baslik}</b>
                    <small>{istanbulDateTime(d.baslangic, { dateStyle: "medium", timeStyle: "short" })} – {istanbulDateTime(d.bitis, { dateStyle: "medium", timeStyle: "short" })} · Türkiye saati</small>
                  </div>
                  <span className="status-pill" data-tone={durum === "suruyor" ? "warning" : durum === "planlandi" ? "info" : "neutral"}>
                    {durum === "suruyor" ? "Sürüyor" : durum === "planlandi" ? "Planlandı" : "Bitti"}
                  </span>
                </div>
                <p className="bakim-mesaj">{d.mesaj}</p>
                <p className="bakim-urun-rozetleri">
                  {d.urunler.map((kod) => (
                    <span key={kod} className="k-ios-etiket">{BAKIM_URUNLERI.find((u) => u.kod === kod)?.ad ?? kod}</span>
                  ))}
                </p>
                {/* İKİ KANAL AYRI: biri düşerse öteki "tamam" kalıyor ve
                    yeniden deneme yalnızca düşeni topluyor. */}
                <div className="bakim-kanallar">
                  {(["panel", "eposta"] as const).map((kanal) => {
                    const ozet = kanalOzeti(ozetler.get(`${d.id}:${kanal}`));
                    return (
                      <div key={kanal} className="bakim-kanal">
                        <span className="bakim-kanal-ad">{KANAL_ADI[kanal]}</span>
                        <span className="status-pill" data-tone={DURUM_TONU[ozet.durum]}>{DURUM_ADI[ozet.durum]}</span>
                        <small>{sayi(ozet.tamam)} gitti{ozet.hata ? ` · ${sayi(ozet.hata)} düştü` : ""}{ozet.suruyor ? ` · ${sayi(ozet.suruyor)} yarıda` : ""}</small>
                        {ozet.hata || ozet.suruyor ? (
                          <form action={bakimYenidenDene}>
                            <input type="hidden" name="duyuru_id" value={d.id} />
                            <input type="hidden" name="kanal" value={kanal} />
                            <button className="panel-secondary" type="submit">Düşenleri yeniden dene</button>
                          </form>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <KBos baslik={suzgec ? "Bu üründe bakım kaydı yok" : "Henüz bakım duyurusu yayımlanmadı"}
          aciklama="Yayımlanan bakımlar burada ürün ve teslim durumuyla listelenir." />
      )}
    </section>
  </main>;
}
