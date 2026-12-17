// Quién puede tocar el recetario (tablas `recetas` y `receta_insumos`).
//
// La receta de un plato define el costo de la comida de un evento, y con eso el
// reparto entre Caja Eventos y Caja Jazmines, así que el recetario es de
// Administración y Soporte. Cocina NO entra a /admin/recetario (ver `rutas` de
// su perfil en lib/profile-context.tsx, que aplica components/app-shell.tsx);
// esto cierra además el servidor, con el perfil del token firmado.
//
// Leer recetas (GET) sigue abierto: las guías de producción y la lista de
// compras de Cocina las necesitan.
//
// Lógica pura, sin Request ni base, para poder probarla sola
// (scripts/test-recetas-permisos.cjs).

// "jefe_cocina" no es un perfil del login: es Cocina con la clave de Jefe de
// cocina puesta (pedido de Diego y Rodrigo, 16/12/2026; ver
// lib/jefe-cocina.ts). El servidor lo da solo si la sesión es de Cocina y el
// pase firmado es válido (perfilEfectivoDesdeRequest).
const ACCESO_TOTAL = new Set(["administracion", "soporte", "jefe_cocina"])

/** Crear, editar o borrar una receta. Administración, Soporte y el Jefe de cocina. */
export function puedeEditarRecetas(perfilId: string | null | undefined): boolean {
  return ACCESO_TOTAL.has(perfilId ?? "")
}

/** Motivo para devolver en el 403, en castellano. */
export const ERROR_SIN_PERMISO_RECETAS = "Solo Administración puede cambiar el recetario."
