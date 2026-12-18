import { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { Kart } from "../../components/ui";
import { C } from "../../os/dil-baglami";
import { ParolaFormu, ProfilFormu } from "./formlar";
import "../hesap.css";

/*
  AYARLAR → HESABIM (17.12.2026). Profil ve parola tek yerde. Eskiden
  panelde kişinin kendi profil ekranı yoktu (adı İK kaydından geliyordu)
  ve parola yalnızca "Parolamı unuttum" e-postasıyla değişiyordu.
  Herkese açık: kişinin kendi hesabı, kurum yetkisi istemez. Kurumdaki
  personel kaydını değiştirmek yine hr.personel.yonet ister (actions.ts).
*/
export default async function HesabimSayfasi() {
  const { supabase, userId, membership, izin } = await getPanelContext();
  const [kim, profil, calisan] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("profiles").select("full_name,phone").eq("id", userId).maybeSingle(),
    supabase.from("hr_employees").select("full_name,job_title,phone").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle(),
  ]);
  if (profil.error) console.error("[hesabim] profil okunamadı", profil.error.message);
  if (calisan.error) console.error("[hesabim] personel kaydı okunamadı", calisan.error.message);
  const p = profil.data as { full_name: string | null; phone: string | null } | null;
  const c = calisan.data as { full_name: string | null; job_title: string | null; phone: string | null } | null;
  const email = kim.data?.user?.email ?? "";

  return (
    <div className="hsp" data-testid="hesabim">
      <div className="hsp-bas">
        <h2><C tr="Hesabım" en="My account" /></h2>
        <p><C tr="Profil bilgileriniz ve parolanız. Yalnızca sizin hesabınız; kurum ayarlarını değiştirmez." en="Your profile and password. Only your own account; it does not change organisation settings." /></p>
      </div>
      <Kart id="hsp-profil" baslik={<C tr="Profil" en="Profile" />}>
        <ProfilFormu
          okunamadi={Boolean(profil.error)}
          ad={formatPersonName(p?.full_name ?? c?.full_name ?? "") || ""}
          telefon={p?.phone ?? c?.phone ?? ""}
          email={email}
          unvan={c?.job_title ?? ""}
          kurumKaydi={c ? { ad: formatPersonName(c.full_name) || "", duzenler: izin("hr.personel.yonet") } : null}
        />
      </Kart>
      <Kart id="hsp-parola" baslik={<C tr="Parola" en="Password" />}>
        <ParolaFormu />
      </Kart>
    </div>
  );
}
