"use client"

import React, { createContext, useContext, useEffect, useMemo, useState } from "react"
import {
  HEADER_PASE_JEFE_COCINA,
  ID_JEFE_COCINA,
  RUTAS_EXTRA_JEFE_COCINA,
  paseJefeCocinaVigente,
} from "@/lib/jefe-cocina"
import {
  ChefHat,
  Wine,
  BarChart2,
  ClipboardList,
  DollarSign,
  Headphones,
  Camera,
  Shirt,
  Monitor,
  Wrench,
  Briefcase,
  SprayCan,
  PartyPopper,
  type LucideIcon,
} from "lucide-react"

export interface Perfil {
  id: string
  nombre: string
  categoria: "gestion" | "evento"
  color: string
  icon: LucideIcon
  iconColor: string
  rutas: string[]
  rutasExcluidas?: string[]
}

// Paleta de marca: negro / crema / dorado sobre fondo verde oscuro.
const NEGRO = "#1a1a1a"
const CREMA = "#f5f0e8"
// Color por categoría (no por perfil individual): "gestión" (backoffice,
// dinero, coordinación) en dorado, "evento" (operativo/proveedores del día
// del evento) en verde. Cobrar cuota mantiene además su propio tratamiento
// especial de tarjeta (ver esDorado en app/login/page.tsx).
const DORADO = "#c9a227"
const VERDE_EVENTO = "#2f8f5b"

