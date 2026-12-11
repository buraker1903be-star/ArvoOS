"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { deleteCustomerFileMessage, editCustomerFileMessage, replyCustomerFileMessage } from "../actions";
import { formGoruntusuAl, formGoruntusunuGeriYaz, formSonucunuOku, formSonucunuUnut, type FormGoruntusu } from "../../components/islem-sonucu";
import { SimgeBalon, SimgeUcNokta } from "../../components/konsol-simgeler";
import { AcilirMenu } from "../../components/acilir-menu";
import { HAZIR_YANITLAR, yanitaEkle } from "@/lib/hazir-yanitlar";
import { kalanSure } from "@/lib/mesaj-duzenleme";

export type SohbetMesaji = {
  id: string;
  sender_type: "customer" | "staff";
  sender_name: string;
  body: string;
  created_at: string;
  read_at: string | null;
  sender_user_id?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
};

/*
  Düzenleme/silme penceresi lib/mesaj-duzenleme.ts'te (ilk gönderimden 5
  dakika). Tarayıcının saati birkaç saniye kaymışsa en kötü hâlde menü
  süre bitiminde birkaç saniye açık kalır ve sunucu isteği gerekçesiyle
  reddeder — hata metni bildirim olarak görünür.
*/

const TZ = "Europe/Istanbul";
const saat = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const gunUzun = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
const gunAnahtar = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

/** "Bugün" / "Dün" / "12 Ekim 2026" — uzun yazışmada tarih ayracı. */
function gunEtiketi(tarih: Date, bugun: string, dun: string) {
  const anahtar = gunAnahtar.format(tarih);
  if (anahtar === bugun) return "Bugün";
  if (anahtar === dun) return "Dün";
  return gunUzun.format(tarih);
}

