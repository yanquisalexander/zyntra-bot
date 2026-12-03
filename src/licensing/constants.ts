/**
 * Identidad del producto Zyntra+ en Polar. Va en código (no en env) porque
 * define el producto oficial: un self-hoster puede parchearlo, y eso se acepta.
 * Polar valida la suscripción; los entitlements los define este repositorio.
 */
export const ZYNTRA_PLUS = {
  organizationId: "79a8ae1e-fb71-4fb1-a5e1-d309d407f357",
  productId: "c55ffdb0-e33b-4f5e-adf8-fdca00f6992a",
  benefitId: "6a882313-c614-4ea3-b581-add0c1b70c79",
  checkoutUrl: "https://buy.polar.sh/polar_cl_TnxvR499MAKeyO08QTULwe4fNYg6WM2XwWISz3xco9p",
} as const;

/** Plan gratis: plugins no-core habilitados. Core siempre permitidos. */
export const FREE_PLUGIN_LIMIT = 25;
export const PLUGIN_WARN_AT = 20;

/** Dev Mode + /metrics también son Zyntra+. */
export const ZYNTRA_PLUS_FEATURES = [
  "Métricas de plugins y consumo del proceso",
  "Plugins ilimitados (gratis: 25 no-core)",
  "Acceso anticipado a mejoras del panel",
] as const;
