import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { statusTone } from "@/lib/status-tone";
import { PanelDrawer } from "../components/panel-drawer";
import { createDepartment, createEmployee } from "./actions";
import { PersonelFormu } from "./personel-formu";
import { cancelInvitation } from "./team-actions";
import { TeamInviteLink } from "./invite-link";
import { roleNames } from "./role-names";
import "./hr.css";
import "./personel-listesi.css";
import "../components/kayit-formu.css";
import "../crm/crm.css";
import "../crm/kayit-detay/kayit-detay.css";
import { SatirTiklama } from "@/app/panel/crm/satir-tiklama";
import { TabloBasligi } from "@/app/panel/crm/tablo/tablo-basligi";
import { SonsuzSatirlar } from "@/app/panel/crm/tablo/sonsuz-satirlar";
import { ListeSuzgeci } from "@/app/panel/crm/liste-suzgeci";
import { sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { PersonelSekmeleri } from "./ik-sekmeleri";
import { DepartmanlarBolumu } from "./departmanlar-bolumu";
import { CekmeceFormEylemi } from "../components/cekmece-form-eylemi";
import "../crm/tablo/tablo-sutunlari.css";
import { TabloSutunlari } from "@/app/panel/crm/tablo/tablo-sutunlari";
import { DAVET_DURUM_ADLARI } from "./davet-durumu";
import { DEPARTMANSIZ, DURUM_SECENEKLERI, EKSIK_SECENEKLERI, personelGrubu, personelListesiBaglami, personelParametreleri } from "./personel-listesi";
import { personelleriYukle } from "./personel-liste-actions";

/*
  EKİP LİSTESİ (2026-10): talepler, teklifler, sözleşmeler, işler ve
  cari listesiyle aynı düzen. Üstte başlık, "Yeni personel" ve "⋯";
  altında özet şeridi (durum sayıları süzer); solda sütunlu tablo
  (satırın tamamı personel detayına gider), sağda istatistikler ve varsa
  bekleyen davetler. Departman süzgeci tablonun üstünde.

  Eskiden her personel kartı kendi düzenleme ve özlük çekmecesini, rol
  formunu ve davet düğmelerini taşıyordu; liste bir yönetim ekranına
  dönmüştü ve on kişide sayfa ekranın üç katı uzuyordu. Bunların hepsi
  artık personel detayında (/panel/hr/[id]); liste yalnızca kim kim,
  hangi durumda ve panele girebiliyor mu sorularını yanıtlıyor.

  Süzme adresle (?durum=, ?departman=, ?arama=): sunucuda yapılıyor, bağlantı
  paylaşılabiliyor ve sayfa yenilenince kaybolmuyor.

  2026-10: Prim Hesaplama/Prim Hesabı, Gizlilik Sözleşmeleri ve Personel
  Hareketleri ayrı sayfa olmaktan çıkıp personel detayına taşındı
  (finanstaki Müşteriler düzeni). Kurum geneli soruların cevabı listede
  kaldı: "Prim bakiyesi" ve "Gizlilik" sütunları, adın yanında çevrimiçi
  noktası — her biri eski sayfasının yetkisiyle.

  Görünüm (29.10.2026, kurum sahibinin isteği: personel detayıyla "aynı
  kalitede"): ad hücresinde baş harf rozeti ve çevrimiçi noktası, durum
  süzgeci segmentli, sağ sütun sekmeli kart (İstatistikler · Davetler ·
  Sorunlu). Eskiden bekleyen ve sorunlu davetler istatistiklerin altına
  ayrı kartlar olarak diziliyordu ve sorunlu davet sağ sütunun dibinde
  gözden kaçıyordu; artık sekme adında sayısıyla duruyor.

  10.12.2026 (İK sadeleştirme): sayfa "Personel" oldu, iki sekmesi var —
  Personel Listesi ve Departmanlar (eski /panel/hr/departmanlar buraya
  ?sekme=departmanlar ile yönleniyor). Liste CRM/Operasyon düzeninde:
  sıralanabilir başlık (?sirala=&yon=), satır sonunda kayıt menüsü
  ("Detayı aç"), satıra ilk tıklama personelin TAM SAYFA detayı; detaydaki
  "← Personel" ve tarayıcının geri düğmesi sekmeyi, aramayı, süzgeci,
  sıralamayı ve kaydırmayı geri getirir (crm/liste-donusu). Yeni personel
  ve yeni departman panelin sağ işlem çekmecesinde.

  10.12.2026 (İK mockup'ı): sayfa CRM/Operasyon'un ortak liste düzenine
  geçti — başlık + "Yeni personel" sağda, altında sekmeler, ortak süzgeç
  satırı (arama, departman, durum, "Filtreleri temizle") ve hemen tablo.
  Satırlar 50'şer, kaydırdıkça yükleniyor (crm/tablo/sonsuz-satirlar).
  Eskiden üstte on hücrelik özet şeridi ve sağda istatistik kartı vardı:
  sayıların hepsi Genel Bakış'ta duruyor, liste ekranın tamamını alıyor.
  Bekleyen ve sorunlu davetler "Davetler" çekmecesine taşındı (11.12.2026'dan beri başlıkta)
  (sayısıyla); işlevleri (bağlantı, iptal) aynı.
*/


const TZ = "Europe/Istanbul";
const shortDate = (value: string) => new Date(value).toLocaleDateString("tr-TR", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const inviteStatusTone: Record<string, string> = { failed: "danger" };

export default async function HrPage({ searchParams }: { searchParams: Promise<{ durum?: string; departman?: string; arama?: string; gizlilik?: string; eksik?: string; sekme?: string; sirala?: string; yon?: string }> }) {
  const q = await searchParams;
  if (q.sekme === "departmanlar") return <DepartmanlarBolumu sekmeler={<PersonelSekmeleri secili="departmanlar" />} />;
  const parametreler = personelParametreleri(q);
  const { durum, departman, arama } = parametreler;
  const b = await personelListesiBaglami(parametreler);
  /* Yetkisi olmayana süzgeç yok sayılır (personel-listesi.tsx); adres ve seçici de onu taşımasın. */
  const eksik = b.eksik;
  const eksikSecenekleri = EKSIK_SECENEKLERI.filter((s) => s.gerek === null || (s.gerek === "ikisi" ? b.canManageTeam && b.sozlesmeGorur : s.gerek === "erisim" ? b.canManageTeam : b.sozlesmeGorur));
  const { organization } = await getPanelContext();
  const organizationName = organization.display_name || organization.name;
  const { canManageTeam, departments, employees, siralama, sutunlar } = b;
  const { bekleyen: invitations, sorunlu: sorunluDavetler } = b.davetler;
  const ilkGrup = personelGrubu(b, 0);

  const adres = (ek: { sirala?: string; yon?: string }) => {
    const u = new URLSearchParams();
    if (durum) u.set("durum", durum);
    if (departman) u.set("departman", departman);
    if (arama) u.set("arama", arama);
    if (eksik) u.set("eksik", eksik);
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { u.set("sirala", sr); u.set("yon", ek.yon ?? (siralama?.artan === false ? "azalan" : "artan")); }
    const s = u.toString();
    return s ? `/panel/hr?${s}` : "/panel/hr";
  };
  const suzgecli = Boolean(durum || departman || arama || eksik);
  const gizli: [string, string][] = siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] : [];
  /* Süzgeç değişince kaydırdıkça yükleme baştan başlasın: anahtar adresin süzgeç kısmı. */
  const listeAnahtari = `${durum}|${departman}|${arama}|${eksik}|${siralama?.anahtar ?? ""}|${siralama?.artan ?? ""}`;
  const aktifSayisi = employees.filter((e) => e.employment_status === "active").length;

  // Düzenleme formuyla aynı bileşen (personel-formu.tsx); yeni kayıtta yalnızca etkin departmanlar.
  const employeeForm = <PersonelFormu action={createEmployee} departmanlar={departments.filter((item) => item.is_active)} />;
  const davetSayisi = invitations.length + sorunluDavetler.length;

  return <main className="talep cari ekip talepler teklifler liste-sayfa ik-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <h1>Personel</h1>
        <p className="ek-alt">{aktifSayisi} aktif personel{departments.length ? ` · ${departments.filter((d) => d.is_active).length} departman` : ""}{b.hareketGorur ? ` · ${b.cevrimiciSayisi} çevrimiçi` : ""}</p>
      </div>
      <div className="talep-bas-eylem">
        {canManageTeam ? <PanelDrawer triggerLabel="Yeni personel" yerlesim="sag" kicker="YENİ KAYIT" title="Yeni personel" description="Kimlik, görev ve iletişim bilgileri. Panel erişimi kayıttan sonra personel sayfasından verilir.">{employeeForm}</PanelDrawer> : null}
        {/* Davetler 11.12.2026'dan beri başlıkta görünür düğme; eskiden ⋯ menüsünün içindeydi ve ulaşmayan davet gözden kaçıyordu. */}
        {canManageTeam ? <PanelDrawer triggerLabel={davetSayisi ? `Davetler (${davetSayisi})` : "Davetler"} triggerClassName="panel-secondary" yerlesim="sag" kicker="PANEL ERİŞİMİ" title="Davetler" description="Bekleyen ve ulaşmayan panel davetleri. Personele panel erişimi personel sayfasından verilir.">
          {davetSayisi ? null : <p className="ek-bos-kucuk">Bekleyen ya da ulaşmayan davet yok. Personele panel erişimi, personel sayfasının “Erişim ve Yetkiler” sekmesinden verilir.</p>}
          {invitations.length ? <section className="ek-panel" aria-label="Bekleyen davetler">
            <h3 className="ek-panel-baslik">Bekleyen</h3>
            {invitations.length ? <>
              <p className="ek-not">Davet e-postası ulaşmadıysa giriş bağlantısını WhatsApp ya da e-postayla kendiniz gönderin.</p>
              <ul className="cari-hareketler ek-liste">
                {invitations.map((invite) => (
                  <li key={invite.id}>
                    <span className="cari-hareket-metin"><b title={invite.email}>{invite.email}</b><small>{roleNames[invite.role] ?? invite.role} · son gün {shortDate(invite.expires_at)}</small></span>
                    <span className="status-pill" data-tone={statusTone(invite.status)}>{DAVET_DURUM_ADLARI[invite.status] ?? invite.status}</span>
                    <PanelDrawer triggerLabel="Bağlantı" triggerClassName="panel-secondary ekip-baglanti" kicker="PANEL ERİŞİMİ" title={`${invite.email} için giriş bağlantısı`} description="Davet e-postası ulaşmadıysa bağlantıyı WhatsApp veya e-postayla kendiniz gönderin.">
                      <TeamInviteLink invitationId={invite.id} organizationName={organizationName} personName={null} email={invite.email} />
                    </PanelDrawer>
                  </li>
                ))}
              </ul>
            </> : null}
          </section> : null}
          {sorunluDavetler.length ? (
            <section className="ek-panel" aria-label="Sorunlu davetler">
              <h3 className="ek-panel-baslik">Ulaşmayan</h3>
              <p className="ek-not" data-tone="danger">Bu davetler kişiye ULAŞMADI. Adresi personel kartından düzeltip yeniden davet edin; gerekmiyorsa daveti iptal edin.</p>
              <ul className="cari-hareketler ek-liste">
                {sorunluDavetler.map((invite) => (
                  <li key={invite.id}>
                    <span className="cari-hareket-metin"><b title={invite.email}>{invite.email}</b><small title={invite.sebep}>{roleNames[invite.role] ?? invite.role} · {invite.sebep}</small></span>
                    <span className="status-pill" data-tone={inviteStatusTone[invite.status] ?? "warning"}>{DAVET_DURUM_ADLARI[invite.status] ?? invite.status}</span>
                    <form action={cancelInvitation}><input type="hidden" name="invitation_id" value={invite.id} /><button className="panel-secondary ekip-baglanti" type="submit">İptal et</button></form>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </PanelDrawer> : null}
        {canManageTeam ? <details className="os-menu talep-menu">
          <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
          <div className="os-menu-list" role="menu">
            <Link className="os-menu-item" href="/panel/hr?sekme=departmanlar" role="menuitem">Departmanları yönet</Link>
            <PanelDrawer triggerLabel="Yeni departman" triggerClassName="os-menu-item" yerlesim="sag" kicker="ORGANİZASYON" title="Yeni departman" description="Adında “Satış” ya da “Operasyon” geçen departmana o alanın müdür profili atanabilir.">
              <form className="panel-form kayit-formu" action={createDepartment}><label className="wide"><span>Departman adı<b className="req" aria-hidden="true">*</b></span><input name="name" required placeholder="Örn. Satış" /></label><label className="wide">Kısa kod<input name="code" maxLength={30} placeholder="Örn. SAT" /></label><CekmeceFormEylemi not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>Departmanı kaydet</CekmeceFormEylemi></form>
            </PanelDrawer>
          </div>
        </details> : null}
      </div>
    </header>

    <PersonelSekmeleri secili="liste" />

    <section className="panel-card talep-bilgi" aria-label="Personel listesi">
      <ListeSuzgeci
        eylem="/panel/hr"
        sekmeler={[]}
        gizli={gizli}
        ekSecimler={[
          { ad: "departman", etiket: "Departman", deger: departman, secenekler: [{ deger: "", etiket: "Tüm departmanlar" }, ...departments.map((d) => ({ deger: d.id, etiket: d.is_active ? d.name : `${d.name} (pasif)` })), { deger: DEPARTMANSIZ, etiket: "Departmansız" }] },
          { ad: "durum", etiket: "Çalışma durumu", deger: durum, secenekler: DURUM_SECENEKLERI },
          ...(eksikSecenekleri.length > 1 ? [{ ad: "eksik", etiket: "Eksikler", deger: eksik, secenekler: eksikSecenekleri.map(({ deger, etiket }) => ({ deger, etiket })) }] : []),
        ]}
        arama={{ ad: "arama", deger: arama, ipucu: "Ad, pozisyon, e-posta ara", etiket: "Personel ara" }}
        temizle={suzgecli ? (siralama ? `/panel/hr?sirala=${siralama.anahtar}&yon=${siralama.artan ? "artan" : "azalan"}` : "/panel/hr") : null}
      />

      {ilkGrup.satirlar.length ? (
        <div className="talep-tablo">
          <table className="crm-data-table" data-cols="team" data-tablo="ik_personel">
            <TabloBasligi sutunlar={sutunlar} siralama={siralama} siralamaAdresi={(k) => adres(sonrakiSiralama(siralama, k))} />
            <tbody>
              {ilkGrup.satirlar.map((s) => s.satir)}
              <SonsuzSatirlar key={listeAnahtari} yukle={personelleriYukle.bind(null, parametreler)} baslangicIdleri={ilkGrup.satirlar.map((s) => s.id)} devam={ilkGrup.devam} sutunSayisi={sutunlar.length + 2} birim="personel" />
            </tbody>
          </table>
          <SatirTiklama tamSayfa />
          {/* CRM tablolarının sütun menüsü (sağ tık, uzun basma, Enter / Shift+F10); katalog yetkiye göre süzülmüş geliyor. */}
          <TabloSutunlari tablo="ik_personel" katalog={b.katalog} baslangic={b.tercih} />
        </div>
      ) : (
        <div className="crm-empty-state talep-bos-kutu ek-bos">
          <span className="ek-bos-simge" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5" /></svg>
          </span>
          <h2>{employees.length ? "Eşleşen personel yok" : "Henüz personel kaydı yok"}</h2>
          <p>{employees.length ? "Aramayı veya süzgeci değiştirip yeniden deneyin." : canManageTeam ? "“Yeni personel” ile ilk kaydı ekleyin; ardından panele davet edebilirsiniz." : "Yöneticiniz personel ekledikçe burada görünecek."}</p>
          {employees.length ? <div className="crm-empty-actions"><Link className="panel-secondary" href="/panel/hr">Süzgeci temizle</Link></div> : null}
        </div>
      )}
    </section>
  </main>;
}