// NOTA DE SEGURIDAD: los PINs ya NO viven en el cliente.
// La verificación se hace en el servidor (/api/auth/login) contra lib/auth/server.ts.
// Orden pensado para la grilla de 5 columnas del login: dos filas de 5.
// Fila 1: cocina, barra, administración, coordinación, cobrar cuota.
// Fila 2: dj, fotógrafo, vestido, pantalla, soporte (soporte queda
// abajo a la derecha, justo debajo de "Cobrar cuota").
export const PERFILES: Perfil[] = [
  {
    id: "cocina",
    nombre: "Cocina",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: ChefHat,
    iconColor: CREMA,
    // Cocina ve qué se viene (/eventos/produccion) y cuenta lo que quedó en el
    // salón (/stock). NO entra al recetario (/admin/recetario) ni al catálogo
    // de insumos (/admin/almacen), ni ve "costos a revisar": ahí se definen
    // recetas, unidades y precios, que mueven el costo de los eventos, y eso
    // es de Administración. El servidor también lo cierra
    // (lib/recetas-permisos.ts, lib/insumos-permisos.ts, /api/diagnostico-costos).
    // Sí arma y cuenta su Vajilla y utensilios (/admin/vajilla, pedido de
    // Rodrigo, 27/10/2026): no tiene precio, no mueve costos ni cajas.
    rutas: ["/eventos/produccion", "/stock", "/admin/vajilla"],
  },
  {
    id: "barra",
    nombre: "Barra",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: Wine,
    iconColor: CREMA,
    // Barra hace tres cosas y nada más: contar lo que quedó en el salón
    // (/stock), consultar de qué está hecho cada cóctel (/admin/cocteles, de
    // solo lectura y sin precios) y ver qué se viene con las barras que
    // contrataron (/eventos/staff, el mismo calendario del staff externo).
    // NO entra al catálogo de insumos de bebidas (/admin/barra), donde se
    // editan unidades y precios, ni a las guías de producción
    // (/eventos/produccion). El primero de la lista es adonde cae si entra a
    // una ruta que no le toca.
    rutas: ["/stock", "/admin/cocteles", "/eventos/staff"],
  },
  {
    id: "administracion",
    nombre: "Administración",
    categoria: "gestion",
    color: DORADO,
    icon: BarChart2,
    iconColor: NEGRO,
    rutas: ["*"],
    // La vista de Clientes es solo de Soporte (pedido del 21/10/2026).
    rutasExcluidas: ["/eventos/produccion", "/clientes"],
  },
  {
    id: "coordinacion",
    nombre: "Coordinación",
    categoria: "gestion",
    color: DORADO,
    icon: ClipboardList,
    iconColor: NEGRO,
    rutas: ["/eventos/staff"],
  },
  {
    id: "cobro",
    nombre: "Cobrar cuota",
    categoria: "gestion",
    color: DORADO,
    icon: DollarSign,
    iconColor: NEGRO,
    rutas: ["/", "/eventos/pagos"],
  },
  {
    id: "vendedor",
    nombre: "Vendedor",
    categoria: "gestion",
    color: DORADO,
    icon: Briefcase,
    iconColor: NEGRO,
    // OJO: nunca dejar `rutas: []` — components/app-shell.tsx y
    // components/sidebar.tsx tratan un array vacío como "acceso total"
    // (mismo criterio que "*"), no como "sin acceso".
    rutas: ["/vendedor", "/vendedor/cotizar", "/vendedor/paquetes", "/vendedor/papelera"],
  },
  // Prototipo del simulador "Armá tu fiesta": lo que va a ver un cliente que
  // llega desde Instagram (lib/clientes-simulador.ts). No tiene PIN propio
  // (no está en getPins): entra Administración con su pase, o Diego con su
  // acceso rápido. Por eso el login solo muestra la tarjeta en esos casos.
  {
    id: "clientes",
    nombre: "Clientes",
    categoria: "gestion",
    color: DORADO,
    icon: PartyPopper,
    iconColor: NEGRO,
    rutas: ["/clientes"],
  },
  // Perfiles de solo lectura para staff externo: ven el calendario de
  // próximos eventos con su servicio resaltado (ver app/eventos/staff).
  {
    id: "dj",
    nombre: "DJ",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: Headphones,
    iconColor: CREMA,
    rutas: ["/eventos/staff"],
  },
  {
    id: "fotografo",
    nombre: "Fotógrafo",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: Camera,
    iconColor: CREMA,
    rutas: ["/eventos/staff"],
  },
  {
    id: "vestido",
    nombre: "Vestido",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: Shirt,
    iconColor: CREMA,
    rutas: ["/eventos/staff"],
  },
  {
    id: "pantalla",
    nombre: "Pantalla",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: Monitor,
    iconColor: CREMA,
    rutas: ["/eventos/staff"],
  },
  {
    id: "mantenimiento",
    nombre: "Mantenimiento",
    categoria: "evento",
    color: VERDE_EVENTO,
    icon: SprayCan,
    iconColor: CREMA,
    // Pedido de Diego (21/10/2026): la encargada de limpieza y mantenimiento
    // cuenta lo que hay de limpieza y papelería en cada salón (/stock, solo el
    // sector limpieza) y agrega artículos nuevos a la lista (/admin/limpieza).
    // Editar, borrar y corregir un salón con el lapicito queda para
    // Administración. El servidor también lo cierra (sectoresPermitidos,
    // puedeAgregarArticuloLimpieza y puedeEditarCatalogoLimpieza en
    // lib/stock-salones.ts).
    rutas: ["/stock", "/admin/limpieza"],
  },
  {
    id: "soporte",
    nombre: "Soporte",
    categoria: "gestion",
    color: DORADO,
    icon: Wrench,
    iconColor: NEGRO,
    rutas: ["*"],
    rutasExcluidas: ["/eventos/produccion"],
  },
]

/**
 * Cocina con la clave de Jefe de cocina puesta (16/12/2026, ver
 * lib/jefe-cocina.ts). No aparece en el login: es lo que devuelve
 * `perfilActivo` mientras la pestaña de Cocina tiene el pase. Suma el
 * recetario y Almacén (insumos de cocina) a las pantallas de Cocina.
 */
export function perfilJefeCocina(cocina: Perfil): Perfil {
  return {
    ...cocina,
    id: ID_JEFE_COCINA,
    nombre: "Cocina (jefe)",
    rutas: [...cocina.rutas, ...RUTAS_EXTRA_JEFE_COCINA],
  }
}

interface ProfileContextType {
  /** Con el modo Jefe de cocina activo, es el perfil "jefe_cocina" (ver perfilJefeCocina). */
  perfilActivo: Perfil | null
  hydrated: boolean
  seleccionarPerfil: (id: string, pin: string) => Promise<boolean>
  seleccionarPerfilRapido: (id: string) => Promise<boolean>
  seleccionarPerfilConPase: (id: string) => Promise<boolean>
  cerrarSesion: () => void
  /** ¿Esta pestaña de Cocina tiene puesta la clave de Jefe de cocina? */
  jefeCocinaActivo: boolean
  /** Pone la clave de Jefe de cocina. Devuelve el error para mostrar, o null si entró. */
  activarJefeCocina: (pin: string) => Promise<string | null>
  /** Vuelve a Cocina común (descarta el pase de esta pestaña). */
  salirJefeCocina: () => void
}

