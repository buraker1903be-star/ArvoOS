/*
  KİRACI ÜYELİĞİ: TİP VE ROL ADLARI — TEK KAYNAK (30.11.2026).

  Harita `app/panel/platform/kiraci-uyeleri.tsx` içinde, bir "use
  client" dosyasının içinde duruyordu. Müşteri çekmecesinin yeni
  Kullanıcılar sekmesi SUNUCUDA çiziliyor ve aynı adlara ihtiyacı var;
  o dosyadan almak koca bir istemci modülünü sunucu ağacına
  sürüklerdi, kopyalamak ise ikinci bir liste demekti — bu depo o
  tuzağı yeterince gördü (lib/kayit-etiketleri.ts aynı sebeple açıldı).

  `lib/role-permissions.ts`'teki PERMISSION_ROLES ile AYNI ŞEY DEĞİL:
  orası kiracının Yetkilendirme ekranında kısıtlayabildiği rolleri
  sayıyor, yani `owner` ve `viewer` orada bilerek yok. Burada konsolun
  gördüğü her rol var. Birim testi, kısıtlanabilir her rolün burada da
  karşılığı olduğunu sabitliyor: yeni bir rol eklenince konsol ham
  kodu ("operasyoncu") yazmasın.

  Karşılığı olmayan kod HAM gösteriliyor; uydurma bir ad, yanlış bir
  yetki izlenimi verir.
*/
export const KIRACI_ROL_ADI: Record<string, string> = {
  owner: "Kurum sahibi",
  admin: "Yönetici",
  manager: "Müdür",
  member: "Satış personeli",
  operasyoncu: "Operasyon personeli",
  viewer: "İzleyici",
};

export const kiraciRolAdi = (kod: string) => KIRACI_ROL_ADI[kod] ?? kod;

/*
  Konsolun gördüğü üyelik satırı. Tip, `KiraciUyeleri` bileşeninin
  ("use client") içindeydi ve onu okuyan sunucu modülü
  (`kiraci-uyeleri-oku`) o dosyaya bağlıydı. Tip derlemede siliniyor
  ama BAĞIMLILIK METİNDE KALIYOR: çekmecenin sunucu tarafı üyeleri
  okumaya başlayınca `npm run check:css` istemci bileşeninin
  sınıflarını (.fn-ic-tablo) müşteri listesi rotasında aradı ve rotaya
  girmeyen stil bildirdi. Denetim haklıydı — tipi saf bir modüle
  almak, o bağı hepten koparıyor.
*/
export type KiraciUyesi = {
  userId: string;
  name: string | null;
  email: string | null;
  role: string;
  active: boolean;
};
