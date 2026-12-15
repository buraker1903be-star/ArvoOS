/*
  PANELİN CSS YIĞINI (15.12.2026). Eskiden bu import'lar doğrudan
  app/panel/layout.tsx'teydi. Müşteri Takip Portalı'nın dosya ekranı
  (app/durum/[slug]/portal-dosya.tsx) panelin kartını, düğmesini, durum
  etiketini, çekmecesini ve tema değişkenlerini AYNEN kullanıyor; portal
  panel yerleşiminin dışında olduğu için yığını kendisi yüklemeli. İki
  ayrı liste tutulsaydı sıra bir gün ayrışır, portalda bir kural başka
  bir kuralı yenerdi. Sıra cascade'in kendisi: değiştirmeyin.
*/
import "./panel-tokens.css";
import "./panel.css";
import "./panel-ux.css";
import "./panel-page-system.css";
import "./panel-top-actions.css";
import "./sidebar-workspace-switcher.css";
import "./panel-mobile.css";
import "./panel-compact.css";
import "./panel-premium.css";
import "./panel-tables.css";
import "./yogunluk.css";
// Ham .status-pill yazan eski ekranlar da ortak etiket biçimine geçsin (DurumEtiketi bileşeni de import ediyor).
import "./components/ui/durum-etiketi.css";
import "./panel-motion.css";
import "./os-shell.css";
/* Konsolun ortak kontrol ailesi (kb-*): değişkenleri .os-root.os-konsol
   altında, yani yalnızca Yönetim Merkezi'nde. Burada import ediliyor ki
   panelin cascade sırası tek yerden okunabilsin — bileşenler de kendi
   CSS'ini import ediyor (rota denetimi için gerekli). */
import "./konsol-bilesen.css";
import "./panel-ui.css";
// Telefonda uygulama gibi: yalnızca ≤760px kuralları (masaüstüne dokunmaz).
import "./mobil-uygulama.css";
/* Müşteri panelinin düğme standardı: eski düğme sınıfları ortak bileşenin değerlerine bağlı (gerekçe dosyada). */
import "./components/ui/dugme-standardi.css";