const ProfileContext = createContext<ProfileContextType | null>(null)

const QUICK_TOKEN_KEY = (id: string) => `acceso_rapido_${id}`
const SESSION_TOKEN_KEY = "lj_session_token"
const PERFIL_ACTIVO_KEY = "perfil_activo"
// Pase de Administración (ver signPaseAdmin en lib/auth/server.ts). Vive en
// sessionStorage: dura lo que la pestaña (máximo 12 horas) y NO se borra al
// "Cambiar perfil", que es justamente cuando se usa.
const PASE_ADMIN_KEY = "lj_pase_admin"
// Marca que lee el login para avisar "tu sesión venció" (ver app/login/page.tsx).
const SESION_VENCIDA_KEY = "lj_sesion_vencida"
// Pase de Jefe de cocina (ver lib/jefe-cocina.ts). En sessionStorage, como el
// de Administración: dura lo que la pestaña (máximo 12 horas).
const PASE_JEFE_COCINA_KEY = "lj_pase_jefe_cocina"

/** El pase de Jefe de cocina guardado, solo si sigue vigente. */
function paseJefeCocinaGuardado(): string | null {
  try {
    const pase = sessionStorage.getItem(PASE_JEFE_COCINA_KEY)
    if (pase && paseJefeCocinaVigente(pase)) return pase
    if (pase) sessionStorage.removeItem(PASE_JEFE_COCINA_KEY)
  } catch {}
  return null
}

// Se resuelve una sola vez por carga de página. Hace falta cachearlo acá y no
// leerlo directo en el componente: en desarrollo, StrictMode monta, desmonta y
// vuelve a montar el login, así que el primer montaje se llevaba la marca y el
// segundo ya no la encontraba (el aviso no aparecía nunca). Al vivir en el
// módulo, los remontajes ven el mismo valor; una recarga real sí lo reinicia.
let avisoSesionVencida: boolean | null = null

/**
 * ¿Llegamos al login porque la sesión venció y no se pudo renovar?
 * Consume la marca: la primera llamada de esta carga de página la lee y la
 * borra, y las siguientes devuelven ese mismo resultado.
 */
export function huboSesionVencida(): boolean {
  if (avisoSesionVencida === null) {
    try {
      avisoSesionVencida = sessionStorage.getItem(SESION_VENCIDA_KEY) === "1"
      sessionStorage.removeItem(SESION_VENCIDA_KEY)
    } catch {
      avisoSesionVencida = false
    }
  }
  return avisoSesionVencida
}

// Borra los rastros locales de la sesión. Vive a nivel módulo (y no dentro de
// ProfileProvider) porque también la usa el fetch parcheado de abajo, que
// corre fuera de React y no puede llamar a cerrarSesion().
function limpiarSesionLocal() {
  try {
    sessionStorage.removeItem(PERFIL_ACTIVO_KEY)
    sessionStorage.removeItem(SESSION_TOKEN_KEY)
    sessionStorage.removeItem("admin_usuario")
    sessionStorage.removeItem(PASE_JEFE_COCINA_KEY)
  } catch {}
  // Limpiar la atribución de actividad (Diego/Leila)
  try {
    document.cookie = "lj_usuario=; path=/; max-age=0"
  } catch {}
}

