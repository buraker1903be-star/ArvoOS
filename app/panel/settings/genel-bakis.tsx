import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { ORGANIZATION_LEGAL_COLUMNS } from "@/app/_components/legal/organization";
import { gorunenAyarBolumleri } from "@/lib/ayarlar-gezinme";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { etkinSira, kurumMetniCoz, type BelgeTuru } from "@/lib/belge-metni";
import { islemAdi, modulAdi } from "@/lib/ayar-denetimi";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { panelTercihleriniOku } from "@/lib/panel-tercihleri-sunucu";
import { VURGU_RENKLERI } from "@/lib/panel-tercihleri";
import { belgeVarsayilanlari } from "./belge-metni-varsayilan";
import { legalDetailsFrom, validateLegalDetails } from "./legal-details";
import { StgIcon } from "./settings-ui";
import "./ayar-genel-bakis.css";
import { hesapTercihleriniOku } from "@/lib/hesap-tercihleri-sunucu";
import { TABLO_GORUNUMLERI } from "@/lib/hesap-tercihleri";
import { PANEL_DIL_ADLARI } from "@/lib/panel-dil";

/*
  AYARLAR → GENEL BAKIŞ (12.12.2026, onaylı yerleşim görseli).

  Her kart GERÇEK veriden ve kişinin yetkisine göre: göremediği başlığın
  kartı çizilmez, düzeltemeyeceği bir eksik "dikkat" listesine girmez
  (kurum bilgisi eksikliğini yalnızca kurumu yöneten görür). Okunamayan
  bir kaynak boş liste gibi gösterilmez — kart "okunamadı" der; "dikkat
  gerektiren bir şey yok" yalnızca bütün kontroller başarılıysa yazılır.

  Görseldeki "Yayımlanmayı bekleyenler" kartı yok: hizmet, akış ve şablon
  taslak/yayım akışı sonraki teslimde geliyor; bugün yayımlanmayı bekleyen
  bir kayıt türü olmadığı için yerine kişinin Panelim özeti duruyor.
*/

type Dikkat = { baslik: string; aciklama: string; href: string; ton: "warning" | "danger" };
type Okuma<T> = { veri: T; hata: string | null };

const ok = <T,>(veri: T): Okuma<T> => ({ veri, hata: null });
const hatali = <T,>(veri: T, hata: string): Okuma<T> => ({ veri, hata });

