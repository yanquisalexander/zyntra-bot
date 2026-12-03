import { useEffect, useState } from "react";
import { BadgeCheck, Check, Copy, ExternalLink, KeyRound, RefreshCw, Sparkles, Unlink } from "lucide-react";
import { api, bootstrap, type LicenseView } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AlertError, AlertOk, PageHeader } from "@/components/common";

const STATUS: Record<LicenseView["status"], { label: string; variant: "success" | "warning" | "secondary" | "destructive" }> = {
  active: { label: "Zyntra+ activo", variant: "success" },
  unlicensed: { label: "Plan gratis", variant: "secondary" },
  invalid: { label: "Licencia no válida", variant: "destructive" },
  past_due: { label: "Pago pendiente", variant: "warning" },
  unknown: { label: "Estado desconocido", variant: "warning" },
};

function fmt(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es");
  } catch {
    return iso;
  }
}

export default function License() {
  const [license, setLicense] = useState<LicenseView | null>(() => bootstrap().license ?? null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let alive = true;
    api<{ license: LicenseView }>("/api/license/status")
      .then((d) => alive && setLicense(d.license))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const run = async (path: string, body?: unknown, label = "") => {
    setBusy(label || path);
    setError("");
    setMsg("");
    try {
      const d = await api<{ ok?: boolean; license: LicenseView }>(path, {
        method: "POST",
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setLicense(d.license);
      if (path.endsWith("redeem")) setKey("");
      if (path.endsWith("deactivate")) setMsg("Licencia desvinculada de esta instalación.");
      else if (path.endsWith("revalidate")) setMsg("Estado actualizado desde Polar.");
      else setMsg("Zyntra+ activado en esta instalación. ✨");
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(null);
    }
  };

  const status = license?.status ?? "unlicensed";
  const badge = STATUS[status];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        title="Zyntra+"
        description="Suscripción y license key de esta instalación. El núcleo de Zyntra sigue siendo gratis; Zyntra+ desbloquea extras."
        actions={
          <a href={license?.checkoutUrl ?? "https://buy.polar.sh/polar_cl_TnxvR499MAKeyO08QTULwe4fNYg6WM2XwWISz3xco9p"} target="_blank" rel="noopener noreferrer">
            <Button size="sm" variant="success">
              <Sparkles className="size-4" />
              Obtener Zyntra+
              <ExternalLink className="size-3.5" />
            </Button>
          </a>
        }
      />

      {error && <AlertError message={error} />}
      {msg && <AlertOk message={msg} />}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BadgeCheck className="size-4 text-[#00d4aa]" />
            Estado de la licencia
            <Badge variant={badge.variant}>{badge.label}</Badge>
          </CardTitle>
          <CardDescription>
            Polar valida la suscripción; los permisos de Zyntra+ los decide esta instalación.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-[13px]">
          {license?.reason && (
            <p className="rounded-xl border border-[#ffb70033] bg-[#ffb70011] px-3 py-2 text-[#ffb700]">
              {license.reason}
            </p>
          )}
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            <Row label="Key" value={license?.keyShort ?? "—"} mono />
            <Row label="Última validación" value={fmt(license?.lastValidatedAt ?? null)} />
            <Row label="Caducidad" value={fmt(license?.expiresAt ?? null)} />
            <Row label="Acceso de cortesía hasta" value={fmt(license?.graceUntil ?? null)} />
            <Row label="Instancia" value={license?.instanceId.slice(0, 8) ?? "—"} mono />
            <Row label="Validaciones" value={license?.validations == null ? "—" : String(license.validations)} />
          </div>
          {license?.lastError && (
            <p className="truncate font-mono text-[11px] text-[#ff7a78]" title={license.lastError}>
              Último error: {license.lastError}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => run("/api/license/revalidate", undefined, "revalidate")}>
              <RefreshCw className="size-4" />
              Verificar ahora
            </Button>
            {license?.keyShort && (
              <Button size="sm" variant="destructive" disabled={busy !== null} onClick={() => run("/api/license/deactivate", undefined, "deactivate")}>
                <Unlink className="size-4" />
                Desvincular
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-[#a78bfa]" />
            Canjear license key
          </CardTitle>
          <CardDescription>
            Tras comprar Zyntra+, pega aquí la license key que te da Polar. Se guarda cifrada en esta instalación.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (key.trim()) void run("/api/license/redeem", { key }, "redeem");
            }}
          >
            <Input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="ZYNTRA-XXXX-XXXX-XXXX"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
            <Button type="submit" size="sm" disabled={busy !== null || !key.trim()}>
              <Copy className="size-4" />
              {busy === "redeem" ? "Validando con Polar…" : "Canjear y activar"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Qué incluye Zyntra+</CardTitle>
          <CardDescription>El plan gratis sigue teniendo todo el bot, plugins, jobs y logs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-[13px]">
          {[
            "DEV Mode y página de métricas",
            `Plugins ilimitados (gratis: ${license?.freePluginLimit ?? 25} no-core)`,
            "Acceso anticipado a mejoras del panel",
          ].map((f) => (
            <p key={f} className="flex items-center gap-2">
              <Check className="size-4 shrink-0 text-[#00d4aa]" />
              {f}
            </p>
          ))}
          <p className="pt-2 text-[11px] text-muted-foreground">
            Sin licencia, el plan gratis permite hasta {license?.freePluginLimit ?? 25} plugins no-core activos
            (aviso a partir de {license?.pluginWarnAt ?? 20}).
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-bold tracking-wide text-muted-foreground">{label}</p>
      <p className={`truncate text-[13px] font-bold ${mono ? "font-mono" : ""}`} title={value}>
        {value}
      </p>
    </div>
  );
}
