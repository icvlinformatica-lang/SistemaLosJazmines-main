// Qué cambió al editar un insumo de cocina o una receta, en castellano, para
// el Historial de Actividad (pedido de Rodrigo, 17/12/2026: "que deje
// registro de todas las modificaciones que haga cocina"). Antes solo se
// anotaban las altas y las bajas; editar no dejaba rastro.
//
// Lógica pura, sin base: la usan app/api/insumos/[id] y app/api/recetas/[id]
// (test: scripts/test-actividad-catalogo.cjs).

const pesos = (n: number) =>
  `$${(Math.round(n * 100) / 100).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`

const texto = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v))

export interface InsumoParaActividad {
  descripcion?: string | null
  unidad?: string | null
  precio_unitario?: number | string | null
  proveedor?: string | null
  stock_actual?: number | string | null
  contenido_cantidad?: number | string | null
  contenido_unidad?: string | null
}

/** "Precio: $1.000 → $1.200 · Proveedor: — → Norte". Vacío si no cambió nada. */
export function cambiosInsumo(antes: InsumoParaActividad, despues: InsumoParaActividad): string {
  const partes: string[] = []
  if (texto(antes.descripcion) !== texto(despues.descripcion))
    partes.push(`Nombre: ${texto(antes.descripcion)} → ${texto(despues.descripcion)}`)
  if (texto(antes.unidad) !== texto(despues.unidad)) partes.push(`Unidad: ${texto(antes.unidad)} → ${texto(despues.unidad)}`)
  const pa = Number(antes.precio_unitario ?? 0)
  const pd = Number(despues.precio_unitario ?? 0)
  if (Math.abs(pa - pd) >= 0.005) partes.push(`Precio: ${pesos(pa)} → ${pesos(pd)}`)
  if (texto(antes.proveedor) !== texto(despues.proveedor))
    partes.push(`Proveedor: ${texto(antes.proveedor)} → ${texto(despues.proveedor)}`)
  const contenido = (i: InsumoParaActividad) =>
    i.contenido_cantidad != null && Number(i.contenido_cantidad) > 0
      ? `${Number(i.contenido_cantidad)} ${i.contenido_unidad ?? ""}`.trim()
      : "—"
  if (contenido(antes) !== contenido(despues)) partes.push(`Contenido: ${contenido(antes)} → ${contenido(despues)}`)
  const sa = Number(antes.stock_actual ?? 0)
  const sd = Number(despues.stock_actual ?? 0)
  if (Math.abs(sa - sd) >= 0.0005) partes.push(`Stock: ${sa} → ${sd}`)
  return partes.join(" · ")
}

export interface RecetaParaActividad {
  nombre?: string | null
  categoria?: string | null
  factor_rendimiento?: number | string | null
  descripcion?: string | null
}

export interface IngredienteParaActividad {
  insumo_id: string
  cantidad_base_por_persona: number | string
  unidad_receta?: string | null
}

/**
 * Qué cambió en una receta: nombre, categoría, porciones, descripción y los
 * ingredientes (agregados, sacados o con otra cantidad), nombrados con
 * `nombreInsumo`. Vacío si no cambió nada.
 */
export function cambiosReceta(
  antes: RecetaParaActividad,
  despues: RecetaParaActividad,
  ingredientesAntes: IngredienteParaActividad[] | null,
  ingredientesDespues: IngredienteParaActividad[] | null,
  nombreInsumo: (id: string) => string,
): string {
  const partes: string[] = []
  if (texto(antes.nombre) !== texto(despues.nombre)) partes.push(`Nombre: ${texto(antes.nombre)} → ${texto(despues.nombre)}`)
  if (texto(antes.categoria) !== texto(despues.categoria))
    partes.push(`Categoría: ${texto(antes.categoria)} → ${texto(despues.categoria)}`)
  if (Number(antes.factor_rendimiento ?? 1) !== Number(despues.factor_rendimiento ?? 1))
    partes.push(`Porciones: ${Number(antes.factor_rendimiento ?? 1)} → ${Number(despues.factor_rendimiento ?? 1)}`)
  if (texto(antes.descripcion) !== texto(despues.descripcion)) partes.push("Descripción cambiada")

  if (ingredientesAntes && ingredientesDespues) {
    const clave = (i: IngredienteParaActividad) => `${Number(i.cantidad_base_por_persona)} ${i.unidad_receta ?? ""}`.trim()
    const porId = (lista: IngredienteParaActividad[]) => new Map(lista.map((i) => [i.insumo_id, i]))
    const a = porId(ingredientesAntes)
    const d = porId(ingredientesDespues)
    for (const [id, ing] of d) {
      const previo = a.get(id)
      if (!previo) partes.push(`+ ${nombreInsumo(id)} (${clave(ing)})`)
      else if (clave(previo) !== clave(ing)) partes.push(`${nombreInsumo(id)}: ${clave(previo)} → ${clave(ing)}`)
    }
    for (const [id, ing] of a) {
      if (!d.has(id)) partes.push(`− ${nombreInsumo(id)} (${clave(ing)})`)
    }
  }
  return partes.join(" · ")
}
