import { Hono } from "hono";
import { requireAdmin } from "../session.js";
import { deactivateLicense, getLicenseView, redeemLicense, revalidate } from "../../licensing/service.js";

/** Estado y canje de la licencia Zyntra+ (Polar). Nunca devuelve la key completa. */
export function licenseRoutes(): Hono {
  const r = new Hono();
  r.use("*", requireAdmin);

  r.get("/status", async (c) => c.json({ license: await getLicenseView() }));

  r.post("/redeem", async (c) => {
    const body = await c.req.json<{ key?: string }>().catch(() => ({} as { key?: string }));
    const res = await redeemLicense(typeof body.key === "string" ? body.key : "");
    return c.json(
      { ok: res.ok, ...(res.error ? { error: res.error } : {}), license: res.license },
      res.ok ? 200 : 400,
    );
  });

  r.post("/revalidate", async (c) => {
    const license = await revalidate();
    return c.json({ ok: true, license });
  });

  r.post("/deactivate", async (c) => {
    const res = await deactivateLicense();
    return c.json(
      { ok: res.ok, ...(res.error ? { error: res.error } : {}), license: res.license },
      res.ok ? 200 : 400,
    );
  });

  return r;
}
