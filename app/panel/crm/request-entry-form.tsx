"use client";

import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { useEffect, useRef, useState } from "react";
import { createOpportunity } from "./actions";
import { CustomerHistoryNotice } from "./customer-history";
import { NEW_REQUEST_PREFILL_EVENT, type NewRequestPrefill } from "./customer-history-keys";
// Bileşen stilini kendisi alıyor (AGENTS.md: sınıfın CSS'i rotaya kendi importuyla girer).
import "../components/kayit-formu.css";
/* Talepler pilotu: ArvoLAB'ın kompakt kontrol ölçüleri, yalnızca müşteri panelinde (dosyanın başındaki not). */
import "./talep-kontrolleri.css";

import { DIGER, VARSAYILAN_HIZMET_TURLERI, formSecenekleri } from "@/lib/hizmet-turleri";
import { calismaTuruBul } from "@/lib/is-adimlari";
import { akisSec, type HizmetAlani } from "@/lib/is-akisi";
import { AkisUyarisi, HizmetAlaniGirdisi } from "@/app/panel/components/hizmet-alanlari";
import { AramaliSecici } from "@/app/panel/components/ui/aramali-secici";
import { Secici } from "@/app/panel/components/ui/secici";

/* Hizmet türleri kurumun listesinden (Ayarlar → Hizmet türleri,
   lib/hizmet-turleri). Eskiden burada sabit bir akademik liste vardı;
   başka işi yapan kurum her talepte "Diğer"i seçip elle yazıyordu. */
type SalesRepresentative={id:string;full_name:string;job_title:string|null};
/*
  Çalışma türü: işin görev listesini belirliyor. Türü satışçı seçiyor
  çünkü tezle makaleyi bilen kişi odur;
  eskiden tür yalnızca iş açılırken seçilebiliyor ve makale işi kurumun
  öntanımlı seti (tez) ile açılıyordu.
*/
type CalismaTuru={code:string;name:string;is_default:boolean;hizmet_turleri?:string[]};

