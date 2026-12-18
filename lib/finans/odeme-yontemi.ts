/*
  Ödeme yöntemleri (08.12.2026). Tahsilat (account_entries.odeme_yontemi)
  ve tedarikçi ödemesi (tedarikci_odemeleri.odeme_yontemi) aynı listeyi
  kullanır; veritabanındaki check kısıtı da bu beş değer. Eskiden kurum
  tahsilatında yöntem hiç tutulmuyordu: geçmiş kayıtlar "—" görünür.
*/
export const ODEME_YONTEMLERI = ["havale_eft", "kredi_karti", "nakit", "cek_senet", "diger"] as const;
export type OdemeYontemi = (typeof ODEME_YONTEMLERI)[number];
export const ODEME_YONTEMI_ADI: Record<OdemeYontemi, string> = {
  havale_eft: "Banka havalesi / EFT",
  kredi_karti: "Kredi kartı",
  nakit: "Nakit",
  cek_senet: "Çek / senet",
  diger: "Diğer",
};
export const odemeYontemiMi = (v: unknown): v is OdemeYontemi => typeof v === "string" && (ODEME_YONTEMLERI as readonly string[]).includes(v);
export const odemeYontemiAdi = (v: string | null | undefined) => (v && odemeYontemiMi(v) ? ODEME_YONTEMI_ADI[v] : "—");
