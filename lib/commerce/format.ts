export function formatMoney(amountMinor?: number | null, currency = "PEN") {
  if (amountMinor == null) return "Precio no disponible";
  return new Intl.NumberFormat("es-PE", { style: "currency", currency }).format(amountMinor / 100);
}

export const TEST_CARDS = {
  success: "4242 4242 4242 4242",
  declined: "4000 0000 0000 0002",
  error: "4000 0000 0000 0119",
} as const;
