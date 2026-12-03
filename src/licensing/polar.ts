import { env } from "../server/env.js";
import { ZYNTRA_PLUS } from "./constants.js";

/**
 * Endpoints "customer portal" de Polar: sin autenticación, pensados para
 * clientes públicos. Solo necesitan la key + organization_id. Evitamos guardar
 * un PAT con scope license_keys:write en cada instalación self-hosted.
 */
const API = (env.POLAR_API_BASE || "https://api.polar.sh").replace(/\/+$/, "");
const VERSION = "2026-10";
const TIMEOUT_MS = 12000;

export interface PolarResult {
  ok: boolean;
  status: number;
  error: string | null;
  info: PolarKeyInfo;
}

export interface PolarKeyInfo {
  activationId: string | null;
  keyId: string | null;
  customerId: string | null;
  benefitId: string | null;
  status: string | null;
  usage: number | null;
  limitUsage: number | null;
  validations: number | null;
  expiresAt: Date | null;
}

const EMPTY_INFO: PolarKeyInfo = {
  activationId: null,
  keyId: null,
  customerId: null,
  benefitId: null,
  status: null,
  usage: null,
  limitUsage: null,
  validations: null,
  expiresAt: null,
};

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function date(value: unknown): Date | null {
  const s = str(value);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function detailOf(data: Record<string, unknown>, status: number): string {
  const detail = data.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const msg = detail
      .map((d) => (typeof d === "string" ? d : str(obj(d).msg)))
      .filter(Boolean)
      .join("; ");
    if (msg) return msg;
  }
  return str(data.error) ?? `HTTP ${status}`;
}

function parseInfo(data: Record<string, unknown>, kind: "validate" | "activate"): PolarKeyInfo {
  const lk = kind === "activate" ? obj(data.license_key) : data;
  const activation = obj(data.activation);
  return {
    activationId: kind === "activate" ? str(data.id) : str(activation.id),
    keyId: str(lk.id),
    customerId: str(lk.customer_id),
    benefitId: str(lk.benefit_id),
    status: str(lk.status),
    usage: num(lk.usage),
    limitUsage: num(lk.limit_usage),
    validations: num(lk.validations),
    expiresAt: date(lk.expires_at),
  };
}

async function post(path: string, body: Record<string, unknown>, kind: "validate" | "activate" | "deactivate"): Promise<PolarResult> {
  try {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "Polar-Version": VERSION,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = obj(await res.json().catch(() => null));
    const ok = res.status >= 200 && res.status < 300;
    return {
      ok,
      status: res.status,
      error: ok ? null : detailOf(data, res.status),
      info: kind === "deactivate" ? EMPTY_INFO : parseInfo(data, kind),
    };
  } catch (e) {
    return { ok: false, status: 0, error: `Polar no responde: ${String(e)}`, info: EMPTY_INFO };
  }
}

const base = () => ({
  key: "", // rellenado por cada función
  organization_id: ZYNTRA_PLUS.organizationId,
  benefit_id: ZYNTRA_PLUS.benefitId,
});

export function validateLicenseKey(key: string, activationId?: string | null): Promise<PolarResult> {
  return post(
    "/v1/customer-portal/license-keys/validate",
    {
      ...base(),
      key,
      ...(activationId ? { activation_id: activationId } : {}),
    },
    "validate",
  );
}

export function activateLicenseKey(key: string, label: string): Promise<PolarResult> {
  return post("/v1/customer-portal/license-keys/activate", { ...base(), key, label }, "activate");
}

export function deactivateLicenseKey(key: string, activationId: string): Promise<PolarResult> {
  return post(
    "/v1/customer-portal/license-keys/deactivate",
    { ...base(), key, activation_id: activationId },
    "deactivate",
  );
}

/** Errores que significan "sin acceso" (no reintentar). Red/5xx = transitorio. */
export function isDefinitiveDenial(result: PolarResult): boolean {
  return [400, 403, 404].includes(result.status);
}