// Adjunta el token de sesión como header a todas las llamadas fetch a /api/*.
// Necesario porque en la vista previa embebida (iframe) las cookies pueden
// estar bloqueadas por el navegador (third-party cookie blocking).
//
// También reintenta una vez las llamadas a /api/db/* (el proxy a Supabase
// que usa lib/supabase/data-service.ts) si vienen con error 5xx: en dev,
// apenas arranca el servidor, StoreProvider dispara ~14 fetches en paralelo
// y Next/Turbopack todavía puede estar compilando esa ruta bajo demanda —
// la primera respuesta puede fallar aunque los datos estén bien (se ve como
// "Error fetching X: {}" en la consola). Un solo reintento alcanza porque
// una vez compilada la ruta, las siguientes llamadas ya funcionan solas.
//
// Y, por último, renueva la sesión cuando vence estando la pestaña abierta.
// La sesión dura 12 h (SESSION_DURATION_MS en lib/auth/server.ts) pero solo
// se validaba al montar ProfileProvider: una pestaña abierta de un día para
// el otro seguía pintada y funcionando en apariencia, mientras cada /api/*
// rebotaba en middleware.ts con 401 "No autorizado" (ej: "Marcar como
// finalizado" mostraba el toast "No se pudo guardar — No autorizado").
// Ahora un 401 dispara una renovación con el token de acceso rápido (30 días)
// y reintenta el pedido una sola vez; si no se puede renovar, va al login.
//
// SEGURIDAD (plata): el 401 lo corta el middleware ANTES de ejecutar la ruta,
// así que el reintento es la primera ejecución real — no puede duplicar un
// cobro ni un movimiento de caja. Además, cobrar cuota ya trae su propio
// candado de idempotencia (_operacionCobro / planDeCuotas.ultimaOperacionCobro
// en app/api/eventos/[id]/route.ts), que corta cualquier reejecución.
let fetchPatched = false

// Una sola renovación compartida: si varios pedidos vuelven 401 a la vez
// (lo normal, porque las pantallas disparan varios fetches en paralelo),
// todos esperan la misma promesa en vez de pedir un token cada uno.
let renovacionEnCurso: Promise<string | null> | null = null

function perfilActivoGuardado(): string | null {
  try {
    return sessionStorage.getItem(PERFIL_ACTIVO_KEY)
  } catch {
    return null
  }
}

/**
 * Renueva la sesión con el token de acceso rápido guardado en localStorage,
 * igual que hace el useEffect de validación del ProfileProvider.
 * Devuelve el sessionToken nuevo, o null si no se pudo renovar.
 * Nunca lanza: las llamadas de arriba solo miran si vino token o no.
 */
function renovarSesion(originalFetch: typeof window.fetch): Promise<string | null> {
  if (renovacionEnCurso) return renovacionEnCurso

  const promesa = (async (): Promise<string | null> => {
    const perfilId = perfilActivoGuardado()
    if (!perfilId) return null
    let quickToken: string | null = null
    try {
      quickToken = localStorage.getItem(QUICK_TOKEN_KEY(perfilId))
    } catch {}
    if (!quickToken) return null
    try {
      const res = await originalFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfilId, quickToken }),
      })
      if (!res.ok) return null
      const data = await res.json()
      if (!data?.ok || !data.sessionToken) return null
      try {
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.sessionToken)
        if (data.quickToken) localStorage.setItem(QUICK_TOKEN_KEY(perfilId), data.quickToken)
      } catch {}
      return data.sessionToken as string
    } catch {
      return null
    }
  })()

  renovacionEnCurso = promesa
  promesa.finally(() => {
    if (renovacionEnCurso === promesa) renovacionEnCurso = null
  })
  return promesa
}

/**
 * Sesión imposible de renovar: limpiar y mandar al login con el aviso.
 * No hace falta un flag de "ya estoy redirigiendo": limpiarSesionLocal() borra
 * el perfil activo, y el 401 de arriba se corta antes de llegar acá cuando no
 * hay perfil. Si dos 401 simultáneos llegan igual, asignar dos veces el mismo
 * href es inofensivo — y así evitamos un flag global que quede pegado y termine
 * bloqueando una redirección legítima más adelante.
 */
function mandarAlLogin() {
  limpiarSesionLocal()
  try {
    sessionStorage.setItem(SESION_VENCIDA_KEY, "1")
  } catch {}
  if (window.location.pathname !== "/login") {
    window.location.href = "/login"
  }
}

/**
 * ¿Se puede repetir este pedido tal cual? Un body ya consumido (FormData,
 * stream, o un Request cuyo cuerpo se leyó) no se puede reenviar: en ese caso
 * preferimos devolver el 401 antes que mandar un pedido incompleto.
 */