/*
  `musteriGizli`: Talep Girişi "Kayıtlı müşteri" kipinde (talep-cekmecesi.tsx).
  Müşteri alanları formda KALIYOR (gönderilen ad/telefon/e-posta onlar),
  yalnızca görünmüyor: seçilen müşteri üstte tam adıyla ve "Değiştir" ile
  duruyor. Alanları çizmemek ön doldurmanın yazacağı yeri ve
  createOpportunity'nin okuduğu adları kaldırırdı.
*/
/*
  HİZMET ALANLARI VE TEK AKIŞ KURALI (13.12.2026, 20261213102346):
  `hizmetAlanlari` seçilen hizmetin özel alanları — talepte sorulur ve
  operasyona devirle işe taşınır (eskiden yalnızca Operasyon'daki Yeni iş
  formunda soruluyordu). Hizmete bağlı akış varsa çalışma türü o akışa
  kilitlenir (Yeni iş formuyla aynı kural, akisSec); akış yayımlanmamışsa
  talep yine kaydedilir ama devirden önce yayımlanması gerektiği söylenir.
*/
/*
  LİSTE SEÇİCİLERİ (13.12.2026): `seciciler="panel"` müşteri panelinin
  Talep Girişi çekmecesinden geliyor (talep-cekmecesi.tsx). Müşteri türü
  Secici, hizmet türü / satış temsilcisi aramalı seçim, talep kaynağı ve
  künyenin liste alanları aramalı serbest giriş (AramaliSecici). Eskiden
  yerel <select> ve <datalist> vardı: açılan liste işletim sisteminin
  menüsüydü (koyu temada açık renk, seçili satır belirsiz), datalist
  Chromium'da "İ" ile yazılanı bulmuyor, yazılan özel değerin kabul
  edileceği hiçbir yerde söylenmiyordu. Alan adları (name) aynı:
  createOpportunity değişmedi. Kurucu konsolunun çekmecesi kapsam dışı,
  yerel seçicilerde kalıyor (varsayılan "yerel").
*/
const TALEP_KAYNAKLARI = ["WhatsApp", "Telefon", "Instagram", "Web sitesi", "E-posta", "Referans"];
const AKADEMIK_DUZEYLER = ["Lisans", "Yüksek Lisans", "Doktora", "Tıpta Uzmanlık", "Doçentlik"];
const CALISMA_DILLERI = ["Türkçe", "İngilizce", "Arapça", "Almanca"];
const listeSecenekleri = (liste: string[]) => liste.map((deger) => ({ deger, etiket: deger }));
export function RequestEntryForm({ academicMode, salesRepresentatives, canAssign, calismaTurleri = [], hizmetTurleri = formSecenekleri(VARSAYILAN_HIZMET_TURLERI), musteriGizli = false, yayimlananlar = [], hizmetAlanlari = [], seciciler = "yerel" }: { seciciler?: "panel" | "yerel"; academicMode: boolean; salesRepresentatives: SalesRepresentative[]; canAssign: boolean; calismaTurleri?: CalismaTuru[]; hizmetTurleri?: string[]; musteriGizli?: boolean; yayimlananlar?: string[]; hizmetAlanlari?: (HizmetAlani & { hizmet_adi: string })[] }) {
  const [serviceType, setServiceType] = useState("");
  /* Çalışma türü hizmet türünden kendiliğinden seçiliyor (Şablon sayfasındaki
     eşleme, 20261013104639). Eskiden satışçı eşlenen türü de
     değiştirebiliyordu; 13.12.2026'dan beri hizmete bağlı akışta kilitli
     (aşağıda `secim`), eşleme yoksa seçim serbest ve "Öntanımlı"da başlar. */
  const [calismaTuru, setCalismaTuru] = useState("");
  const [otomatikTur, setOtomatikTur] = useState(false);
  const hizmetSecildi = (deger: string) => {
    setServiceType(deger);
    const kod = calismaTuruBul(calismaTurleri, deger);
    setCalismaTuru(kod ?? "");
    setOtomatikTur(Boolean(kod));
  };
  // Geri dönen müşteri kontrolü için ad ve telefon izlenir (alanlar yine kontrolsüz)
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [lookupField, setLookupField] = useState<"name" | "phone" | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  // "Müşteri sorgula"dan doldurulduysa geçmiş penceresi kendiliğinden açılmaz
  const [prefilled, setPrefilled] = useState(false);
  /* Postadan açılan talep: kaydedilince yazışma bu talebe bağlanacak
     (createOpportunity). Gizli alan olarak gidiyor; kullanıcıya da
     söyleniyor, yoksa "neden burada bir yazışma yazıyor" sorusu doğar. */
  const [postaThreadId, setPostaThreadId] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /* Künye açılır bölümde ve varsayılan kapalı: ön doldurma künyeye bir şey
     yazdıysa bölüm açılır, yazılan değer kapalı kutunun içinde görünmeden
     kaydedilmesin. */
  const kunyeRef = useRef<HTMLDetailsElement>(null);
  /* Ön doldurmanın künyeye yazdığı değerler (müşteri değişince geri alınır). */
  const otomatikKunye = useRef<Record<string, string>>({});
  /*
    Gönderim denendi mi: boş zorunlu alanların kırmızı kenarı ancak bir
    gönderim denemesinden sonra görünür (talep-kontrolleri.css). Eskiden
    tarayıcı yalnızca İLK boş alanda balon gösteriyordu; öteki zorunlu
    alanlar uyarısız kalıyor, kullanıcı formu birkaç kez göndererek
    eksikleri tek tek buluyordu. Baştan kırmızı çizmek de boş formu
    hatalı gösterirdi.
  */
  const [denendi, setDenendi] = useState(false);
  // Kayıttan sonra React formu sıfırlıyor; geçmiş uyarısı da sıfırlansın
  const resetLookup = () => { setDenendi(false); setCustomerName(""); setPhone(""); setLookupField(null); setPrefilled(false); setPostaThreadId(null); setFormVersion((version) => version + 1); setServiceType(""); setCalismaTuru(""); setOtomatikTur(false); };

  // Müşteri sorgulama penceresindeki "+ Bu müşteri için yeni talep"
  useEffect(() => {
    const onPrefill = (event: Event) => {
      const detail = (event as CustomEvent<NewRequestPrefill>).detail;
      const form = formRef.current;
      if (!form || !detail) return;
      const fill = (field: string, value: string | null) => {
        const input = form.elements.namedItem(field);
        if (input instanceof HTMLInputElement) input.value = value ?? "";
      };
      /* Yalnızca verilen alanlar (customer-history-keys.ts: NewRequestPrefill). */
      if (detail.name !== undefined) { fill("customer_name", detail.name); setCustomerName(detail.name); }
      if (detail.phone !== undefined) { fill("contact_phone", detail.phone); setPhone(detail.phone ?? ""); }
      if (detail.email !== undefined) fill("contact_email", detail.email);
      if (detail.title) fill("title", detail.title);
      /*
        Künye: önce ÖNCEKİ ön doldurmanın yazdığı ve kullanıcının
        değiştirmediği alanlar boşalır, sonra yeni müşterinin değerleri
        yalnızca boş alanlara yazılır. Eskiden müşteri değişince önceki
        müşterinin üniversitesi formda kalıyordu (ölçüldü: H. Öztürk →
        K. Kılıç). `kunye` verilmeyen ön doldurma (postadan, eski
        sorgulama) künyeye dokunmuyor.
      */
      if (detail.kunye) {
        for (const [alan, onceki] of Object.entries(otomatikKunye.current)) {
          const input = form.elements.namedItem(alan);
          if (input instanceof HTMLInputElement && input.value === onceki) input.value = "";
        }
        const yazilan: Record<string, string> = {};
        for (const [alan, deger] of Object.entries(detail.kunye)) {
          const input = form.elements.namedItem(alan);
          if (input instanceof HTMLInputElement && !input.value.trim() && deger) { input.value = deger; yazilan[alan] = deger; }
        }
        otomatikKunye.current = yazilan;
        if (Object.keys(yazilan).length && kunyeRef.current) kunyeRef.current.open = true;
      }
      if ("postaThreadId" in detail) setPostaThreadId(detail.postaThreadId ?? null);
      setPrefilled(true);
      /* Pencere açılış animasyonundan sonra ilk BOŞ zorunlu alana geç.
         Postadan gelen talepte konu zaten dolu; oraya odaklanmak
         kullanıcıyı doldurulmuş bir alana bakar hâlde bırakıyordu. */
      window.setTimeout(() => {
        const title = form.elements.namedItem("title");
        if (title instanceof HTMLInputElement && !title.value) {
          title.focus({ preventScroll: true });
          return;
        }
        const ilkBos = [...form.elements].find(
          (alan): alan is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
            (alan instanceof HTMLInputElement || alan instanceof HTMLSelectElement || alan instanceof HTMLTextAreaElement)
            && alan.required && !alan.value,
        );
        ilkBos?.focus({ preventScroll: true });
      }, 80);
    };
    window.addEventListener(NEW_REQUEST_PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(NEW_REQUEST_PREFILL_EVENT, onPrefill);
  }, []);

  /*
    DÜZEN (2026-10): alanlar dört bölümde — Talep, Müşteri, Akademik künye,
    Kapsam ve plan. Eskiden tek parça bir liste olarak sıralanıyordu;
    zorunlu alanlar arada kayboluyor, "Telefon" tek başına bir satırda
    kalıyordu. Alan adları (name) aynı: createOpportunity değişmedi.

    ONAYLI TASARIM (02.12.2026, AkademikMerkez Talep Girişi mockup'ı):
    tek sütun ve öncelik sırası. Önce müşteri (yeni müşteride alanlar,
    kayıtlıda üstteki özet), sonra her talepte doldurulan Hizmet türü ·
    Talep konusu · Kapsam ve plan; seyrek gerekenler (Akademik künye, İç
    not, Takip hatırlatıcısı) açılır bölümlerde. Eskiden (30.11) geniş
    çekmecede dört bölüm 2×2 kartlardaydı: göz Talep → Müşteri → Künye →
    Kapsam arasında zikzak çiziyor, künye her talepte yarım ekran yer
    tutuyordu. Alanlar, adları ve zorunlulukları aynı; açılır bölümlerde
    zorunlu alan yok (kapalı bir bölümdeki zorunlu alan tarayıcının
    uyarısını görünmez yere düşürürdü).
  */
  const panelSecici = seciciler === "panel";
  /* Katalogda hizmet yoksa formSecenekleri yalnızca "Diğer"i bırakıyor: bu, aramanın sonuç vermemesinden ayrı bir durum. */
  const katalogBos = hizmetTurleri.every((h) => h === DIGER);
  const ontanimli = calismaTurleri.find((tur) => tur.is_default);
  const secim = akisSec({ hizmet: serviceType, secilenTur: calismaTuru, turler: calismaTurleri.map((t) => ({ ...t, hizmet_turleri: t.hizmet_turleri ?? [] })), yayimlananlar });
  const alanlar = serviceType ? hizmetAlanlari.filter((a) => a.hizmet_adi === serviceType) : [];
  return <form ref={formRef} className={denendi ? "panel-form request-entry-form kayit-formu talep-denendi" : "panel-form request-entry-form kayit-formu"} action={createOpportunity} onReset={resetLookup} onInvalidCapture={() => setDenendi(true)}>
    {postaThreadId ? <>
      <input type="hidden" name="posta_thread_id" value={postaThreadId} />
      <p className="wide kayit-formu-not">Bu talep bir posta yazışmasından açılıyor; kaydedilince yazışma talebe bağlanacak.</p>
    </> : null}

    {/* Zorunlu alan açıklaması formun başında: alt çubukta iki düğme var
        (Vazgeç · Talebi kaydet), telefonda üçüncü bir öğeye yer yok. */}
    <p className="wide kayit-formu-not talep-zorunlu-not"><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>

    {/* Kayıtlı müşteride gizli ama gönderiliyor (yukarıdaki not). `hidden`
        fieldset'in içindeki zorunlu ad alanı ön doldurmayla dolu geliyor. */}
    <fieldset className="talep-bolum" data-bolum="musteri" hidden={musteriGizli}>
    <legend className="kayit-formu-bolum">Müşteri</legend>
    <label className={academicMode ? undefined : "wide"}><span>Müşteri / kurum<b className="req" aria-hidden="true">*</b></span><input name="customer_name" required minLength={2} maxLength={180} autoComplete="off" placeholder="Ad soyad ya da kurum adı" onChange={(event) => { setCustomerName(event.target.value); setPrefilled(false); }} onFocus={() => setLookupField("name")} onBlur={() => setLookupField(null)} /></label>
    {academicMode ? (panelSecici
      ? <label>Müşteri türü<Secici key={formVersion} name="customer_type" deger="Bireysel" etiket="Müşteri türü" className="talep-secici-tam" secenekler={[{ deger: "Bireysel", etiket: "Bireysel" }, { deger: "Kurumsal", etiket: "Kurumsal" }]} /></label>
      : <label>Müşteri türü<select name="customer_type" defaultValue="Bireysel"><option>Bireysel</option><option>Kurumsal</option></select></label>) : null}
    <label>Telefon<input name="contact_phone" type="tel" inputMode="tel" autoComplete="off" placeholder="05xx xxx xx xx" onChange={(event) => { setPhone(event.target.value); setPrefilled(false); }} onFocus={() => setLookupField("phone")} onBlur={() => setLookupField(null)} /></label>
    <label>E-posta<input name="contact_email" type="email" placeholder="ornek@eposta.com" /></label>
    <CustomerHistoryNotice key={formVersion} name={customerName} phone={phone} editing={lookupField !== null} autoOpen={!prefilled && !musteriGizli} />
    </fieldset>

    <fieldset className="talep-bolum" data-bolum="talep">
    {/* Başlık ekranda yok (mockup): hizmet türü ve konu formun asıl
        alanları. Ekran okuyucu için bölüm adı yerinde. */}
    <legend className="talep-gizli-baslik">Talep</legend>
    {academicMode ? <>
      {panelSecici
        ? <label className="wide"><span>Hizmet türü<b className="req" aria-hidden="true">*</b></span>
            <AramaliSecici kip="secim" name="service_type" required deger={serviceType} onSecim={hizmetSecildi} listeEtiketi="Hizmet türü" placeholder="Hizmet arayın ya da seçin"
              gecersizMesaji="Listeden bir hizmet seçin."
              /* Katalog boşken de "Diğer" listede kalıyor (formSecenekleri): talep yine girilebilir. */
              secenekler={hizmetTurleri.map((h) => h === DIGER ? { deger: h, etiket: h, aciklama: "Listede olmayan hizmeti elle yazın", sabit: katalogBos } : { deger: h, etiket: h })}
              bosListe={<>Hizmet kataloğunda aktif hizmet yok. Hizmetler <b>Ayarlar → Hizmet Kataloğu</b>’ndan eklenir.</>}
              sonucYok={(sorgu) => <>“{sorgu}” ile eşleşen hizmet yok. Listede olmayan hizmet için <b>Diğer</b>’i seçin.</>} />
          </label>
        : <label><span>Hizmet türü<b className="req" aria-hidden="true">*</b></span><select name="service_type" required value={serviceType} onChange={(event) => hizmetSecildi(event.target.value)}><option value="" disabled>Seçin</option>{hizmetTurleri.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>}
      {serviceType === DIGER ? <label className="wide request-other-service"><span>Diğer hizmet<b className="req" aria-hidden="true">*</b></span><input name="other_service_type" required minLength={2} maxLength={120} placeholder="Hizmet türünü yazın" /></label> : null}
    </> : null}
    {/* Seçilen hizmetin özel alanları (Ayarlar → Hizmet Kataloğu); yanıtlar devirle işe geçer. */}
    {alanlar.map((alan) => <HizmetAlaniGirdisi key={alan.id} alan={alan} />)}
    {/* Hizmet türünün ARDINDA: seçilen hizmet bu alanı dolduruyor. */}
    {calismaTurleri.length ? (
      <label>Çalışma türü
        {/* Hizmete bağlı akışta kilitli; kilitli seçici gönderilmediği için değeri gizli alan taşır. */}
        <select name={secim.hizmetAkisi ? undefined : "step_template_set"} value={secim.hizmetAkisi ? secim.tur ?? "" : calismaTuru} disabled={secim.hizmetAkisi} onChange={(event) => { setCalismaTuru(event.target.value); setOtomatikTur(false); }}>
          <option value="">Öntanımlı{ontanimli ? ` (${ontanimli.name})` : ""}</option>
          {calismaTurleri.map((tur) => <option value={tur.code} key={tur.code}>{tur.name}</option>)}
        </select>
        {secim.hizmetAkisi ? <input type="hidden" name="step_template_set" value={secim.tur ?? ""} /> : null}
        {secim.hizmetAkisi && !secim.engel ? <small className="kayit-formu-ipucu">Hizmetin akışı; iş operasyona devirde bu akışın son yayımlanan sürümüyle açılır.</small>
          : otomatikTur ? <small className="kayit-formu-ipucu">Hizmet türüne göre seçildi; adımlar bu türün listesinden gelir.</small> : null}
      </label>
    ) : null}
    {secim.engel ? <AkisUyarisi metin={`“${serviceType}” hizmetinin iş akışı (“${secim.akisAdi ?? secim.tur}”) henüz yayımlanmadı. Talep kaydedilir; operasyona devirden önce Kurum Sahibi ya da Yönetici akışı Ayarlar → İş Akışları'ndan yayımlamalı.`} /> : null}
    <label className="wide"><span>Talep konusu<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={2} maxLength={180} placeholder={academicMode ? "Örn. Tez analiz desteği" : "Talebin kısa başlığı"} /></label>
    </fieldset>

    <fieldset className="talep-bolum" data-bolum="kapsam">
    <legend className="kayit-formu-bolum">Kapsam ve plan</legend>
    {academicMode ? <label className="wide"><span>Beklenen kapsam ve teslimler<b className="req" aria-hidden="true">*</b></span><textarea name="scope" required placeholder="Hangi bölümler, hangi teslimler, özel istekler…" /></label> : null}
    <label>Planlanan teslim tarihi<TarihSecici name="expected_close_date" /></label>
    {panelSecici
      ? <label>Talep kaynağı<AramaliSecici key={formVersion} kip="serbest" name="source" maxLength={120} listeEtiketi="Talep kaynağı" placeholder="Seçin ya da yazın" secenekler={listeSecenekleri(TALEP_KAYNAKLARI)} /></label>
      : <>
        <label>Talep kaynağı<input name="source" list="talep-kaynagi" placeholder="Seçin ya da yazın" /></label>
        <datalist id="talep-kaynagi">{TALEP_KAYNAKLARI.map((k) => <option value={k} key={k} />)}</datalist>
      </>}
    {/* Temsilci listesi sayfanın atanabilir personel kuralından geliyor (salesRepresentatives); burada süzülmez. */}
    {canAssign
      ? panelSecici
        ? <label>Satış temsilcisi<AramaliSecici key={formVersion} kip="secim" name="assigned_employee_id" varsayilan="" listeEtiketi="Satış temsilcisi" placeholder="Personel arayın"
            gecersizMesaji="Listeden bir personel seçin ya da Atanmamış bırakın."
            secenekler={[{ deger: "", etiket: "Atanmamış", sabit: true }, ...salesRepresentatives.map((employee) => ({ deger: employee.id, etiket: employee.full_name, aciklama: employee.job_title ?? undefined }))]}
            sonucYok={(sorgu) => <>“{sorgu}” adında atanabilir personel yok.</>} /></label>
        : <label>Satış temsilcisi<select name="assigned_employee_id" defaultValue=""><option value="">Atanmamış</option>{salesRepresentatives.map((employee)=><option value={employee.id} key={employee.id}>{employee.full_name}{employee.job_title?` · ${employee.job_title}`:""}</option>)}</select></label>
      : <p className="wide kayit-formu-not">Bu talep otomatik olarak size atanacak.</p>}
    </fieldset>

    {academicMode ? (
      <details className="talep-acilir" ref={kunyeRef}>
        <summary><KunyeSimgesi />Akademik künye<OkSimgesi /></summary>
        <fieldset className="talep-bolum" data-bolum="kunye">
          <legend className="talep-gizli-baslik">Akademik künye</legend>
          <label>Üniversite<input name="university" placeholder="Örn. İstanbul Üniversitesi" /></label>
          <label>Bölüm / alan<input name="department" placeholder="Örn. İşletme" /></label>
          {/* Öneri listesi: sık değerler hazır, kayıtlı eski değerler gibi serbest metin de girilebilir. */}
          {panelSecici ? <>
            {/* Kısa listeler: tıklayınca tümü tek adımda açılır, yazınca süzülür; kayıtlı eski değerler gibi serbest metin de girilir. */}
            <label>Akademik düzey<AramaliSecici key={formVersion} kip="serbest" name="academic_level" listeEtiketi="Akademik düzey" placeholder="Seçin ya da yazın" secenekler={listeSecenekleri(AKADEMIK_DUZEYLER)} /></label>
            <label>Çalışma dili<AramaliSecici key={formVersion} kip="serbest" name="language" varsayilan="Türkçe" listeEtiketi="Çalışma dili" secenekler={listeSecenekleri(CALISMA_DILLERI)} /></label>
          </> : <>
            <label>Akademik düzey<input name="academic_level" list="talep-akademik-duzey" placeholder="Seçin ya da yazın" /></label>
            <label>Çalışma dili<input name="language" list="talep-calisma-dili" defaultValue="Türkçe" /></label>
            <datalist id="talep-akademik-duzey">{AKADEMIK_DUZEYLER.map((d) => <option value={d} key={d} />)}</datalist>
            <datalist id="talep-calisma-dili">{CALISMA_DILLERI.map((d) => <option value={d} key={d} />)}</datalist>
          </>}
        </fieldset>
      </details>
    ) : null}

    <details className="talep-acilir">
      <summary><NotSimgesi />İç not<OkSimgesi /></summary>
      <fieldset className="talep-bolum" data-bolum="not">
        <legend className="talep-gizli-baslik">İç not</legend>
        <label className="wide">İç not<textarea name="notes" placeholder="Görüşmeden notlar, hatırlatmalar" /></label>
        <p className="wide kayit-formu-not">Yalnızca ekip görür; teklife, sözleşmeye ve müşteri sayfasına aktarılmaz.</p>
      </fieldset>
    </details>

    {/* İsteğe bağlı: tarih seçilirse talep kaydedilince ona bağlı bir
        hatırlatıcı açılır (createOpportunity → takip/hatirlatici-yaz.ts).
        Başlık boşsa "Takip: <müşteri>". */}
    <details className="talep-acilir">
      <summary><ZilSimgesi />Takip hatırlatıcısı ekle<OkSimgesi /></summary>
      <fieldset className="talep-bolum" data-bolum="takip">
        <legend className="talep-gizli-baslik">Takip hatırlatıcısı</legend>
        <label className="wide">Başlık<input name="takip_baslik" maxLength={160} placeholder="Boş bırakılırsa “Takip: müşteri adı”" /></label>
        <label>Tarih<TarihSecici name="takip_tarih" /></label>
        <label>Saat<input name="takip_saat" type="time" defaultValue="09:00" /></label>
        <p className="wide kayit-formu-not">Tarih seçerseniz hatırlatıcı size yazılır; bugün ve gecikenler Genel Bakış&apos;ta görünür.</p>
      </fieldset>
    </details>

    {/* Vazgeç (01.12.2026, onaylı mockup): X ile aynı kapanış
        (panel-drawer.tsx, `panel-drawer-kapat`). Formu SIFIRLAMIYOR:
        yanlışlıkla basılırsa yazılanlar yeniden açınca yerinde. */}
    <div className="wide panel-form-actions kayit-formu-eylem talep-eylem">
      <button className="panel-secondary" type="button" onClick={(event) => event.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }))}>Vazgeç</button>
      <button className="panel-primary" type="submit">Talebi kaydet</button>
    </div>
  </form>;
}

const svg = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className: "talep-acilir-simge" };
function KunyeSimgesi() { return <svg {...svg}><path d="M3 10 12 5l9 5-9 5z" /><path d="M7 12v4c0 1.5 2.2 3 5 3s5-1.5 5-3v-4" /></svg>; }
function NotSimgesi() { return <svg {...svg}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></svg>; }
function ZilSimgesi() { return <svg {...svg}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>; }
function OkSimgesi() { return <svg {...svg} className="talep-acilir-simge talep-acilir-ok"><path d="m6 9 6 6 6-6" /></svg>; }
