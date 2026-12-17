// Jefe de cocina (pedido de Diego y Rodrigo, 16/12/2026).
//
// No es un perfil aparte del login: es el perfil Cocina con una clave más
// (PIN_JEFE_COCINA). Desde el botón dorado "Jefe de cocina" del menú de Cocina
// se pone la clave y, mientras dure, Cocina además crea y edita recetas,
// arma el catálogo de insumos de cocina (Almacén) y corrige el stock de cada
// salón con el lapicito. No toca bebidas, cócteles, cajas ni cobros.
//
// Cómo viaja: POST /api/auth/jefe-cocina devuelve un pase firmado
// (signPaseJefeCocina en lib/auth/server.ts) que la pestaña guarda en
// sessionStorage y manda en el encabezado HEADER_PASE_JEFE_COCINA. El servidor
// lo acepta solo si la sesión es de Cocina (perfilEfectivoDesdeRequest en
// lib/stock-salones-server.ts) y entonces trata al pedido como "jefe_cocina",
// el id que entienden lib/recetas-permisos.ts, lib/insumos-permisos.ts y
// lib/stock-salones.ts.
//
// Sin "use client" ni imports del servidor: lo usan las dos puntas.

/** Id con el que los permisos reconocen a Cocina con la clave de jefe puesta. */
export const ID_JEFE_COCINA = "jefe_cocina"

/** Encabezado en el que viaja el pase. */
export const HEADER_PASE_JEFE_COCINA = "x-lj-jefe-cocina"

/** Pantallas que se suman a las de Cocina mientras está el modo jefe. */
export const RUTAS_EXTRA_JEFE_COCINA = ["/admin/recetario", "/admin/almacen"]

/**
 * Vencimiento (en ms) que trae un pase, o null si no tiene la forma
 * "pase-jefe-cocina.<exp>.<firma>". Sirve para que la pestaña lo descarte
 * sola cuando vence; la firma la verifica solo el servidor.
 */
export function vencimientoPaseJefeCocina(pase: string | null | undefined): number | null {
  if (!pase) return null
  const partes = pase.split(".")
  if (partes.length !== 3 || partes[0] !== "pase-jefe-cocina") return null
  const exp = Number(partes[1])
  return Number.isFinite(exp) ? exp : null
}

/** ¿El pase guardado sigue vigente a esta hora? */
export function paseJefeCocinaVigente(pase: string | null | undefined, ahora: number = Date.now()): boolean {
  const exp = vencimientoPaseJefeCocina(pase)
  return exp !== null && ahora < exp
}

/**
 * Perfil que usan los permisos: Cocina con el pase vigente pasa a ser
 * "jefe_cocina"; cualquier otro perfil queda igual (el pase no le sirve).
 */
export function perfilEfectivo(perfilId: string | null | undefined, paseValido: boolean): string | null {
  if (!perfilId) return null
  return perfilId === "cocina" && paseValido ? ID_JEFE_COCINA : perfilId
}

/**
 * Detalle para el Historial de Actividad. Cocina entra sin "¿quién ingresa?"
 * (la cookie lj_usuario queda vacía), así que sin esto sus cambios (y los del
 * Jefe de cocina) quedaban sin firma. Agrega "Por Jefe de cocina" o "Por
 * Cocina" al final, con el mismo formato que logActivity usa para Diego o
 * Leila (el chat lo lee así, ver lib/chat-ia-actividad.ts). Para el resto de
 * los perfiles no cambia nada: logActivity ya firma con la cookie.
 */
export function detalleConFirma(detalle: string | undefined, perfilId: string | null | undefined): string | undefined {
  const quien = perfilId === ID_JEFE_COCINA ? "Jefe de cocina" : perfilId === "cocina" ? "Cocina" : null
  if (!quien) return detalle
  return detalle ? `${detalle} · Por ${quien}` : `Por ${quien}`
}
