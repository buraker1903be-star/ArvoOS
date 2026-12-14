import { arvolabClient } from "@/lib/arvolab";

/*
  Ara paylaşımın ArvoLab istemcisi ve "ArvoLab'da yaz" adresi (14.12.2026).
  Canlıda köprünün kendi istemcisi ve tek tıkla geçiş rotası. Ayrı bir
  modül olmasının tek sebebi önizleme: orada bu modül
  scripts/onizleme/arvolab-ara-istemci.ts ile değişir ve ArvoLab'ın
  gerçek şemasını (migration'larıyla) kuran ikinci bir PGlite'a bağlanır.
  Köprünün öteki yolları (lisans, üye, kredi) önizlemede eskisi gibi
  "yapılandırılmamış" kalır.
*/
export const araPaylasimIstemcisi = () => arvolabClient();

export const arvolabYazmaAdresi = (calismaId: string) => `/panel/uygulama/arvolab?calisma=${calismaId}`;
