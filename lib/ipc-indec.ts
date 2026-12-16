// IPC del INDEC cargado solo (pedido de Rodrigo, 16/12/2026: "da errores si
// no cargo el IPC"). Hasta ahora el IPC se cargaba a mano en Finanzas → IPC;
// si un mes no se cargaba, los cobros de ese mes usaban el del mes anterior
// como provisorio (indiceParaPeriodo) y en diciembre de 2026 se cobraron 18
// cuotas así. Acá están las cuentas puras: leer la serie del INDEC, pasarla a
// variaciones mensuales y decidir qué meses del historial faltan.
//
// Fuente: API de Series de Tiempo de datos.gob.ar, serie
// 148.3_INIVELNAL_DICI_M_26 (IPC Nacional, nivel general, base dic-2016).
// Trae el NIVEL del índice; la variación del mes es nivel / nivel anterior − 1,
// redondeada a 1 decimal como la publica el INDEC (verificado contra lo que se
// cargó a mano de julio a noviembre de 2026: coincide).
//
// Correspondencia con el historial: en historial_ipc se carga en el mes en que
// se PUBLICA el dato. El dato de octubre (se publica a mediados de noviembre)
// está cargado como "Noviembre" (2,2 %). O sea: dato del mes M → entrada M + 1.

import type { HistorialIPCEntry } from "./store"

export const SERIE_IPC_INDEC = "148.3_INIVELNAL_DICI_M_26"
export const URL_SERIE_IPC_INDEC =
  `https://apis.datos.gob.ar/series/api/series/?ids=${SERIE_IPC_INDEC}&last=6&format=json`

/** Variación mensual de un mes del dato ("YYYY-MM", mes 1 a 12). */
export interface VariacionIPC {
  periodoDato: string
  porcentaje: number
}

const ordenMes = (anio: number, mes0: number) => anio * 12 + mes0

/**
 * De la respuesta de la API ([["2026-09-01", 12514.15], ["2026-10-01", 12785.93]])
 * a variaciones mensuales. Solo meses consecutivos con niveles válidos.
 */
export function variacionesDesdeSerie(data: unknown): VariacionIPC[] {
  if (!Array.isArray(data)) return []
  const puntos = data
    .filter((p): p is [string, number] =>
      Array.isArray(p) && typeof p[0] === "string" && /^\d{4}-\d{2}/.test(p[0]) &&
      typeof p[1] === "number" && Number.isFinite(p[1]) && p[1] > 0)
    .map(([fecha, nivel]) => ({ anio: Number(fecha.slice(0, 4)), mes: Number(fecha.slice(5, 7)), nivel }))
    .sort((a, b) => ordenMes(a.anio, a.mes) - ordenMes(b.anio, b.mes))
  const out: VariacionIPC[] = []
  for (let i = 1; i < puntos.length; i++) {
    const prev = puntos[i - 1]
    const act = puntos[i]
    if (ordenMes(act.anio, act.mes) !== ordenMes(prev.anio, prev.mes) + 1) continue
    const porcentaje = Math.round((act.nivel / prev.nivel - 1) * 1000) / 10
    out.push({ periodoDato: `${act.anio}-${String(act.mes).padStart(2, "0")}`, porcentaje })
  }
  return out
}

/** Mes del historial (mes 0 a 11) donde va el dato de "YYYY-MM": el mes siguiente. */
export function entradaParaDato(periodoDato: string): { mes: number; anio: number } {
  const anio = Number(periodoDato.slice(0, 4))
  const mes1 = Number(periodoDato.slice(5, 7))
  // mes1 (1 a 12) del dato = mes0 del mes siguiente; diciembre pasa a enero.
  return mes1 === 12 ? { mes: 0, anio: anio + 1 } : { mes: mes1, anio }
}

export interface IPCACargar {
  mes: number
  anio: number
  porcentaje: number
  periodoDato: string
}

