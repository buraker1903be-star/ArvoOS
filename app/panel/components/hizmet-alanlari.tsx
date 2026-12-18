import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { OnayKutusu } from "@/app/panel/components/ui/onay-kutusu";
import type { HizmetAlani } from "@/lib/is-akisi";
import "./hizmet-alanlari.css";

/*
  HİZMETE ÖZEL ALANLAR VE AKIŞ UYARISI (13.12.2026). Yeni iş formu, CRM
  Talep Girişi ve Operasyona aktar çekmecesi aynı parçaları kullanır:
  eskiden alan girdisi yalnızca Yeni iş formundaydı, talepte hizmetin
  alanları hiç sorulmuyordu.
*/

/* Alan adı "alan_<kimlik>"; tür ve zorunluluk sunucuda yeniden denetlenir (alanYanitlariniOku). */
export function HizmetAlaniGirdisi({ alan }: { alan: HizmetAlani }) {
  const ad = `alan_${alan.id}`;
  const etiket = <span>{alan.etiket}{alan.zorunlu ? <b className="req" aria-hidden="true">*</b> : null}</span>;
  if (alan.tur === "onay") return <label className="wide hizmet-alani-onay"><OnayKutusu name={ad} value="on" required={alan.zorunlu} />{etiket}</label>;
  if (alan.tur === "tarih") return <label>{etiket}<TarihSecici name={ad} required={alan.zorunlu} /></label>;
  if (alan.tur === "secim") return <label>{etiket}<select name={ad} required={alan.zorunlu} defaultValue=""><option value="">Seçin</option>{alan.secenekler.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>;
  if (alan.tur === "sayi") return <label>{etiket}<input name={ad} inputMode="decimal" required={alan.zorunlu} autoComplete="off" /></label>;
  return <label className="wide">{etiket}<input name={ad} maxLength={300} required={alan.zorunlu} autoComplete="off" /></label>;
}

/*
  Hizmete bağlı akış yayımlanmamışsa: iş açılmaz (veritabanı da reddeder,
  20261213102346). Uyarı formun içinde ve gönder düğmesinin üstünde, çünkü
  kullanıcının "neden kilitli" sorusunun cevabı orada aranır.
*/
export function AkisUyarisi({ metin }: { metin: string }) {
  return <p className="wide akis-uyarisi" role="alert">{metin}</p>;
}