function sePuedeReintentar(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (input instanceof Request) return false
  const body = init?.body
  return body === undefined || body === null || typeof body === "string"
}
function patchFetchWithSession() {
  if (fetchPatched || typeof window === "undefined") return
  fetchPatched = true
  const originalFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    // Armar el request (agregar el header de sesión si corresponde) puede
    // fallar por motivos ajenos a la red (ej: sessionStorage bloqueado) —
    // ese try/catch queda separado del fetch en sí, para no confundir un
    // fallo de red real con "no hacía falta parchear nada".
    let finalInit = init
    let esProxyDb = false
    // Las rutas de /api/auth/* quedan siempre fuera del manejo de 401: son
    // las que usamos para renovar, y reintentarlas armaría un loop.
    let manejar401 = false
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      const esApiPropia = url.startsWith("/api/") || url.startsWith(`${window.location.origin}/api/`)
      esProxyDb = url.includes("/api/db/")
      const esAuth = url.includes("/api/auth/")
      manejar401 = esApiPropia && !esAuth
      if (esApiPropia && !esAuth) {
        const token = sessionStorage.getItem(SESSION_TOKEN_KEY)
        const paseJefe = paseJefeCocinaGuardado()
        if (token || paseJefe) {
          const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined))
          if (token && !headers.has("x-lj-session")) headers.set("x-lj-session", token)
          // El servidor solo lo mira si la sesión es de Cocina.
          if (paseJefe && !headers.has(HEADER_PASE_JEFE_COCINA)) headers.set(HEADER_PASE_JEFE_COCINA, paseJefe)
          finalInit = { ...init, headers }
        }
      }
    } catch {}

    let res = await originalFetch(input, finalInit)
    if (esProxyDb && res.status >= 500) {
      await new Promise((r) => setTimeout(r, 400))
      res = await originalFetch(input, finalInit)
    }

    if (res.status === 401 && manejar401) {
      // Sin perfil guardado no hay sesión que renovar: es alguien que todavía
      // no entró. Devolvemos el 401 tal cual y dejamos que la app haga lo suyo
      // (las páginas ya redirigen solas al login).
      if (!perfilActivoGuardado()) return res

      const nuevoToken = await renovarSesion(originalFetch)
      if (!nuevoToken) {
        mandarAlLogin()
        return res
      }
      if (!sePuedeReintentar(input, init)) return res

      // Un único reintento, con el token recién renovado.
      const headers = new Headers(init?.headers)
      headers.set("x-lj-session", nuevoToken)
      const paseJefe = paseJefeCocinaGuardado()
      if (paseJefe) headers.set(HEADER_PASE_JEFE_COCINA, paseJefe)
      return originalFetch(input, { ...init, headers })
    }

    return res
  }
}

