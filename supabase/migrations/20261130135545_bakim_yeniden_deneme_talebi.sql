/*
  YENİDEN DENEMEDE ALICIYI TALEP ET (30.11.2026).

  İlk hâlinde "Düşenleri yeniden dene" düşen satırları OKUYUP
  gönderiyordu. Yayımlamada bu güvenliydi — satır INSERT ile
  açılıyor ve benzersizlik kısıtı ikinci isteği eliyor — ama yeniden
  denemede satır ZATEN AÇIK: iki tıklama (ya da iki sekme) aynı
  listeyi okuyup aynı adrese iki posta gönderirdi. Kural "işin
  yeniden denenmesi yinelenen bildirim üretmesin" diyor.

  Karar tek bir UPDATE ... RETURNING'de veriliyor: satırı 'hata'dan
  'gonderiliyor'a çeviren kazanıyor, ikinci istek satır kilidinde
  bekliyor ve koşulu yeniden değerlendirince ('gonderiliyor' <>
  'hata') o satırı HİÇ almıyor. "Önce oku sonra yaz" iki istek
  arasında yarışırdı.

  BAYAT 'gonderiliyor' SATIRLARI DA ALINIYOR: gönderim ortasında
  düşen bir işlem satırı 'gonderiliyor'da bırakır ve o alıcı bir daha
  hiç denenmezdi. Eşik, eşzamanlı ikinci tıklamanın aynı satırı
  almasını engelleyecek kadar uzun (5 dakika).

  security definer: satırları yalnızca sunucu anahtarı yazıyor
  (RLS'te gönderimler için insert/update politikası bilerek yok).
*/
create or replace function public.bakim_gonderim_talebi(
  p_duyuru uuid,
  p_kanal text,
  p_bayat interval default interval '5 minutes'
)
returns table (hedef text, kurum_id uuid)
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.platform_bakim_gonderimleri g
     set durum = 'gonderiliyor', guncellendi = now()
   where g.duyuru_id = p_duyuru
     and g.kanal = p_kanal
     and (g.durum = 'hata' or (g.durum = 'gonderiliyor' and g.guncellendi < now() - p_bayat))
  returning g.hedef, g.kurum_id;
$$;

/* Postgres yeni fonksiyonu herkese açar; yalnızca sunucu anahtarı
   çağırabilmeli (AGENTS.md · her fonksiyonun ardından revoke). */
revoke all on function public.bakim_gonderim_talebi(uuid, text, interval) from public, anon, authenticated;
grant execute on function public.bakim_gonderim_talebi(uuid, text, interval) to service_role;
