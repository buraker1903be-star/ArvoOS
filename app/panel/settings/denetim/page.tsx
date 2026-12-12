import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { DENETIM_ISLEMLERI, DENETIM_MODULLERI, alanAdi, degerYazisi, islemAdi, maskele, modulAdi } from "@/lib/ayar-denetimi";
import { istanbulDateTime, istanbulMidnight } from "@/lib/istanbul-date";
import { aralikDisiMi, sayfaAraligi, sayfaNumarasi, sonSayfaNo } from "@/lib/liste-sayfalama";
import { formatPersonName } from "@/lib/format-name";
import { Dugme, DugmeBaglanti, Secim, TarihAlani } from "../../components/ui";
import { StgIcon } from "../settings-ui";
import "./denetim.css";

/*
  AYARLAR → DENETİM (12.12.2026). Kurum ayarı ve yetki değişikliklerinin
  sunucu tarafında yazılan kaydı (public.ayar_denetim_kayitlari,
  lib/ayar-denetimi-sunucu.ts → denetimliCalistir).

  - Okuma kişinin oturumuyla: RLS yalnızca KENDİ kurumunun owner/admin
    üyesine açar; başka kurumun kaydı sorguda hiç dönmez. Sayfa ayrıca
    settings.denetim.gor ister (yetkinin üç katmanı).
  - Panelden düzenleme/silme YOK: tabloya authenticated için yazma hakkı
    ve politikası yok, UPDATE tetikleyiciyle de reddediliyor.
  - Hassas değerler YAZILIRKEN maskelenir; burada bir kez daha maskeleyerek
    çizilir (eski bir satır ya da yeni bir alan adı sızmasın).
  - Süzgeç ve sayfalama sunucuda; sayı listeyle aynı süzgeçten.
*/
const SAYFA = 25;
type Satir = { id: number; aktor_user_id: string | null; aktor_adi: string | null; modul: string; islem: string; hedef: string | null; sonuc: string; onceki: Record<string, unknown> | null; yeni: Record<string, unknown> | null; aciklama: string | null; created_at: string };
const GUN = /^\d{4}-\d{2}-\d{2}$/;

