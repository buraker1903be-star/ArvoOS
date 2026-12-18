/*
  "GERİ DÖNEN MÜŞTERİ" OTOMATİK NOTU (30.11.2026, kurum sahibinin kararı, #349).

  Saf modül; testi tests/unit/geri-donen-musteri-notu.test.ts.

  Yeni talebin telefonu geçmiş bir kayıtla eşleşince talebe kurum içi
  bir not düşülüyor (customer-history-query.ts → noteReturningCustomer).
  Not ARTIK YALNIZCA bu sabit metni taşır.

  Eskiden not geçmişin özetini yazıyordu: kaç teklif/sözleşme/iş/talep,
  son beş kaydın başlığı, durumu, tarihi ve temsilci adı. Not
  crm_internal_comments'e yazılıyor ve o tabloyu TALEBE ERİŞEBİLEN
  herkes okuyor (private.arvo_yorum_erisimi): yani notu yazanın yetkisi
  değil, talebin kime atandığı belirleyici. Yönetici talebi girip
  kısıtlı bir satışçıya atadığında — ya da talep sonradan başka bir
  satışçıya devredildiğinde — satışçı, kendi açamadığı kayıtların
  sayısını, başlığını ve temsilci adını nottan okuyordu. Notun metni
  yazıldığı anda donuyor; okuyanın değişen yetkisine uyamaz.

  Ayrıntı artık yalnızca okuyanın yetkisiyle HER AÇILIŞTA yeniden
  hesaplanan geçmiş kartında ("Müşterinin diğer kayıtları").
  Notun işi tek bir sinyal: bu müşteri geri döndü.
*/
export const GERI_DONEN_MUSTERI_NOTU = "Geri dönen müşteri";
