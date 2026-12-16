"use client"

// Aviso de "falta el IPC del mes" (pedido de Rodrigo, 16/12/2026): si el mes
// de hoy no tiene su IPC cargado, los cobros con IPC usan el del mes anterior
// como provisorio y después no se corrigen solos. El IPC se carga solo desde
// el INDEC (app/api/cron/ipc-indec) apenas aparece; mientras tanto, Inicio y
// Cobrar cuota lo avisan. Solo pantalla: no cambia ningún cálculo.

import Link from "next/link"
import { AlertTriangle } from "lucide-react"
import { useStore } from "@/lib/store-context"
import { eventoAjustaPorIPC } from "@/lib/store"
import { fechaNegocio } from "@/lib/ipc-cuotas"
import { faltaIPCDelMes } from "@/lib/ipc-indec"

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
const mesDe = (periodo: string) => MESES[Number(periodo.slice(5, 7)) - 1]

export function useFaltaIPC() {
  const { eventos, historialIPC } = useStore()
  const hayCuotasConIPC = (eventos || []).some(
    (e) => e.estado !== "completado" && eventoAjustaPorIPC(e) &&
      (e.planDeCuotas?.cuotas ?? []).some((c) => !(c.pagada === true || (e.planDeCuotas?.cuotasPagadas ?? []).includes(c.numero))),
  )
  if (!hayCuotasConIPC) return null
  return faltaIPCDelMes(historialIPC || [], fechaNegocio().slice(0, 7))
}

/** Botón amarillo para la columna de botones de Inicio. */
export function BotonFaltaIPC({ conLink }: { conLink: boolean }) {
  const falta = useFaltaIPC()
  if (!falta) return null
  const contenido = (
    <>
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>Falta el IPC de {mesDe(falta.periodoFaltante)}</span>
    </>
  )
  const clase = "flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-400 text-[#1a1a1a] text-sm font-semibold shadow-lg"
  return conLink ? (
    <Link href="/finanzas/ipc" className={`${clase} hover:bg-amber-300 transition-colors`}>{contenido}</Link>
  ) : (
    <div className={clase}>{contenido}</div>
  )
}

/** Franja de aviso para Cobrar cuota. */
export function AvisoFaltaIPC({ conLink }: { conLink: boolean }) {
  const falta = useFaltaIPC()
  if (!falta) return null
  const usado = falta.periodoUsado && falta.porcentajeUsado != null
    ? `el de ${mesDe(falta.periodoUsado)} (${falta.porcentajeUsado.toLocaleString("es-AR")} %) como provisorio`
    : "ninguno: quedan para definir a mano"
  return (
    <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <p className="flex-1">
        <span className="font-semibold">Falta cargar el IPC de {mesDe(falta.periodoFaltante)}.</span>{" "}
        Las cuotas con IPC se están calculando con {usado}, y lo que se cobre así no se corrige solo.
        El sistema lo carga solo cuando el INDEC lo publica; si ya salió, se puede cargar antes
        {conLink ? (
          <> en <Link href="/finanzas/ipc" className="font-semibold underline">Finanzas → IPC</Link>.</>
        ) : (
          <> desde Administración.</>
        )}
      </p>
    </div>
  )
}
