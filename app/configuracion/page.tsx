"use client"

import Link from "next/link"
import { LinkVolver } from "@/components/link-volver"
import { useStore } from "@/lib/store-context"
import { formatCurrency } from "@/lib/store"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Download, Upload, ArrowLeft, Trash2, History, Check, RefreshCw, Database, Package, ChefHat, Wine, ClipboardList, Cloud, Loader2, Plus, Minus, CalendarCheck, CalendarX, UtensilsCrossed, ChevronDown, ChevronUp, CreditCard, UserCheck, Wallet, Search, X, KeyRound, SprayCan } from "lucide-react"
import { useState, useEffect, useRef } from "react"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { useToast } from "@/hooks/use-toast"
import type { Insumo, Receta } from "@/lib/store"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { SalonesNombresCard } from "@/components/salones-nombres-card"
import { PERFILES } from "@/lib/profile-context"
import { StockSesionDetalleDialog } from "@/components/stock-sesion-detalle-dialog"

type ActivityEntry = {
  id: string
  tipo: "insumo" | "insumo_barra" | "insumo_limpieza" | "insumo_vajilla" | "receta" | "coctel" | "evento" | "stock_sesion"
  accion: "creado" | "eliminado" | "modificado" | "planificado"
  nombre: string
  detalle?: string
  created_at: string
}

const TIPO_LABELS: Record<string, string> = {
  insumo: "Insumo",
  insumo_barra: "Insumo Barra",
  insumo_limpieza: "Insumo Limpieza",
  insumo_vajilla: "Vajilla y utensilios",
  receta: "Receta",
  coctel: "Coctel",
  evento: "Evento",
  pago: "Pago",
  contrato: "Contrato",
  vencimiento: "Vencimiento",
  vendedor: "Vendedor",
  caja: "Caja",
  servicio: "Servicio",
  stock_sesion: "Stock por salón",
}

const ACCION_ICON: Record<string, React.ReactNode> = {
  creado: <Plus className="h-3.5 w-3.5" />,
  eliminado: <Minus className="h-3.5 w-3.5" />,
  modificado: <RefreshCw className="h-3.5 w-3.5" />,
  planificado: <CalendarCheck className="h-3.5 w-3.5" />,
  "extracción": <Minus className="h-3.5 w-3.5" />,
}

const ACCION_COLOR: Record<string, string> = {
  creado: "bg-green-100 text-green-700 border-green-200",
  eliminado: "bg-red-100 text-red-700 border-red-200",
  modificado: "bg-blue-100 text-blue-700 border-blue-200",
  planificado: "bg-amber-100 text-amber-700 border-amber-200",
  "extracción": "bg-red-100 text-red-700 border-red-200",
}

const TIPO_ICON: Record<string, React.ReactNode> = {
  insumo: <Package className="h-4 w-4 text-amber-600" />,
  insumo_barra: <Wine className="h-4 w-4 text-purple-600" />,
  insumo_limpieza: <SprayCan className="h-4 w-4 text-cyan-600" />,
  insumo_vajilla: <UtensilsCrossed className="h-4 w-4 text-orange-600" />,
  receta: <ChefHat className="h-4 w-4 text-emerald-600" />,
  coctel: <Wine className="h-4 w-4 text-rose-600" />,
  evento: <CalendarCheck className="h-4 w-4 text-sky-600" />,
  pago: <CreditCard className="h-4 w-4 text-green-600" />,
  contrato: <ClipboardList className="h-4 w-4 text-orange-600" />,
  vencimiento: <CalendarCheck className="h-4 w-4 text-amber-600" />,
  vendedor: <UserCheck className="h-4 w-4 text-teal-600" />,
  caja: <Wallet className="h-4 w-4 text-red-600" />,
  servicio: <ClipboardList className="h-4 w-4 text-indigo-600" />,
  stock_sesion: <ClipboardList className="h-4 w-4 text-emerald-600" />,
}

// Stock por salón ya no pide el PIN de stock (15/10/2026): se esconde de
// Contraseñas. La variable y su ruta quedan; la limpieza va aparte.
const MOSTRAR_PIN_STOCK = false