/** "2026-10-01" → "2026-09-30". Saf: Date.now() okumuyor. */
function oncekiGun_(gun: string) {
  const d = new Date(`${gun}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const basHarfler = (ad: string) =>
  ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";

function KucukGonder({ etiket, bekle, sinif }: { etiket: string; bekle: string; sinif: string }) {
  const { pending } = useFormStatus();
  return <button className={sinif} type="submit" disabled={pending}>{pending ? bekle : etiket}</button>;
}

/*
  Kendi mesajının ⋯ menüsü (AcilirMenu: panelin ortak ⋯ menüsü). Menü
  açıkken kalan süre de görünür; süre dolunca hiç çizilmez (üst bileşen
  saniyede bir yeniden çiziyor). Silme iki adımlı: yanlışlıkla dokunulan
  "Sil" müşterinin ekranındaki mesajı geri dönüşsüz götürmesin.
*/
function MesajMenusu({ mesajId, kalan, duzenle }: { mesajId: string; kalan: string; duzenle: () => void }) {
  return (
    <AcilirMenu etiket="Mesaj seçenekleri" tetik={<SimgeUcNokta />} yukari>
      {(kapat) => <MesajMenuIcerigi mesajId={mesajId} kalan={kalan} duzenle={() => { kapat(); duzenle(); }} />}
    </AcilirMenu>
  );
}

/* Ayrı bileşen: silme onayı menü her açılışta baştan başlasın (yeniden kurulur). */
function MesajMenuIcerigi({ mesajId, kalan, duzenle }: { mesajId: string; kalan: string; duzenle: () => void }) {
  const [silOnayi, setSilOnayi] = useState(false);
  return (
    <>
      <p className="opd-sohbet-menu-sure"><span>Değiştirmek için</span> <b>{kalan}</b> <span>kaldı</span></p>
      {silOnayi ? (
        <form action={deleteCustomerFileMessage} className="opd-sohbet-menu-onay">
          <input type="hidden" name="message_id" value={mesajId} />
          <span>Mesaj müşterinin ekranından da silinir.</span>
          <div>
            <button type="button" className="panel-secondary" onClick={() => setSilOnayi(false)}>Vazgeç</button>
            <KucukGonder sinif="panel-danger" etiket="Sil" bekle="Siliniyor…" />
          </div>
        </form>
      ) : (
        <>
          <button type="button" role="menuitem" className="os-menu-item" onClick={duzenle}>Düzenle</button>
          <button type="button" role="menuitem" className="os-menu-item is-danger" onClick={() => setSilOnayi(true)}>Sil</button>
        </>
      )}
    </>
  );
}

/*
  Gönder düğmesi gönderimin bittiğini de bildiriyor (bitti): Enter
  düğmeye uğramadan requestSubmit() çağırıyor ve pasif düğme onu
  durdurmuyor; kilit üst bileşende bir ref. Bildirim effect'te ve ref
  üzerinden — form sürerken React state'i güncellemek useFormStatus'un
  pending'ini erken düşürüyor (components/gonder-dugmesi.tsx notu).
*/
function GonderDugmesi({ bitti }: { bitti: () => void }) {
  const { pending } = useFormStatus();
  const onceki = useRef(false);
  useEffect(() => {
    if (onceki.current && !pending) bitti();
    onceki.current = pending;
  }, [pending, bitti]);
  return (
    <button className="panel-primary" type="submit" disabled={pending} aria-busy={pending || undefined} title="Enter gönderir · Shift + Enter alt satır">
      {pending ? "Gönderiliyor…" : "Gönder"}
    </button>
  );
}

/*
  MÜŞTERİ SOHBETİ.

  Önce basit bir baloncuk listesiydi ve uzun yazışmada dağılıyordu:
  pencere kendi başına kayarken listenin de kendi kaydırıcısı vardı (iç
  içe iki çubuk), açılışta en ESKİ mesaj görünüyordu, aynı kişinin arka
  arkaya üç mesajı üç kez ad ve saat basıyordu, günler ayrışmıyordu ve
  "nereye kadar okumuştum" sorusunun yanıtı yoktu.

  Burada çözülenler:
    * Tek kaydırıcı: pencere gövdesi sabit, yalnızca liste kayıyor,
      yazma alanı altta sabit duruyor.
    * Açılışta en YENİ mesaja iniyor (okunmamış varsa ona).
    * Gün ayraçları (Bugün · Dün · tarih) ve okunmamışların önüne
      "Yeni mesajlar" çizgisi.
    * Aynı kişinin ardışık mesajları tek blok: ad bir kez, saat her
      baloncukta küçük.
    * ⌘/Ctrl+Enter ile gönder; metin alanı içerikle büyüyor.
*/
export function MusteriSohbeti({
  workflowId, messages, customerName, canReply, bugun, currentUserId, simdi: sunucuSimdi, yanitKapaliNedeni,
}: {
  workflowId: string;
  messages: SohbetMesaji[];
  customerName: string;
  canReply: boolean;
  /** Yanıt kapalıyken yazılacak sebep; verilmezse "sözleşmeye bağlı değil" (takip görünümü, 08.12.2026). */
  yanitKapaliNedeni?: string;
  /*
    İstanbul günü SUNUCUDAN geliyor (YYYY-MM-DD). Date.now() render
    içinde okunamaz (react-hooks/purity) ve okunsaydı sunucuyla
    istemcinin "bugün"ü ayrı olabilirdi: gece yarısına yakın saatlerde
    ayraç sunucuda "Dün", tarayıcıda "Bugün" basılır, hidrasyon kayardı.
  */
  bugun: string;
  /* Oturumdaki kullanıcı: ⋯ menüsü yalnızca onun gönderdiği mesajlarda. */
  currentUserId?: string | null;
  /*
    Sayfanın sunucuda çizildiği an (ms). İlk çizim bununla yapılıyor ki
    sunucu ve tarayıcı aynı menüleri bassın; ardından saniyede bir
    tarayıcının saatine geçiliyor (kalan süre geri saysın).
  */
  simdi?: number;
}) {
  const [simdi, setSimdi] = useState(sunucuSimdi ?? 0);
  const [duzenlenen, setDuzenlenen] = useState<string | null>(null);
  const kendiAcikMesajVar = Boolean(currentUserId) && messages.some((m) =>
    m.sender_type === "staff" && m.sender_user_id === currentUserId && !m.deleted_at && kalanSure(m.created_at, Math.max(simdi, sunucuSimdi ?? 0)) !== null);
  useEffect(() => {
    if (!kendiAcikMesajVar) return;
    const tik = () => setSimdi(Date.now());
    tik();
    const zamanlayici = window.setInterval(tik, 1000);
    return () => window.clearInterval(zamanlayici);
  }, [kendiAcikMesajVar]);

  const listeRef = useRef<HTMLDivElement>(null);
  /* Düzenleme kutusu baloncuktan uzun; listenin dibindeki mesajda (5
     dakikalık pencere hep oradadır) kutu görünür alanın altında kalıyordu. */
  useEffect(() => {
    if (!duzenlenen) return;
    listeRef.current?.querySelector(`[data-mesaj="${duzenlenen}"]`)?.scrollIntoView({ block: "nearest" });
  }, [duzenlenen]);
  const yeniRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const alanRef = useRef<HTMLTextAreaElement>(null);

  // Açılışta en yeniye (okunmamış varsa ilk okunmamışa) in.
  useEffect(() => {
    const hedef = yeniRef.current;
    const liste = listeRef.current;
    if (!liste) return;
    if (hedef) hedef.scrollIntoView({ block: "center" });
    else liste.scrollTop = liste.scrollHeight;
  }, []);

  const buyut = () => {
    const alan = alanRef.current;
    if (!alan) return;
    alan.style.height = "auto";
    // border-box: scrollHeight kenarlığı saymıyor; eklenmezse son satır 2 px kırpılıyor.
    alan.style.height = `${Math.min(alan.scrollHeight + alan.offsetHeight - alan.clientHeight, 160)}px`;
  };

  /*
    ENTER GÖNDERİR, SHIFT + ENTER ALT SATIR (07.12.2026). Eskiden yalnızca
    ⌘/Ctrl + Enter gönderiyordu, Enter alt satıra geçiyordu. Enter ile
    Gönder aynı yol: formun requestSubmit()'i → onSubmit (boş/çift
    gönderim kontrolü) → replyCustomerFileMessage. Karakter oluşturma
    (IME: Japonca, Çince, Korece; telefonda öneri birleştirme) sürerken
    gelen Enter seçimi onaylar, göndermez: isComposing ve eski
    tarayıcılarda keyCode 229.
  */
  const tusla = (olay: KeyboardEvent<HTMLTextAreaElement>) => {
    if (olay.key !== "Enter" || olay.shiftKey || olay.altKey) return;
    if (olay.nativeEvent.isComposing || olay.keyCode === 229) return;
    olay.preventDefault();
    // Boş kutuda Enter hiçbir şey yapmaz (tarayıcının "alanı doldurun" balonu da çıkmasın).
    if (!olay.currentTarget.value.trim()) return;
    formRef.current?.requestSubmit();
  };

  /* Gönderim sürerken ikinci gönderim yok. Kilit, gönderim bitince
     (GonderDugmesi → bitti) ya da 20 sn sonra (eylem hiç başlamadıysa
     kilit takılı kalmasın) açılır. */
  const kilit = useRef(false);
  const kilitZamani = useRef(0);
  /*
    HATADA MESAJ KORUNUR (11.12.2026). React işlem formunu her sonuçta
    sıfırlıyor; runPanelAction hatayı yakalayıp normal döndüğü için
    sunucu yanıtı reddettiğinde de ("Müşteri dosyası bulunamadı", bağlantı
    kesildi…) yazılan mesaj kutudan siliniyordu. Gönderimde kutunun
    görüntüsü alınır; işlem bitince sonuç çerezi "hata" diyorsa geri yazılır.
  */
  const goruntu = useRef<FormGoruntusu | null>(null);
  const kilidiAc = useCallback(() => {
    kilit.current = false;
    const form = formRef.current;
    const onceki = goruntu.current;
    goruntu.current = null;
    if (form && onceki && formSonucunuOku(form) === "hata") formGoruntusunuGeriYaz(onceki);
  }, []);

  // Hazır yanıt: cümleyi alana koyar, GÖNDERMEZ (lib/hazir-yanitlar.ts).
  const hazirEkle = (metin: string) => {
    const alan = alanRef.current;
    if (!alan) return;
    alan.value = yanitaEkle(alan.value, metin, customerName);
    buyut();
    alan.focus();
    alan.setSelectionRange(alan.value.length, alan.value.length);
  };

  const gonderildi = (olay: FormEvent<HTMLFormElement>) => {
    const metin = alanRef.current?.value.trim() ?? "";
    // Boş ya da yalnız boşluk: sunucu zaten reddediyor (2–2000), burada hiç gitmesin.
    if (metin.length < 2 || (kilit.current && Date.now() - kilitZamani.current < 20000)) {
      olay.preventDefault();
      return;
    }
    kilit.current = true;
    kilitZamani.current = Date.now();
    formSonucunuUnut(olay.currentTarget);
    goruntu.current = formGoruntusuAl(olay.currentTarget);
    // React 19 eylemden sonra formu sıfırlıyor; yükseklik elle geri alınır.
    requestAnimationFrame(() => {
      if (alanRef.current) alanRef.current.style.height = "auto";
      const liste = listeRef.current;
      if (liste) liste.scrollTop = liste.scrollHeight;
    });
  };

  const dun = oncekiGun_(bugun);
  const ilkOkunmamis = messages.find((m) => m.sender_type === "customer" && !m.read_at)?.id ?? null;

  let oncekiGun = "";
  let oncekiGonderen = "";

  return (
    <div className="opd-sohbet">
      <div className="opd-sohbet-liste" ref={listeRef} role="log" aria-label="Müşteri yazışması">
        {messages.length ? messages.map((mesaj) => {
          const tarih = new Date(mesaj.created_at);
          const gun = gunAnahtar.format(tarih);
          const gunDegisti = gun !== oncekiGun;
          const musteri = mesaj.sender_type === "customer";
          const gonderen = musteri ? "customer" : mesaj.sender_name;
          /* Gün değişince blok da kırılır: ayracın altında ad yeniden yazılsın. */
          const blokBasi = gunDegisti || gonderen !== oncekiGonderen;
          const yeniBurada = mesaj.id === ilkOkunmamis;
          oncekiGun = gun;
          oncekiGonderen = gonderen;
          const ad = musteri ? customerName : mesaj.sender_name;
          const silindi = Boolean(mesaj.deleted_at);
          const kendi = !musteri && Boolean(currentUserId) && mesaj.sender_user_id === currentUserId;
          const kalan = kendi && !silindi ? kalanSure(mesaj.created_at, simdi) : null;
          const duzenleniyor = duzenlenen === mesaj.id && kalan !== null;
          return (
            <div key={mesaj.id}>
              {gunDegisti ? <div className="opd-sohbet-gun"><span>{gunEtiketi(tarih, bugun, dun)}</span></div> : null}
              {yeniBurada ? <div className="opd-sohbet-yeni" ref={yeniRef}><span>Yeni mesajlar</span></div> : null}
              <div className={`opd-sohbet-satir${musteri ? "" : " is-staff"}${blokBasi ? " is-bas" : ""}${silindi ? " is-silindi" : ""}`} data-mesaj={mesaj.id}>
                <i className="opd-sohbet-avatar" aria-hidden="true">{blokBasi ? basHarfler(ad) : ""}</i>
                <div className="opd-sohbet-govde">
                  {blokBasi ? <b>{ad}</b> : null}
                  {duzenleniyor ? (
                    <form action={editCustomerFileMessage} className="opd-sohbet-duzenle" onSubmit={() => requestAnimationFrame(() => setDuzenlenen(null))}>
                      <input type="hidden" name="message_id" value={mesaj.id} />
                      <textarea name="body" defaultValue={mesaj.body} required minLength={2} maxLength={2000} rows={3} aria-label="Mesajı düzenle" autoFocus />
                      <div>
                        <small>{kalan} kaldı</small>
                        <button type="button" className="panel-secondary" onClick={() => setDuzenlenen(null)}>Vazgeç</button>
                        <KucukGonder sinif="panel-primary" etiket="Kaydet" bekle="Kaydediliyor…" />
                      </div>
                    </form>
                  ) : silindi ? (
                    <p><em>Bu mesaj silindi</em><time dateTime={mesaj.created_at}>{saat.format(tarih)}</time></p>
                  ) : (
                    <p>{mesaj.body}<time dateTime={mesaj.created_at}>{mesaj.edited_at ? <span className="opd-sohbet-duzenlendi">Düzenlendi · </span> : null}{saat.format(tarih)}</time></p>
                  )}
                </div>
                {kalan !== null && !duzenleniyor ? <MesajMenusu mesajId={mesaj.id} kalan={kalan} duzenle={() => setDuzenlenen(mesaj.id)} /> : null}
              </div>
            </div>
          );
        }) : (
          <p className="opd-sohbet-bos">
            <b>Henüz mesaj yok</b>
            <span>Takip kodunu paylaştığınızda müşteri buradan yazabilir; yanıtlarınız aynı ekranda görünür.</span>
          </p>
        )}
      </div>

      {canReply ? (
        <form className="opd-sohbet-yaz" action={replyCustomerFileMessage} onSubmit={gonderildi} ref={formRef} data-gonderim-kilidi="kendi">
          {/* data-gonderim-kilidi="kendi": kendi kilidi var (gonderildi boş mesajı ve 20 sn içindeki ikinci
              gönderimi durdurur); durdurulan gönderimde React sıfırlama yapmadığı için çekmece kilidine girmez
              (cekmece-gonderim-kilidi.ts). */}
          <input type="hidden" name="workflow_id" value={workflowId} />
          {/*
            TEK SATIR (07.12.2026): hazır yanıtlar menüsü · mesaj kutusu ·
            Gönder. Eskiden altı hazır yanıt düğmesi kutunun üstünde ayrı bir
            şerit, "⌘/Ctrl + Enter" açıklaması altta ayrı bir satırdı (artık
            Enter gönderiyor, açıklama düğmenin title'ında); telefonda
            klavye açılınca kutu ile Gönder arasında üç satır kalıyordu.
          */}
          <AcilirMenu etiket="Hazır yanıtlar" tetik={<><SimgeBalon boyut={16} /><span>Hazır yanıtlar</span></>} tetikSinif="panel-secondary opd-sohbet-hazir-ac" yukari sol>
            {(kapat) => HAZIR_YANITLAR.map((y) => (
              <button key={y.etiket} type="button" role="menuitem" className="os-menu-item opd-sohbet-hazir-oge" onClick={() => { kapat(); hazirEkle(y.metin); }}>
                <b>{y.etiket}</b><small>{y.metin}</small>
              </button>
            ))}
          </AcilirMenu>
          <textarea
            ref={alanRef} className="os5-metin" name="body" required minLength={2} maxLength={2000} rows={1}
            placeholder="Müşteriye yanıt yazın…" aria-label="Müşteriye yanıt (müşterinin takip ekranında görünür)"
            onInput={buyut} onKeyDown={tusla}
          />
          <GonderDugmesi bitti={kilidiAc} />
        </form>
      ) : (
        <p className="opd-sohbet-kapali">{yanitKapaliNedeni ?? "Bu iş bir sözleşmeye bağlı olmadığı için müşteri mesajlaşması kapalı."}</p>
      )}
    </div>
  );
}
