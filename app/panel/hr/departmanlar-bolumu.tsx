import Link from "next/link";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { departmanTipi } from "@/lib/departman-kurali";
import { PanelDrawer } from "../components/panel-drawer";
import { ConfirmDeleteButton } from "../accounts/confirm-delete-button";
import { createDepartment, deleteDepartment, updateDepartment } from "./actions";
import { CekmeceFormEylemi } from "../components/cekmece-form-eylemi";
import { DurumEtiketi } from "../components/ui";
import { MobilSatir } from "../crm/table-cells";
import { DEPARTMANSIZ } from "./personel-listesi";
import "../crm/crm.css";
import "../components/kayit-formu.css";
import "../crm/kayit-detay/kayit-detay.css";
import "./hr.css";
import "./departmanlar/departmanlar.css";

/*
  DEPARTMANLAR (29.10.2026, kurum sahibinin isteği). Eskiden departman
  yalnızca personel listesinin "⋯" menüsünden AÇILABİLİYORDU: adını
  düzeltmek, kodunu değiştirmek, kullanılmayanı kapatmak ya da silmek
  için hiçbir yer yoktu ve kaç kişinin nerede olduğu ancak listeyi
  departmana süzerek görülüyordu.

  Her departman bir kart: tür (adın taşıdığı yetki anlamı, lib/
  departman-kurali), aktif/izinli sayısı, baş harfleriyle ilk kişiler,
  personele geçiş, düzenle ve — içi boşsa — sil. Departmansız personel
  ayrı kartta, çünkü onlar müdür profillerinin dışında kalıyor.

  Okuma herkese açık (RLS: kurum üyesi okur); düzenleme hr.personel.yonet,
  işlem tarafında da (actions.ts → hrContext) soruluyor.

  10.12.2026: ayrı menü öğesi olmaktan çıkıp Personel sayfasının
  "Departmanlar" sekmesi oldu (/panel/hr?sekme=departmanlar; eski adres
  yönlendiriyor). Ekleme ve düzenleme sağ işlem çekmecesinde, panelin
  ortak eylem satırıyla (Vazgeç + Kaydet).

  11.12.2026: kartlar kompakt tabloya döndü (Departman, Kod, Durum,
  Aktif, İzinli, Ayrılan + satır menüsü). Eskiden her departman bir
  karttı; on departmanda ekran üç kat uzuyordu ve sayılar karşılaştırma
  yapılamayacak kadar dağınıktı. "Personeli gör" listeyi o departmanın
  süzgeciyle açar; Departmansız satırı da kendi süzgecine
  (?departman=yok) gider — eskiden süzgeçsiz listeye gidiyordu.
*/

type Departman = { id: string; name: string; code: string | null; is_active: boolean };
type Personel = { id: string; full_name: string; department_id: string | null; employment_status: string };

const CALISAN = ["active", "on_leave"];

