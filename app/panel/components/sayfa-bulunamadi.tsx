import Link from "next/link";
import "./sayfa-bulunamadi.css";

/*
  ARALIK DIŞI SAYFA (13.12.2026).

  Listenin olmayan bir sayfası istendiğinde (yer imi, eski bağlantı,
  liste arada kısaldı) veritabanı satır değil PGRST103 döndürüyor.
  Eskiden sayfa `redirect()` ile ilk sayfaya gönderiyordu; panelin
  Suspense sınırı (app/panel/loading.tsx) yüzünden bu yönlendirme akışın
  içinde gidiyor ve doğrudan açılışta/yenilemede React #310 ile "This
  page couldn't load" bırakıyordu (önizlemede ölçüldü:
  ~/kanit/arvoos-346/aralik-disi). Artık sayfa yerinde kalıyor, durumu
  söylüyor ve kullanıcı ilk sayfaya kendisi dönüyor.

  `ilkSayfa` lib/liste-sayfalama → sayfasizAdres ile kurulur: yalnızca
  `sayfa` düşer, süzgeçler ve sıralama korunur.
*/
export function SayfaBulunamadi({ ilkSayfa }: { ilkSayfa: string }) {
  return (
    <div className="sayfa-bulunamadi" role="status">
      <h2>Bu sayfa bulunamadı</h2>
      <p>İstediğiniz sayfa listenin sonunu aşıyor; liste bu arada kısalmış olabilir. Süzgeçleriniz ve sıralamanız korunarak ilk sayfaya dönebilirsiniz.</p>
      <div className="sayfa-bulunamadi-eylem">
        <Link className="panel-primary" href={ilkSayfa}>İlk sayfaya dön</Link>
      </div>
    </div>
  );
}
