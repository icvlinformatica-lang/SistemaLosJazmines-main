export const dynamic = "force-dynamic"
import { NextResponse } from "next/server"
import { sql } from "@/lib/db"
import { cronAutorizado } from "@/lib/cron-auth"
import { fechaNegocio } from "@/lib/ipc-cuotas"
import {
  URL_SERIE_IPC_INDEC,
  ipcPendientesDeCarga,
  variacionesDesdeSerie,
  type IPCACargar,
  type IPCAReemplazar,
} from "@/lib/ipc-indec"

// Cron de Vercel (ver vercel.json): todos los días lee el IPC del INDEC y, si
// el historial no tiene el mes que corresponde, lo carga solo, como si alguien
// lo hubiera cargado a mano en Finanzas → IPC (misma fila de historial_ipc;
// no toca eventos, pagos ni cajas: las cuotas pendientes se proyectan desde el
// historial). También pasa a oficial un mes cargado a mano como provisorio.
// Pedido de Rodrigo, 16/12/2026. Las cuentas están en lib/ipc-indec.ts.

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]
const nombre = (x: { mes: number; anio: number }) => `${MESES[x.mes]} ${x.anio}`
const pct = (n: number) => `${n.toLocaleString("es-AR")}%`

export async function GET(request: Request) {
  if (!cronAutorizado(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    if (!process.env.CRON_SECRET) console.error("[cron] Falta CRON_SECRET: no se carga el IPC")
    return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  }

  let variaciones
  try {
    const res = await fetch(URL_SERIE_IPC_INDEC, { cache: "no-store", signal: AbortSignal.timeout(15000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json()
    variaciones = variacionesDesdeSerie(json?.data)
  } catch (err) {
    // Si el INDEC no responde, no pasa nada: se reintenta mañana y el aviso de
    // "falta el IPC del mes" sigue a la vista en el sistema.
    console.error("[IPC INDEC] No se pudo leer la serie:", err)
    return NextResponse.json({ ok: false, error: "No se pudo leer el IPC del INDEC" }, { status: 502 })
  }

  const periodoHoy = fechaNegocio().slice(0, 7)
  const cargados: IPCACargar[] = []
  const reemplazados: IPCAReemplazar[] = []
  try {
    await sql.begin(async (trx) => {
      // Los tipos de postgres.js no marcan la transacción como invocable (TS2349).
      const tx = trx as unknown as typeof sql
      // Una corrida a la vez (por si Vercel la dispara dos veces).
      await tx`SELECT pg_advisory_xact_lock(hashtext('cron_ipc_indec'))`
      const filas = (await tx`
        SELECT id, mes, anio, porcentaje,
               coalesce((to_jsonb(historial_ipc) ->> 'provisorio') = 'true', false) AS provisorio
        FROM historial_ipc`) as unknown as Array<{ id: string; mes: number; anio: number; porcentaje: string | number; provisorio: boolean }>
      const historial = filas.map((h) => ({
        id: String(h.id), mes: Number(h.mes), anio: Number(h.anio), porcentaje: Number(h.porcentaje), provisorio: h.provisorio === true,
      }))
      const { cargar, reemplazar } = ipcPendientesDeCarga(historial, variaciones, periodoHoy)
      for (const c of cargar) {
        const nota = `Cargado solo desde el INDEC (dato de ${c.periodoDato})`
        // id fijo por mes + chequeo por mes/año: nunca dos IPC del mismo mes.
        const r = await tx`
          INSERT INTO historial_ipc (id, mes, anio, porcentaje, fecha_aplicacion, eventos_actualizados, provisorio, nota)
          SELECT ${`indec-${c.anio}-${String(c.mes + 1).padStart(2, "0")}`}, ${c.mes}, ${c.anio}, ${c.porcentaje}, now(), 0, false, ${nota}
          WHERE NOT EXISTS (SELECT 1 FROM historial_ipc WHERE mes = ${c.mes} AND anio = ${c.anio})
          ON CONFLICT (id) DO NOTHING
          RETURNING id`
        if (r.length) cargados.push(c)
      }
      for (const c of reemplazar) {
        const nota = `Reemplazó al provisorio de ${c.porcentajeAnterior}% (cargado solo desde el INDEC)`
        const r = await tx`
          UPDATE historial_ipc SET porcentaje = ${c.porcentaje}, provisorio = false, nota = ${nota}, fecha_aplicacion = now()
          WHERE id = ${c.id} AND provisorio = true
          RETURNING id`
        if (r.length) reemplazados.push(c)
      }
      for (const c of cargados) {
        await tx`INSERT INTO activity_log (tipo, accion, nombre, detalle)
          VALUES ('ipc', 'cargado_indec', ${`IPC ${nombre(c)}`}, ${`Cargado solo desde el INDEC: ${pct(c.porcentaje)} (dato de ${c.periodoDato})`})`
      }
      for (const c of reemplazados) {
        await tx`INSERT INTO activity_log (tipo, accion, nombre, detalle)
          VALUES ('ipc', 'reemplazado_por_oficial', ${`IPC ${nombre(c)}`}, ${`Provisorio ${pct(c.porcentajeAnterior)} → oficial ${pct(c.porcentaje)} (INDEC)`})`
      }
    })
  } catch (err) {
    console.error("[IPC INDEC] Error guardando el IPC:", err)
    return NextResponse.json({ ok: false, error: "No se pudo guardar el IPC" }, { status: 500 })
  }

  const enviado = cargados.length || reemplazados.length ? await avisarPorMail(cargados, reemplazados) : false
  return NextResponse.json({
    ok: true,
    cargados: cargados.map((c) => ({ mes: c.mes, anio: c.anio, porcentaje: c.porcentaje })),
    reemplazados: reemplazados.map((c) => ({ mes: c.mes, anio: c.anio, porcentaje: c.porcentaje })),
    mail: enviado,
  })
}

async function avisarPorMail(cargados: IPCACargar[], reemplazados: IPCAReemplazar[]): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY
  const to = (process.env.NOTIFICATION_EMAIL || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
  if (!apiKey || to.length === 0) return false
  const lineas = [
    ...cargados.map((c) => `<li>${nombre(c)}: <b>${pct(c.porcentaje)}</b> (dato de ${c.periodoDato} del INDEC)</li>`),
    ...reemplazados.map((c) => `<li>${nombre(c)}: el provisorio de ${pct(c.porcentajeAnterior)} pasó al oficial, <b>${pct(c.porcentaje)}</b></li>`),
  ].join("")
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:24px;">
    <h2 style="margin:0 0 12px;font-size:18px;">IPC cargado solo</h2>
    <ul style="font-size:14px;color:#111827;">${lineas}</ul>
    <p style="font-size:13px;color:#6b7280;">Las cuotas pendientes con IPC ya se calculan con este dato. Las ya cobradas no cambian. Si algo no coincide, se corrige en Finanzas → IPC.</p>
  </div>`
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Sistema Los Jazmines <onboarding@resend.dev>",
        to,
        subject: `IPC cargado solo: ${[...cargados, ...reemplazados].map((c) => `${nombre(c)} ${pct(c.porcentaje)}`).join(", ")}`,
        html,
      }),
    })
    return res.ok
  } catch (err) {
    console.error("[IPC INDEC] No se pudo mandar el mail:", err)
    return false
  }
}
