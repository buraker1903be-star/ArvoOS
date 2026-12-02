/*
  Düzenleme formlarındaki "Hizmet türü" alanı serbest metin kalıyor
  (eski kayıtta listede artık olmayan bir ad olabilir); kurumun listesi
  (Ayarlar → Hizmet türleri) yalnızca öneri olarak çıkıyor.
*/
/* `id`: aynı sayfada iki form (tam düzenleme + bölüm çekmecesi) varsa kimlikler çakışmasın. */
export function HizmetTuruOnerileri({ liste, id = "hizmet-turu-onerileri" }: { liste: string[]; id?: string }) {
  return <datalist id={id}>{liste.map((ad) => <option key={ad} value={ad} />)}</datalist>;
}
