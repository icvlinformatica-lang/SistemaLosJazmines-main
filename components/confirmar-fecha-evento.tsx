"use client"

import { useCallback, useRef, useState } from "react"
import { AlertTriangle, CalendarCheck, CalendarX } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { salonLabel } from "@/lib/store"
import {
  esFechaPasada,
  eventosMismoDiaYSalon,
  fechaLargaEvento,
  textoDistanciaFecha,
} from "@/lib/confirmacion-fecha-evento"

type EventoLista = Parameters<typeof eventosMismoDiaYSalon>[0][number]

type DatosConfirmacion = {
  fecha: string
  salon?: string | null
  excluirId?: string | null
  eventos: readonly EventoLista[]
}

type EstadoDialogo = DatosConfirmacion & { resolver: (ok: boolean) => void }

/**
 * Pregunta "¿La fecha es correcta?" antes de guardar un evento. Devuelve una
 * promesa que se resuelve en true si confirman y false si vuelven a revisar.
 */
export function useConfirmarFechaEvento() {
  const [estado, setEstado] = useState<EstadoDialogo | null>(null)
  const estadoRef = useRef<EstadoDialogo | null>(null)

  const cerrar = useCallback((ok: boolean) => {
    const actual = estadoRef.current
    estadoRef.current = null
    setEstado(null)
    actual?.resolver(ok)
  }, [])

  const confirmar = useCallback((datos: DatosConfirmacion) => {
    estadoRef.current?.resolver(false)
    return new Promise<boolean>((resolve) => {
      const nuevo = { ...datos, resolver: resolve }
      estadoRef.current = nuevo
      setEstado(nuevo)
    })
  }, [])

  const dialogo = (
    <ConfirmarFechaEventoDialog
      datos={estado}
      onConfirmar={() => cerrar(true)}
      onCancelar={() => cerrar(false)}
    />
  )

  return { confirmar, dialogo }
}

function ConfirmarFechaEventoDialog({
  datos,
  onConfirmar,
  onCancelar,
}: {
  datos: DatosConfirmacion | null
  onConfirmar: () => void
  onCancelar: () => void
}) {
  const fechaLarga = datos ? fechaLargaEvento(datos.fecha) : null
  const distancia = datos ? textoDistanciaFecha(datos.fecha) : null
  const pasada = datos ? esFechaPasada(datos.fecha) : false
  const ocupados = datos
    ? eventosMismoDiaYSalon(datos.eventos, { fecha: datos.fecha, salon: datos.salon, excluirId: datos.excluirId })
    : []
  const hayAvisos = pasada || ocupados.length > 0

  return (
    <AlertDialog open={!!datos} onOpenChange={(open) => { if (!open) onCancelar() }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            {hayAvisos ? (
              <CalendarX className="h-5 w-5 text-amber-600" aria-hidden="true" />
            ) : (
              <CalendarCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            )}
            ¿La fecha del evento es correcta?
          </AlertDialogTitle>
          <AlertDialogDescription>
            Revisá bien el día y el año antes de guardar.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 rounded-lg border bg-muted/50 px-4 py-3 text-center">
            <p className="text-xl font-semibold first-letter:uppercase text-foreground text-balance">
              {fechaLarga ?? "Fecha inválida"}
            </p>
            <p className="text-sm text-muted-foreground">
              {[datos?.salon ? salonLabel(datos.salon) : null, distancia].filter(Boolean).join(" · ")}
            </p>
          </div>

          {pasada && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <p>
                <span className="font-semibold">Esta fecha ya pasó.</span> ¿No será del año que viene? Revisá el año antes de
                seguir.
              </p>
            </div>
          )}

          {ocupados.length > 0 && datos?.salon && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <p>
                  <span className="font-semibold">{salonLabel(datos.salon)} ya tiene {ocupados.length === 1 ? "otro evento" : `${ocupados.length} eventos`} ese día:</span>
                </p>
                <ul className="list-disc pl-4">
                  {ocupados.map((e) => (
                    <li key={e.id}>
                      {e.nombrePareja || e.nombre || "Sin nombre"}
                      {e.estado ? <span className="text-amber-800/80"> ({e.estado.replace(/_/g, " ")})</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancelar}>No, revisar la fecha</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirmar}>
            {hayAvisos ? "Guardar igual" : "Sí, es correcta"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