export async function DepartmanlarBolumu({ sekmeler }: { sekmeler: React.ReactNode }) {
  const { supabase, membership, modules, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  const duzenler = izin("hr.personel.yonet");
  const org = membership.organization_id;

  const [{ data: dVeri, error: dHata }, { data: pVeri, error: pHata }] = await Promise.all([
    supabase.from("hr_departments").select("id,name,code,is_active").eq("organization_id", org).order("name"),
    supabase.from("hr_employees").select("id,full_name,department_id,employment_status").eq("organization_id", org).order("full_name"),
  ]);
  if (dHata) throw new Error("Departmanlar okunamadı: " + dHata.message);
  if (pHata) throw new Error("Personel okunamadı: " + pHata.message);
  const departmanlar = (dVeri ?? []) as Departman[];
  const personel = (pVeri ?? []) as Personel[];
  const bilinen = new Set(departmanlar.map((d) => d.id));
  const uyeler = (id: string | null) => personel.filter((p) => (id ? p.department_id === id : !p.department_id || !bilinen.has(p.department_id)));
  const calisanlar = personel.filter((p) => CALISAN.includes(p.employment_status));
  const departmansiz = uyeler(null).filter((p) => CALISAN.includes(p.employment_status));
  const aktifDepartman = departmanlar.filter((d) => d.is_active).length;

  const formu = (d?: Departman) => (
    <form className="panel-form kayit-formu pf-form" action={d ? updateDepartment : createDepartment}>
      {d ? <input type="hidden" name="department_id" value={d.id} /> : null}
      <label className="wide"><span>Departman adı<b className="req" aria-hidden="true">*</b></span><input name="name" required minLength={2} maxLength={120} defaultValue={d?.name ?? ""} placeholder="Örn. Satış" /></label>
      <label className="wide">Kısa kod<input name="code" maxLength={30} defaultValue={d?.code ?? ""} placeholder="Örn. SAT" /></label>
      {d ? <>
        <p className="wide pf-etiket">Durum</p>
        <div className="wide pf-secenek dp-iki" role="radiogroup" aria-label="Durum">
          <label><input type="radio" name="is_active" value="1" defaultChecked={d.is_active} /><span>Aktif</span></label>
          <label><input type="radio" name="is_active" value="0" defaultChecked={!d.is_active} /><span>Pasif</span></label>
        </div>
      </> : null}
      <p className="wide kayit-formu-not">Adı yetki taşır: “Satış” ya da “Operasyon” geçen departmana o alanın müdür profili uygulanabilir; “Yönetim” ile başlayan departmandaki aktif personel Kurum Sahibi yetkisiyle çalışır.{d ? " Pasif departman yeni personel formunda listelenmez; içindeki personel yerinde kalır." : ""}</p>
      <CekmeceFormEylemi not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>{d ? "Değişiklikleri kaydet" : "Departmanı kaydet"}</CekmeceFormEylemi>
    </form>
  );

  return (
    <main className="talep cari liste-sayfa dp ik-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <h1>Personel</h1>
          <p className="ek-alt">{aktifDepartman} aktif departman · {calisanlar.length} çalışan personel{departmansiz.length ? ` · ${departmansiz.length} departmansız` : ""}</p>
        </div>
        <div className="talep-bas-eylem">
          {duzenler ? <PanelDrawer triggerLabel="Yeni departman" yerlesim="sag" kicker="ORGANİZASYON" title="Yeni departman" description="Ad ve isteğe bağlı kısa kod. Personel, personel formundan departmana atanır.">{formu()}</PanelDrawer> : null}
        </div>
      </header>

      {sekmeler}

      <section className="panel-card talep-bilgi" aria-label="Departmanlar">
        {departmanlar.length || departmansiz.length ? (
          <div className="talep-tablo">
            <table className="crm-data-table dp-tablo">
              <thead>
                <tr>
                  <th scope="col">Departman</th>
                  <th scope="col">Kod</th>
                  <th scope="col">Durum</th>
                  <th scope="col" className="dp-sayi">Aktif</th>
                  <th scope="col" className="dp-sayi">İzinli</th>
                  <th scope="col" className="dp-sayi" title="Ayrılan ya da pasif">Ayrılan</th>
                  <th scope="col" className="crm-table-actions"><span className="sr-only">İşlemler</span></th>
                </tr>
              </thead>
              <tbody>
                {departmanlar.map((d) => {
                  const hepsi = uyeler(d.id);
                  const aktif = hepsi.filter((p) => p.employment_status === "active").length;
                  const izinli = hepsi.filter((p) => p.employment_status === "on_leave").length;
                  const ayrilan = hepsi.length - aktif - izinli;
                  const tip = departmanTipi(d.name);
                  const liste = `/panel/hr?departman=${d.id}`;
                  return (
                    <tr key={d.id} className={d.is_active ? undefined : "is-pasif"}>
                      <td data-label="Departman"><Link className="crm-row-link" href={liste}><span className="crm-table-title">{d.name}</span><span className="crm-table-sub">{tip.etiket}</span></Link></td>
                      <td data-label="Kod">{d.code ? <span className="crm-table-title">{d.code}</span> : <span className="crm-table-sub">—</span>}</td>
                      <td data-label="Durum"><DurumEtiketi ton={d.is_active ? "success" : "neutral"}>{d.is_active ? "Aktif" : "Pasif"}</DurumEtiketi></td>
                      <td data-label="Aktif" className="dp-sayi">{aktif}</td>
                      <td data-label="İzinli" className="dp-sayi">{izinli}</td>
                      <td data-label="Ayrılan" className="dp-sayi">{ayrilan}</td>
                      <td className="crm-table-actions">
                        <details className="os-menu talep-menu">
                          <summary className="panel-secondary" aria-label={`${d.name} için işlemler`}>⋯</summary>
                          <div className="os-menu-list" role="menu">
                            <Link className="os-menu-item" href={liste} role="menuitem">Personeli gör</Link>
                            {duzenler ? <PanelDrawer triggerLabel="Düzenle" triggerClassName="os-menu-item" yerlesim="sag" kicker="ORGANİZASYON" title={`${d.name} departmanını düzenle`} description="Ad, kod ve durum.">{formu(d)}</PanelDrawer> : null}
                            {duzenler && !hepsi.length ? (
                              <form action={deleteDepartment}>
                                <input type="hidden" name="department_id" value={d.id} />
                                <ConfirmDeleteButton label="Departmanı sil" confirmMessage={`${d.name} departmanını silmek istediğinize emin misiniz?`} />
                              </form>
                            ) : null}
                          </div>
                        </details>
                      </td>
                      <MobilSatir href={liste} baslik={d.name} durum={d.is_active ? null : { etiket: "Pasif", ton: "neutral" }}
                        alt={[d.code ? `Kod ${d.code}` : null, tip.etiket]}
                        isaretler={[{ metin: `${aktif} aktif`, ton: "basari" }, izinli ? { metin: `${izinli} izinli`, ton: "uyari" } : null, ayrilan ? { metin: `${ayrilan} ayrılan`, ton: "sessiz" } : null]} />
                    </tr>
                  );
                })}
                {departmansiz.length ? (
                  <tr className="dp-departmansiz">
                    <td data-label="Departman"><Link className="crm-row-link" href={`/panel/hr?departman=${DEPARTMANSIZ}`}><span className="crm-table-title">Departmansız</span><span className="crm-table-sub">Müdür profili uygulanamaz; personel formundan departman seçin</span></Link></td>
                    <td data-label="Kod"><span className="crm-table-sub">—</span></td>
                    <td data-label="Durum"><DurumEtiketi ton="warning">Atanmamış</DurumEtiketi></td>
                    <td data-label="Aktif" className="dp-sayi">{departmansiz.filter((p) => p.employment_status === "active").length}</td>
                    <td data-label="İzinli" className="dp-sayi">{departmansiz.filter((p) => p.employment_status === "on_leave").length}</td>
                    <td data-label="Ayrılan" className="dp-sayi">—</td>
                    <td className="crm-table-actions"><Link className="panel-secondary" href={`/panel/hr?departman=${DEPARTMANSIZ}`} aria-label="Departmansız personeli gör">Gör</Link></td>
                    <MobilSatir href={`/panel/hr?departman=${DEPARTMANSIZ}`} baslik="Departmansız" durum={{ etiket: `${departmansiz.length} kişi`, ton: "warning" }}
                      alt={["Personel formundan departman seçin"]} />
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="crm-empty-state talep-bos-kutu ek-bos">
            <span className="ek-bos-simge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
            </span>
            <h2>Henüz departman yok</h2>
            <p>{duzenler ? "“Yeni departman” ile ilk departmanı açın; örneğin Satış, Operasyon, Yönetim." : "Yöneticiniz departman açtıkça burada görünecek."}</p>
          </div>
        )}
      </section>
    </main>
  );
}
