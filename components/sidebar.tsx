"use client"
// bundle-bust: Sparkles import verified
import React from "react"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import {
  Home,
  Package,
  FlaskConical,
  Settings,
  Sparkles,
  ChevronLeft,
  ChevronDown,
  Warehouse,
  Wine,
  ChefHat,
  GlassWater,
  Calendar,
  Briefcase,
  Receipt,
  CreditCard,
  FileText,
  CalendarClock,
  List,
  Users,
  Bell,
  Lock,
  ClipboardList,
  BarChart2,
  Archive,
  Wallet,
  TrendingUp,
  Building,
  Building2,
  Calculator,
  SprayCan,
  UtensilsCrossed,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useStore } from "@/lib/store-context"
import { useUI } from "@/lib/ui-context"
import { useProfile } from "@/lib/profile-context"
import { JefeCocinaBoton } from "@/components/jefe-cocina-boton"
import { useClock } from "@/lib/clock-context"
import { generateId } from "@/lib/utils-client"

interface MenuItem {
  href: string
  label: string
  icon: React.ElementType
  children?: { href: string; label: string; icon: React.ElementType; locked?: boolean; badge?: boolean }[]
  locked?: boolean
  // Ítems que abre la clave de Jefe de cocina: van en dorado para que se vea
  // qué se sumó al menú de Cocina (pedido de Rodrigo, 17/12/2026).
  dorado?: boolean
}

// IDs de perfiles que tienen acceso completo (incluyendo secciones financieras)
const PERFILES_ACCESO_TOTAL = ["administracion", "soporte"]

