export type LicenseStatus = "unlicensed" | "active" | "invalid" | "past_due" | "unknown";

/** Datos seguros para el panel: nunca incluye la key completa. */
export interface LicenseView {
  status: LicenseStatus;
  /** true = accesso Zyntra+ (activo o dentro del periodo de gracia). */
  zyntraPlus: boolean;
  reason: string | null;
  keyShort: string | null;
  customerId: string | null;
  benefitId: string | null;
  usage: number | null;
  limitUsage: number | null;
  validations: number | null;
  expiresAt: string | null;
  lastValidatedAt: string | null;
  graceUntil: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  checkoutUrl: string;
  instanceId: string;
  freePluginLimit: number;
  pluginWarnAt: number;
}

export interface LicenseActionResult {
  ok: boolean;
  error?: string;
  license: LicenseView;
}
