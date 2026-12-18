import { redirect } from "next/navigation";
import { arsivListeAdresi } from "@/lib/arsiv-adresleri";

/*
  /panel/arsiv kendi başına bir ekran değil: menüdeki "Arşiv" girdisi
  kişinin erişebildiği ilk alt sayfaya bağlanıyor (os-bolumler.ts
  arsivBolumleri). Adres elle yazılırsa next.config redirects() gerçek
  307 ile Teklifler'e indiriyor; bu yönlendirme yalnızca yedek (panel
  içi geçişte sayfadaki redirect sorunsuz çalışıyor).
*/
export default function ArsivKoku() {
  redirect(arsivListeAdresi("proposal"));
}
