export const dynamic = "force-dynamic"
import { NextResponse } from "next/server"
import { verifyPinJefeCocina, signPaseJefeCocina, esPinMaestro } from "@/lib/auth/server"
import { perfilDesdeRequest } from "@/lib/stock-salones-server"
import { chequearLimite, registrarFallo, registrarExito, obtenerIp } from "@/lib/auth/rate-limit"

/**
 * POST { pin } — Cocina pone la clave de Jefe de cocina (PIN_JEFE_COCINA) y
 * recibe un pase firmado de 12 horas (ver lib/jefe-cocina.ts). Solo para una
 * sesión de Cocina: a los demás perfiles no les sirve. Con el mismo freno de
 * intentos que el login.
 */
export async function POST(req: Request) {
  try {
    const perfil = await perfilDesdeRequest(req)
    if (perfil !== "cocina") {
      return NextResponse.json({ ok: false, error: "Solo desde el perfil Cocina." }, { status: 403 })
    }
    const body = await req.json().catch(() => ({}))
    const pin = typeof body.pin === "string" ? body.pin.trim() : ""

    const claveLimite = `jefe-cocina:${obtenerIp(req)}`
    const { permitido, esperaSegundos } = chequearLimite(claveLimite)
    if (!permitido) {
      return NextResponse.json(
        { ok: false, error: `Demasiados intentos. Esperá ${Math.ceil(esperaSegundos / 60)} min.` },
        { status: 429 },
      )
    }
    if (!pin || !verifyPinJefeCocina(pin)) {
      registrarFallo(claveLimite)
      return NextResponse.json({ ok: false, error: "Clave incorrecta" }, { status: 401 })
    }
    registrarExito(claveLimite)
    if (esPinMaestro(pin)) {
      console.warn(`[auth] Jefe de cocina abierto con la clave maestra desde ${obtenerIp(req)}`)
    }
    return NextResponse.json({ ok: true, pase: await signPaseJefeCocina() })
  } catch (err) {
    console.error("[API] Error en jefe-cocina:", err)
    return NextResponse.json({ ok: false, error: "Error interno" }, { status: 500 })
  }
}