// Aplicar el parche apenas se carga el módulo en el navegador, antes de que
// cualquier hook de datos (SWR, useEffect) dispare sus fetches.
if (typeof window !== "undefined") {
  patchFetchWithSession()
}

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  // Perfil con el que se entró. Lo que ven las pantallas es `perfilActivo`
  // (más abajo), que con el modo Jefe de cocina es perfilJefeCocina(cocina).
  const [perfilBase, setPerfilActivo] = useState<Perfil | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [paseJefe, setPaseJefe] = useState<string | null>(null)

  // Al recargar la pestaña, si quedó un pase vigente, sigue el modo jefe.
  useEffect(() => {
    setPaseJefe(paseJefeCocinaGuardado())
  }, [])

  // Cuando vence el pase (12 horas), vuelve solo a Cocina común.
  useEffect(() => {
    if (!paseJefe) return
    const restante = Math.max(0, (Number(paseJefe.split(".")[1]) || 0) - Date.now())
    const t = setTimeout(() => setPaseJefe(paseJefeCocinaGuardado()), Math.min(restante + 1000, 2 ** 31 - 1))
    return () => clearTimeout(t)
  }, [paseJefe])

  const jefeCocinaActivo = perfilBase?.id === "cocina" && !!paseJefe
  const perfilActivo = useMemo(
    () => (perfilBase && jefeCocinaActivo ? perfilJefeCocina(perfilBase) : perfilBase),
    [perfilBase, jefeCocinaActivo],
  )

  const activarJefeCocina = async (pin: string): Promise<string | null> => {
    try {
      let token: string | null = null
      try {
        token = sessionStorage.getItem(SESSION_TOKEN_KEY)
      } catch {}
      // /api/auth/* no lleva la sesión sola (ver el fetch parcheado): va acá.
      const res = await fetch("/api/auth/jefe-cocina", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { "x-lj-session": token } : {}) },
        body: JSON.stringify({ pin }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok || typeof data.pase !== "string") return data.error || "No se pudo abrir"
      try {
        sessionStorage.setItem(PASE_JEFE_COCINA_KEY, data.pase)
      } catch {}
      setPaseJefe(data.pase)
      return null
    } catch {
      return "Sin conexión. Probá de nuevo."
    }
  }

  const salirJefeCocina = () => {
    try {
      sessionStorage.removeItem(PASE_JEFE_COCINA_KEY)
    } catch {}
    setPaseJefe(null)
  }

  useEffect(() => {
    patchFetchWithSession()
    try {
      // Migración: eliminar PINs en texto plano guardados por versiones anteriores
      PERFILES.forEach((p) => {
        try {
          localStorage.removeItem(`pin_guardado_${p.id}`)
        } catch {}
      })

      const guardado = sessionStorage.getItem("perfil_activo")
      if (guardado) {
        const perfil = PERFILES.find((p) => p.id === guardado)
        if (perfil) {
          const validar = async () => {
            try {
              // 1. ¿La sesión actual (cookie o token) sigue vigente?
              const res = await fetch("/api/auth/session")
              if (res.ok) {
                setPerfilActivo(perfil)
                return
              }
              // 2. Intentar renovar automáticamente con el token de acceso rápido
              const quickToken = localStorage.getItem(QUICK_TOKEN_KEY(perfil.id))
              if (quickToken) {
                const login = await fetch("/api/auth/login", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ perfilId: perfil.id, quickToken }),
                })
                if (login.ok) {
                  const data = await login.json()
                  if (data.ok) {
                    try {
                      if (data.sessionToken) sessionStorage.setItem(SESSION_TOKEN_KEY, data.sessionToken)
                      if (data.quickToken) localStorage.setItem(QUICK_TOKEN_KEY(perfil.id), data.quickToken)
                    } catch {}
                    setPerfilActivo(perfil)
                    return
                  }
                }
              }
              // 3. Sin sesión válida: volver al login
              sessionStorage.removeItem("perfil_activo")
              sessionStorage.removeItem(SESSION_TOKEN_KEY)
            } catch {
              // Si falla la red, permitir el uso local para no bloquear al usuario
              setPerfilActivo(perfil)
            } finally {
              setHydrated(true)
            }
          }
          validar()
          return
        }
      }
    } catch {}
    setHydrated(true)
  }, [])

  const activar = (
    perfil: Perfil,
    quickToken?: string,
    sessionToken?: string,
    paseAdmin?: string,
    accesosRapidos?: Record<string, string>,
  ) => {
    setPerfilActivo(perfil)
    try {
      sessionStorage.setItem(PERFIL_ACTIVO_KEY, perfil.id)
      // Quien desbloquea todo (ver desbloqueaTodosLosPerfiles en
      // lib/auth/server.ts) recibe el acceso rápido de cada perfil.
      if (accesosRapidos) {
        for (const [id, token] of Object.entries(accesosRapidos)) {
          if (typeof token === "string" && token) localStorage.setItem(QUICK_TOKEN_KEY(id), token)
        }
      }
      if (quickToken) localStorage.setItem(QUICK_TOKEN_KEY(perfil.id), quickToken)
      if (sessionToken) sessionStorage.setItem(SESSION_TOKEN_KEY, sessionToken)
      if (paseAdmin) sessionStorage.setItem(PASE_ADMIN_KEY, paseAdmin)
    } catch {}
  }

  const seleccionarPerfil = async (id: string, pin: string): Promise<boolean> => {
    const perfil = PERFILES.find((p) => p.id === id)
    if (!perfil) return false
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfilId: id, pin, quien: quienIngresoGuardado() }),
      })
      if (!res.ok) return false
      const data = await res.json()
      if (!data.ok) return false
      activar(perfil, data.quickToken, data.sessionToken, data.paseAdmin, data.accesosRapidos)
      return true
    } catch {
      return false
    }
  }

  const seleccionarPerfilRapido = async (id: string): Promise<boolean> => {
    const perfil = PERFILES.find((p) => p.id === id)
    if (!perfil) return false
    let quickToken: string | null = null
    try {
      quickToken = localStorage.getItem(QUICK_TOKEN_KEY(id))
    } catch {}
    if (!quickToken) return false
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfilId: id, quickToken, quien: quienIngresoGuardado() }),
      })
      if (!res.ok) {
        // Token vencido o inválido: limpiar para pedir PIN de nuevo
        try {
          localStorage.removeItem(QUICK_TOKEN_KEY(id))
        } catch {}
        return false
      }
      const data = await res.json()
      if (!data.ok) return false
      activar(perfil, data.quickToken, data.sessionToken, data.paseAdmin, data.accesosRapidos)
      return true
    } catch {
      return false
    }
  }

  // Entrar a un perfil con el pase de Administración, sin su PIN. Si el pase
  // venció (o cambió el PIN de Administración), se borra y devuelve false para
  // que la pantalla de ingreso pida el PIN como siempre.
  const seleccionarPerfilConPase = async (id: string): Promise<boolean> => {
    const perfil = PERFILES.find((p) => p.id === id)
    const paseAdmin = paseAdminGuardado()
    if (!perfil || !paseAdmin) return false
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perfilId: id, paseAdmin }),
      })
      if (!res.ok) {
        if (res.status === 401) bloquearPerfiles()
        return false
      }
      const data = await res.json()
      if (!data.ok) return false
      activar(perfil, undefined, data.sessionToken)
      return true
    } catch {
      return false
    }
  }

  const cerrarSesion = () => {
    setPerfilActivo(null)
    setPaseJefe(null)
    limpiarSesionLocal()
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {})
  }

  return (
    <ProfileContext.Provider
      value={{
        perfilActivo,
        hydrated,
        seleccionarPerfil,
        seleccionarPerfilRapido,
        seleccionarPerfilConPase,
        cerrarSesion,
        jefeCocinaActivo,
        activarJefeCocina,
        salirJefeCocina,
      }}
    >
      {children}
    </ProfileContext.Provider>
  )
}

