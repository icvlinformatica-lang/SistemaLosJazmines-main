// Confirmación de la fecha antes de guardar un evento. Pedido de Diego
// (vía Leila): se firmó un contrato con fecha 6/11/2026 cuando era de 2027 y
// nadie lo notó. Antes de guardar se muestra la fecha completa con el día de
// la semana y se avisa si ya pasó o si el salón ya tiene otro evento ese día.
// Son avisos: el usuario puede confirmar y guardar igual.

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

type FechaPartes = { anio: number; mes: number; dia: number; date: Date }

function partesFecha(fecha: string | null | undefined): FechaPartes | null {
  if (!fecha) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha)
  if (!m) return null
  const anio = Number(m[1])
  const mes = Number(m[2])
  const dia = Number(m[3])
  const date = new Date(anio, mes - 1, dia)
  date.setFullYear(anio)
  // Una fecha como 31/02 la corrige Date al 3/03: eso no es una fecha real.
  if (date.getFullYear() !== anio || date.getMonth() !== mes - 1 || date.getDate() !== dia) return null
  return { anio, mes, dia, date }
}

/** Fecha de hoy (hora local) en formato YYYY-MM-DD. */
export function hoyISO(ahora: Date = new Date()): string {
  const y = ahora.getFullYear()
  const m = String(ahora.getMonth() + 1).padStart(2, "0")
  const d = String(ahora.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** "viernes 6 de noviembre de 2026", o null si la fecha no existe. */
export function fechaLargaEvento(fecha: string | null | undefined): string | null {
  const p = partesFecha(fecha)
  if (!p) return null
  return `${DIAS[p.date.getDay()]} ${p.dia} de ${MESES[p.mes - 1]} de ${p.anio}`
}

/** Días desde hoy hasta la fecha (negativo si ya pasó), o null si no es válida. */
export function diasHastaFecha(fecha: string | null | undefined, hoy: string = hoyISO()): number | null {
  const p = partesFecha(fecha)
  const h = partesFecha(hoy)
  if (!p || !h) return null
  const utc = (x: FechaPartes) => Date.UTC(x.anio, x.mes - 1, x.dia)
  return Math.round((utc(p) - utc(h)) / 86_400_000)
}

export function esFechaPasada(fecha: string | null | undefined, hoy: string = hoyISO()): boolean {
  const dias = diasHastaFecha(fecha, hoy)
  return dias !== null && dias < 0
}

/** "Faltan 239 días", "Es hoy", "Ya pasó hace 3 días". */
export function textoDistanciaFecha(fecha: string | null | undefined, hoy: string = hoyISO()): string | null {
  const dias = diasHastaFecha(fecha, hoy)
  if (dias === null) return null
  if (dias === 0) return "Es hoy"
  if (dias === 1) return "Es mañana"
  if (dias === -1) return "Fue ayer"
  if (dias > 0) return `Faltan ${dias} días`
  return `Ya pasó hace ${-dias} días`
}

type EventoParaConflicto = {
  id: string
  fecha?: string | null
  salon?: string | null
  nombre?: string | null
  nombrePareja?: string | null
  estado?: string | null
  deleted_at?: string | null
  deletedAt?: string | null
}

/** Otros eventos (no eliminados) del mismo salón en el mismo día. */
export function eventosMismoDiaYSalon<T extends EventoParaConflicto>(
  eventos: readonly T[],
  { fecha, salon, excluirId }: { fecha: string | null | undefined; salon: string | null | undefined; excluirId?: string | null },
): T[] {
  if (!fecha || !salon) return []
  const dia = fecha.slice(0, 10)
  return eventos.filter(
    (e) =>
      e.id !== excluirId &&
      !e.deleted_at &&
      !e.deletedAt &&
      e.salon === salon &&
      typeof e.fecha === "string" &&
      e.fecha.slice(0, 10) === dia,
  )
}

/**
 * Al crear siempre se confirma. Al editar, solo si cambió la fecha o el
 * salón: si no, se confirmó cuando se cargó y no hace falta preguntar en cada
 * guardado.
 */
export function debeConfirmarFecha({
  fecha,
  salon,
  guardado,
}: {
  fecha: string | null | undefined
  salon: string | null | undefined
  guardado?: { fecha?: string | null; salon?: string | null } | null
}): boolean {
  if (!fecha) return false
  if (!guardado) return true
  return (guardado.fecha || "").slice(0, 10) !== fecha.slice(0, 10) || (guardado.salon || "") !== (salon || "")
}