export async function AyarGenelBakis() {
  const { supabase, membership, organization, modules, yetkiler, izin } = await getPanelContext();
  const org = membership.organization_id;
  const moduller = new Set(modules.map((m) => m.code));
  const bolumler = gorunenAyarBolumleri({ yetkiler, moduller });
  const gorur = (key: string) => bolumler.some((b) => b.key === key);
  /* Kurum eksikleri "Düzelt" düğmesiyle geliyor; düzeltebilen yalnızca
     Kurum Sahibi (settings.kurum.duzenle, RLS 20261212202715). Eskiden
     settings.kurum.yonet'e bakıyordu ve Yönetici düzeltemeyeceği maddeleri görüyordu. */
  const kurumYonetir = izin("settings.kurum.duzenle");
  const akisAcik = gorur("akis");
  const ekipYonetir = izin("hr.ekip.yonet");

  const [kurumO, hizmetO, akisO, belgeO, erisimO, denetimO, davetO, panelim] = await Promise.all([
    kurumYonetir ? kurumDurumu() : Promise.resolve(null),
    hizmetDurumu(),
    akisAcik ? akisDurumu() : Promise.resolve(null),
    belgeDurumu(),
    gorur("erisim") ? erisimDurumu() : Promise.resolve(null),
    gorur("denetim") ? sonDenetimler() : Promise.resolve(null),
    ekipYonetir ? davetDurumu() : Promise.resolve(null),
    panelTercihleriniOku(),
  ]);

  async function kurumDurumu(): Promise<Okuma<{ eksikResmi: number; logoYok: boolean; alanAdi: string | null; alanDurumu: string | null }>> {
    const [{ data: o, error: e1 }, { data: l, error: e2 }] = await Promise.all([
      supabase.from("organizations").select("logo_url,custom_domain,custom_domain_status").eq("id", org).single(),
      supabase.from("organizations").select(ORGANIZATION_LEGAL_COLUMNS).eq("id", org).maybeSingle(),
    ]);
    if (e1 || e2) return hatali({ eksikResmi: 0, logoYok: false, alanAdi: null, alanDurumu: null }, (e1 ?? e2)!.message);
    const legal = legalDetailsFrom(l as Record<string, unknown> | null);
    const dolu = [legal.legal_address, legal.legal_city, legal.tax_office, legal.tax_number, legal.iban].filter(Boolean).length;
    const gecersiz = Object.keys(validateLegalDetails(legal)).length;
    return ok({ eksikResmi: 5 - dolu + (dolu === 5 ? gecersiz : 0), logoYok: !o?.logo_url, alanAdi: (o?.custom_domain as string | null) ?? null, alanDurumu: (o?.custom_domain_status as string | null) ?? null });
  }

  async function hizmetDurumu(): Promise<Okuma<{ adet: number; ozel: boolean; ornek: string[] }>> {
    const h = await kurumHizmetTurleri(supabase, org);
    const adlar = h.liste;
    return h.hata ? hatali({ adet: adlar.length, ozel: false, ornek: adlar.slice(0, 4) }, h.hata) : ok({ adet: adlar.length, ozel: h.kayitli, ornek: adlar.slice(0, 4) });
  }

  async function akisDurumu(): Promise<Okuma<{ turAdet: number; tur: string | null; adimlar: string[]; adimAdet: number; devirAlan: number }>> {
    const { data: turler, error } = await supabase.from("organization_step_template_sets").select("code,name,is_default,sort_order").eq("organization_id", org).order("sort_order").order("code");
    if (error) return hatali({ turAdet: 0, tur: null, adimlar: [], adimAdet: 0, devirAlan: 0 }, error.message);
    const liste = (turler ?? []) as { code: string; name: string; is_default: boolean }[];
    const secili = liste.find((t) => t.is_default) ?? liste[0] ?? null;
    const [adimSonuc, devirSonuc] = await Promise.all([
      secili
        ? supabase.from("organization_step_templates").select("title,sort_order", { count: "exact" }).eq("organization_id", org).eq("set_code", secili.code).order("sort_order").limit(5)
        : Promise.resolve({ data: [], error: null, count: 0 }),
      supabase.from("operasyon_devir_alanlari").select("id", { count: "exact", head: true }).eq("organization_id", org),
    ]);
    const hata = adimSonuc.error?.message ?? devirSonuc.error?.message ?? null;
    const veri = {
      turAdet: liste.length,
      tur: secili?.name ?? null,
      adimlar: ((adimSonuc.data ?? []) as { title: string }[]).map((a) => a.title),
      adimAdet: adimSonuc.count ?? 0,
      devirAlan: devirSonuc.count ?? 0,
    };
    return hata ? hatali(veri, hata) : ok(veri);
  }

  async function belgeDurumu(): Promise<Okuma<{ tur: BelgeTuru; ad: string; maddeler: string[]; ozel: boolean; guncelleme: string | null }[]>> {
    const { data, error } = await supabase.from("organization_document_texts").select("document_type,content,updated_at").eq("organization_id", org);
    const satirlar = (data ?? []) as { document_type: BelgeTuru; content: unknown; updated_at: string | null }[];
    const veri = (["proposal", "contract"] as const).map((tur) => {
      const kayit = satirlar.find((s) => s.document_type === tur) ?? null;
      const v = belgeVarsayilanlari(tur, organization.slug);
      const kurum = kurumMetniCoz(kayit?.content);
      const sira = etkinSira(v.sira, kurum, v.zorunlu, v.son);
      const baslik = (k: string) => kurum.maddeler?.[k]?.baslik || v.maddeler.find((m) => m.anahtar === k)?.baslik || k;
      return { tur, ad: tur === "contract" ? "Sözleşme" : "Teklif", maddeler: sira.slice(0, 4).map(baslik), ozel: Boolean(kayit), guncelleme: kayit?.updated_at ?? null };
    });
    return error ? hatali(veri, error.message) : ok(veri);
  }

  async function erisimDurumu(): Promise<Okuma<{ aktif: number; pasif: number; roller: number; istisna: number }>> {
    const [uyeler, kisiYetki, kisiModul] = await Promise.all([
      supabase.from("organization_memberships").select("user_id,role,is_active").eq("organization_id", org),
      supabase.from("member_capability_permissions").select("user_id").eq("organization_id", org),
      supabase.from("member_module_permissions").select("user_id").eq("organization_id", org),
    ]);
    const hata = uyeler.error?.message ?? kisiYetki.error?.message ?? kisiModul.error?.message ?? null;
    const u = (uyeler.data ?? []) as { user_id: string; role: string; is_active: boolean }[];
    const istisna = new Set([...(kisiYetki.data ?? []), ...(kisiModul.data ?? [])].map((r) => (r as { user_id: string }).user_id));
    const veri = { aktif: u.filter((x) => x.is_active).length, pasif: u.filter((x) => !x.is_active).length, roller: new Set(u.filter((x) => x.is_active).map((x) => x.role)).size, istisna: istisna.size };
    return hata ? hatali(veri, hata) : ok(veri);
  }

  async function sonDenetimler(): Promise<Okuma<{ id: number; modul: string; islem: string; hedef: string | null; sonuc: string; aktor: string | null; zaman: string }[]>> {
    const { data, error } = await supabase.from("ayar_denetim_kayitlari").select("id,modul,islem,hedef,sonuc,aktor_adi,created_at").eq("organization_id", org).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(3);
    const veri = ((data ?? []) as { id: number; modul: string; islem: string; hedef: string | null; sonuc: string; aktor_adi: string | null; created_at: string }[])
      .map((r) => ({ id: r.id, modul: r.modul, islem: r.islem, hedef: r.hedef, sonuc: r.sonuc, aktor: r.aktor_adi, zaman: r.created_at }));
    return error ? hatali(veri, error.message) : ok(veri);
  }

  async function davetDurumu(): Promise<Okuma<number>> {
    const simdi = new Date().toISOString();
    const [basarisiz, suresiGecen] = await Promise.all([
      supabase.from("organization_invitations").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("status", "failed"),
      supabase.from("organization_invitations").select("id", { count: "exact", head: true }).eq("organization_id", org).in("status", ["pending", "sent"]).lt("expires_at", simdi),
    ]);
    const hata = basarisiz.error?.message ?? suresiGecen.error?.message ?? null;
    const adet = (basarisiz.count ?? 0) + (suresiGecen.count ?? 0);
    return hata ? hatali(adet, hata) : ok(adet);
  }

  /* DİKKAT GEREKTİREN AYARLAR: yalnızca kişinin düzeltebileceği eksikler. */
  const dikkat: Dikkat[] = [];
  const okunamayan: string[] = [];
  if (kurumO?.hata) okunamayan.push("Kurum bilgileri");
  else if (kurumO) {
    const k = kurumO.veri;
    if (k.eksikResmi > 0) dikkat.push({ baslik: "Resmi bilgiler eksik", aciklama: `${k.eksikResmi} zorunlu alan teklif ve sözleşmelerde boş kalıyor.`, href: "/panel/settings?bolum=resmi-bilgiler", ton: "warning" });
    if (k.logoYok) dikkat.push({ baslik: "Logo yüklenmedi", aciklama: "Belgelerin üst bilgisinde kurum adı yazıyla gösteriliyor.", href: "/panel/settings?bolum=kurumsal-kimlik", ton: "warning" });
    if (k.alanAdi && k.alanDurumu === "failed") dikkat.push({ baslik: "Alan adı doğrulanamadı", aciklama: `${k.alanAdi} için DNS kayıtlarını kontrol edin.`, href: "/panel/settings?bolum=alan-adi", ton: "danger" });
    else if (k.alanAdi && k.alanDurumu !== "verified") dikkat.push({ baslik: "Alan adı doğrulama bekliyor", aciklama: `${k.alanAdi} henüz doğrulanmadı.`, href: "/panel/settings?bolum=alan-adi", ton: "warning" });
  }
  if (izin("settings.hizmet_turu.yonet")) {
    if (hizmetO.hata) okunamayan.push("Hizmet kataloğu");
    else if (!hizmetO.veri.ozel) dikkat.push({ baslik: "Hizmet kataloğu varsayılan listede", aciklama: "Talep formunda kurumunuza özel hizmetler görünsün diye listeyi düzenleyin.", href: "/panel/settings?bolum=hizmet-turleri", ton: "warning" });
  }
  if (akisO && izin("operations.sablon.yonet")) {
    if (akisO.hata) okunamayan.push("İş akışları");
    else if (!akisO.veri.turAdet || !akisO.veri.adimAdet) dikkat.push({ baslik: "İş akışı adımı tanımlı değil", aciklama: "Operasyona devredilen işler adım listesi olmadan açılıyor.", href: "/panel/settings?bolum=adim-sablonlari", ton: "warning" });
  }
  if (davetO) {
    if (davetO.hata) okunamayan.push("Davetler");
    else if (davetO.veri > 0) dikkat.push({ baslik: `${davetO.veri} sorunlu davet`, aciklama: "Gönderilemeyen ya da süresi dolan davetler yeniden gönderilmeli.", href: "/panel/hr", ton: "danger" });
  }
  if (okunamayan.length) console.error("[ayarlar] genel bakış okunamadı", { org, okunamayan, hatalar: [kurumO?.hata, hizmetO.hata, akisO?.hata, davetO?.hata].filter(Boolean) });

  const t = panelim.tercihler;
  // Tema, dil ve tablo 17.12.2026'dan beri hesap tercihi (Ayarlar → Tercihler); vurgu ve menü Panel düzeni'nde.
  const hesap = await hesapTercihleriniOku({ tema: t.tema, yogunluk: t.yogunluk });
  const temaAdi = hesap.tema === "dark" ? "Koyu" : hesap.tema === "light" ? "Açık" : "Sistem";
  const vurgu = VURGU_RENKLERI.find((v) => v.kod === t.vurgu)!;
  const tabloAdi = TABLO_GORUNUMLERI.find((y) => y.kod === hesap.tablo)!.ad.tr;

  return (
    <div className="agb">
      <div className="agb-ust">
        <section className="panel-card agb-kart" aria-labelledby="agb-dikkat">
          <header><h2 id="agb-dikkat"><StgIcon name="alert" size={17} />Dikkat gerektiren ayarlar</h2>{dikkat.length ? <span className="agb-rozet" data-tone="warning">{dikkat.length}</span> : null}</header>
          {dikkat.length ? (
            <ul className="agb-dikkat-liste">
              {dikkat.map((d) => (
                <li key={d.baslik} data-tone={d.ton}>
                  <i aria-hidden="true" />
                  <div><b>{d.baslik}</b><small>{d.aciklama}</small></div>
                  <Link href={d.href} className="panel-secondary">Düzelt</Link>
                </li>
              ))}
            </ul>
          ) : okunamayan.length ? null : <p className="agb-bos"><StgIcon name="check" size={16} />Erişebildiğiniz ayarlarda dikkat gerektiren bir şey yok.</p>}
          {okunamayan.length ? <p className="agb-hata">{okunamayan.join(", ")} okunamadı · <Link href="/panel/settings">Tekrar dene</Link></p> : null}
        </section>

        <section className="panel-card agb-kart" aria-labelledby="agb-panelim">
          <header><h2 id="agb-panelim"><StgIcon name="monitor" size={17} />Tercihler</h2><Link href="/panel/settings/tercihler" className="agb-bag">Düzenle</Link></header>
          <dl className="agb-ozet">
            <div><dt>Tema</dt><dd>{temaAdi}</dd></div>
            <div><dt>Vurgu rengi</dt><dd><i className="agb-renk" style={{ background: vurgu.hex ?? organization.brand_color ?? "var(--accent)" }} />{vurgu.ad}</dd></div>
            <div><dt>Dil</dt><dd>{PANEL_DIL_ADLARI[hesap.dil]}</dd></div>
            <div><dt>Tablo görünümü</dt><dd>{tabloAdi}</dd></div>
            <div><dt>Menüde gizli</dt><dd>{t.menuGizli.length ? `${t.menuGizli.length} modül` : "Yok"}</dd></div>
          </dl>
          {panelim.okunamadi ? <p className="agb-hata">Kişisel tercihler okunamadı; varsayılanlar gösteriliyor.</p> : null}
        </section>
      </div>

      <div className="agb-izgara">
        {gorur("hizmet") ? (
          <section className="panel-card agb-kart" aria-labelledby="agb-hizmet">
            <header><h2 id="agb-hizmet"><StgIcon name="box" size={17} />Hizmet Kataloğu</h2><Link href="/panel/settings?bolum=hizmet-turleri" className="agb-bag">Aç</Link></header>
            {hizmetO.hata ? <p className="agb-hata">Hizmet listesi okunamadı.</p> : <>
              <p className="agb-sayi"><b>{hizmetO.veri.adet}</b> hizmet türü <span className="agb-rozet" data-tone={hizmetO.veri.ozel ? "success" : "neutral"}>{hizmetO.veri.ozel ? "Kuruma özel" : "Varsayılan"}</span></p>
              <div className="agb-cipler">{hizmetO.veri.ornek.map((a) => <span key={a}>{a}</span>)}</div>
            </>}
          </section>
        ) : null}

        {akisO ? (
          <section className="panel-card agb-kart" aria-labelledby="agb-akis">
            <header><h2 id="agb-akis"><StgIcon name="flow" size={17} />İş Akışları</h2><Link href="/panel/settings?bolum=adim-sablonlari" className="agb-bag">Aç</Link></header>
            {akisO.hata ? <p className="agb-hata">İş akışları okunamadı.</p> : akisO.veri.tur ? <>
              <p className="agb-sayi"><b>{akisO.veri.turAdet}</b> çalışma türü · {akisO.veri.devirAlan} devir sorusu</p>
              <p className="agb-alt">{akisO.veri.tur} · {akisO.veri.adimAdet} adım</p>
              <ol className="agb-adimlar">{akisO.veri.adimlar.map((a, i) => <li key={`${i}-${a}`}><span>{i + 1}</span>{a}</li>)}{akisO.veri.adimAdet > akisO.veri.adimlar.length ? <li className="agb-adim-fazla">+{akisO.veri.adimAdet - akisO.veri.adimlar.length}</li> : null}</ol>
            </> : <p className="agb-bos">Henüz çalışma türü yok.</p>}
          </section>
        ) : null}

        {gorur("sablon") ? (
          <section className="panel-card agb-kart" aria-labelledby="agb-sablon">
            <header><h2 id="agb-sablon"><StgIcon name="doc" size={17} />Belge Şablonları</h2><Link href="/panel/settings?bolum=belge-metinleri" className="agb-bag">Aç</Link></header>
            {belgeO.hata ? <p className="agb-hata">Belge metinleri okunamadı.</p> : (
              <div className="agb-a4ler">
                {belgeO.veri.map((b) => (
                  <Link key={b.tur} href={`/panel/settings?bolum=belge-metinleri&belge=${b.tur}`} className="agb-a4">
                    <div className="agb-a4-kagit" aria-hidden="true">
                      <b>{b.ad.toLocaleUpperCase("tr")}</b>
                      {b.maddeler.map((m) => <span key={m}>{m}</span>)}
                      <i /><i /><i />
                    </div>
                    <small>{b.ad} · {b.ozel ? `düzenlendi ${istanbulDateTime(b.guncelleme, { day: "numeric", month: "short" })}` : "varsayılan metin"}</small>
                  </Link>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {erisimO ? (
          <section className="panel-card agb-kart" aria-labelledby="agb-erisim">
            <header><h2 id="agb-erisim"><StgIcon name="users" size={17} />Erişim ve Yetkiler</h2><Link href="/panel/settings/permissions" className="agb-bag">Aç</Link></header>
            {erisimO.hata ? <p className="agb-hata">Ekip ve yetkiler okunamadı.</p> : (
              <dl className="agb-ozet agb-ozet-sayi">
                <div><dt>Aktif kullanıcı</dt><dd>{erisimO.veri.aktif}</dd></div>
                <div><dt>Kullanılan rol</dt><dd>{erisimO.veri.roller}</dd></div>
                <div><dt>Kişiye özel yetki</dt><dd>{erisimO.veri.istisna}</dd></div>
                <div><dt>Pasif hesap</dt><dd>{erisimO.veri.pasif}</dd></div>
              </dl>
            )}
          </section>
        ) : null}

        {denetimO ? (
          <section className="panel-card agb-kart" aria-labelledby="agb-denetim">
            <header><h2 id="agb-denetim"><StgIcon name="shield" size={17} />Son denetim kayıtları</h2></header>
            {denetimO.hata ? <p className="agb-hata">Denetim kayıtları okunamadı.</p> : denetimO.veri.length ? (
              <ul className="agb-denetim-liste">
                {denetimO.veri.map((d) => (
                  <li key={d.id}>
                    <span className="agb-rozet" data-tone={d.sonuc === "basarili" ? "success" : "danger"}>{d.sonuc === "basarili" ? "Başarılı" : "Başarısız"}</span>
                    <div><b>{islemAdi(d.islem)}{d.hedef ? ` · ${d.hedef}` : ""}</b><small>{d.aktor ?? "Bilinmeyen kullanıcı"} · {modulAdi(d.modul)} · {istanbulDateTime(d.zaman, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div>
                  </li>
                ))}
              </ul>
            ) : <p className="agb-bos">Henüz kayıt yok. Kurum ayarı ya da yetki değiştiğinde burada görünür.</p>}
            <Link href="/panel/settings/denetim" className="panel-secondary agb-alt-dugme">Denetim geçmişini aç</Link>
          </section>
        ) : null}
      </div>
    </div>
  );
}