export interface IPCAReemplazar extends IPCACargar {
  id: string
  porcentajeAnterior: number
}

/**
 * Qué hacer con lo que trajo el INDEC, comparado con el historial:
 * - `cargar`: meses que faltan, siempre SIGUIENTES al último cargado, en orden
 *   y sin saltear (la pantalla de IPC pide cargar mes a mes), y nunca un mes
 *   posterior al de hoy (`periodoHoy` "YYYY-MM", fecha de negocio).
 * - `reemplazar`: meses cargados a mano como provisorios que ya tienen dato
 *   oficial (como "Reemplazar por el oficial"; las cuotas cobradas no cambian).
 * Si el historial tiene un mes duplicado, no se toca nada (lo resuelve una persona).
 */
export function ipcPendientesDeCarga(
  historial: Pick<HistorialIPCEntry, "id" | "mes" | "anio" | "porcentaje" | "provisorio">[],
  variaciones: VariacionIPC[],
  periodoHoy: string,
): { cargar: IPCACargar[]; reemplazar: IPCAReemplazar[] } {
  const vacio = { cargar: [], reemplazar: [] }
  const claves = historial.map(h => ordenMes(h.anio, h.mes))
  if (new Set(claves).size !== claves.length) return vacio
  const hoy = ordenMes(Number(periodoHoy.slice(0, 4)), Number(periodoHoy.slice(5, 7)) - 1)
  if (!Number.isFinite(hoy)) return vacio

  const porEntrada = new Map<number, IPCACargar>()
  for (const v of variaciones) {
    const e = entradaParaDato(v.periodoDato)
    porEntrada.set(ordenMes(e.anio, e.mes), { ...e, porcentaje: v.porcentaje, periodoDato: v.periodoDato })
  }

  const reemplazar: IPCAReemplazar[] = []
  for (const h of historial) {
    if (h.provisorio !== true || !h.id) continue
    const oficial = porEntrada.get(ordenMes(h.anio, h.mes))
    if (oficial) reemplazar.push({ ...oficial, id: h.id, porcentajeAnterior: h.porcentaje })
  }

  const cargar: IPCACargar[] = []
  // Sin historial no se arranca solo: el primer mes lo elige una persona.
  if (claves.length > 0) {
    let siguiente = Math.max(...claves) + 1
    while (siguiente <= hoy && porEntrada.has(siguiente)) {
      cargar.push(porEntrada.get(siguiente)!)
      siguiente++
    }
  }
  return { cargar, reemplazar }
}

/**
 * Aviso de "falta el IPC del mes": el mes de hoy no tiene su propio índice
 * cargado (los cobros usan el último publicado como provisorio). Devuelve el
 * mes que falta y desde cuál se está usando, o null si no falta nada.
 */
export function faltaIPCDelMes(
  historial: Pick<HistorialIPCEntry, "mes" | "anio" | "porcentaje">[],
  periodoHoy: string,
): { periodoFaltante: string; periodoUsado: string | null; porcentajeUsado: number | null } | null {
  const anio = Number(periodoHoy.slice(0, 4))
  const mes0 = Number(periodoHoy.slice(5, 7)) - 1
  if (!Number.isInteger(anio) || !Number.isInteger(mes0)) return null
  const hoy = ordenMes(anio, mes0)
  if (historial.some(h => ordenMes(h.anio, h.mes) === hoy)) return null
  const anteriores = historial.filter(h => ordenMes(h.anio, h.mes) < hoy)
  if (!anteriores.length) return { periodoFaltante: periodoHoy, periodoUsado: null, porcentajeUsado: null }
  const ultimo = anteriores.reduce((a, b) => (ordenMes(b.anio, b.mes) > ordenMes(a.anio, a.mes) ? b : a))
  return {
    periodoFaltante: periodoHoy,
    periodoUsado: `${ultimo.anio}-${String(ultimo.mes + 1).padStart(2, "0")}`,
    porcentajeUsado: ultimo.porcentaje,
  }
}