// Lo que devuelve /api/auth/pins: el PIN de cada perfil y el de carga
// extraordinaria de stock (deReserva: falta PIN_STOCK_EXTRA y se usa el del código).
interface PinsVigentes {
  perfiles: Record<string, string>
  stockExtra: { pin: string; deReserva: boolean }
  // Clave de Jefe de cocina (lib/jefe-cocina.ts); vacía si falta PIN_JEFE_COCINA.
  jefeCocina?: string
}

export default function ConfiguracionPage() {
  const { state, insumos, recetas, historial, setInsumos, setRecetas } = useStore()
  const { toast } = useToast()

  const [isRespaldoOpen, setIsRespaldoOpen] = useState(false)
  const [isConfigOpen, setIsConfigOpen] = useState(false)
  const [isPasswordsOpen, setIsPasswordsOpen] = useState(false)
  const [pins, setPins] = useState<PinsVigentes | null>(null)
  const [loadingPins, setLoadingPins] = useState(false)

  // Carga los PINs reales (ya resueltos desde variables de entorno) recién
  // la primera vez que se abre la carpeta — el endpoint solo responde si
  // el perfil activo es administración o soporte.
  useEffect(() => {
    if (!isPasswordsOpen || pins || loadingPins) return
    setLoadingPins(true)
    fetch("/api/auth/pins")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setPins(data))
      .catch(() => setPins(null))
      .finally(() => setLoadingPins(false))
  }, [isPasswordsOpen, pins, loadingPins])
  const [lastSaveTime, setLastSaveTime] = useState<Date | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncStatus, setSyncStatus] = useState<Record<string, { count: number; synced: boolean }>>({
    insumos: { count: 0, synced: true },
    insumosBarra: { count: 0, synced: true },
    recetas: { count: 0, synced: true },
    cocteles: { count: 0, synced: true },
    eventos: { count: 0, synced: true },
  })
  const [isRestoring, setIsRestoring] = useState(false)
  const [restoreProgress, setRestoreProgress] = useState(0)
  const [restoreStatus, setRestoreStatus] = useState("")

  // Activity log state
  const [activityLog, setActivityLog] = useState<ActivityEntry[]>([])
  // Detalle de una carga de Stock por salón (el id de actividad = id de la sesión).
  const [sesionStockAbierta, setSesionStockAbierta] = useState<string | null>(null)
  const [isLoadingActivity, setIsLoadingActivity] = useState(true)
  const [activitySearch, setActivitySearch] = useState("")
  const activitySearchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Check data status on mount and when state changes
  useEffect(() => {
    const checkDataStatus = async () => {
      try {
        const [insumosRes, insumosBarraRes, recetasRes, coctelesRes, eventosRes] = await Promise.all([
          fetch("/api/insumos").then(r => r.ok ? r.json() : []),
          fetch("/api/insumos-barra").then(r => r.ok ? r.json() : []),
          fetch("/api/recetas").then(r => r.ok ? r.json() : []),
          fetch("/api/cocteles").then(r => r.ok ? r.json() : []),
          fetch("/api/eventos").then(r => r.ok ? r.json() : []),
        ])
        
        setSyncStatus({
          insumos: { count: Array.isArray(insumosRes) ? insumosRes.length : 0, synced: true },
          insumosBarra: { count: Array.isArray(insumosBarraRes) ? insumosBarraRes.length : 0, synced: true },
          recetas: { count: Array.isArray(recetasRes) ? recetasRes.length : 0, synced: true },
          cocteles: { count: Array.isArray(coctelesRes) ? coctelesRes.length : 0, synced: true },
          eventos: { count: Array.isArray(eventosRes) ? eventosRes.length : 0, synced: true },
        })
        
        // Get last save time from localStorage metadata
        const STORAGE_KEY = "los-jazmines-data"
        const savedData = localStorage.getItem(STORAGE_KEY)
        if (savedData) {
          const parsed = JSON.parse(savedData)
          if (parsed._lastSaved) {
            setLastSaveTime(new Date(parsed._lastSaved))
          } else {
            setLastSaveTime(new Date())
          }
        }
      } catch (error) {
        console.error("Error checking data status:", error)
      }
    }
    
    checkDataStatus()
  }, [state])

  // Load activity log
  const fetchActivity = async (query?: string) => {
    setIsLoadingActivity(true)
    try {
      const url = query && query.trim() ? `/api/activity-log?q=${encodeURIComponent(query.trim())}` : "/api/activity-log"
      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        setActivityLog(Array.isArray(data) ? data : [])
      }
    } catch {
      // silently fail
    } finally {
      setIsLoadingActivity(false)
    }
  }

  useEffect(() => {
    fetchActivity()
  }, [])

  // Buscar en el historial con una pequeña espera para no disparar una consulta por cada tecla
  useEffect(() => {
    if (activitySearchDebounceRef.current) {
      clearTimeout(activitySearchDebounceRef.current)
    }
    activitySearchDebounceRef.current = setTimeout(() => {
      fetchActivity(activitySearch)
    }, 350)
    return () => {
      if (activitySearchDebounceRef.current) {
        clearTimeout(activitySearchDebounceRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activitySearch])

  const handleManualSync = async () => {
    setIsSyncing(true)
    try {
      // Save current timestamp to localStorage
      const STORAGE_KEY = "los-jazmines-data"
      const savedData = localStorage.getItem(STORAGE_KEY)
      if (savedData) {
        const parsed = JSON.parse(savedData)
        parsed._lastSaved = new Date().toISOString()
        localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed))
      }
      setLastSaveTime(new Date())
      
      toast({
        title: "Datos sincronizados",
        description: "Toda la informacion esta guardada correctamente.",
      })
    } catch (error) {
      toast({
        title: "Error al sincronizar",
        description: "Hubo un problema al guardar los datos.",
        variant: "destructive",
      })
    } finally {
      setIsSyncing(false)
    }
  }

  const formatLastSaveTime = (date: Date | null) => {
    if (!date) return "Sin informacion"
    return date.toLocaleString("es-AR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }

  // ==================== BACKUP FUNCTIONS ====================

  const exportFullBackup = () => {
    // Fetch ALL data from localStorage
    const STORAGE_KEY = "los-jazmines-data"
    const storedData = localStorage.getItem(STORAGE_KEY)
    
    const backup = {
      version: "2.0",
      date: new Date().toISOString(),
      data: storedData ? JSON.parse(storedData) : { insumos, recetas, historial, eventoActual: null }
    }
    
    const dataStr = JSON.stringify(backup, null, 2)
    const dataBlob = new Blob([dataStr], { type: "application/json" })
    const url = URL.createObjectURL(dataBlob)
    const link = document.createElement("a")
    link.href = url
    link.download = "LosJazmines_Backup.json"
    link.click()
    URL.revokeObjectURL(url)

    toast({
      title: "Copia guardada",
      description: "El archivo se descargo en tu computadora",
    })
  }

  const importFullBackup = () => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = ".json,application/json"
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return

      const reader = new FileReader()
      reader.onload = async (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string)

          // SAFETY CHECK 1: Validate the file has valid data keys
          const data = parsed.data || parsed // Support both v2.0 format and legacy
          if (!data.insumos && !data.recetas) {
            toast({
              title: "Archivo invalido",
              description: "Este archivo no contiene datos validos del sistema.",
              variant: "destructive",
            })
            return
          }

          // SAFETY CHECK 2: User Confirmation
          const confirmed = window.confirm(
            "ATENCION: Esto sincronizara los datos del archivo con la base de datos en la nube. Los insumos y recetas existentes se actualizaran y los nuevos se crearan. Continuar?"
          )
          
          if (!confirmed) return

          // START CLOUD SYNC
          setIsRestoring(true)
          setRestoreProgress(0)
          setRestoreStatus("Preparando sincronizacion...")

          const results = {
            insumosCreated: 0,
            insumosUpdated: 0,
            insumosBarraCreated: 0,
            insumosBarraUpdated: 0,
            recetasCreated: 0,
            recetasUpdated: 0,
            coctelesCreated: 0,
            coctelesUpdated: 0,
          }

          // Get existing data from DB to compare
          const [existingInsumos, existingInsumosBarra, existingRecetas, existingCocteles] = await Promise.all([
            fetch("/api/insumos").then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) ? d : []),
            fetch("/api/insumos-barra").then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) ? d : []),
            fetch("/api/recetas").then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) ? d : []),
            fetch("/api/cocteles").then(r => r.ok ? r.json() : []).then(d => Array.isArray(d) ? d : []),
          ])

          const existingInsumosMap = new Map(existingInsumos.map((i: any) => [i.codigo, i]))
          const existingInsumosBarraMap = new Map(existingInsumosBarra.map((i: any) => [i.codigo, i]))
          const existingRecetasMap = new Map(existingRecetas.map((r: any) => [r.nombre, r]))
          const existingCoctelesMap = new Map(existingCocteles.map((c: any) => [c.nombre, c]))

          // Calculate total items for progress
          const totalItems = 
            (data.insumos?.length || 0) + 
            (data.insumosBarra?.length || 0) + 
            (data.recetas?.length || 0) + 
            (data.cocteles?.length || 0)
          let processedItems = 0

          // SYNC INSUMOS (Cocina)
          if (data.insumos && Array.isArray(data.insumos)) {
            setRestoreStatus("Sincronizando insumos de cocina...")
            for (const insumo of data.insumos) {
              const existing = existingInsumosMap.get(insumo.codigo)
              const payload = {
                codigo: insumo.codigo,
                descripcion: insumo.descripcion,
                unidad: insumo.unidad,
                stockActual: insumo.stockActual ?? insumo.stock_actual ?? 0,
                precioUnitario: insumo.precioUnitario ?? insumo.precio_unitario ?? 0,
                proveedor: insumo.proveedor || "",
              }

              if (existing) {
                // Update existing
                await fetch(`/api/insumos/${existing.id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.insumosUpdated++
              } else {
                // Create new
                await fetch("/api/insumos", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.insumosCreated++
              }
              processedItems++
              setRestoreProgress(Math.round((processedItems / totalItems) * 100))
            }
          }

          // SYNC INSUMOS BARRA
          if (data.insumosBarra && Array.isArray(data.insumosBarra)) {
            setRestoreStatus("Sincronizando insumos de barra...")
            for (const insumo of data.insumosBarra) {
              const existing = existingInsumosBarraMap.get(insumo.codigo)
              const payload = {
                codigo: insumo.codigo,
                descripcion: insumo.descripcion,
                unidad: insumo.unidad,
                categoria: insumo.categoria || "Otros",
                stockActual: insumo.stockActual ?? insumo.stock_actual ?? 0,
                precioUnitario: insumo.precioUnitario ?? insumo.precio_unitario ?? 0,
                proveedor: insumo.proveedor || "",
              }

              if (existing) {
                await fetch(`/api/insumos-barra/${existing.id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.insumosBarraUpdated++
              } else {
                await fetch("/api/insumos-barra", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.insumosBarraCreated++
              }
              processedItems++
              setRestoreProgress(Math.round((processedItems / totalItems) * 100))
            }
          }

          // SYNC RECETAS
          if (data.recetas && Array.isArray(data.recetas)) {
            setRestoreStatus("Sincronizando recetas...")
            for (const receta of data.recetas) {
              const existing = existingRecetasMap.get(receta.nombre)
              
              // Map backup format to API format
              // Backup: { insumoId, detalleCorte, cantidadBasePorPersona, unidadReceta }
              // API expects: { insumoId, cantidadBasePorPersona, unidadReceta, detalleCorte }
              const insumos = (receta.insumos || receta.ingredientes || []).map((ing: any) => ({
                insumoId: ing.insumoId || ing.id,
                cantidadBasePorPersona: ing.cantidadBasePorPersona ?? ing.cantidad ?? 0,
                unidadReceta: ing.unidadReceta || ing.unidad || "GRS",
                detalleCorte: ing.detalleCorte || "",
              }))
              
              const payload = {
                nombre: receta.nombre,
                categoria: receta.categoria || "Plato Principal",
                porcionesBase: receta.porcionesBase ?? receta.porciones ?? 1,
                instrucciones: receta.instrucciones || null,
                insumos,
              }

              if (existing) {
                await fetch(`/api/recetas/${existing.id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.recetasUpdated++
              } else {
                await fetch("/api/recetas", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.recetasCreated++
              }
              processedItems++
              setRestoreProgress(Math.round((processedItems / totalItems) * 100))
            }
          }

          // SYNC COCTELES
          if (data.cocteles && Array.isArray(data.cocteles)) {
            setRestoreStatus("Sincronizando cocteles...")
            for (const coctel of data.cocteles) {
              const existing = existingCoctelesMap.get(coctel.nombre)
              
              const insumos = (coctel.insumos || coctel.ingredientes || []).map((ing: any) => ({
                insumoId: ing.insumoId || ing.id,
                cantidadBasePorPersona: ing.cantidadBasePorPersona ?? ing.cantidad ?? 0,
                unidadReceta: ing.unidadReceta || ing.unidad || "ML",
                detalleCorte: ing.detalleCorte || "",
              }))
              
              const payload = {
                nombre: coctel.nombre,
                categoria: coctel.categoria || "Coctel",
                porcionesBase: coctel.porcionesBase ?? coctel.porciones ?? 1,
                instrucciones: coctel.instrucciones || null,
                insumos,
              }

              if (existing) {
                await fetch(`/api/cocteles/${existing.id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.coctelesUpdated++
              } else {
                await fetch("/api/cocteles", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(payload),
                })
                results.coctelesCreated++
              }
              processedItems++
              setRestoreProgress(Math.round((processedItems / totalItems) * 100))
            }
          }

          // Also save to localStorage for local state
          const STORAGE_KEY = "los-jazmines-data"
          const existingLocalData = localStorage.getItem(STORAGE_KEY)
          const localData = existingLocalData ? JSON.parse(existingLocalData) : {}
          localStorage.setItem(STORAGE_KEY, JSON.stringify({
            ...localData,
            ...data,
            _lastSaved: new Date().toISOString(),
          }))

          setRestoreProgress(100)
          setRestoreStatus("Sincronizacion completada!")
          setLastSaveTime(new Date())

          // Show results
          const totalCreated = results.insumosCreated + results.insumosBarraCreated + results.recetasCreated + results.coctelesCreated
          const totalUpdated = results.insumosUpdated + results.insumosBarraUpdated + results.recetasUpdated + results.coctelesUpdated

          toast({
            title: "Sincronizacion exitosa",
            description: `${totalCreated} registros creados, ${totalUpdated} actualizados.`,
          })

          // Refresh data status
          setTimeout(() => {
            setIsRestoring(false)
            window.location.reload()
          }, 2000)

        } catch (error) {
          console.error("[v0] Import error:", error)
          setIsRestoring(false)
          toast({
            title: "Error al sincronizar",
            description: "Hubo un problema al procesar el archivo.",
            variant: "destructive",
          })
        }
      }
      reader.readAsText(file)
    }
    input.click()
  }

  const resetToDefaults = () => {
    localStorage.removeItem("los-jazmines-data")
    toast({
      title: "Sistema reiniciado",
      description: "Se cargaron los datos predeterminados. Recargando...",
    })
    setTimeout(() => window.location.reload(), 1000)
  }

  // ==================== ACTIVITY LOG FUNCTIONS ====================

  const handleClearActivity = async () => {
    try {
      await fetch("/api/activity-log", { method: "DELETE" })
      setActivityLog([])
      toast({ title: "Historial limpiado" })
    } catch {
      toast({ title: "Error al limpiar", variant: "destructive" })
    }
  }

  const formatActivityTime = (iso: string) => {
    const d = new Date(iso)
    return d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-4xl flex items-center gap-4">
          <LinkVolver href="/" className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-6 w-6" />
          </LinkVolver>
          <h1 className="text-xl font-semibold">Configuracion</h1>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8 space-y-8">
        {/* Section -1: Contraseñas (colapsable) — solo visible para
            administración y soporte, que son los únicos perfiles con
            acceso a esta pantalla. */}
        <Collapsible open={isPasswordsOpen} onOpenChange={setIsPasswordsOpen}>
        <Card>
          <CardHeader className="pb-4">
            <CollapsibleTrigger asChild>
              <button className="w-full text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-xl">
                      <KeyRound className="h-6 w-6" />
                      Contraseñas
                    </CardTitle>
                    <CardDescription className="text-base mt-1">
                      PIN de acceso de cada perfil
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-3">
                    {isPasswordsOpen ? (
                      <ChevronUp className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </button>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
          <CardContent className="space-y-4 pt-0">
            {loadingPins && (
              <div className="flex items-center gap-2 text-muted-foreground text-sm py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
              </div>
            )}
            {!loadingPins && !pins && (
              <p className="text-sm text-muted-foreground py-4">
                No se pudieron cargar los PINs. Solo administración y soporte pueden verlos.
              </p>
            )}
            {pins && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {PERFILES.map((perfil) => (
                  <div
                    key={perfil.id}
                    className="flex items-center gap-3 p-3 border rounded-lg"
                  >
                    <div
                      className="h-9 w-9 shrink-0 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: perfil.color }}
                    >
                      <perfil.icon className="w-4 h-4" style={{ color: perfil.iconColor }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{perfil.nombre}</p>
                      <p className="text-lg font-mono font-bold tracking-wider">{pins.perfiles?.[perfil.id] || "Sin cargar"}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {pins && (
              // Clave de Jefe de cocina (16/12/2026): no es un perfil del
              // login; la pone Cocina en el botón dorado de su menú.
              <div className="flex items-center gap-3 p-3 border rounded-lg">
                <div className="h-9 w-9 shrink-0 rounded-full flex items-center justify-center bg-[#d4a533]">
                  <ChefHat className="w-4 h-4 text-[#1a1a1a]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Clave de Jefe de cocina</p>
                  <p className="text-xs text-muted-foreground">
                    La pide el botón dorado del menú de Cocina para editar recetas, insumos de cocina y el stock.
                  </p>
                  {!pins.jefeCocina && (
                    <p className="text-xs text-amber-700 mt-1">Falta cargar PIN_JEFE_COCINA en Vercel: hasta entonces no abre.</p>
                  )}
                </div>
                <p className="text-lg font-mono font-bold tracking-wider shrink-0">{pins.jefeCocina || "Sin cargar"}</p>
              </div>
            )}
            {MOSTRAR_PIN_STOCK && pins?.stockExtra && (
              <div className="flex items-center gap-3 p-3 border rounded-lg">
                <div className="h-9 w-9 shrink-0 rounded-full flex items-center justify-center bg-muted">
                  <Package className="w-4 h-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">PIN de carga extraordinaria de stock</p>
                  <p className="text-xs text-muted-foreground">Lo pide Stock por salón para contar sin un evento terminado.</p>
                  {pins.stockExtra.deReserva && (
                    <p className="text-xs text-amber-700 mt-1">
                      Es el de reserva, que está en el código público. Conviene cargar PIN_STOCK_EXTRA en Vercel.
                    </p>
                  )}
                </div>
                <p className="text-lg font-mono font-bold tracking-wider shrink-0">{pins.stockExtra.pin}</p>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              Se pueden cambiar por variable de entorno (PIN_COCINA, PIN_BARRA, etc.) sin tocar código.
              La clave maestra (PIN_MAESTRO, de 8 números o más) entra a cualquier perfil y no se muestra acá.
            </p>
          </CardContent>
          </CollapsibleContent>
        </Card>
        </Collapsible>

        {/* Section 0: Estado de Guardado (colapsable) */}
        <Collapsible open={isConfigOpen} onOpenChange={setIsConfigOpen}>
        <Card>
          <CardHeader className="pb-4">
            <CollapsibleTrigger asChild>
              <button className="w-full text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-xl">
                      <Database className="h-6 w-6" />
                      Estado de Guardado
                    </CardTitle>
                    <CardDescription className="text-base mt-1">
                      Informacion almacenada en la base de datos
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-3">
                    {isConfigOpen ? (
                      <ChevronUp className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </button>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
          <CardContent className="space-y-4 pt-0">
            {/* Last save time */}
            <div className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
              <span className="text-muted-foreground">Ultimo guardado automatico:</span>
              <span className="font-medium">{formatLastSaveTime(lastSaveTime)}</span>
            </div>
            
            {/* Data counts grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
              <div className="flex items-center gap-3 p-4 border rounded-lg">
                <div className="h-10 w-10 rounded-full bg-amber-100 flex items-center justify-center">
                  <Package className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{syncStatus.insumos.count}</p>
                  <p className="text-sm text-muted-foreground">Insumos Cocina</p>
                </div>
                {syncStatus.insumos.synced && (
                  <Check className="h-4 w-4 text-green-500 ml-auto" />
                )}
              </div>
              
              <div className="flex items-center gap-3 p-4 border rounded-lg">
                <div className="h-10 w-10 rounded-full bg-purple-100 flex items-center justify-center">
                  <Wine className="h-5 w-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{syncStatus.insumosBarra.count}</p>
                  <p className="text-sm text-muted-foreground">Insumos Barra</p>
                </div>
                {syncStatus.insumosBarra.synced && (
                  <Check className="h-4 w-4 text-green-500 ml-auto" />
                )}
              </div>
              
              <div className="flex items-center gap-3 p-4 border rounded-lg">
                <div className="h-10 w-10 rounded-full bg-emerald-100 flex items-center justify-center">
                  <ChefHat className="h-5 w-5 text-emerald-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{syncStatus.recetas.count}</p>
                  <p className="text-sm text-muted-foreground">Recetas</p>
                </div>
                {syncStatus.recetas.synced && (
                  <Check className="h-4 w-4 text-green-500 ml-auto" />
                )}
              </div>
              
              <div className="flex items-center gap-3 p-4 border rounded-lg">
                <div className="h-10 w-10 rounded-full bg-rose-100 flex items-center justify-center">
                  <ClipboardList className="h-5 w-5 text-rose-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{syncStatus.cocteles.count}</p>
                  <p className="text-sm text-muted-foreground">Cocteles</p>
                </div>
                {syncStatus.cocteles.synced && (
                  <Check className="h-4 w-4 text-green-500 ml-auto" />
                )}
              </div>

              <div className="flex items-center gap-3 p-4 border rounded-lg">
                <div className="h-10 w-10 rounded-full bg-sky-100 flex items-center justify-center">
                  <CalendarCheck className="h-5 w-5 text-sky-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{syncStatus.eventos.count}</p>
                  <p className="text-sm text-muted-foreground">Eventos</p>
                </div>
                {syncStatus.eventos.synced && (
                  <Check className="h-4 w-4 text-green-500 ml-auto" />
                )}
              </div>
            </div>
          </CardContent>
          </CollapsibleContent>
        </Card>
        </Collapsible>

        {/* Section 1: Historial de Actividad (el chat con IA lleva acá con #historial-actividad) */}
        <Card id="historial-actividad" className="scroll-mt-4">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-xl">
                  <History className="h-6 w-6" />
                  Historial de Actividad
                </CardTitle>
                <CardDescription className="text-base">
                  Registro de acciones realizadas en el sistema
                </CardDescription>
              </div>
            <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => fetchActivity(activitySearch)}
                  disabled={isLoadingActivity}
                >
                  <RefreshCw className={`h-4 w-4 mr-1 ${isLoadingActivity ? "animate-spin" : ""}`} />
                  Actualizar
                </Button>
              {activityLog.length > 0 && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-4 w-4 mr-1" />
                      Limpiar
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Limpiar historial</AlertDialogTitle>
                      <AlertDialogDescription>
                        Esto eliminara permanentemente todo el historial de actividad.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction
                        className="bg-destructive hover:bg-destructive/90"
                        onClick={handleClearActivity}
                      >
                        Limpiar
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={activitySearch}
                onChange={(e) => setActivitySearch(e.target.value)}
                placeholder="Buscar por nombre de evento, insumo, vendedor, DNI, monto..."
                className="pl-9 pr-9 h-11 text-base"
              />
              {activitySearch && (
                <button
                  type="button"
                  onClick={() => setActivitySearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            {isLoadingActivity ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Cargando actividad...</span>
              </div>
            ) : activityLog.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <History className="h-10 w-10 mx-auto mb-2 opacity-30" />
                {activitySearch ? (
                  <>
                    <p className="text-base">Sin resultados para &quot;{activitySearch}&quot;</p>
                    <p className="text-sm mt-1">Probá con otra palabra: el nombre del evento, un vendedor, un DNI o un monto</p>
                  </>
                ) : (
                  <>
                    <p className="text-base">Sin actividad registrada</p>
                    <p className="text-sm mt-1">Las acciones apareceran aqui automaticamente</p>
                  </>
                )}
              </div>
            ) : (
              <ScrollArea className="h-[420px] pr-2">
                <div className="space-y-2">
                  {activityLog.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                        {TIPO_ICON[entry.tipo]}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm truncate">{entry.nombre}</span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${ACCION_COLOR[entry.accion]}`}>
                            {ACCION_ICON[entry.accion]}
                            {entry.accion}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {TIPO_LABELS[entry.tipo]}
                          </Badge>
                        </div>
                        {entry.detalle && (
                          <p className="text-xs text-muted-foreground mt-0.5">{entry.detalle}</p>
                        )}
                        {entry.tipo === "stock_sesion" && (
                          <button
                            type="button"
                            onClick={() => setSesionStockAbierta(entry.id)}
                            className="mt-1 text-xs font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
                          >
                            Ver detalle
                          </button>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap shrink-0 pt-0.5">
                        {formatActivityTime(entry.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>

        <StockSesionDetalleDialog sesionId={sesionStockAbierta} onClose={() => setSesionStockAbierta(null)} />

        {/* Nombres de Salones */}
        <SalonesNombresCard />

        {/* Section 2: Respaldo y Recuperacion (colapsable) */}
        <Collapsible open={isRespaldoOpen} onOpenChange={setIsRespaldoOpen}>
        <Card>
          <CardHeader className="pb-4">
            <CollapsibleTrigger asChild>
              <button className="w-full text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-xl">
                      <Download className="h-6 w-6" />
                      Respaldo y Recuperacion de Datos
                    </CardTitle>
                    <CardDescription className="text-base mt-1">
                      Guarda una copia de tu sistema en la computadora para no perder nada.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {isRespaldoOpen ? (
                      <ChevronUp className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </button>
            </CollapsibleTrigger>
          </CardHeader>
          <CollapsibleContent>
          <CardContent className="pt-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card A: Export/Download */}
            <Card className="border-2 border-blue-200 bg-blue-50">
              <CardContent className="pt-6 pb-6 flex flex-col items-center text-center space-y-4">
                <div className="h-16 w-16 rounded-full bg-blue-500 flex items-center justify-center">
                  <Download className="h-8 w-8 text-white" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-blue-900">GUARDAR COPIA</h3>
                  <p className="text-base text-blue-700 mt-1">Descarga todos tus datos</p>
                </div>
                <Button 
                  onClick={exportFullBackup} 
                  className="w-full h-16 text-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Download className="mr-3 h-6 w-6" />
                  DESCARGAR COPIA
                </Button>
                <p className="text-sm text-blue-600">Guardar en mi PC</p>
              </CardContent>
            </Card>

            {/* Card B: Import/Restore */}
            <Card className="border-2 border-green-200 bg-green-50">
              <CardContent className="pt-6 pb-6 flex flex-col items-center text-center space-y-4">
                <div className="h-16 w-16 rounded-full bg-green-500 flex items-center justify-center">
                  <Cloud className="h-8 w-8 text-white" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-green-900">RESTAURAR A LA NUBE</h3>
                  <p className="text-base text-green-700 mt-1">Sincronizar archivo con la base de datos</p>
                </div>
                
                {isRestoring ? (
                  <div className="w-full space-y-3">
                    <div className="flex items-center justify-center gap-2 text-green-700">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span className="text-sm font-medium">{restoreStatus}</span>
                    </div>
                    <Progress value={restoreProgress} className="h-3" />
                    <p className="text-lg font-bold text-green-800">{restoreProgress}%</p>
                  </div>
                ) : (
                  <>
                    <Button 
                      onClick={importFullBackup} 
                      className="w-full h-16 text-lg bg-green-500 hover:bg-green-600 text-white"
                    >
                      <Upload className="mr-3 h-6 w-6" />
                      RESTAURAR Y SINCRONIZAR
                    </Button>
                    <p className="text-sm text-green-600">Carga archivo JSON y guarda en la nube</p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
          </CardContent>
          </CollapsibleContent>
        </Card>
        </Collapsible>

        {/* Section 3: Zona Peligrosa - REMOVED */}

      </main>
    </div>
  )
}
