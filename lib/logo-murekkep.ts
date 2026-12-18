import { readFile } from "node:fs/promises";
import path from "node:path";
import { logoAdresiUygunMu } from "@/lib/posta-imza";
import { murekkepOrani, type MurekkepKutusu } from "@/lib/logo-murekkep-yerlesimi";

/*
  LOGONUN GÖRÜNÜR ALANI (18.12.2026).

  Kurumların yüklediği logo dosyası çoğu zaman logodan büyük bir tuval:
  AkademikMerkez'in renkli logosu 1920×1080'lik bir PNG, yazı tuvalin
  ortasında ince bir şerit ve üstü/altı saydam. Tarayıcı görselin
  TAMAMINI kutuya sığdırdığı için 44 px yüksekliğindeki kutuda logo
  78×44 çiziliyor, yazının kendisi ~15 px kalıyordu; formun sol
  kenarıyla da hizalanmıyordu (soldaki saydam boşluk yüzünden içeride
  başlıyordu). Dosyayı değiştirmek kurum verisine dokunmak olurdu; onun
  yerine boşluğun dışındaki alan (mürekkep kutusu) sunucuda bir kez
  ölçülüyor ve çizim o alana göre kuruluyor (KurumLogosu).

  Ölçüm sharp'ın trim'i: sol üst pikselin rengini zemin sayıp kenarlardan
  o renkteki satır ve sütunları atıyor — saydam tuval de beyaz zeminli
  JPEG de aynı yoldan kırpılıyor.

  SINIRLAR. Adres kurum ayarlarından geliyor ve sunucu onu İNDİRİYOR;
  posta imzasındaki logo indirmesiyle aynı kural (logoAdresiUygunMu:
  yalnızca https ve genel alan adları; yönlendirme izlenmiyor), üstüne
  süre ve boyut sınırı. Veri adresi (önizleme tohumu) ve sitenin kendi
  yolu (public/) yerelde okunuyor. Ölçülemeyen logo eskisi gibi
  object-fit: contain ile çiziliyor; giriş hiçbir koşulda logoyu
  beklemiyor ya da düşmüyor.

  Sonuç süreç belleğinde bir saat tutuluyor (başarısız ölçüm beş
  dakika): giriş ekranı ve panel her istekte aynı logoyu çiziyor,
  logo değişince adres de değişiyor (depo yolu zaman damgalı).
*/

const OMUR_MS = 60 * 60 * 1000;
const HATA_OMRU_MS = 5 * 60 * 1000;
const EN_FAZLA_BAYT = 5 * 1024 * 1024;
const BELLEK_TAVANI = 200;

const bellek = new Map<string, { kutu: MurekkepKutusu | null; bitis: number }>();

async function baytlariOku(adres: string): Promise<Buffer | null> {
  const veri = /^data:image\/(png|jpeg|webp|svg\+xml);base64,(.+)$/i.exec(adres);
  if (veri) return Buffer.from(veri[2], "base64");
  if (adres.startsWith("/") && !adres.startsWith("//")) {
    /* Sitenin kendi dosyası: public/ dışına çıkan yol okunmaz. */
    const kok = path.join(process.cwd(), "public");
    const dosya = path.normalize(path.join(kok, decodeURIComponent(adres.split(/[?#]/)[0])));
    if (!dosya.startsWith(kok + path.sep)) return null;
    return readFile(dosya).catch(() => null);
  }
  if (!logoAdresiUygunMu(adres)) return null;
  const yanit = await fetch(adres, { redirect: "manual", signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (!yanit?.ok) return null;
  const boy = Number(yanit.headers.get("content-length") ?? 0);
  if (boy > EN_FAZLA_BAYT) return null;
  const tampon = Buffer.from(await yanit.arrayBuffer());
  return tampon.length > EN_FAZLA_BAYT ? null : tampon;
}

async function olc(adres: string): Promise<MurekkepKutusu | null> {
  const bayt = await baytlariOku(adres);
  if (!bayt) return null;
  const { default: sharp } = await import("sharp");
  const gorsel = sharp(bayt, { limitInputPixels: 40_000_000 });
  const ust = await gorsel.metadata();
  if (!ust.width || !ust.height) return null;
  const { info } = await sharp(bayt, { limitInputPixels: 40_000_000 }).trim({ threshold: 12 }).toBuffer({ resolveWithObject: true });
  return murekkepOrani({
    en: ust.width,
    boy: ust.height,
    x: -(info.trimOffsetLeft ?? 0),
    y: -(info.trimOffsetTop ?? 0),
    w: info.width,
    h: info.height,
  });
}

/** Logonun mürekkep kutusu (tuvale oranla); ölçülemezse null. Hata fırlatmaz. */
export async function logoMurekkepKutusu(adres: string | null | undefined): Promise<MurekkepKutusu | null> {
  if (!adres) return null;
  const simdi = Date.now();
  const kayit = bellek.get(adres);
  if (kayit && kayit.bitis > simdi) return kayit.kutu;
  const kutu = await olc(adres).catch(() => null);
  if (bellek.size >= BELLEK_TAVANI) bellek.delete(bellek.keys().next().value as string);
  bellek.set(adres, { kutu, bitis: simdi + (kutu ? OMUR_MS : HATA_OMRU_MS) });
  return kutu;
}
