import { v7 as uuidv7 } from "uuid";
import { getDb } from "../db/client.js";
import { licenses } from "../db/schema.js";
import { env } from "../server/env.js";
import { logger } from "../plugins/logger.js";
import { FREE_PLUGIN_LIMIT, PLUGIN_WARN_AT, ZYNTRA_PLUS } from "./constants.js";
import { decryptSecret, encryptSecret } from "./crypto.js";
import {
  activateLicenseKey,
  deactivateLicenseKey,
  isDefinitiveDenial,
  validateLicenseKey,
  type PolarKeyInfo,
  type PolarResult,
} from "./polar.js";
import type { LicenseActionResult, LicenseStatus, LicenseView } from "./types.js";

type Row = typeof licenses.$inferSelect;
type Patch = Partial<Row> & { instanceId: string };

let cached: LicenseView | null = null;
let memoryInstanceId: string | null = null;

function fallbackInstanceId(): string {
  memoryInstanceId ??= uuidv7();
  return memoryInstanceId;
}

function clean(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
}

async function getRow(): Promise<Row | null> {
  try {
    const rows = await getDb().select().from(licenses).limit(1);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function getInstanceId(): Promise<string> {
  const row = await getRow();
  if (row) return row.instanceId;
  const instanceId = uuidv7();
  try {
    await getDb().insert(licenses).values({ instanceId, status: "unlicensed" } as never);
    return instanceId;
  } catch {
    return fallbackInstanceId();
  }
}

async function upsert(patch: Patch): Promise<void> {
  const values = clean({ ...patch, updatedAt: new Date() });
  try {
    await getDb().insert(licenses).values(values as never).onConflictDoUpdate({
      target: licenses.instanceId,
      set: values as never,
    });
  } catch (e) {
    logger.warn("licensing", `no se pudo guardar la licencia: ${String(e)}`);
  }
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function derive(row: Row | null): { status: LicenseStatus; zyntraPlus: boolean; reason: string | null } {
  const now = Date.now();
  if (!row?.keyCipher) {
    return { status: "unlicensed", zyntraPlus: false, reason: "Sin licencia Zyntra+." };
  }
  const status = (["active", "invalid", "past_due"].includes(row.status ?? "")
    ? row.status
    : "unknown") as LicenseStatus;
  if (status === "active") return { status, zyntraPlus: true, reason: null };

  const inGrace = !!row.graceUntil && row.graceUntil.getTime() > now;
  if (inGrace) {
    return {
      status,
      zyntraPlus: true,
      reason: `Licencia no válida: acceso de cortesía hasta ${row.graceUntil!.toLocaleString("es")}.`,
    };
  }
  return {
    status,
    zyntraPlus: false,
    reason: row.reason ?? "Licencia Zyntra+ no válida o caducada.",
  };
}

/** Cache en memoria: los gates de features la leen sin tocar la DB. */
export async function getLicenseView(): Promise<LicenseView> {
  const row = await getRow();
  const state = derive(row);
  cached = {
    status: state.status,
    zyntraPlus: state.zyntraPlus,
    reason: state.reason,
    keyShort: row?.keyShort ?? null,
    customerId: row?.customerId ?? null,
    benefitId: row?.benefitId ?? null,
    usage: row?.usage ?? null,
    limitUsage: row?.limitUsage ?? null,
    validations: row?.validations ?? null,
    expiresAt: iso(row?.expiresAt),
    lastValidatedAt: iso(row?.lastValidatedAt),
    graceUntil: iso(row?.graceUntil),
    lastCheckedAt: iso(row?.lastCheckedAt),
    lastError: row?.lastError ?? null,
    checkoutUrl: ZYNTRA_PLUS.checkoutUrl,
    instanceId: row?.instanceId ?? fallbackInstanceId(),
    freePluginLimit: FREE_PLUGIN_LIMIT,
    pluginWarnAt: PLUGIN_WARN_AT,
  };
  return cached;
}

/** Sincronizado: el estado se refresca al arrancar y en cada llamada a /api/license. */
export function isZyntraPlus(): boolean {
  return cached?.zyntraPlus ?? false;
}

function infoPatch(info: PolarKeyInfo, row: Row | null): Partial<Row> {
  return {
    status: "active",
    reason: null,
    customerId: info.customerId ?? row?.customerId ?? null,
    benefitId: info.benefitId ?? row?.benefitId ?? ZYNTRA_PLUS.benefitId,
    organizationId: ZYNTRA_PLUS.organizationId,
    activationId: info.activationId ?? row?.activationId ?? null,
    usage: info.usage,
    limitUsage: info.limitUsage,
    validations: info.validations,
    expiresAt: info.expiresAt,
    failureSince: null,
    graceUntil: null,
    lastValidatedAt: new Date(),
    lastError: null,
  };
}

function denialPatch(message: string, row: Row | null): Partial<Row> {
  const now = new Date();
  return {
    status: "invalid",
    reason: message,
    failureSince: row?.failureSince ?? now,
    graceUntil: row?.graceUntil ?? new Date(now.getTime() + env.LICENSE_GRACE_HOURS * 3600_000),
    lastCheckedAt: now,
    lastError: message,
  };
}

async function saveValid(key: string, info: PolarKeyInfo, row: Row | null, instanceId: string): Promise<LicenseView> {
  // Si se canjea una key nueva, libera el slot de la anterior.
  if (row?.activationId && row.keyCipher) {
    const oldKey = decryptSecret(row.keyCipher);
    if (oldKey && oldKey !== key) {
      await deactivateLicenseKey(oldKey, row.activationId).catch(() => undefined);
    }
  }
  await upsert({
    instanceId,
    keyCipher: encryptSecret(key),
    keyShort: `XXXX-${key.slice(-4)}`,
    ...infoPatch(info, row),
    lastCheckedAt: new Date(),
  });
  return getLicenseView();
}

export interface RedeemResult extends LicenseActionResult {}

export async function redeemLicense(rawKey: string): Promise<RedeemResult> {
  const view = await getLicenseView();
  const key = (rawKey ?? "").trim();
  if (!key || key.length < 8) {
    return { ok: false, error: "Pega una license key válida de Polar.", license: view };
  }

  const first = await validateLicenseKey(key);
  if (first.ok) {
    const row = await getRow();
    return { ok: true, license: await saveValid(key, first.info, row, view.instanceId) };
  }

  if (isDefinitiveDenial(first)) {
    // Los benefits con límite de activaciones exigen activar antes de validar.
    const activated = await activateLicenseKey(key, `zyntra-${view.instanceId.slice(0, 8)}`);
    if (activated.ok) {
      const second = await validateLicenseKey(key, activated.info.activationId);
      if (second.ok) {
        const row = await getRow();
        return { ok: true, license: await saveValid(key, second.info, row, view.instanceId) };
      }
      return { ok: false, error: second.error ?? "No se pudo validar la key activada.", license: view };
    }
    // 403 "does not support activations" u otra denegación: la validación manda.
    return { ok: false, error: first.error ?? "License key no válida.", license: view };
  }

  return { ok: false, error: first.error ?? "No se pudo contactar con Polar.", license: view };
}

/** Revalidación periódica: red/5xx no quita acceso, 4xx sí (con gracia). */
export async function revalidate(): Promise<LicenseView> {
  const row = await getRow();
  const key = decryptSecret(row?.keyCipher ?? null);
  if (!row || !key) return getLicenseView();

  const res: PolarResult = await validateLicenseKey(key, row.activationId);
  if (res.ok) {
    await upsert({ instanceId: row.instanceId, ...infoPatch(res.info, row), lastCheckedAt: new Date() });
  } else if (isDefinitiveDenial(res)) {
    await upsert({ instanceId: row.instanceId, ...denialPatch(res.error ?? "Licencia revocada.", row) });
  } else {
    // Transitorio: conserva el último estado conocido.
    await upsert({ instanceId: row.instanceId, lastCheckedAt: new Date(), lastError: res.error ?? "error de red" });
  }
  return getLicenseView();
}

export async function deactivateLicense(): Promise<LicenseActionResult> {
  const view = await getLicenseView();
  const row = await getRow();
  const key = decryptSecret(row?.keyCipher ?? null);
  if (row && key && row.activationId) {
    const res = await deactivateLicenseKey(key, row.activationId);
    // 404 = Polar ya no tiene esa activación: aún así limpiamos el estado local.
    if (!res.ok && res.status !== 404) {
      return { ok: false, error: res.error ?? "No se pudo liberar la activación en Polar.", license: view };
    }
  }
  await upsert({
    instanceId: view.instanceId,
    keyCipher: null,
    keyShort: null,
    status: "unlicensed",
    reason: null,
    activationId: null,
    customerId: null,
    benefitId: null,
    organizationId: null,
    usage: null,
    limitUsage: null,
    validations: null,
    expiresAt: null,
    failureSince: null,
    graceUntil: null,
    lastValidatedAt: null,
    lastError: null,
    meta: null,
  });
  return { ok: true, license: await getLicenseView() };
}

export function startLicenseMonitor(): void {
  const ms = env.LICENSE_CHECK_INTERVAL_HOURS * 3600_000;
  const timer = setInterval(() => {
    revalidate().catch((e) => logger.warn("licensing", `revalidación: ${String(e)}`));
  }, ms);
  timer.unref();
}