export default async function DenetimSayfasi({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  const { supabase, membership, izin } = await getPanelContext();
  if (!izin("settings.denetim.gor")) {
    return <div className="stg"><div className="stg-empty"><StgIcon name="lock" size={22} /><p>Denetim kayıtlarını görüntüleme yetkiniz yok.</p></div></div>;
  }
  const org = membership.organization_id;
  const baslangic = p.baslangic && GUN.test(p.baslangic) ? p.baslangic : "";
  const bitis = p.bitis && GUN.test(p.bitis) ? p.bitis : "";
  const modul = DENETIM_MODULLERI.some((m) => m.kod === p.modul) ? p.modul! : "";
  const islem = p.islem && DENETIM_ISLEMLERI[p.islem] ? p.islem : "";
  const kullanici = p.kullanici && /^[0-9a-f-]{36}$/i.test(p.kullanici) ? p.kullanici : "";
  const sayfaNo = sayfaNumarasi(p.sayfa);
  const [ilk, son] = sayfaAraligi(sayfaNo, SAYFA);

  let sorgu = supabase
    .from("ayar_denetim_kayitlari")
    .select("id,aktor_user_id,aktor_adi,modul,islem,hedef,sonuc,onceki,yeni,aciklama,created_at", { count: "exact" })
    .eq("organization_id", org);
  // Gün sınırları Türkiye saatiyle: bitiş günü dahil (ertesi günün gece yarısından küçük).
  if (baslangic) sorgu = sorgu.gte("created_at", istanbulMidnight(baslangic).toISOString());
  if (bitis) sorgu = sorgu.lt("created_at", new Date(istanbulMidnight(bitis).getTime() + 86_400_000).toISOString());
  if (modul) sorgu = sorgu.eq("modul", modul);
  if (islem) sorgu = sorgu.eq("islem", islem);
  if (kullanici) sorgu = sorgu.eq("aktor_user_id", kullanici);

  const [kayitSonuc, uyeSonuc, personelSonuc] = await Promise.all([
    sorgu.order("created_at", { ascending: false }).order("id", { ascending: false }).range(ilk, son),
    supabase.from("organization_memberships").select("user_id,role").eq("organization_id", org),
    supabase.from("hr_employees").select("user_id,full_name").eq("organization_id", org).not("user_id", "is", null),
  ]);
  const aralikDisi = aralikDisiMi(kayitSonuc.error);
  if (kayitSonuc.error && !aralikDisi) console.error("[denetim] kayıtlar okunamadı", { org, hata: kayitSonuc.error.message });
  if (uyeSonuc.error || personelSonuc.error) console.error("[denetim] kullanıcı listesi okunamadı", { org, hata: (uyeSonuc.error ?? personelSonuc.error)!.message });
  const satirlar = (aralikDisi ? [] : (kayitSonuc.data ?? [])) as Satir[];
  const toplam = kayitSonuc.count ?? 0;
  const sonSayfa = sonSayfaNo(toplam, satirlar.length, sayfaNo, SAYFA);
  const adlar = new Map(((personelSonuc.data ?? []) as { user_id: string; full_name: string | null }[]).map((r) => [r.user_id, formatPersonName(r.full_name) || "Ekip üyesi"]));
  const kullanicilar = ((uyeSonuc.data ?? []) as { user_id: string }[]).map((u) => ({ id: u.user_id, ad: adlar.get(u.user_id) ?? "Ekip üyesi" })).sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
  const islemler = Object.entries(DENETIM_ISLEMLERI).filter(([, v]) => !modul || v.modul === modul);
  const suzgecVar = Boolean(baslangic || bitis || modul || islem || kullanici);
  const adres = (sayfa: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ baslangic, bitis, modul, islem, kullanici })) if (v) q.set(k, v);
    if (sayfa > 1) q.set("sayfa", String(sayfa));
    const s = q.toString();
    return `/panel/settings/denetim${s ? `?${s}` : ""}`;
  };

  return (
    <div className="dnt">
      <p className="ayar-aciklama">Kurum ayarı ve yetki değişiklikleri sunucuda kaydedilir; kayıtlar panelden düzenlenemez ve silinemez. Hassas değerler maskelenir.</p>
      <form className="panel-card dnt-suzgec" method="get" action="/panel/settings/denetim">
        <TarihAlani etiket="Başlangıç" name="baslangic" defaultValue={baslangic || undefined} />
        <TarihAlani etiket="Bitiş" name="bitis" defaultValue={bitis || undefined} />
        <Secim etiket="Kullanıcı" name="kullanici" defaultValue={kullanici}>
          <option value="">Tümü</option>
          {kullanicilar.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
        </Secim>
        <Secim etiket="Modül" name="modul" defaultValue={modul}>
          <option value="">Tümü</option>
          {DENETIM_MODULLERI.map((m) => <option key={m.kod} value={m.kod}>{m.ad}</option>)}
        </Secim>
        <Secim etiket="İşlem" name="islem" defaultValue={islem}>
          <option value="">Tümü</option>
          {islemler.map(([k, v]) => <option key={k} value={k}>{v.ad}</option>)}
        </Secim>
        <div className="dnt-suzgec-eylem">
          <Dugme tur="birincil" type="submit">Süz</Dugme>
          {suzgecVar ? <DugmeBaglanti tur="sessiz" href="/panel/settings/denetim">Temizle</DugmeBaglanti> : null}
        </div>
      </form>

      <section className="panel-card dnt-liste" aria-label="Denetim kayıtları">
        <header><b>{kayitSonuc.error && !aralikDisi ? "Kayıtlar okunamadı" : `${toplam} kayıt`}</b>{suzgecVar ? <small>Süzgeç uygulanıyor</small> : null}</header>
        {kayitSonuc.error && !aralikDisi ? (
          <p className="dnt-hata">Denetim kayıtları okunamadı. <Link href={adres(1)}>Tekrar dene</Link></p>
        ) : satirlar.length ? (
          <ul>
            {satirlar.map((r) => {
              const alanlar = [...new Set([...Object.keys(r.onceki ?? {}), ...Object.keys(r.yeni ?? {})])];
              return (
                <li key={r.id}>
                  <details>
                    <summary>
                      <span className="dnt-rozet" data-tone={r.sonuc === "basarili" ? "success" : "danger"}>{r.sonuc === "basarili" ? "Başarılı" : "Başarısız"}</span>
                      <span className="dnt-ozet"><b>{islemAdi(r.islem)}{r.hedef ? ` · ${r.hedef}` : ""}</b><small>{r.aktor_adi ?? (r.aktor_user_id ? adlar.get(r.aktor_user_id) : null) ?? "Bilinmeyen kullanıcı"} · {modulAdi(r.modul)}</small></span>
                      <time dateTime={r.created_at}>{istanbulDateTime(r.created_at, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
                      <StgIcon name="chevron" size={14} />
                    </summary>
                    <div className="dnt-ayrinti">
                      <dl className="dnt-meta">
                        <div><dt>Sonuç</dt><dd>{r.sonuc === "basarili" ? "İşlem tamamlandı" : "İşlem başarısız oldu"}</dd></div>
                        {r.aciklama ? <div><dt>Açıklama</dt><dd>{r.aciklama}</dd></div> : null}
                      </dl>
                      {alanlar.length ? (
                        <table className="dnt-fark">
                          <thead><tr><th scope="col">Alan</th><th scope="col">Önceki</th><th scope="col">Yeni</th></tr></thead>
                          <tbody>
                            {alanlar.map((a) => (
                              <tr key={a}><th scope="row">{alanAdi(a)}</th><td>{degerYazisi(maskele(a, r.onceki?.[a]))}</td><td>{degerYazisi(maskele(a, r.yeni?.[a]))}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      ) : <p className="dnt-bos">Bu işlemde değişen alan kaydedilmedi.</p>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        ) : <p className="dnt-bos">{suzgecVar ? "Süzgece uyan kayıt yok." : "Henüz kayıt yok. Kurum ayarı ya da yetki değiştiğinde burada görünür."}</p>}
        {sonSayfa > 1 ? (
          <nav className="dnt-sayfa" aria-label="Sayfalar">
            {sayfaNo > 1 ? <DugmeBaglanti tur="ikincil" boyut="sik" href={adres(sayfaNo - 1)}>Önceki</DugmeBaglanti> : null}
            <span>{Math.min(sayfaNo, sonSayfa)} / {sonSayfa}</span>
            {sayfaNo < sonSayfa ? <DugmeBaglanti tur="ikincil" boyut="sik" href={adres(sayfaNo + 1)}>Sonraki</DugmeBaglanti> : null}
          </nav>
        ) : null}
      </section>
    </div>
  );
}