export function useProfile() {
  const ctx = useContext(ProfileContext)
  if (!ctx) throw new Error("useProfile debe usarse dentro de ProfileProvider")
  return ctx
}

/** Quién eligió ingresar en el login (lo guarda app/login en sessionStorage). */
function quienIngresoGuardado(): string | undefined {
  try {
    return sessionStorage.getItem("admin_usuario") || undefined
  } catch {
    return undefined
  }
}

export function tieneAccesoRapido(id: string): boolean {
  try {
    return !!localStorage.getItem(QUICK_TOKEN_KEY(id))
  } catch {
    return false
  }
}

function paseAdminGuardado(): string | null {
  try {
    return sessionStorage.getItem(PASE_ADMIN_KEY)
  } catch {
    return null
  }
}

/** ¿Esta pestaña tiene los perfiles desbloqueados por Administración? */
export function tienePaseAdmin(): boolean {
  return !!paseAdminGuardado()
}

/** Vuelve a pedir el PIN de cada perfil en esta pestaña. */
export function bloquearPerfiles() {
  try {
    sessionStorage.removeItem(PASE_ADMIN_KEY)
  } catch {}
}

export function olvidarAccesosRapidos() {
  PERFILES.forEach((p) => {
    try {
      localStorage.removeItem(QUICK_TOKEN_KEY(p.id))
    } catch {}
  })
}

/**
 * Nombre de la persona que eligió al entrar (Diego, Leila, Ricky, Aylin,
 * Salón, Soporte), leído de la cookie `lj_usuario` seteada en el login.
 * Vacío si el perfil actual no pide "¿quién ingresa?".
 */
export function usuarioActivo(): string {
  try {
    const match = document.cookie.match(/(?:^|;\s*)lj_usuario=([^;]+)/)
    return match ? decodeURIComponent(match[1]).trim() : ""
  } catch {
    return ""
  }
}