const buildMenuItems = (perfilId: string | undefined, hayCotizacionesPendientes: boolean): MenuItem[] => {
  const tieneAccesoTotal = PERFILES_ACCESO_TOTAL.includes(perfilId ?? "")

  // Perfil "Cobrar cuota": menú mínimo con acceso directo, sin la carpeta
  // Finanzas bloqueada ni el resto de las secciones.
  if (perfilId === "cobro") {
    return [
      { href: "/", label: "Inicio", icon: Home },
      { href: "/eventos/pagos", label: "Cobrar cuota", icon: CreditCard },
    ]
  }

  // Perfiles de staff externo (solo lectura): un único acceso directo al
  // calendario de próximos eventos con su servicio resaltado.
  if (["dj", "fotografo", "vestido", "pantalla", "coordinacion"].includes(perfilId ?? "")) {
    return [{ href: "/eventos/staff", label: "Próximos eventos", icon: Calendar }]
  }

  // Barra: tres accesos y nada más. Contar lo que quedó en el salón, consultar
  // de qué está hecho cada cóctel (sin precios ni edición) y ver qué se viene
  // con las barras contratadas. Antes usaba el menú general filtrado por
  // rutas, que le dejaba ver el catálogo de bebidas y las guías de producción.
  if (perfilId === "barra") {
    return [
      { href: "/stock", label: "Stock por salón", icon: ClipboardList },
      { href: "/admin/cocteles", label: "Cocteles", icon: Wine },
      { href: "/eventos/staff", label: "Próximos eventos", icon: Calendar },
    ]
  }

  // Mantenimiento: contar el stock de limpieza de cada salón y agregar
  // artículos a la lista.
  if (perfilId === "mantenimiento") {
    return [
      { href: "/stock", label: "Contar stock", icon: ClipboardList },
      { href: "/admin/limpieza", label: "Artículos de limpieza", icon: SprayCan },
    ]
  }

  // Perfil "Vendedor"
  if (perfilId === "vendedor") {
    return [
      { href: "/vendedor", label: "Inicio", icon: Briefcase },
      { href: "/vendedor/cotizar", label: "Cotizar", icon: FileText },
      { href: "/vendedor/paquetes", label: "Paquetes", icon: Package },
    ]
  }

  // Perfil "Cocina": accesos directos sin carpetas, visibles al instante.
  // Sin Recetas ni Insumos: son de Administración (ver rutas en profile-context).
  // Vajilla y utensilios sí: es solo stock y lo lleva Cocina.
  if (perfilId === "cocina") {
    return [
      { href: "/", label: "Inicio", icon: Home },
      { href: "/eventos/produccion", label: "Proximos eventos", icon: Calendar },
      { href: "/stock", label: "Stock por salón", icon: ClipboardList },
      { href: "/admin/vajilla", label: "Vajilla y utensilios", icon: UtensilsCrossed },
    ]
  }

  // Cocina con la clave de Jefe de cocina (16/12/2026, lib/jefe-cocina.ts):
  // lo de Cocina más Recetas e Insumos Cocina (Almacén, con el lapicito del
  // stock por salón).
  if (perfilId === "jefe_cocina") {
    return [
      { href: "/", label: "Inicio", icon: Home },
      { href: "/eventos/produccion", label: "Proximos eventos", icon: Calendar },
      { href: "/admin/recetario", label: "Recetas", icon: ChefHat, dorado: true },
      { href: "/admin/almacen", label: "Insumos Cocina", icon: Warehouse, dorado: true },
      { href: "/stock", label: "Stock por salón", icon: ClipboardList },
      { href: "/admin/vajilla", label: "Vajilla y utensilios", icon: UtensilsCrossed },
    ]
  }

  return [
    { href: "/", label: "Inicio", icon: Home },
    {
      href: "/eventos",
      label: "Eventos",
      icon: Calendar,
      children: [
        { href: "/eventos/lista", label: "Lista", icon: List },
        { href: "/eventos/calendario", label: "Calendario", icon: Calendar, locked: !tieneAccesoTotal },
        // Contratos oculto del menú: el panel de contrato ahora se abre desde
        // Perfil del Evento (Cobrar cuota) con el botón "Editar Contrato".
        // La página /eventos/contratos sigue existiendo por URL directa.
        // { href: "/eventos/contratos", label: "Contratos", icon: FileText, locked: !tieneAccesoTotal },
        { href: "/eventos/vendedores", label: "Vendedores", icon: Users, locked: !tieneAccesoTotal },
        { href: "/eventos/cotizaciones", label: "Cotizaciones", icon: FileText, locked: !tieneAccesoTotal, badge: tieneAccesoTotal && hayCotizacionesPendientes },
        { href: "/eventos/finalizados", label: "Finalizados", icon: Archive },
      ],
    },
    {
      href: "/admin/almacen",
      label: "Almacen",
      icon: Package,
      children: [
        { href: "/admin/almacen", label: "Insumos Cocina", icon: Warehouse },
        { href: "/admin/barra", label: "Insumos Bebidas", icon: GlassWater },
        // Artículos de limpieza y papelería, con lo contado en cada salón
        // (pedido de Diego, 21/10/2026).
        { href: "/admin/limpieza", label: "Insumos Limpieza", icon: SprayCan },
        // Platos, cubiertos, ollas y utensilios de la cocina. Solo stock, sin
        // precio (pedido de Rodrigo, 27/10/2026).
        { href: "/admin/vajilla", label: "Vajilla y utensilios", icon: UtensilsCrossed },
        // Carga del conteo físico por salón (contar y enviar, con el
        // historial de cargas). Desde el 15/10/2026 también para
        // Administración y Soporte, para que puedan cargar un salón entero de
        // una vez sin ir insumo por insumo con el lapicito. Cocina y Barra
        // tienen su propio acceso en su menú (más arriba).
        { href: "/stock", label: "Contar stock", icon: ClipboardList },
        // La vista consolidada dejó de ser una entrada propia: ahora es la
        // pestaña "Stock por salón" adentro de Insumos Cocina e Insumos
        // Bebidas, al lado del catálogo que le corresponde.
      ],
    },
    {
      href: "/admin/recetario",
      label: "Produccion",
      icon: FlaskConical,
      children: [
        { href: "/admin/recetario", label: "Recetas", icon: ChefHat },
        { href: "/admin/cocteles", label: "Cocteles", icon: Wine },
        { href: "/eventos/produccion", label: "Guias Produccion", icon: ClipboardList },
      ],
    },
    {
      href: "/admin/servicios",
      label: "Finanzas",
      icon: Briefcase,
      locked: !tieneAccesoTotal,
      children: [
        // TEMP: ocultos mientras se trabaja en Caja Eventos / Caja Jazmines
        // { href: "/admin/catalogo-servicios", label: "Catalogo Servicios", icon: Briefcase },
        // { href: "/admin/servicios", label: "Servicios", icon: Briefcase },
        // { href: "/admin/personal", label: "Personal", icon: Users },
        // { href: "/admin/pagos-pendientes", label: "Pagos Personal", icon: Bell },
        // { href: "/admin/gastos-fijos", label: "Gastos Fijos", icon: Receipt },
        // { href: "/finanzas/cajas", label: "Cajas", icon: Wallet },
        { href: "/eventos/pagos", label: "Cobrar cuota", icon: CreditCard, locked: !tieneAccesoTotal },
        { href: "/finanzas/caja-eventos", label: "Caja Eventos", icon: Wallet },
        { href: "/finanzas/caja-jazmines", label: "Caja Jazmines", icon: Building2 },
        { href: "/finanzas/servicios", label: "Servicios", icon: Briefcase },
        { href: "/finanzas/personal", label: "Personal", icon: Users, locked: !tieneAccesoTotal },
        { href: "/finanzas/ipc", label: "IPC", icon: TrendingUp, locked: !tieneAccesoTotal },
        // Archivo de gastos y pagos archivados de las dos cajas (antes no tenía
        // entrada en el menú y solo se llegaba escribiendo la dirección).
        { href: "/finanzas/archivo", label: "Archivo", icon: Archive, locked: !tieneAccesoTotal },
        // { href: "/finanzas/cashflow", label: "Cashflow", icon: TrendingUp },
        // { href: "/finanzas/balance-mensual", label: "Balance Mensual", icon: BarChart2 },
        // { href: "/finanzas/configuracion", label: "Config. Cajas", icon: Settings },
        // { href: "/admin/calendario-pagos", label: "Calendario Ingresos", icon: CreditCard },
        // { href: "/admin/vencimientos", label: "Vencimientos", icon: CalendarClock },
      ],
    },
    { href: "/configuracion", label: "Configuracion", icon: Settings },
  ]
}

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { setEventoActual } = useStore()
  const { sidebarOpen, setSidebarOpen } = useUI()
  const { perfilActivo, cerrarSesion } = useProfile()
  const { ahora: fechaActual } = useClock()
  const [expandedSections, setExpandedSections] = useState<string[]>([])
  // Carpetas que la persona cerró a mano. Hace falta porque la carpeta de la
  // pantalla abierta se abre sola: sin esto, tocarla no la cerraba (pedido
  // del dueño, 30/10/2026). Al cambiar de pantalla se olvida.
  const [closedSections, setClosedSections] = useState<string[]>([])
  useEffect(() => {
    setClosedSections([])
  }, [pathname])

  // Puntito rojo en "Cotizaciones" cuando hay alguna esperando revisión.
  // Solo se consulta para los perfiles que pueden ver esa pantalla — se
  // refresca cada 30s para que Administración lo note sin recargar.
  const [hayCotizacionesPendientes, setHayCotizacionesPendientes] = useState(false)
  useEffect(() => {
    if (!PERFILES_ACCESO_TOTAL.includes(perfilActivo?.id ?? "")) return
    let cancelado = false
    const consultar = () => {
      fetch("/api/administracion/cotizaciones/pendientes")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelado && data?.ok) setHayCotizacionesPendientes((data.count || 0) > 0)
        })
        .catch(() => {})
    }
    consultar()
    const intervalo = setInterval(consultar, 30000)
    return () => {
      cancelado = true
      clearInterval(intervalo)
    }
  }, [perfilActivo?.id])

  // --- Apertura/cierre automático por hover ---
  // El panel se abre al acercar el mouse al borde y SIEMPRE se pliega solo
  // cuando el mouse queda fuera de él por más de 1 segundo (sin importar
  // cómo se abrió: hover, pestaña, botón o abierto al cargar la página).
  const asideRef = useRef<HTMLElement | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelarCierre = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }

  const abrirPorHover = () => {
    cancelarCierre()
    if (!sidebarOpen) {
      setSidebarOpen(true)
    }
  }

  const programarCierrePorHover = () => {
    cancelarCierre()
    closeTimerRef.current = setTimeout(() => {
      setSidebarOpen(false)
    }, 1000)
  }

  // Vigilancia global: cubre los casos donde onMouseLeave nunca dispara
  // (el mouse pasó por la zona caliente sin entrar al panel, el panel se
  // abrió con un click, o ya estaba abierto al navegar). Solo en desktop:
  // en mobile se cierra con el overlay oscuro.
  useEffect(() => {
    if (!sidebarOpen) return
    if (typeof window === "undefined" || !window.matchMedia("(min-width: 1024px)").matches) return

    const vigilarMouse = (e: PointerEvent) => {
      const aside = asideRef.current
      if (!aside) return
      const dentro = aside.contains(e.target as Node)
      if (dentro) {
        cancelarCierre()
      } else if (!closeTimerRef.current) {
        programarCierrePorHover()
      }
    }

    document.addEventListener("pointermove", vigilarMouse)
    return () => {
      document.removeEventListener("pointermove", vigilarMouse)
      cancelarCierre()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarOpen])

  // Construir items del menú según perfil activo
  const menuItems = buildMenuItems(perfilActivo?.id, hayCotizacionesPendientes)

  // Filtra los items del menú según rutas del perfil activo
  const rutasPermitidas = perfilActivo?.rutas ?? ["*"]
  const rutasExcluidas = perfilActivo?.rutasExcluidas ?? []
  const accesoTotal = rutasPermitidas.includes("*") || rutasPermitidas.length === 0

  const rutaExcluida = (href: string) =>
    rutasExcluidas.some((r) => href === r || href.startsWith(r + "/"))

  const rutaPermitida = (href: string) => {
    if (rutaExcluida(href)) return false
    if (accesoTotal) return true
    return rutasPermitidas.some((r) => href === r || href.startsWith(r + "/") || r.startsWith(href))
  }

  const filteredMenuItems = menuItems
    .map((item) => {
      if (item.children) {
        const hijosPermitidos = item.children.filter((c) => rutaPermitida(c.href))
        if (hijosPermitidos.length === 0) return null
        return { ...item, children: hijosPermitidos }
      }
      if (!rutaPermitida(item.href)) return null
      return item
    })
    .filter(Boolean) as MenuItem[]

  const handleCambiarPerfil = () => {
    cerrarSesion()
    router.push("/login")
  }

  // El panel se pliega solo al elegir una pantalla, en todos los perfiles
  // (pedido del dueño: el 22/10/2026 para Cocina y el 23/10/2026 para todos).
  // Antes solo se plegaba al sacar el mouse del panel o tocando el fondo
  // oscuro, y en pantallas táctiles quedaba abierto tapando la pantalla
  // elegida. Abrir o cerrar una carpeta no lo pliega: hay que elegir adentro.
  const cerrarAlElegir = () => setSidebarOpen(false)

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/"
    return pathname === href || pathname.startsWith(href + "/")
  }

  const isSectionActive = (item: MenuItem) => {
    if (isActive(item.href)) return true
    if (item.children) {
      return item.children.some((child) => isActive(child.href))
    }
    return false
  }

  const toggleSection = (item: MenuItem) => {
    const label = item.label
    if (isSectionExpanded(item)) {
      setExpandedSections((prev) => prev.filter((s) => s !== label))
      setClosedSections((prev) => (prev.includes(label) ? prev : [...prev, label]))
      return
    }
    // Solo permitir una sección abierta a la vez
    setExpandedSections([label])
    setClosedSections((prev) => prev.filter((s) => s !== label))
  }

  const isSectionExpanded = (item: MenuItem) => {
    if (closedSections.includes(item.label)) return false
    return expandedSections.includes(item.label) || isSectionActive(item)
  }

  const handlePlanificarFiesta = () => {
    cerrarAlElegir()
    setEventoActual(null)
    setTimeout(() => {
      setEventoActual({
        id: generateId(),
        nombre: "",
        fecha: new Date().toISOString().split("T")[0],
        horario: "",
        salon: undefined,
        tipoEvento: undefined,
        nombrePareja: "",
        adultos: 0,
        adolescentes: 0,
        ninos: 0,
        personasDietasEspeciales: 0,
        recetasAdultos: [],
        recetasAdolescentes: [],
        recetasNinos: [],
        recetasDietasEspeciales: [],
        multipliersAdultos: {},
        multipliersAdolescentes: {},
        multipliersNinos: {},
        multipliersDietasEspeciales: {},
        descripcionPersonalizada: "",
        barras: [],
      })
      router.push("/evento")
    }, 50)
  }

  return (
    <>
      {/* Zona caliente: al acercar el mouse al borde izquierdo se despliega */}
      {!sidebarOpen && (
        <div
          className="no-print fixed left-0 top-0 z-40 hidden h-screen w-2 lg:block"
          onMouseEnter={abrirPorHover}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        ref={asideRef}
        onMouseEnter={cancelarCierre}
        onMouseLeave={programarCierrePorHover}
        className={cn(
          "no-print fixed left-0 top-0 h-screen flex flex-col transition-all duration-300 z-40",
          sidebarOpen ? "w-56" : "w-0 overflow-hidden",
          "lg:relative",
          "bg-[#2d5a3d]"
        )}
      >
        {/* Logo Section */}
        <div className="flex items-start justify-between gap-2 px-5 pt-6 pb-3 bajo:pt-3 bajo:pb-2 lg:pt-4 lg:pb-2">
          <Link href="/" onClick={cerrarAlElegir} className="block min-w-0">
            <h1 className="text-lg font-bold text-[#f5f0e8] leading-tight">
              Los Jazmines
            </h1>
            <p className="text-sm text-[#f5f0e8]/70 font-medium">
              Sistema
              {/* En la compu la fecha va acá, en la misma línea, en vez de
                  ocupar su propia tarjeta (pedido de Rodrigo, 17/12/2026:
                  que entre todo el menú sin scroll). */}
              <span className="hidden text-xs font-normal text-[#f5f0e8]/60 lg:inline">
                {" · "}
                {fechaActual.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })}
              </span>
            </p>
          </Link>
          <button
            type="button"
            onClick={() => {
              cancelarCierre()
              setSidebarOpen(false)
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#f5f0e8]/60 transition-colors hover:bg-[#f5f0e8]/10 hover:text-[#f5f0e8]"
            aria-label="Plegar menu"
            title="Plegar menu"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>

        {/* Fecha del sistema (solo lectura) */}
        <div className="px-3 pb-3 bajo:pb-1 lg:hidden">
          <div className="flex w-full items-center gap-2 rounded-lg bg-[#f5f0e8]/8 px-3 py-2 text-[#f5f0e8]/80 bajo:py-1.5">
            <CalendarClock className="h-4 w-4 shrink-0" />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate text-xs font-semibold">
                {fechaActual.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })}
              </span>
              <span className="text-[10px] opacity-60 bajo:hidden">Fecha del sistema</span>
            </span>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 py-2 flex flex-col gap-0.5 overflow-y-auto">
          {filteredMenuItems.map((item) => {
            const Icon = item.icon
            const active = isSectionActive(item)
            const hasChildren = item.children && item.children.length > 0
            const expanded = hasChildren && isSectionExpanded(item) && !item.locked
            const isLocked = item.locked

            if (hasChildren) {
              return (
                <div key={item.label}>
                  <div
                    className={cn(
                      "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg transition-all duration-200 text-left bajo:py-2 lg:py-2",
                      isLocked
                        ? "text-[#f5f0e8]/40 cursor-not-allowed"
                        : active
                          ? "bg-[#f5f0e8]/15 text-[#f5f0e8] cursor-pointer"
                          : "text-[#f5f0e8]/80 hover:bg-[#f5f0e8]/10 hover:text-[#f5f0e8] cursor-pointer"
                    )}
                    onClick={() => !isLocked && toggleSection(item)}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="text-sm font-medium flex-1">{item.label}</span>
                    {isLocked ? (
                      <Lock className="h-4 w-4 shrink-0 text-[#f5f0e8]/40" />
                    ) : (
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 transition-transform duration-200",
                          expanded ? "rotate-0" : "-rotate-90"
                        )}
                      />
                    )}
                  </div>
                  {expanded && !isLocked && (
                    // En la compu, lo de adentro de la carpeta va en dos
                    // columnas: así Finanzas (7 pantallas) entra sin scroll
                    // en una notebook (pedido de Rodrigo, 17/12/2026). En el
                    // celu sigue la lista de siempre.
                    <div className="ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-[#f5f0e8]/15 pl-2 lg:mb-1 lg:ml-1 lg:grid lg:grid-cols-2 lg:gap-1 lg:border-l-0 lg:pl-0">
                      {item.children.map((child) => {
                        const ChildIcon = child.icon
                        const childActive = isActive(child.href)
                        const childLocked = child.locked
                        if (childLocked) {
                          return (
                            <div
                              key={child.href}
                              className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#f5f0e8]/30 cursor-not-allowed lg:min-h-9 lg:gap-1.5 lg:px-2 lg:py-1 lg:text-xs lg:leading-tight"
                            >
                              <ChildIcon className="h-4 w-4 shrink-0 lg:h-3.5 lg:w-3.5" />
                              <span className="flex-1 lg:min-w-0">{child.label}</span>
                              <Lock className="h-3 w-3 shrink-0" />
                            </div>
                          )
                        }
                        return (
                          <Link
                            key={child.href}
                            href={child.href}
                            onClick={cerrarAlElegir}
                            className={cn(
                              "flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-200 text-sm bajo:py-1.5 lg:min-h-9 lg:gap-1.5 lg:px-2 lg:py-1 lg:text-xs lg:leading-tight",
                              childActive
                                ? "bg-[#f5f0e8]/15 text-[#f5f0e8] font-medium"
                                : "text-[#f5f0e8]/70 hover:bg-[#f5f0e8]/10 hover:text-[#f5f0e8]"
                            )}
                          >
                            <ChildIcon className="h-4 w-4 shrink-0 lg:h-3.5 lg:w-3.5" />
                            <span className="flex-1 lg:min-w-0">{child.label}</span>
                            {child.badge && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="Hay cotizaciones esperando revisión" />
                            )}
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={cerrarAlElegir}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 bajo:py-2 lg:py-2",
                  item.dorado
                    ? active
                      ? "bg-[#d4a533] text-[#1a1a1a]"
                      : "text-[#e8c25a] hover:bg-[#d4a533]/15 hover:text-[#f0d27a]"
                    : active
                      ? "bg-[#f5f0e8]/15 text-[#f5f0e8]"
                      : "text-[#f5f0e8]/80 hover:bg-[#f5f0e8]/10 hover:text-[#f5f0e8]"
                )}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="text-sm font-medium">{item.label}</span>
              </Link>
            )
          })}
        </nav>

        {/* Cocina: botón dorado "Jefe de cocina", que pide su clave (o, ya
            abierto, deja volver a Cocina común). Ver lib/jefe-cocina.ts. */}
        {(perfilActivo?.id === "cocina" || perfilActivo?.id === "jefe_cocina") && (
          <div className="px-3 pb-3 -mt-[10px] bajo:mt-1 bajo:pb-2">
            <JefeCocinaBoton alElegir={cerrarAlElegir} />
          </div>
        )}

        {/* Generar Contrato Button (y, solo para Administración, "Cotizar" arriba) */}
        {!["cocina", "jefe_cocina", "barra", "cobro", "vendedor", "mantenimiento"].includes(perfilActivo?.id ?? "") && (
          // En la compu, "Cotizar" y "Generar Contrato" van uno al lado del
          // otro para que el menú entre sin scroll.
          <div className="px-3 pb-3 -mt-[10px] space-y-2 bajo:mt-1 bajo:pb-2 bajo:space-y-1.5 lg:mt-1 lg:flex lg:gap-2 lg:space-y-0 lg:pb-2">
            {perfilActivo?.id === "administracion" && (
              // Abre el cotizador del vendedor. Mismo estilo que "Generar
              // Contrato", con el dorado un poco más naranja y 3 px más bajo
              // (41 px contra 44 px).
              <Link
                href="/vendedor/cotizar"
                onClick={cerrarAlElegir}
                className="flex items-center gap-2 w-full h-[41px] bajo:h-9 px-4 rounded-lg bg-[#d49133] hover:bg-[#e09d40] text-[#1a1a1a] font-semibold text-sm transition-colors shadow-md lg:h-11 lg:min-w-0 lg:flex-1 lg:gap-1.5 lg:px-2.5 lg:text-xs lg:leading-tight"
              >
                <Calculator className="h-5 w-5 shrink-0 lg:h-4 lg:w-4" />
                <span className="flex-1 text-left">Cotizar</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handlePlanificarFiesta}
              className="flex items-center gap-2 w-full px-4 py-3 bajo:py-2 rounded-lg bg-[#d4a533] hover:bg-[#e0b040] text-[#1a1a1a] font-semibold text-sm transition-colors shadow-md lg:h-11 lg:min-w-0 lg:flex-1 lg:gap-1.5 lg:px-2.5 lg:py-0 lg:text-xs lg:leading-tight"
            >
              <Sparkles className="h-5 w-5 shrink-0 lg:h-4 lg:w-4" />
              <span className="flex-1 text-left">Generar Contrato</span>
            </button>
          </div>
        )}

        {/* Perfil activo + cambiar perfil */}
        {perfilActivo && (
          <div className="px-3 pb-3 border-t border-[#f5f0e8]/10 pt-3 bajo:py-2 lg:py-2">
            <div className="flex items-center gap-3 px-2 py-2 bajo:py-1.5 lg:py-1.5 rounded-xl bg-[#f5f0e8]/8 hover:bg-[#f5f0e8]/12 transition-colors group">
              {/* Avatar circular con color del perfil (blanco para "Cobrar cuota") */}
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-sm"
                style={{ backgroundColor: perfilActivo.id === "cobro" ? "#ffffff" : perfilActivo.color }}
              >
                <perfilActivo.icon
                  className="w-4 h-4"
                  style={{ color: perfilActivo.id === "cobro" ? perfilActivo.color : perfilActivo.iconColor }}
                />
              </div>
              {/* Nombre + acción */}
              <div className="flex-1 min-w-0 flex flex-col">
                <p className="text-[#f5f0e8] text-xs font-semibold leading-none truncate">{perfilActivo.nombre}</p>
                <button
                  type="button"
                  onClick={handleCambiarPerfil}
                  className="text-[10px] text-[#f5f0e8]/50 hover:text-[#f5f0e8]/90 transition-colors leading-none mt-[3px] text-left"
                >
                  Cambiar perfil
                </button>
              </div>
              {/* Icono de cambio */}
              <ChevronLeft className="h-3.5 w-3.5 text-[#f5f0e8]/30 group-hover:text-[#f5f0e8]/70 rotate-180 transition-colors shrink-0" />
            </div>
          </div>
        )}

        {/* Collapse toggle. En pantallas bajas y en la compu se esconde: la
            flecha de arriba, al lado de "Los Jazmines", hace lo mismo. */}
        <button
          onClick={() => {
            cancelarCierre()
            setSidebarOpen(false)
          }}
          className="flex items-center gap-2 px-5 py-3 border-t border-[#f5f0e8]/10 text-[#f5f0e8]/60 hover:text-[#f5f0e8]/90 text-sm transition-colors bajo:hidden lg:hidden"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Ocultar</span>
        </button>
      </aside>



      {/* Floating open button - visible only when sidebar is closed */}
      {!sidebarOpen && (
        /* Pestaña lateral al medio (acceso rápido) */
        <button
          onClick={() => setSidebarOpen(true)}
          onMouseEnter={abrirPorHover}
          className="no-print fixed left-0 top-1/2 -translate-y-1/2 z-50 flex items-center justify-center w-6 h-12 rounded-r-lg bg-[#2d5a3d] text-[#f5f0e8]/80 hover:text-[#f5f0e8] hover:w-7 shadow-md transition-all duration-200"
          aria-label="Desplegar menu"
        >
          <ChevronLeft className="h-4 w-4 rotate-180" />
        </button>
      )}

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </>
  )
}
