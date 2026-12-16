"use client"

import { useState, useMemo, useRef, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { useStore } from "@/lib/store-context"
import { fechaEventoCorta } from "@/lib/fecha-evento"
import { useUI } from "@/lib/ui-context"
import { useProfile } from "@/lib/profile-context"
import { AvisoFaltaIPC } from "@/components/aviso-falta-ipc"
import {
  generateId,
  formatCurrency,
  generarCalendarioCuotas,
  salonLabel,
  SALONES,
  type EventoGuardado,
  type MovimientoCaja,
  type PagoEvento,
  type HistorialIPCEntry,
} from "@/lib/store"
import { buildUltimaVersionContratoHTML } from "@/lib/contract-html"
import { calcularProporcionCajaEventos, repartirEntreCajas, construirMovimientosPago } from "@/lib/cobrar-cuota"
import { estadoDeCuota, objetivoCuota, saldoRestanteCuota } from "@/lib/estado-cuotas"
import { preguntaBaseCobrada } from "@/lib/ajuste-cobro"
import { creditoDisponible, hayCuotaSiguiente, repartirPago } from "@/lib/saldo-a-favor"
import { armarCuotaJunta, cerrarUltimaCuotaJunta, cuotasQueAlcanzan, textoCuotas, type CuotaJunta } from "@/lib/cuotas-juntas"
import { ContratoPanel } from "@/components/contrato-panel"
import { EliminarEventoConPin } from "@/components/eliminar-evento-con-pin"
import { DesgloseIPCPago } from "@/components/desglose-ipc-pago"
import { aplicaIPC, calcularIPCPeriodo, etiquetaMesesIPC, fechaNegocio, resolverCalculoCobro, sugerirBaseManual } from "@/lib/ipc-cuotas"
import { PlanillaCuotas } from "@/components/planilla-cuotas"
import { FechaAltaEvento } from "@/components/fecha-alta-evento"
import { puedeEditarFechaAlta } from "@/lib/fecha-alta"
import { Checkbox } from "@/components/ui/checkbox"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MoneyInput } from "@/components/ui/money-input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import { CronogramaEvento } from "@/components/cronograma-evento"
import { PERFILES_STAFF, NOMBRE_PERFIL_STAFF, normalizarNotasStaffPerfil, resumenStaffPerfil, type NotasStaffPerfil } from "@/lib/staff-evento"
import {
  ArrowLeft,
  Search,
  CreditCard,
  Plus,
  Trash2,
  Printer,
  Pencil,
  Users,
  Calendar as CalendarIcon,
  Building2,
  Clock,
  FileText,
  TrendingUp,
  X,
  CheckCircle2,
  ChevronDown,
} from "lucide-react"

const ESTADO_CONFIG: Record<string, { label: string; className: string; dotColor: string }> = {
  pendiente: { label: "Pendiente", className: "bg-amber-100 text-amber-800 border-amber-300", dotColor: "bg-amber-500" },
  confirmado: { label: "Confirmado", className: "bg-emerald-100 text-emerald-800 border-emerald-300", dotColor: "bg-emerald-500" },
  completado: { label: "Completado", className: "bg-sky-100 text-sky-800 border-sky-300", dotColor: "bg-sky-500" },
  cancelado: { label: "Cancelado", className: "bg-red-100 text-red-800 border-red-300", dotColor: "bg-red-400" },
}

const MESES_RECIBO = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]

// Días de atraso entre el vencimiento y la fecha de cobro ("YYYY-MM-DD"), 0
// si se cobró antes o si alguna fecha es inválida. Se cuenta en UTC para que
// un cambio de horario no corra un día.
function diasEntreFechas(vencimiento: string, fecha: string): number {
  const v = Date.parse(vencimiento + "T00:00:00Z")
  const f = Date.parse(fecha + "T00:00:00Z")
  if (!Number.isFinite(v) || !Number.isFinite(f)) return 0
  return Math.max(0, Math.floor((f - v) / 86400000))
}

// "IPC provisorio: último publicado (1,7%, septiembre 2026)" cuando el cálculo
// usó el último IPC publicado porque el mes del cobro no tenía el oficial
// (lib/ipc-cuotas.ts → indiceParaPeriodo). null si el IPC es el oficial.
function etiquetaIPCProvisorio(
  x: { ipcProvisorio?: boolean; periodoIndice?: string; porcentaje: number | null } | null | undefined,
): string | null {
  if (!x?.ipcProvisorio || !x.periodoIndice || x.porcentaje == null) return null
  const [anio, mes] = x.periodoIndice.split("-").map(Number)
  return `IPC provisorio: último publicado (${x.porcentaje.toLocaleString("es-AR")}%, ${MESES_RECIBO[mes - 1].toLowerCase()} ${anio})`
}

// Registra un movimiento de dinero en el historial de actividad (Configuración > Actividad).
// Todo manejo de dinero (registrar/eliminar pagos) debe dejar rastro.
function logMoneyActivity(accion: "creado" | "eliminado", nombre: string, detalle: string) {
  fetch("/api/activity-log", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo: "pago", accion, nombre, detalle }),
  }).catch(() => {})
}

function PaymentReceipt({
  evento,
  pago,
  historialIPC = [],
  conTexto = false,
}: {
  evento: EventoGuardado
  pago: PagoEvento
  historialIPC?: HistorialIPCEntry[]
  /** true: botones grandes con texto (aviso de "cuota cobrada"); por defecto, íconos chicos de la lista de pagos. */
  conTexto?: boolean
}) {
  const receiptRef = useRef<HTMLDivElement>(null)

  const totalCuotas = evento.planDeCuotas?.numeroCuotas || 0
  // Con pagos parciales, varios pagos pueden corresponder a la MISMA cuota:
  // el número real es pago.numeroCuota, no la posición del pago en la lista.
  const pagoIndex = (evento.pagos || []).findIndex((p) => p.id === pago.id)
  const cuotaActual = pago.numeroCuota ?? (pagoIndex >= 0 ? pagoIndex + 1 : (evento.pagos || []).length)
  const cuotasFaltantes = Math.max(0, totalCuotas - cuotaActual)
  const cuotaPlan = evento.planDeCuotas?.cuotas?.find((c) => c.numero === cuotaActual)
  const esPagoParcial = !!cuotaPlan && estadoDeCuota(cuotaPlan) === "parcial"

  // Mes al que corresponde el IPC aplicado como recargo: el último IPC cargado
  // (>IPC) con fecha igual o anterior a la fecha del pago. Se toma automáticamente.
  const ipcMesLabel = (() => {
    if ((pago.calculoIPC?.meses?.length ?? 0) > 1) return etiquetaMesesIPC(pago.calculoIPC!)
    if (pago.calculoIPC) {
      const [anio, mes] = pago.calculoIPC.periodo.split("-").map(Number)
      return `${MESES_RECIBO[mes - 1]} ${anio}`
    }
    if (!(pago.porcentajeIPC > 0) || historialIPC.length === 0) return ""
    const fechaPago = pago.fecha ? new Date(pago.fecha).getTime() : Date.now()
    const aplicables = historialIPC
      .filter((e) => !e.fechaAplicacion || new Date(e.fechaAplicacion).getTime() <= fechaPago)
      .sort((a, b) => (a.anio !== b.anio ? a.anio - b.anio : a.mes - b.mes))
    const ref = aplicables.length > 0 ? aplicables[aplicables.length - 1] : null
    return ref ? `${MESES_RECIBO[ref.mes]} ${ref.anio}` : ""
  })()

  // Cobrado con IPC provisorio (último publicado): se aclara en el comprobante.
  const etiquetaProvisorioPago = pago.calculoIPC && !pago.calculoIPC.ipcOmitido ? etiquetaIPCProvisorio(pago.calculoIPC) : null

  // Valores por defecto del recibo, autocompletados desde el evento y el pago.
  const buildDefaults = () => ({
    nombreApellido: pago.pagadoPor || evento.nombrePareja || evento.nombre || "",
    dni: pago.dni || evento.dniNovio1 || "",
    fechaPago: pago.fecha || fechaNegocio(),
    fechaEvento: evento.fecha || "",
    valor: formatCurrency(pago.monto),
    sumaPesos: `${numeroALetras(Math.round(pago.monto))} (${formatCurrency(pago.monto)})`,
    espacio: "CENTENERA 1789, DEL VISO",
    concepto: `Cuota ${cuotaActual}${totalCuotas > 0 ? ` de ${totalCuotas}` : ""}${esPagoParcial ? " (pago parcial)" : ""}${
      pago.porcentajeIPC > 0
        ? etiquetaProvisorioPago
          ? ` - incluye ${etiquetaProvisorioPago}`
          : ` - incluye IPC ${pago.porcentajeIPC}%${ipcMesLabel ? ` (${ipcMesLabel})` : ""}`
        : ""
    }${(pago.saldoAFavor ?? 0) > 0 ? ` - quedan ${formatCurrency(pago.saldoAFavor!)} a favor para la cuota siguiente` : ""}${
      (pago.creditoAplicado ?? 0) > 0 ? ` - se descontaron ${formatCurrency(pago.creditoAplicado!)} de saldo a favor` : ""
    }`,
  })

  const [editOpen, setEditOpen] = useState(false)
  const [campos, setCampos] = useState(buildDefaults)

  const imprimirRecibo = (datos: ReturnType<typeof buildDefaults>) => {
    const printWindow = window.open("", "_blank")
    if (!printWindow) return

    const fmtFecha = (iso: string) => {
      const m = (iso || "").match(/(\d{4})-(\d{2})-(\d{2})/)
      return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || ""
    }
    const [dia, mes, anio] = (() => {
      const m = (datos.fechaPago || "").match(/(\d{4})-(\d{2})-(\d{2})/)
      return m ? [m[3], m[2], m[1]] : ["", "", ""]
    })()

    // Una copia del recibo (talon + recibo). Se imprimen dos copias identicas
    // apiladas en vertical, que juntas ocupan 3/4 de la hoja A4.
    const copiaHtml = `
      <div class="copia">
        <!-- Talon para Los Jazmines -->
        <div class="talon">
          <div class="talon-tabla">
            <div class="talon-header"><span class="script">Los Jazmines</span></div>
            <div class="talon-fila">Nombre y Apellido:<div class="dato">${datos.nombreApellido}</div></div>
            <div class="talon-fila">${datos.concepto ? `<div class="dato" style="margin-top:0;">${datos.concepto}</div>` : ""}</div>
            <div class="talon-fila">Fecha Evento:<div class="dato">${fmtFecha(datos.fechaEvento)}</div></div>
            <div class="talon-fila">Valor:<div class="dato">${datos.valor}</div></div>
            <div class="talon-fila">Espacio: <span class="dato" style="display:inline;margin-left:1mm;">${datos.espacio}</span></div>
            <div class="talon-fila">Fecha de Pago:<div class="dato">${fmtFecha(datos.fechaPago)}</div></div>
          </div>
        </div>

        <div class="separador"></div>

        <!-- Recibo para el cliente -->
        <div class="recibo">
          <div class="recibo-top">
            <span class="script">Los Jazmines</span>
            <div class="fecha-grupo">
              <span class="fecha-label">Fecha</span>
              <div class="fecha-cajas">
                <div class="fecha-caja">${dia}</div>
                <div class="fecha-caja">${mes}</div>
                <div class="fecha-caja">${anio}</div>
              </div>
            </div>
          </div>

          <div class="linea"><span class="label">Recib&iacute; de:</span><span class="relleno">${datos.nombreApellido}</span></div>
          <div class="linea"><span class="label">D.N.I.:</span><span class="relleno">${datos.dni}</span></div>
          <div class="linea"><span class="label">La suma de pesos</span><span class="relleno">${datos.sumaPesos}</span></div>
          <div class="linea"><span class="relleno" style="margin-left:0;">${datos.concepto}</span></div>
          <div class="concepto">en concepto de alquiler del salon ubicado en <b>${datos.espacio}</b></div>
          <div class="linea"><span class="label">para el d&iacute;a:</span><span class="relleno">${fmtFecha(datos.fechaEvento)}</span></div>

          <div class="firmas">
            <div class="campo"><span>Firma:</span><span class="relleno"></span></div>
            <div class="campo"><span>Aclaraci&oacute;n:</span><span class="relleno"></span></div>
          </div>
        </div>
      </div>
    `

    printWindow.document.write(`
      <html>
        <head>
          <title>Recibo - Los Jazmines</title>
          <style>
            @page { size: A4 portrait; margin: 8mm; }
            * { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; }
            body { font-family: Arial, sans-serif; color: #111; }
            .script { font-family: 'Times New Roman', Times, Georgia, serif; font-weight: normal; }

            /* Cada copia ocupa ~3/8 de la hoja: las dos juntas suman 3/4 */
            .copia { display: flex; width: 100%; height: 104mm; overflow: hidden; page-break-inside: avoid; }
            .cut-line { border: none; border-top: 2px dashed #999; margin: 2mm 0; position: relative; }
            .cut-line::after { content: "\\2702 cortar aqui"; position: absolute; top: -3mm; left: 50%; transform: translateX(-50%); background: #fff; padding: 0 6px; font-size: 9px; color: #999; }

            /* ===== Talon izquierdo (Los Jazmines) ===== */
            .talon { width: 33%; padding: 2mm 3mm 2mm 0; }
            .talon-tabla { border: 1.5px solid #111; width: 100%; }
            .talon-fila { border-bottom: 1px solid #111; padding: 1.6mm 2.5mm; min-height: 10mm; font-size: 10px; font-style: italic; }
            .talon-fila:last-child { border-bottom: none; }
            .talon-fila .dato { font-style: normal; font-weight: bold; margin-top: 0.8mm; font-size: 10.5px; }
            .talon-header { text-align: center; padding: 2mm; border-bottom: 1px solid #111; }
            .talon-header .script { font-size: 19px; }

            /* ===== Separador troquelado ===== */
            .separador { width: 0; border-left: 1.5px dashed #999; margin: 2mm 0; }

            /* ===== Recibo derecho (Cliente) ===== */
            .recibo { flex: 1; padding: 3mm 2mm 3mm 5mm; display: flex; flex-direction: column; }
            .recibo-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4mm; }
            .recibo-top .script { font-size: 26px; }
            .fecha-grupo { display: flex; align-items: center; gap: 2mm; margin-top: 2.5mm; }
            .fecha-grupo .fecha-label { font-size: 10px; }
            .fecha-cajas { display: flex; border: 1px solid #111; }
            .fecha-caja { width: 13mm; height: 7mm; border-right: 1px solid #111; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: bold; }
            .fecha-caja:last-child { border-right: none; }
            .linea { font-size: 11px; line-height: 1.9; display: flex; align-items: baseline; }
            .linea .label { white-space: nowrap; }
            .linea .relleno { flex: 1; border-bottom: 1px dotted #444; margin-left: 1.5mm; padding: 0 1.5mm 1px; font-weight: bold; min-height: 4.5mm; }
            .concepto { font-size: 11px; line-height: 1.9; }
            .concepto b { font-weight: bold; }
            .firmas { display: flex; gap: 8mm; margin-top: auto; padding-top: 6mm; font-size: 10px; }
            .firmas .campo { display: flex; align-items: baseline; flex: 1; }
            .firmas .relleno { flex: 1; border-bottom: 1px dotted #444; margin-left: 1.5mm; min-height: 4.5mm; }
          </style>
        </head>
        <body>
          ${copiaHtml}
          <hr class="cut-line" />
          ${copiaHtml}
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    printWindow.print()
  }

  return (
    <>
      {/* Imprimir directo con datos autocompletados */}
      <Button
        variant={conTexto ? "default" : "ghost"}
        size="sm"
        className={conTexto ? "" : "h-7 px-2"}
        title="Imprimir recibo"
        onClick={() => imprimirRecibo(buildDefaults())}
      >
        <Printer className="h-3.5 w-3.5" />
        {conTexto && "Imprimir recibo"}
      </Button>

      {/* Editar los datos del recibo antes de imprimir */}
      <Button
        variant={conTexto ? "outline" : "ghost"}
        size="sm"
        className={conTexto ? "" : "h-7 px-2"}
        title="Editar recibo antes de imprimir"
        onClick={() => {
          setCampos(buildDefaults())
          setEditOpen(true)
        }}
      >
        <Pencil className="h-3.5 w-3.5" />
        {conTexto && "Editar recibo"}
      </Button>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4" />
              Editar recibo
            </DialogTitle>
            <DialogDescription>
              Ajusta los datos antes de imprimir. Los campos vienen autocompletados con la informaci&oacute;n del pago.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 max-h-[55vh] overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <Label>Recib&iacute; de (Nombre y Apellido)</Label>
              <Input
                value={campos.nombreApellido}
                onChange={(e) => setCampos((p) => ({ ...p, nombreApellido: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>D.N.I.</Label>
                <Input value={campos.dni} onChange={(e) => setCampos((p) => ({ ...p, dni: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Fecha de pago</Label>
                <Input
                  type="date"
                  value={campos.fechaPago}
                  onChange={(e) => setCampos((p) => ({ ...p, fechaPago: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>La suma de pesos</Label>
              <Textarea
                rows={2}
                value={campos.sumaPesos}
                onChange={(e) => setCampos((p) => ({ ...p, sumaPesos: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Detalle (cuota / concepto)</Label>
              <Input value={campos.concepto} onChange={(e) => setCampos((p) => ({ ...p, concepto: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Valor (tal&oacute;n)</Label>
                <Input value={campos.valor} onChange={(e) => setCampos((p) => ({ ...p, valor: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Fecha del evento</Label>
                <Input
                  type="date"
                  value={campos.fechaEvento}
                  onChange={(e) => setCampos((p) => ({ ...p, fechaEvento: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Espacio / Sal&oacute;n</Label>
              <Input value={campos.espacio} onChange={(e) => setCampos((p) => ({ ...p, espacio: e.target.value }))} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                imprimirRecibo(campos)
                setEditOpen(false)
              }}
            >
              <Printer className="h-4 w-4 mr-2" />
              Imprimir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// Convierte un numero entero a letras en espanol (para "La suma de pesos ...").
function numeroALetras(n: number): string {
  if (!Number.isFinite(n) || n < 0) return ""
  if (n === 0) return "Cero"
  const UNIDADES = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"]
  const DIECIS = ["diez", "once", "doce", "trece", "catorce", "quince", "dieciseis", "diecisiete", "dieciocho", "diecinueve"]
  const DECENAS = ["", "", "veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"]
  const CENTENAS = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"]

  const tresDigitos = (num: number): string => {
    if (num === 0) return ""
    if (num === 100) return "cien"
    const c = Math.floor(num / 100)
    const resto = num % 100
    let out = c > 0 ? CENTENAS[c] : ""
    if (resto === 0) return out
    if (out) out += " "
    if (resto < 10) return out + UNIDADES[resto]
    if (resto < 20) return out + DIECIS[resto - 10]
    const d = Math.floor(resto / 10)
    const u = resto % 10
    if (d === 2 && u > 0) return out + "veinti" + UNIDADES[u]
    return out + DECENAS[d] + (u > 0 ? " y " + UNIDADES[u] : "")
  }

  const millones = Math.floor(n / 1_000_000)
  const miles = Math.floor((n % 1_000_000) / 1000)
  const resto = n % 1000
  const partes: string[] = []
  if (millones > 0) partes.push(millones === 1 ? "un millon" : `${tresDigitos(millones)} millones`)
  if (miles > 0) partes.push(miles === 1 ? "mil" : `${tresDigitos(miles)} mil`)
  if (resto > 0) partes.push(tresDigitos(resto))
  const texto = partes.join(" ").replace(/\buno mil\b/g, "un mil").trim()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

function PagosPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const initialSearch = searchParams.get("evento") || ""
  // Si llegó con ?evento= viene desde la Lista de Eventos: la flecha vuelve allá.
  const vieneDeLista = Boolean(initialSearch)
  const { eventos, updateEvento, configuracionCajas, movimientosCaja, deleteMovimientoCaja, historialIPC, state } = useStore()
  const { toast } = useToast()
  const { setSidebarOpen } = useUI()
  const { perfilActivo } = useProfile()
  const puedeEditarNotaStaff = ["administracion", "soporte"].includes(perfilActivo?.id ?? "")
  const [notaStaffDraft, setNotaStaffDraft] = useState("")
  // Notas para un solo oficio (DJ, Fotógrafo…), además de la de todos.
  const [notasPerfilDraft, setNotasPerfilDraft] = useState<NotasStaffPerfil>({})
  const [guardandoNotaStaff, setGuardandoNotaStaff] = useState(false)

  // Ocultar automáticamente el panel lateral al entrar (se reabre con hover)
  useEffect(() => {
    setSidebarOpen(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [showContractPreview, setShowContractPreview] = useState(false)
  const [showContratoPanel, setShowContratoPanel] = useState(false)

  // Protección con PIN de administración para editar el contrato.
  const [showPinContrato, setShowPinContrato] = useState(false)
  const [pinContrato, setPinContrato] = useState("")
  const [pinContratoError, setPinContratoError] = useState("")
  const [verificandoPinContrato, setVerificandoPinContrato] = useState(false)

  const handleVerificarPinContrato = async () => {
    if (!pinContrato.trim() || verificandoPinContrato) return
    setVerificandoPinContrato(true)
    setPinContratoError("")
    try {
      const res = await fetch("/api/auth/verificar-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinContrato }),
      })
      const data = await res.json().catch(() => ({ ok: false }))
      if (data.ok) {
        setShowPinContrato(false)
        setPinContrato("")
        setShowContratoPanel(true)
      } else {
        setPinContratoError("PIN incorrecto")
      }
    } catch {
      setPinContratoError("No se pudo verificar el PIN. Intentá de nuevo.")
    } finally {
      setVerificandoPinContrato(false)
    }
  }

  const [searchTerm, setSearchTerm] = useState(initialSearch)
  // Modo de búsqueda: por texto (DNI/nombre) o por fecha y salón
  const [searchMode, setSearchMode] = useState<"texto" | "fechaSalon">("texto")
  const [filtroFecha, setFiltroFecha] = useState("")
  const [filtroSalon, setFiltroSalon] = useState<string>("todos")
  const [selectedEvento, setSelectedEvento] = useState<EventoGuardado | null>(() => {
    if (initialSearch) {
      const found = eventos.find(
        (e) =>
          (e.nombre || "").toLowerCase().includes(initialSearch.toLowerCase()) ||
          (e.nombrePareja || "").toLowerCase().includes(initialSearch.toLowerCase()) ||
          (e.dniNovio1 || "").includes(initialSearch) ||
          (e.dniNovio2 || "").includes(initialSearch) ||
          e.id === initialSearch
      )
      return found || null
    }
    return null
  })

  // Payment dialog
  const [showPagoDialog, setShowPagoDialog] = useState(false)
  const [guardandoPago, setGuardandoPago] = useState(false)
  const guardandoPagoRef = useRef(false)
  const numeroPagoRef = useRef<number | null>(null)
  const [moraPago, setMoraPago] = useState(0)
  const [montoCuotaBase, setMontoCuotaBase] = useState(0) // Original cuota amount before IPC
  // Días de atraso de la próxima cuota. Fuera del modo histórico es fijo (del
  // vencimiento a hoy, al abrir el formulario); en modo histórico se recalcula
  // del vencimiento a la fecha de cobro elegida.
  const [diasAtrasoPago, setDiasAtrasoPago] = useState(0)
  // Vencimiento ("YYYY-MM-DD") de la cuota que se está cobrando (para contar
  // los días de atraso hasta la fecha elegida en modo histórico).
  const [vencimientoCobro, setVencimientoCobro] = useState<string | null>(null)
  // Solo modo histórico: motivo por el que la cuota no se puede calcular con
  // la fecha elegida (ej. IPC de ese mes sin cargar). Se muestra dentro del
  // formulario y bloquea confirmar.
  const [errorCalculoCobro, setErrorCalculoCobro] = useState<string | null>(null)
  // Permite quitar con un click el recargo por días de atraso del próximo pago
  const [recargoAtrasoOmitido, setRecargoAtrasoOmitido] = useState(false)
  // Tildes del próximo cobro: aplicar el IPC del mes y, si el automático quedó
  // pendiente, la base elegida a mano (null = usar la sugerida).
  const [aplicarIPCCobro, setAplicarIPCCobro] = useState(true)
  const [baseManualCobro, setBaseManualCobro] = useState<number | null>(null)
  // Mes ("YYYY-MM") que le corresponde cronológicamente a la cuota que se está
  // cobrando, según su fechaVencimiento. Se usa en modo histórico para avisar
  // si se tilda un IPC de un mes distinto al esperado (rompe el orden del cálculo).
  const [mesEsperadoPago, setMesEsperadoPago] = useState<string | null>(null)
  // Confirmación explícita de que se quiere usar un mes de IPC fuera de orden.
  const [confirmoSaltoMes, setConfirmoSaltoMes] = useState(false)
  // Modo para cargar deuda vieja: cuotas que vencieron en el pasado y nunca se
  // asentaron. La mora se omite por defecto (no tiene sentido cobrar recargo
  // por atraso al cargar algo que ya pasó) y, al guardar, se reabre el
  // formulario con la cuota siguiente para encadenar la carga.
  const [modoHistorico, setModoHistorico] = useState(false)
  const [mostrarDetalleCalculo, setMostrarDetalleCalculo] = useState(false)
  // Cuota elegida como destino de este cobro (puede ser la corriente o un
  // saldo parcial/aparte de una cuota vieja). Cuando hay más de una opción
  // disponible, se elige con un selector al abrir el formulario.
  const [destinoCobro, setDestinoCobro] = useState<number | null>(null)
  // true cuando el destino ya tiene su cifra oficial fijada (algún pago
  // previo): no hay IPC ni mora para recalcular, solo se pide un monto
  // contra el saldo que quedó pendiente.
  const [topeParcialCobro, setTopeParcialCobro] = useState(false)
  const [acumuladoPrevioCobro, setAcumuladoPrevioCobro] = useState(0)
  const [totalSugeridoCobro, setTotalSugeridoCobro] = useState(0)
  // Decisión sobre el resto cuando el monto a pagar no cubre el saldo:
  // se puede cambiar mientras la cuota siga sin completarse.
  const [saldoDecisionCobro, setSaldoDecisionCobro] = useState<"acumular" | "aparte" | null>(null)
  // Si el cliente entrega de más: "vuelto", "favor" o "juntas-N" (pagar N cuotas más; lib/cuotas-juntas.ts).
  const [eleccionExcedente, setEleccionExcedente] = useState<string | null>(null)
  const [recargoSaldoCobro, setRecargoSaldoCobro] = useState<"acumula" | "congelado" | null>(null)
  const [pasoPago, setPasoPago] = useState<1 | 2 | 3>(1)
  // Monto a cobrar (paso 1, pedido del dueño 27/10/2026): arranca en el
  // sugerido y se puede cambiar. La diferencia es un ajuste SOLO de esta
  // cuota (lib/ajuste-cobro.ts): no cambia la base del IPC de las siguientes.
  const [montoACobrarCobro, setMontoACobrarCobro] = useState(0)
  // Si la cuota base del IPC se cobró con ajuste, al abrir se pregunta sobre
  // qué valor calcular el sugerido (su cifra oficial o lo que se cobró).
  const [preguntaBase, setPreguntaBase] = useState<{ numero: number; oficial: number; cobrado: number } | null>(null)
  const [eleccionBase, setEleccionBase] = useState<"oficial" | "cobrado" | null>(null)
  const [pagoForm, setPagoForm] = useState({
    monto: 0,
    fecha: fechaNegocio(),
    pagadoPor: "",
    dni: "",
    porcentajeIPC: 0,
    notas: "",
    montoRecibido: 0,
    recibidoPor: "",
  })
  // Recargo fijo por cada día de atraso desde el vencimiento de la cuota. Es un
  // pago extraordinario que va por separado del IPC: no se acumula ni
  // capitaliza mes a mes, solo se suma una vez al total.
  const RECARGO_POR_DIA_ATRASO = 3000

  // Al cambiar de evento, el recargo por atraso y el modo histórico vuelven al estado por defecto
  useEffect(() => {
    setRecargoAtrasoOmitido(false)
    setModoHistorico(false)
    setMostrarDetalleCalculo(false)
    setNotaStaffDraft(selectedEvento?.notaStaff || "")
    setNotasPerfilDraft(normalizarNotasStaffPerfil(selectedEvento?.notasStaffPerfil))
  }, [selectedEvento?.id])

  const notasStaffSinCambios =
    !!selectedEvento &&
    notaStaffDraft === (selectedEvento.notaStaff || "") &&
    JSON.stringify(normalizarNotasStaffPerfil(notasPerfilDraft)) ===
      JSON.stringify(normalizarNotasStaffPerfil(selectedEvento.notasStaffPerfil))

  const guardarNotaStaff = async () => {
    if (!selectedEvento || guardandoNotaStaff) return
    setGuardandoNotaStaff(true)
    try {
      const notasStaffPerfil = normalizarNotasStaffPerfil(notasPerfilDraft)
      const guardado = await updateEvento(selectedEvento.id, { notaStaff: notaStaffDraft, notasStaffPerfil })
      if (guardado) {
        setSelectedEvento({ ...selectedEvento, notaStaff: notaStaffDraft, notasStaffPerfil })
        toast({ title: "Notas para el staff guardadas" })
      }
    } finally {
      setGuardandoNotaStaff(false)
    }
  }

  // Cuotas config (solo lectura — se edita desde Contratos)
  const [cuotasTotal, setCuotasTotal] = useState(1)
  const [montoTotal, setMontoTotal] = useState(0)

  // Confirmación de eliminación de comprobante/pago
  const [pagoToDelete, setPagoToDelete] = useState<PagoEvento | null>(null)
  // Aviso final después de un cobro normal que salió bien: muestra la cuota
  // cobrada y deja imprimir el mismo recibo que la lista de pagos.
  const [cobroConfirmado, setCobroConfirmado] = useState<{ evento: EventoGuardado; pago: PagoEvento } | null>(null)
  const [borrandoPago, setBorrandoPago] = useState(false)
  const borrandoPagoRef = useRef(false)

  // Mantener el evento seleccionado sincronizado con el store: si el plan de
  // cuotas se editó desde Contratos (otra modalidad de financiación, montos o
  // fechas nuevas), acá se refleja al instante en vez de mostrar el plan viejo.
  useEffect(() => {
    if (!selectedEvento) return
    const fresh = eventos.find((e) => e.id === selectedEvento.id)
    if (!fresh || fresh === selectedEvento) return
    setSelectedEvento(fresh)
    cargarPlanDesdeEvento(fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventos])

  // En modo histórico, ¿el mes de IPC tildado no es el que le corresponde
  // cronológicamente a esta cuota? Si es así, hay que confirmar el riesgo
  // antes de poder avanzar (rompe el orden del cálculo de las cuotas siguientes).
  const saltaOrden =
    modoHistorico && aplicarIPCCobro && mesEsperadoPago != null && pagoForm.fecha.slice(0, 7) !== mesEsperadoPago

  // ¿Hay una búsqueda activa según el modo?
  const hayBusquedaActiva =
    searchMode === "texto"
      ? searchTerm.trim().length > 0
      : filtroFecha.trim().length > 0 || filtroSalon !== "todos"

  // Search results
  // El buscador muestra solo los eventos activos: los finalizados (y los
  // cancelados) salen de Cobrar cuota, pedido del dueño del 27/10/2026. Un
  // finalizado se sigue abriendo desde Eventos → Finalizados ("Perfil del
  // evento", con ?evento=), que no pasa por este buscador.
  const eventosBuscables = useMemo(
    () => eventos.filter((e) => e.estado !== "completado" && e.estado !== "cancelado"),
    [eventos],
  )

  const searchResults = useMemo(() => {
    if (searchMode === "texto") {
      if (!searchTerm.trim()) return []
      const term = searchTerm.toLowerCase().trim()
      // Normaliza DNI: quita puntos, espacios y guiones para que "12.345.678" y "12345678" coincidan
      const soloDigitos = (v?: string) => (v || "").replace(/[.\s-]/g, "")
      const termDni = soloDigitos(term)
      return eventosBuscables.filter((e) => {
        const nameMatch = (e.nombre || "").toLowerCase().includes(term)
        const parejaMatch = (e.nombrePareja || "").toLowerCase().includes(term)
        const dnis = [e.dniNovio1, e.dniNovio2, e.contrato?.dni]
        const dniMatch =
          termDni.length > 0 && dnis.some((d) => soloDigitos(d).includes(termDni))
        return nameMatch || parejaMatch || dniMatch
      })
    }
    // Modo fecha + salón: al menos un filtro debe estar activo
    if (!filtroFecha.trim() && filtroSalon === "todos") return []
    return eventosBuscables
      .filter((e) => {
        const fechaMatch = !filtroFecha.trim() || e.fecha === filtroFecha
        const salonMatch = filtroSalon === "todos" || e.salon === filtroSalon
        return fechaMatch && salonMatch
      })
      .sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""))
  }, [eventosBuscables, searchMode, searchTerm, filtroFecha, filtroSalon])

  // El plan guardado desde el generador de contratos (planDeCuotas) es la
  // fuente de verdad: respeta la modalidad de financiación (pago completo /
  // seña + cuotas / solo cuotas), el recargo y el monto de cuota real.
  // Los campos legacy (montoTotalPlan / planCuotas) quedan solo como fallback
  // para eventos viejos que no tienen planDeCuotas.
  const cargarPlanDesdeEvento = (ev: EventoGuardado) => {
    if (ev.planDeCuotas && ev.planDeCuotas.montoTotal > 0) {
      setMontoTotal(ev.planDeCuotas.montoTotal)
      setCuotasTotal(ev.planDeCuotas.numeroCuotas || 1)
    } else {
      if (ev.montoTotalPlan && ev.montoTotalPlan > 0) {
        setMontoTotal(ev.montoTotalPlan)
      } else {
        const precioVenta = ev.precioVenta || 0
        const costoTotal = (ev.costoInsumos || 0) + (ev.costoServicios || 0) + (ev.costoOperativo || 0)
        setMontoTotal(precioVenta > 0 ? precioVenta : costoTotal)
      }
      if (ev.planCuotas && ev.planCuotas > 0) {
        setCuotasTotal(ev.planCuotas)
      }
    }
  }

  // Cargar el plan al entrar con un evento preseleccionado (por URL)
  useEffect(() => {
    if (selectedEvento) cargarPlanDesdeEvento(selectedEvento)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSelectEvento = (ev: EventoGuardado) => {
    setSelectedEvento(ev)
    setSearchTerm("")
    setFiltroFecha("")
    setFiltroSalon("todos")
    setAplicarIPCCobro(true)
    setBaseManualCobro(null)
    setRecargoAtrasoOmitido(false)
    setModoHistorico(false)
    setMostrarDetalleCalculo(false)
    cargarPlanDesdeEvento(ev)
  }

  // Planilla de cuotas: tocar una cuota pendiente o parcial abre el perfil del
  // evento y el cobro de ESA cuota, igual que "Registrar este pago". Las
  // cuotas se cobran en orden: si se toca una que todavía no corresponde
  // (ej. la 5 con la 3 sin cobrar), queda abierto el perfil y se avisa.
  const handleCobrarDesdePlanilla = (evento: EventoGuardado, numeroCuota: number) => {
    handleSelectEvento(evento)
    const opciones = opcionesCobro(evento)
    if (!opciones.some((c) => c.numeroCuota === numeroCuota)) {
      const corriente = opciones.find((c) => c.estado === "pendiente")
      toast({
        title: "Las cuotas se cobran en orden",
        description: corriente ? `Primero hay que cobrar la cuota ${corriente.numeroCuota}.` : "Esa cuota no se puede cobrar todavía.",
      })
      return
    }
    abrirCobroPara(evento, numeroCuota)
  }

  // Cuotas disponibles como destino de un cobro: la "corriente" (la más
  // chica que nunca recibió ningún pago) y, aparte, cualquier cuota que ya
  // quedó "parcial" (sea que se decidió acumular o dejar aparte) — esas
  // siguen siendo un destino propio hasta que se completen.
  const opcionesCobro = (evento: EventoGuardado) => {
    const calendario = generarCalendarioCuotas(evento)
    const parciales = calendario.filter((c) => c.estado === "parcial")
    const corriente = calendario.find((c) => c.estado === "pendiente")
    return corriente ? [corriente, ...parciales] : parciales
  }

  // Calcula cuánto correspondería cobrar contra una cuota puntual (destino),
  // respetando los tildes actuales de IPC/mora. Devuelve null cuando no se
  // puede cobrar (cálculo automático bloqueado sin resolver a mano).
  const construirProximoCobro = (evento: EventoGuardado, destino: number, baseManualOverride?: number | null) => {
    const calendarioCuotas = generarCalendarioCuotas(evento)
    const cuotaDestino = calendarioCuotas.find((c) => c.numeroCuota === destino)
    if (!cuotaDestino || cuotaDestino.estado === "pagada" || !cuotaDestino.fechaVencimiento) return null

    if (cuotaDestino.estado === "parcial") {
      // Ya tiene su cifra oficial fijada por un pago anterior: no se
      // recalcula IPC ni mora, solo se pide un monto contra el saldo.
      return {
        cuotaDestino, calendarioCuotas, calculoCobro: null,
        cuotaNeta: cuotaDestino.saldoRestante, recargoAtraso: 0,
        totalSimulado: cuotaDestino.saldoRestante, esPagoUnico: false, diasAtraso: 0,
        esParcial: true, errorCalculo: null,
      }
    }

    const ajustaPorIPC = aplicaIPC(evento)
    const esPagoUnico = evento.planDeCuotas?.modalidadPago === "completo"
    const hoy = new Date()
    hoy.setHours(0, 0, 0, 0)
    const fechaVenc = new Date(cuotaDestino.fechaVencimiento + "T00:00:00")
    const diasAtraso = Math.max(0, Math.floor((hoy.getTime() - fechaVenc.getTime()) / 86400000))
    const recargoAtraso = recargoAtrasoOmitido ? 0 : diasAtraso * RECARGO_POR_DIA_ATRASO
    // baseManualOverride se usa cuando se pasa explícitamente (incluso null), para
    // no dejar que la base corregida a mano de una cuota anterior se le pegue a esta.
    const baseManualAUsar = baseManualOverride !== undefined ? baseManualOverride : baseManualCobro
    const resuelto = ajustaPorIPC
      ? resolverCalculoCobro(evento, historialIPC, fechaNegocio(), { aplicarIPC: aplicarIPCCobro, baseManual: baseManualAUsar ?? undefined })
      : { calculo: null }
    const calculoCobro = "calculo" in resuelto ? resuelto.calculo : null
    const cuotaNeta = calculoCobro ? calculoCobro.monto : ajustaPorIPC ? 0 : cuotaDestino.monto
    const totalSimulado = cuotaNeta + recargoAtraso
    const puedeCobrar = !ajustaPorIPC || (calculoCobro != null && cuotaNeta > 0)
    if (!puedeCobrar) {
      // En modo histórico el cálculo con la fecha de HOY no importa: la cuota
      // se calcula con la fecha real que se elige en el formulario. Se abre
      // igual, con el motivo a la vista, para poder elegir esa fecha.
      if (!modoHistorico) return null
      const errorCalculo = "error" in resuelto ? resuelto.error : "No se pudo calcular la cuota con esta fecha."
      return { cuotaDestino, calendarioCuotas, calculoCobro: null, cuotaNeta: 0, recargoAtraso, totalSimulado: recargoAtraso, esPagoUnico, diasAtraso, esParcial: false, errorCalculo }
    }
    return { cuotaDestino, calendarioCuotas, calculoCobro, cuotaNeta, recargoAtraso, totalSimulado, esPagoUnico, diasAtraso, esParcial: false, errorCalculo: null }
  }

  // Prepara y abre el formulario de cobro para un destino puntual (por
  // defecto, la primera opción disponible). Se usa tanto desde el botón
  // "Registrar este pago" como, en modo histórico, para reabrir
  // automáticamente con la cuota siguiente al guardar.
  const abrirCobroPara = (evento: EventoGuardado, destinoOverride?: number) => {
    const opciones = opcionesCobro(evento)
    if (!opciones.length) return false
    const destino = destinoOverride ?? opciones[0].numeroCuota
    // Se fuerza el cálculo automático limpio (baseManualOverride: null) para que
    // la base corregida a mano en una cuota anterior no se le pegue a esta.
    const datos = construirProximoCobro(evento, destino, null)
    if (!datos) return false
    const { cuotaDestino, calendarioCuotas, calculoCobro, cuotaNeta, recargoAtraso, totalSimulado, esPagoUnico, diasAtraso, esParcial, errorCalculo } = datos
    const ipcAcumulado = calculoCobro && !calculoCobro.ipcOmitido ? calculoCobro.porcentaje : 0
    numeroPagoRef.current = cuotaDestino.numeroCuota
    setDestinoCobro(cuotaDestino.numeroCuota)
    setTopeParcialCobro(esParcial)
    setAcumuladoPrevioCobro(cuotaDestino.montoAcumulado)
    setTotalSugeridoCobro(totalSimulado)
    setMontoACobrarCobro(totalSimulado)
    setPreguntaBase(esParcial || modoHistorico ? null : preguntaBaseCobrada(evento, historialIPC))
    setEleccionBase(null)
    setEleccionExcedente(null)
    setSaldoDecisionCobro(cuotaDestino.saldoDecision ?? null)
    setRecargoSaldoCobro(cuotaDestino.recargoSaldo ?? null)
    setMoraPago(recargoAtraso)
    setMontoCuotaBase(cuotaNeta)
    setDiasAtrasoPago(diasAtraso)
    setVencimientoCobro(cuotaDestino.fechaVencimiento)
    setErrorCalculoCobro(errorCalculo)
    setBaseManualCobro(null)
    setMesEsperadoPago(esParcial ? null : cuotaDestino.fechaVencimiento.slice(0, 7))
    setConfirmoSaltoMes(false)
    const notaBase = esParcial
      ? `Cuota ${cuotaDestino.numeroCuota}/${calendarioCuotas.length} (saldo pendiente)`
      : esPagoUnico
        ? "Pago único (pago completo)"
        : `Cuota ${cuotaDestino.numeroCuota}/${calendarioCuotas.length}`
    // Saldo a favor de pagos anteriores (lib/saldo-a-favor.ts): se usa solo,
    // así que lo sugerido en efectivo ya viene descontado.
    const creditoInicial = Math.round(Math.min(creditoDisponible(evento.pagos), cuotaNeta) * 100) / 100
    setPagoForm({
      monto: Math.max(0, Math.round((totalSimulado - Math.max(0, creditoInicial)) * 100) / 100),
      fecha: fechaNegocio(),
      pagadoPor: "",
      dni: evento.dniNovio1 || "",
      porcentajeIPC: ipcAcumulado,
      notas:
        recargoAtraso > 0
          ? `${notaBase} + recargo por atraso ${formatCurrency(recargoAtraso)} (${diasAtraso} ${diasAtraso === 1 ? "día" : "días"} x ${formatCurrency(RECARGO_POR_DIA_ATRASO)})`
          : notaBase,
      montoRecibido: 0,
      recibidoPor: "",
    })
    setPasoPago(1)
    setShowPagoDialog(true)
    return true
  }

  // Recalcula el total sugerido cuando cambia la fecha, se tilda/destilda
  // IPC o mora, o se corrige la base a mano. No aplica a un saldo parcial
  // (esa cifra ya está fija: no hay IPC ni mora que recalcular ahí). Los
  // "..." no pasados conservan el valor actual (tildes o fecha ya elegidos).
  const recalcularCobro = (cambios: { aplicarIPC?: boolean; recargoOmitido?: boolean; baseManual?: number | null; fecha?: string }) => {
    if (!selectedEvento) return
    const fecha = cambios.fecha ?? pagoForm.fecha
    if (topeParcialCobro) {
      if (cambios.fecha !== undefined) setPagoForm((prev) => ({ ...prev, fecha }))
      return
    }
    const aplicarIPCNuevo = cambios.aplicarIPC ?? aplicarIPCCobro
    const recargoOmitidoNuevo = cambios.recargoOmitido ?? recargoAtrasoOmitido
    const baseManualNuevo = cambios.baseManual !== undefined ? cambios.baseManual : baseManualCobro
    const ajusta = aplicaIPC(selectedEvento)
    const resuelto = ajusta
      ? resolverCalculoCobro(selectedEvento, historialIPC, fecha, { aplicarIPC: aplicarIPCNuevo, baseManual: baseManualNuevo ?? undefined })
      : { calculo: null }
    const calculo = "calculo" in resuelto ? resuelto.calculo : null
    const error = "error" in resuelto ? resuelto.error : null
    const cuotaNeta = calculo ? calculo.monto : ajusta ? 0 : montoCuotaBase
    // Modo histórico: los días de atraso van del vencimiento a la fecha
    // elegida (no a hoy). Fuera de ese modo quedan fijos como antes.
    const diasAtraso = modoHistorico && vencimientoCobro ? diasEntreFechas(vencimientoCobro, fecha) : diasAtrasoPago
    const nuevaMora = recargoOmitidoNuevo ? 0 : diasAtraso * RECARGO_POR_DIA_ATRASO
    if (modoHistorico) {
      setDiasAtrasoPago(diasAtraso)
      setErrorCalculoCobro(error)
    }
    if (cambios.fecha !== undefined) setConfirmoSaltoMes(false)
    setAplicarIPCCobro(aplicarIPCNuevo)
    setRecargoAtrasoOmitido(recargoOmitidoNuevo)
    setBaseManualCobro(baseManualNuevo)
    setMontoCuotaBase(cuotaNeta)
    setMoraPago(nuevaMora)
    setTotalSugeridoCobro(cuotaNeta + nuevaMora)
    setMontoACobrarCobro(cuotaNeta + nuevaMora)
    const creditoNuevo = Math.max(0, Math.round(Math.min(creditoDisponible(selectedEvento.pagos), cuotaNeta) * 100) / 100)
    setPagoForm((prev) => ({
      ...prev,
      fecha,
      monto: Math.max(0, Math.round((cuotaNeta + nuevaMora - creditoNuevo) * 100) / 100),
      porcentajeIPC: calculo && !calculo.ipcOmitido ? calculo.porcentaje : 0,
    }))
    // En modo histórico el motivo se muestra fijo dentro del formulario.
    if (error && !modoHistorico) toast({ title: "IPC pendiente", description: error, variant: "destructive" })
  }

  // Sub-formulario para decidir qué pasa con el resto cuando el monto a
  // pagar no cubre el saldo de la cuota. Se puede cambiar más adelante
  // mientras la cuota siga sin completarse (no se calcula automáticamente:
  // es una elección de quien cobra).
  const renderSaldoDecisionForm = () => (
    <fieldset className="grid gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-amber-800">
        Queda un saldo pendiente: ¿qué hacemos?
      </legend>
      <RadioGroup value={saldoDecisionCobro ?? ""} onValueChange={(v) => setSaldoDecisionCobro(v as "acumular" | "aparte")} className="grid grid-cols-2 gap-2">
        <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${saldoDecisionCobro === "acumular" ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
          <RadioGroupItem value="acumular" /> Acumular a la cuota siguiente
        </label>
        <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${saldoDecisionCobro === "aparte" ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
          <RadioGroupItem value="aparte" /> Dejarlo aparte
        </label>
      </RadioGroup>
      <RadioGroup value={recargoSaldoCobro ?? ""} onValueChange={(v) => setRecargoSaldoCobro(v as "acumula" | "congelado")} className="grid grid-cols-2 gap-2">
        <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${recargoSaldoCobro === "acumula" ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
          <RadioGroupItem value="acumula" /> Sigue generando IPC
        </label>
        <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${recargoSaldoCobro === "congelado" ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
          <RadioGroupItem value="congelado" /> Queda congelado
        </label>
      </RadioGroup>
      <p className="text-[11px] leading-tight text-amber-800">
        Se puede cambiar más adelante mientras esta cuota siga sin completarse.
      </p>
    </fieldset>
  )

  // Saldo a favor que se usa en el cobro abierto (lib/saldo-a-favor.ts): todo
  // lo que entre en lo que falta de la cuota. montoCuotaBase es la cuota neta
  // o, si la cuota ya es parcial, lo que le falta.
  // Ajuste del monto a cobrar (solo en el primer pago de la cuota; el saldo
  // de una cuota parcial ya trae el suyo). La cuota se completa con
  // cuotaObjetivoCobro y en total se cobra totalACobrarCobro (más la mora).
  const ajusteCobroForm = topeParcialCobro ? 0 : Math.round((montoACobrarCobro - totalSugeridoCobro) * 100) / 100
  const cuotaObjetivoCobro = Math.round((montoCuotaBase + ajusteCobroForm) * 100) / 100
  const totalACobrarCobro = Math.round((cuotaObjetivoCobro + moraPago) * 100) / 100
  const creditoCobro = showPagoDialog && selectedEvento
    ? Math.max(0, Math.round(Math.min(creditoDisponible(selectedEvento.pagos), cuotaObjetivoCobro) * 100) / 100)
    : 0
  // Se puede cobrar más de lo que corresponde mientras haya una cuota
  // siguiente donde descontar lo que sobra; en la última, el tope es lo que falta.
  const hayCuotaSiguienteCobro = destinoCobro != null && hayCuotaSiguiente(selectedEvento?.planDeCuotas, destinoCobro)
  const puedeGuardarAFavorCobro = hayCuotaSiguienteCobro && !topeParcialCobro
  // Efectivo que hace falta para completar esta cuota (con la mora, menos el saldo a favor).
  const necesarioCobro = Math.max(0, Math.round((totalACobrarCobro - creditoCobro) * 100) / 100)
  const excedenteCobro = Math.max(0, Math.round((pagoForm.monto + creditoCobro - totalACobrarCobro) * 100) / 100)
  // Cambiar el monto a cobrar lleva lo que entrega el cliente al mismo monto
  // (menos el saldo a favor); en el paso 2 se puede cambiar.
  const cambiarMontoACobrar = (monto: number) => {
    const valor = Math.max(0, monto)
    setMontoACobrarCobro(valor)
    const objetivo = Math.max(0, montoCuotaBase + Math.round((valor - totalSugeridoCobro) * 100) / 100)
    const credito = selectedEvento ? Math.max(0, Math.min(creditoDisponible(selectedEvento.pagos), objetivo)) : 0
    setPagoForm((prev) => ({ ...prev, monto: Math.max(0, Math.round((valor - credito) * 100) / 100) }))
  }

  const renderSaldoAFavorCobro = () => {
    if (creditoCobro <= 0) return null
    return (
      <div className="grid gap-1 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
        {creditoCobro > 0 && (
          <p className="flex items-baseline justify-between gap-2">
            <span>Saldo a favor de pagos anteriores (se descuenta)</span>
            <span className="shrink-0 font-mono font-semibold">− {formatCurrency(creditoCobro)}</span>
          </p>
        )}
      </div>
    )
  }

  const datosCostosCobro = { insumos: state.insumos || [], insumosBarra: state.insumosBarra || [], recetas: state.recetas || [], cocteles: state.cocteles || [], servicios: state.servicios || [], personal: state.personal || [] }

  // Cobra, una por una, las cuotas que se pagan junto con la de hoy. Si una
  // falla, frena y avisa cuánto quedó sin registrar. Devuelve las cobradas.
  const cobrarCuotasJuntas = async (eventoId: string, juntas: CuotaJunta[], excedente: number, cuotaHoy: number, nombreEvento: string) => {
    const cobradas: number[] = []
    let resto = excedente
    const movimientosAcumulados = [...movimientosCaja]
    for (const [i, esperada] of juntas.entries()) {
      const frenar = (motivo: string) => toast({
        title: `No se pudo cobrar la cuota ${esperada.numeroCuota}`,
        description: `${motivo} Quedaron sin registrar ${formatCurrency(resto)}: devolvelos o cobralos de nuevo.`,
        variant: "destructive",
      })
      let fresco: EventoGuardado
      try {
        const res = await fetch(`/api/eventos/${encodeURIComponent(eventoId)}`, { cache: "no-store" })
        if (!res.ok) throw new Error()
        fresco = await res.json()
      } catch {
        frenar("No se pudo leer el evento.")
        break
      }
      const r = armarCuotaJunta(fresco, historialIPC, pagoForm.fecha, {
        id: generateId(), pagadoPor: pagoForm.pagadoPor, recibidoPor: pagoForm.recibidoPor.trim(),
        nota: `(pagada junto con la cuota ${cuotaHoy})`,
      })
      if (!r.ok) { frenar(r.motivo); break }
      if (r.cuota.numeroCuota !== esperada.numeroCuota || Math.abs(r.cuota.monto - esperada.monto) > 0.005) {
        frenar("El monto de la cuota cambió.")
        break
      }
      const restoTras = Math.round((resto - r.cuota.monto) * 100) / 100
      const ultima = i === juntas.length - 1
      const cobro = ultima ? cerrarUltimaCuotaJunta(r.cuota.cobro, restoTras, r.cuota.numeroCuota) : r.cuota.cobro
      const movimientos = construirMovimientosPago(fresco, cobro.etiquetaCaja, cobro.pago.monto, pagoForm.fecha, movimientosAcumulados, datosCostosCobro)
      const ok = await updateEvento(eventoId, {
        pagos: cobro.pagos, planCuotas: cobro.planCuotas, montoTotalPlan: cobro.montoTotalPlan, planDeCuotas: cobro.planDeCuotas,
      }, movimientos, fresco)
      if (!ok) { frenar("No se pudo guardar."); break }
      movimientosAcumulados.push(...movimientos)
      cobradas.push(r.cuota.numeroCuota)
      resto = ultima ? 0 : restoTras
      logMoneyActivity(
        "creado",
        `Cuota ${r.cuota.numeroCuota} - ${nombreEvento}`,
        `Pago registrado por ${formatCurrency(cobro.pago.monto)} | Pagada junto con la cuota ${cuotaHoy}${cobro.pago.saldoAFavor ? ` | Quedan ${formatCurrency(cobro.pago.saldoAFavor)} a favor para la cuota siguiente` : ""}${cobro.pago.vuelto ? ` | Vuelto ${formatCurrency(cobro.pago.vuelto)}` : ""} | Pagado por: ${pagoForm.pagadoPor} | Recibido por: ${pagoForm.recibidoPor.trim()}`,
      )
    }
    return cobradas
  }

  // Arma el pago y el plan de la cuota que se está cobrando, sin guardar.
  // Lo usan el cobro y la vista previa de las cuotas que se pueden pagar
  // juntas (con el efectivo justo para esta cuota).
  const armarCobroActual = (
    evento: EventoGuardado,
    destino: number,
    montoEfectivo: number,
    extra: { montoRecibido?: number; vuelto?: number; nota?: string } = {},
  ) => {
    // Releer la cuota destino desde el evento MÁS FRESCO (no desde el momento
    // en que se abrió el formulario), para no duplicar un acumulado si algo
    // cambió entretanto.
    const cuotaVigente = evento.planDeCuotas?.cuotas?.find((c) => c.numero === destino)
    if (!cuotaVigente && !topeParcialCobro) {
      return { ok: false as const, title: "La cuota ya cambió", description: "Volvé a abrir el formulario con el evento actualizado." }
    }
    const estadoVigente = cuotaVigente ? estadoDeCuota(cuotaVigente) : "pendiente"
    if (estadoVigente === "pagada") {
      return { ok: false as const, title: "Esa cuota ya está paga", description: "Volvé a abrir el formulario con el evento actualizado." }
    }
    const acumuladoVigente = cuotaVigente?.montoPagadoNeto ?? 0

    let calculoCobro: import("@/lib/ipc-cuotas").CalculoIPC | null = null
    let montoOficial = montoCuotaBase
    if (topeParcialCobro) {
      // Cifra ya fijada por un pago anterior: no se recalcula.
      calculoCobro = cuotaVigente?.calculoIPC ?? null
      montoOficial = cuotaVigente?.montoCuota ?? montoCuotaBase
    } else {
      const resuelto = resolverCalculoCobro(evento, historialIPC, pagoForm.fecha, {
        aplicarIPC: aplicarIPCCobro, baseManual: baseManualCobro ?? undefined,
      })
      if ("error" in resuelto) {
        return { ok: false as const, title: "No se puede confirmar el cobro", description: resuelto.error }
      }
      calculoCobro = resuelto.calculo
      if (calculoCobro && calculoCobro.monto !== montoCuotaBase) {
        return { ok: false as const, title: "El importe cambió", description: "Cerrá el formulario y revisá el nuevo desglose antes de cobrar." }
      }
      montoOficial = montoCuotaBase
    }

    // Ajuste del monto a cobrar: se fija en el primer pago; el saldo de una
    // cuota parcial sigue con el que ya tenía (lib/ajuste-cobro.ts).
    const ajusteCuota = topeParcialCobro ? (cuotaVigente?.ajusteCobro ?? 0) : ajusteCobroForm
    if (!topeParcialCobro && montoOficial + ajusteCuota <= 0) {
      return { ok: false as const, title: "Monto a cobrar inválido", description: "Tiene que cubrir la mora y algo de la cuota." }
    }
    const saldoRestanteVigente = saldoRestanteCuota({ montoCuota: montoOficial, montoPagadoNeto: acumuladoVigente, ajusteCobro: ajusteCuota })
    // Cualquier monto (pedido del dueño, 26/10/2026): primero se usa el saldo
    // a favor, el efectivo paga mora y cuota, y lo que sobra queda a favor
    // para la cuota siguiente. La cifra oficial de la cuota no cambia.
    const reparto = repartirPago({
      monto: montoEfectivo, mora: moraPago, credito: creditoDisponible(evento.pagos),
      saldoCuota: saldoRestanteVigente, hayCuotaSiguiente: hayCuotaSiguiente(evento.planDeCuotas, destino),
    })
    if ("error" in reparto) {
      return { ok: false as const, title: "Importe inválido", description: reparto.error }
    }
    const netoAPagar = reparto.neto
    const acumuladoNuevo = Math.round((acumuladoVigente + netoAPagar) * 100) / 100
    const quedaCompleta = acumuladoNuevo >= montoOficial + ajusteCuota - 0.01
    if (!quedaCompleta && (saldoDecisionCobro == null || recargoSaldoCobro == null)) {
      return { ok: false as const, title: "Falta una decisión", description: "Elegí qué pasa con el saldo que queda pendiente de esta cuota." }
    }

    const newPago: PagoEvento = {
      id: generateId(),
      monto: montoEfectivo,
      fecha: pagoForm.fecha,
      pagadoPor: pagoForm.pagadoPor,
      dni: pagoForm.dni || undefined,
      porcentajeIPC: calculoCobro ? (calculoCobro.ipcOmitido ? 0 : calculoCobro.porcentaje) : pagoForm.porcentajeIPC,
      montoCuotaNeto: netoAPagar,
      montoMora: moraPago,
      ...(reparto.saldoAFavor > 0 ? { saldoAFavor: reparto.saldoAFavor } : {}),
      ...(reparto.creditoAplicado > 0 ? { creditoAplicado: reparto.creditoAplicado } : {}),
      ...(!topeParcialCobro && ajusteCuota !== 0 ? { ajusteCuota } : {}),
      calculoIPC: calculoCobro ?? undefined,
      notas: [pagoForm.notas, extra.nota].filter(Boolean).join(" ") || undefined,
      ...(extra.montoRecibido ? { montoRecibido: extra.montoRecibido } : {}),
      ...(extra.vuelto ? { vuelto: extra.vuelto } : {}),
      recibidoPor: pagoForm.recibidoPor.trim(),
      numeroCuota: destino,
    }
    const currentPagos = evento.pagos || []
    const updatedPagos = [...currentPagos, newPago]

    const cuotaPagadaNumero = destino
    let updatedPlanDeCuotas = evento.planDeCuotas
    if (updatedPlanDeCuotas) {
      updatedPlanDeCuotas = {
        ...updatedPlanDeCuotas,
        cuotasPagadas: quedaCompleta
          ? [...new Set([...(updatedPlanDeCuotas.cuotasPagadas ?? []), destino])]
          : (updatedPlanDeCuotas.cuotasPagadas ?? []).filter((n) => n !== destino),
        cuotas: updatedPlanDeCuotas.cuotas?.map(c => c.numero === destino ? {
          ...c,
          pagada: quedaCompleta,
          estado: quedaCompleta ? "pagada" as const : "parcial" as const,
          montoCuota: montoOficial,
          ajusteCobro: ajusteCuota !== 0 ? ajusteCuota : undefined,
          montoPagadoNeto: acumuladoNuevo,
          fechaPagoReal: pagoForm.fecha,
          calculoIPC: calculoCobro ?? c.calculoIPC,
          saldoDecision: quedaCompleta ? undefined : saldoDecisionCobro ?? undefined,
          recargoSaldo: quedaCompleta ? undefined : recargoSaldoCobro ?? undefined,
        } : c),
      }
    }

    return {
      ok: true as const, newPago, updatedPagos, updatedPlanDeCuotas, quedaCompleta, reparto, calculoCobro, montoOficial, ajusteCuota,
      cuotaPagadaNumero,
    }
  }

  // Cuotas enteras que alcanzan con lo que sobra (solo el cobro de hoy, sin
  // saldo a favor viejo sin usar): se calculan sobre el evento con esta
  // cuota ya cobrada con el efectivo justo.
  const opcionesJuntasCobro: CuotaJunta[] = (() => {
    if (!showPagoDialog || pasoPago < 2 || !selectedEvento || destinoCobro == null || excedenteCobro <= 0.005) return []
    if (!hayCuotaSiguienteCobro || modoHistorico || pagoForm.fecha !== fechaNegocio()) return []
    if (creditoDisponible(selectedEvento.pagos) > creditoCobro + 0.005) return []
    const armado = armarCobroActual(selectedEvento, destinoCobro, necesarioCobro)
    if (!armado.ok || !armado.quedaCompleta) return []
    return cuotasQueAlcanzan({ ...selectedEvento, pagos: armado.updatedPagos, planDeCuotas: armado.updatedPlanDeCuotas }, historialIPC, pagoForm.fecha, excedenteCobro)
  })()
  const cantidadJuntasElegida = eleccionExcedente?.startsWith("juntas-") ? Number(eleccionExcedente.slice(7)) : 0
  const eleccionExcedenteValida =
    eleccionExcedente === "vuelto" ||
    (eleccionExcedente === "favor" && puedeGuardarAFavorCobro) ||
    (cantidadJuntasElegida >= 1 && cantidadJuntasElegida <= opcionesJuntasCobro.length)
      ? eleccionExcedente
      : null
  // Lo que entra hoy a las cajas: con vuelto o cuotas juntas, esta cuota se
  // cobra con el efectivo justo (las cuotas juntas entran aparte).
  const montoQueEntraCobro = excedenteCobro > 0.005 && eleccionExcedenteValida && eleccionExcedenteValida !== "favor" ? necesarioCobro : pagoForm.monto

  const renderOpcionesExcedente = () => {
    if (excedenteCobro <= 0.005) return null
    const opcion = (valor: string, titulo: string, monto: number, detalle?: string) => (
      <label key={valor} className={`flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-xs ${eleccionExcedente === valor ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
        <RadioGroupItem value={valor} className="mt-0.5" />
        <span className="grid flex-1 gap-0.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-medium">{titulo}</span>
            <span className="shrink-0 font-mono font-semibold">{formatCurrency(monto)}</span>
          </span>
          {detalle && <span className="text-[11px] leading-tight text-muted-foreground">{detalle}</span>}
        </span>
      </label>
    )
    return (
      <fieldset className="grid gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">
          Sobran {formatCurrency(excedenteCobro)}: ¿qué hacemos?
        </legend>
        <RadioGroup value={eleccionExcedente ?? ""} onValueChange={setEleccionExcedente} className="grid gap-2">
          {opcion("vuelto", "Dar vuelto", excedenteCobro, `Se cobran ${formatCurrency(necesarioCobro)} y se devuelve el resto.`)}
          {puedeGuardarAFavorCobro &&
            opcion("favor", "Guardar para la siguiente cuota", excedenteCobro, "Queda a favor y se descuenta solo de la cuota siguiente.")}
          {opcionesJuntasCobro.map((_, i) => {
            const elegidas = opcionesJuntasCobro.slice(0, i + 1)
            const suma = Math.round(elegidas.reduce((t, c) => t + c.monto, 0) * 100) / 100
            const resto = Math.round((excedenteCobro - suma) * 100) / 100
            const ultima = elegidas[elegidas.length - 1].numeroCuota
            const quedaOtra = (selectedEvento?.planDeCuotas?.cuotas ?? []).some((c) => c.numero > ultima && !c.pagada)
            const recargo = elegidas.reduce((t, c) => t + c.recargo, 0)
            const detalle = [
              recargo > 0 ? `Incluye ${formatCurrency(recargo)} de recargo por atraso.` : "",
              resto > 0.005 ? (quedaOtra ? `Los ${formatCurrency(resto)} que sobran quedan a favor.` : `Vuelto: ${formatCurrency(resto)}.`) : "",
            ].filter(Boolean).join(" ")
            return opcion(`juntas-${i + 1}`, `Pagar también ${textoCuotas(elegidas.map((c) => c.numeroCuota))}`, suma, detalle || undefined)
          })}
        </RadioGroup>
      </fieldset>
    )
  }

  const handleAddPago = async () => {
    if (guardandoPagoRef.current || !selectedEvento || pagoForm.monto < 0 || (pagoForm.monto <= 0 && creditoCobro <= 0) || !pagoForm.pagadoPor || !pagoForm.recibidoPor.trim() || destinoCobro == null) return

    // Si entrega de más, se elige qué hacer con lo que sobra (lib/cuotas-juntas.ts).
    const excedente = excedenteCobro
    const eleccion = excedente > 0.005 ? eleccionExcedenteValida : null
    if (excedente > 0.005 && !eleccion) {
      toast({ title: "Falta una decisión", description: "Elegí qué hacemos con lo que sobra.", variant: "destructive" })
      return
    }
    const juntas = eleccion?.startsWith("juntas-") ? opcionesJuntasCobro.slice(0, Number(eleccion.slice(7))) : []
    const montoEfectivo = eleccion === "favor" || !eleccion ? pagoForm.monto : necesarioCobro
    const extra = eleccion === "vuelto"
      ? { montoRecibido: pagoForm.monto, vuelto: excedente }
      : juntas.length
        ? { nota: `| Entregó ${formatCurrency(pagoForm.monto)}: también paga ${textoCuotas(juntas.map((j) => j.numeroCuota))}` }
        : {}
    const armado = armarCobroActual(selectedEvento, destinoCobro, montoEfectivo, extra)
    if (!armado.ok) {
      toast({ title: armado.title, description: armado.description, variant: "destructive" })
      return
    }
    const { newPago, updatedPagos, updatedPlanDeCuotas, reparto, calculoCobro, montoOficial, ajusteCuota, cuotaPagadaNumero } = armado

    guardandoPagoRef.current = true
    setGuardandoPago(true)
    try {
    // Concepto único por pago (incluye su id) para poder revertir el
    // movimiento EXACTO de este pago si más tarde se anula, sin depender de
    // heurísticas por monto cuando una misma cuota tiene varios pagos.
    const etiquetaCuota = `Cuota ${destinoCobro} #${newPago.id.slice(0, 8)}`
    const movimientosDelCobro = construirMovimientosPago(
      selectedEvento, etiquetaCuota, montoEfectivo, pagoForm.fecha, movimientosCaja, datosCostosCobro,
    )

    const guardado = await updateEvento(selectedEvento.id, {
      pagos: updatedPagos,
      planCuotas: cuotasTotal,
      montoTotalPlan: montoTotal,
      ...(updatedPlanDeCuotas ? { planDeCuotas: updatedPlanDeCuotas } : {}),
    }, movimientosDelCobro)
    if (!guardado) return

    // Registrar en el historial de actividad (manejo de dinero)
    const nombreEventoLog = selectedEvento.nombre || selectedEvento.nombrePareja || "Evento"
    const etiquetaLog = cuotaPagadaNumero ? `Cuota ${cuotaPagadaNumero}` : "Pago"
    logMoneyActivity(
      "creado",
      `${etiquetaLog} - ${nombreEventoLog}`,
      `Pago registrado por ${formatCurrency(montoEfectivo)}${eleccion === "vuelto" ? ` | Entregó ${formatCurrency(pagoForm.monto)}, vuelto ${formatCurrency(excedente)}` : ""}${!topeParcialCobro && ajusteCuota !== 0 ? ` | Monto a cobrar ${formatCurrency(montoOficial + ajusteCuota + moraPago)} (sugerido ${formatCurrency(montoOficial + moraPago)}, ajuste solo de esta cuota)` : ""}${eleccionBase === "cobrado" && preguntaBase ? ` | Sugerido calculado sobre lo cobrado en la cuota ${preguntaBase.numero}` : ""}${reparto.saldoAFavor > 0 ? ` | Quedan ${formatCurrency(reparto.saldoAFavor)} a favor para la cuota siguiente` : ""}${reparto.creditoAplicado > 0 ? ` | Usó ${formatCurrency(reparto.creditoAplicado)} de saldo a favor` : ""}${pagoForm.pagadoPor ? ` | Pagado por: ${pagoForm.pagadoPor}` : ""} | Recibido por: ${pagoForm.recibidoPor.trim()}${selectedEvento.salon ? ` | Ingreso repartido entre Caja Eventos y Caja Jazmines` : ""}`,
    )
    // Cobro hecho con IPC provisorio (último publicado): queda registrado aparte.
    const avisoProvisorioCobro = calculoCobro && !calculoCobro.ipcOmitido ? etiquetaIPCProvisorio(calculoCobro) : null
    if (avisoProvisorioCobro) {
      fetch("/api/activity-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo: "ipc",
          accion: "cobro_provisorio",
          nombre: `${etiquetaLog} - ${nombreEventoLog}`,
          detalle: `Cobrado el ${pagoForm.fecha} por ${formatCurrency(montoEfectivo)} con ${avisoProvisorioCobro} | Período del cobro: ${calculoCobro!.periodo}`,
        }),
      }).catch(() => {})
    }

    // En modo histórico, en vez de cerrar, se reabre directo con la cuota
    // siguiente para encadenar la carga de meses atrasados sin recuotearse.
    const evolucionado: EventoGuardado = {
      ...selectedEvento,
      pagos: updatedPagos,
      ...(updatedPlanDeCuotas ? { planDeCuotas: updatedPlanDeCuotas } : {}),
    }

    // Cuotas juntas: cada una es un cobro aparte (el servidor acepta un pago
    // por operación), armado sobre el evento recién leído de la base.
    if (juntas.length) {
      const cobradas = await cobrarCuotasJuntas(selectedEvento.id, juntas, excedente, destinoCobro, nombreEventoLog)
      if (cobradas.length === juntas.length) {
        toast({ title: "Cuotas cobradas", description: `Se cobraron la cuota ${destinoCobro} y ${textoCuotas(cobradas)}.` })
      }
    }
    const siguienteAbierto = modoHistorico && abrirCobroPara(evolucionado)
    if (siguienteAbierto) {
      toast({ title: "Pago cargado", description: "Se abrió la cuota siguiente para seguir cargando." })
    } else {
      setMontoCuotaBase(0)
      setPagoForm({
        monto: 0,
        fecha: fechaNegocio(),
        pagadoPor: "",
        dni: "",
        porcentajeIPC: 0,
        notas: "",
        montoRecibido: 0,
        recibidoPor: "",
      })
      setShowPagoDialog(false)
      // Solo en el cobro normal (no al cargar pagos atrasados): el cobro ya
      // quedó guardado, esto es solo el aviso con el recibo a mano.
      if (!modoHistorico) setCobroConfirmado({ evento: evolucionado, pago: newPago })
    }
    } finally {
      guardandoPagoRef.current = false
      setGuardandoPago(false)
    }
  }

  const handleDeletePago = async (pagoId: string) => {
    // Un doble click (o un segundo click mientras la operación anterior
    // todavía está en vuelo) dispara dos borrados concurrentes: el primero
    // aplica bien, el segundo llega con el evento ya desactualizado y el
    // servidor lo rechaza con "El evento cambió en otra sesión".
    if (borrandoPagoRef.current || !selectedEvento) return
    const pago = (selectedEvento.pagos || []).find((p) => p.id === pagoId)
    if (!pago) return
    borrandoPagoRef.current = true
    setBorrandoPago(true)
    try {

    // 1) Determinar a qué cuota corresponde el pago (para revertirla y hallar sus movimientos)
    // Un "Pago único (pago completo)" corresponde siempre a la cuota 1: si no se
    // detecta, la cuota quedaría marcada como pagada para siempre tras eliminar el pago.
    const matchCuota = /Cuota\s+(\d+)/i.exec(pago.notas || "")
    const esPagoUnicoNota = /pago\s+(único|unico|completo)/i.test(pago.notas || "")
    const numeroCuota = pago.numeroCuota ?? (matchCuota ? parseInt(matchCuota[1], 10) : esPagoUnicoNota ? 1 : null)
    const etiquetaCuota = numeroCuota ? `Cuota ${numeroCuota}` : "Pago"
    // Los pagos nuevos llevan su propio id en el concepto del movimiento
    // (ver handleAddPago), así se revierte el movimiento EXACTO de este pago
    // y no el que "más se parece" — necesario cuando una cuota tiene varios
    // pagos parciales con montos similares.
    const etiquetaPagoExacta = `${etiquetaCuota} #${pagoId.slice(0, 8)}`

    // 2) Revertir los movimientos de caja que se habían sumado por este pago.
    let cajasRevertidas = false
    const movimientosARevertir: string[] = []
    const candidatosExactos = movimientosCaja.filter(
      (m: MovimientoCaja) =>
        m.eventoId === selectedEvento.id && m.tipo === "ingreso" &&
        typeof m.concepto === "string" && m.concepto.startsWith(`${etiquetaPagoExacta} - `),
    )
    // Pagos de antes de esta función no llevan el id en el concepto: se cae
    // al criterio anterior (monto más cercano), válido porque en esos casos
    // había un único pago por cuota.
    const candidatos = candidatosExactos.length > 0 ? candidatosExactos : movimientosCaja.filter(
      (m: MovimientoCaja) =>
        m.eventoId === selectedEvento.id && m.tipo === "ingreso" &&
        typeof m.concepto === "string" && m.concepto.startsWith(`${etiquetaCuota} - `),
    )
    const propEventos = calcularProporcionCajaEventos(selectedEvento, {
      insumos: state.insumos || [],
      insumosBarra: state.insumosBarra || [],
      recetas: state.recetas || [],
      cocteles: state.cocteles || [],
      servicios: state.servicios || [],
      personal: state.personal || [],
    })
    const objetivoPorCaja: Record<"caja_eventos" | "caja_jazmines", number> = {
      caja_eventos: pago.monto * propEventos,
      caja_jazmines: pago.monto * (1 - propEventos),
    }
    ;(["caja_eventos", "caja_jazmines"] as const).forEach((caja) => {
      const delCaja = candidatos.filter((m) => m.cajaDestino === caja)
      if (delCaja.length === 0) return
      const objetivo = objetivoPorCaja[caja]
      const elegido = delCaja.reduce((best, m) =>
        Math.abs(m.monto - objetivo) < Math.abs(best.monto - objetivo) ? m : best,
      )
      movimientosARevertir.push(elegido.id)
    })

    // 3) Recalcular la cuota a partir de los pagos que REALMENTE quedan (no
    //    resetear del todo): anular uno de varios pagos parciales solo resta
    //    esa parte, no borra el historial de los demás pagos de la cuota.
    const updatedPagos = (selectedEvento.pagos || []).filter((p) => p.id !== pagoId)
    if (creditoDisponible(updatedPagos) < -0.01) {
      toast({ title: "No se puede anular", description: "Lo que sobró de este pago ya se descontó en otra cuota: anulá primero ese otro pago.", variant: "destructive" })
      return
    }
    let updatedPlanDeCuotas = selectedEvento.planDeCuotas
    if (updatedPlanDeCuotas && numeroCuota) {
      const pagosRestantes = updatedPagos.filter((p) => (p.numeroCuota ?? (esPagoUnicoNota ? 1 : undefined)) === numeroCuota)
      let cuotaResultante: any = null
      const cuotasNuevas = updatedPlanDeCuotas.cuotas?.map((c) => {
        if (c.numero !== numeroCuota) return c
        if (!pagosRestantes.length) {
          const { fechaPagoReal, montoPagadoNeto, calculoIPC, saldoDecision, recargoSaldo, ajusteCobro, ...resto } = c
          cuotaResultante = { ...resto, pagada: false, estado: "pendiente" }
        } else {
          const acumulado = Math.round(pagosRestantes.reduce((s, p) => s + (p.montoCuotaNeto ?? 0), 0) * 100) / 100
          const pagada = acumulado >= objetivoCuota(c) - 0.01
          cuotaResultante = {
            ...c, montoPagadoNeto: acumulado, pagada, estado: pagada ? "pagada" : "parcial",
            ...(pagada ? { saldoDecision: undefined, recargoSaldo: undefined } : {}),
          }
        }
        return cuotaResultante
      })
      updatedPlanDeCuotas = {
        ...updatedPlanDeCuotas,
        cuotas: cuotasNuevas,
        cuotasPagadas: cuotaResultante?.pagada
          ? [...new Set([...(updatedPlanDeCuotas.cuotasPagadas || []), numeroCuota])]
          : (updatedPlanDeCuotas.cuotasPagadas || []).filter((n) => n !== numeroCuota),
      }
    }

    // 4) Guardar
    const guardado = await updateEvento(selectedEvento.id, {
      pagos: updatedPagos,
      ...(updatedPlanDeCuotas ? { planDeCuotas: updatedPlanDeCuotas } : {}),
    })
    if (!guardado) return
    const reversiones = await Promise.all(movimientosARevertir.map(id => deleteMovimientoCaja(id)))
    cajasRevertidas = reversiones.length > 0 && reversiones.every(Boolean)
    if (reversiones.some(ok => !ok)) toast({ title: "Revisar caja", description: "El pago se anuló, pero algún movimiento no pudo revertirse.", variant: "destructive" })

    // 5) Registrar en el historial de actividad (manejo de dinero)
    const nombreEventoLog = selectedEvento.nombre || selectedEvento.nombrePareja || "Evento"
    logMoneyActivity(
      "eliminado",
      `${etiquetaCuota} - ${nombreEventoLog}`,
      `Pago eliminado por ${formatCurrency(pago.monto)}${cajasRevertidas ? " | Monto descontado de Caja Eventos y Caja Jazmines" : ""}${numeroCuota ? ` | La cuota ${numeroCuota} vuelve a figurar como impaga` : ""}`,
    )

    setPagoToDelete(null)
    } finally {
      borrandoPagoRef.current = false
      setBorrandoPago(false)
    }
  }

  const totalPagos = selectedEvento ? (selectedEvento.pagos || []).reduce((s, p) => s + p.monto, 0) : 0
  const totalIPCAcumulado = selectedEvento
    ? (selectedEvento.pagos || []).reduce((acc, p) => {
        if (p.porcentajeIPC > 0) {
          const montoBase = p.calculoIPC?.base ?? p.monto / (1 + p.porcentajeIPC / 100)
          return acc + ((p.montoCuotaNeto ?? p.monto) - montoBase)
        }
        return acc
      }, 0)
    : 0
  // La seña se cobra al firmar el contrato y cubre un porcentaje del total, pero
  // no figura en la lista de "pagos" (esos son solo las cuotas). Para que la barra
  // de progreso y el saldo reflejen la realidad, la sumamos como monto ya cubierto.
  // NO afecta el cálculo de cuotas (montoPorCuota / cuotasRestantes usan el plan).
  const montoSenaPlan =
    selectedEvento?.planDeCuotas?.modalidadPago === "sena"
      ? selectedEvento.planDeCuotas.montoSena || 0
      : 0
  const totalCubierto = totalPagos + montoSenaPlan
  const saldoPendiente = montoTotal > 0 ? montoTotal - totalCubierto : 0
  const cuotasPagadas = selectedEvento ? (selectedEvento.pagos || []).length : 0
  const cuotasRestantes = Math.max(0, cuotasTotal - cuotasPagadas)
  // Monto real de cada cuota: el del plan guardado en el contrato (incluye
  // recargo por financiación y descuenta la seña). Fallback: división simple.
  const montoPorCuota =
    selectedEvento?.planDeCuotas?.montoCuota && selectedEvento.planDeCuotas.montoCuota > 0
      ? selectedEvento.planDeCuotas.montoCuota
      : cuotasTotal > 0 && montoTotal > 0
        ? montoTotal / cuotasTotal
        : 0

  const detailTotal = selectedEvento
    ? selectedEvento.adultos + selectedEvento.adolescentes + selectedEvento.ninos + (selectedEvento.personasDietasEspeciales || 0)
    : 0

  return (
    <div className="min-h-screen bg-background">
      {/* Título y contenido con el mismo ancho, que aprovecha la pantalla de
          la compu (pedido del dueño, 30/10/2026: el perfil quedaba angosto
          y el título corrido respecto del contenido). El título deja lugar
          a la izquierda para el botón redondo de la IA, que arranca ahí;
          en pantallas muy anchas el contenido ya queda lejos del botón. */}
      <header className="border-b border-border bg-background px-6 py-2.5">
        <div className="mx-auto max-w-[1600px] flex flex-wrap items-center gap-x-4 gap-y-2 pl-14 min-[1760px]:pl-0">
          <CreditCard className="h-6 w-6 text-primary" />
          <h1 className="text-xl font-semibold">PERFIL DEL EVENTO</h1>
          {/* Con un evento abierto, volver y eliminar van en la misma fila
              del título: así no ocupan una fila propia (pedido del dueño,
              30/10/2026: que el perfil entre en la pantalla sin scroll). */}
          {selectedEvento && (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="bg-transparent"
                onClick={() => {
                  if (vieneDeLista) {
                    router.push("/eventos/lista")
                  } else {
                    setSelectedEvento(null)
                    setSearchTerm("")
                  }
                }}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                {vieneDeLista ? "Volver a lista de eventos" : "Buscar otro evento"}
              </Button>
              <EliminarEventoConPin
                evento={selectedEvento}
                onEliminado={() => {
                  toast({ title: "Evento eliminado", description: "Pasó a Eventos → Finalizados, pestaña Eliminados." })
                  if (vieneDeLista) {
                    router.push("/eventos/lista")
                  } else {
                    setSelectedEvento(null)
                    setSearchTerm("")
                  }
                }}
              />
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-6 pt-3 pb-2 space-y-4">
        {/* Falta el IPC del mes (pedido de Rodrigo, 16/12/2026): solo en la
            búsqueda y en eventos con IPC, que son los que se cobran mal. */}
        {(!selectedEvento || aplicaIPC(selectedEvento)) && (
          <AvisoFaltaIPC conLink={puedeEditarNotaStaff} />
        )}
        {/* Search - hidden when event is selected */}
        {!selectedEvento && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Buscar Evento</CardTitle>
              <CardDescription>Busca por DNI/nombre, o filtra por fecha y salón para gestionar los pagos</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Tabs
                value={searchMode}
                onValueChange={(v) => {
                  setSearchMode(v as "texto" | "fechaSalon")
                  setSearchTerm("")
                  setFiltroFecha("")
                  setFiltroSalon("todos")
                }}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="texto">DNI o Nombre</TabsTrigger>
                  <TabsTrigger value="fechaSalon">Fecha y Salón</TabsTrigger>
                </TabsList>
              </Tabs>

              {searchMode === "texto" ? (
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por nombre, festejados o DNI..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 h-12 text-base"
                    autoFocus
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="filtro-fecha" className="text-xs text-muted-foreground">
                      Fecha del evento
                    </Label>
                    <div className="relative">
                      <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                      <Input
                        id="filtro-fecha"
                        type="date"
                        value={filtroFecha}
                        onChange={(e) => setFiltroFecha(e.target.value)}
                        className="pl-10 h-11"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filtro-salon" className="text-xs text-muted-foreground">
                      Salón
                    </Label>
                    <Select value={filtroSalon} onValueChange={setFiltroSalon}>
                      <SelectTrigger id="filtro-salon" className="h-11">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <SelectValue placeholder="Todos los salones" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos los salones</SelectItem>
                        {SALONES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {salonLabel(s)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {(filtroFecha || filtroSalon !== "todos") && (
                    <button
                      type="button"
                      onClick={() => {
                        setFiltroFecha("")
                        setFiltroSalon("todos")
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 justify-self-start sm:col-span-2"
                    >
                      Limpiar filtros
                    </button>
                  )}
                </div>
              )}

              {hayBusquedaActiva && (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {searchResults.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">
                      {searchMode === "texto"
                        ? `Sin resultados para "${searchTerm}"`
                        : "Sin eventos para esa fecha y salón"}
                    </p>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground px-1">
                        {searchResults.length} {searchResults.length === 1 ? "evento encontrado" : "eventos encontrados"}
                      </p>
                      {searchResults.map((ev) => {
                        const estadoCfg = ESTADO_CONFIG[ev.estado] || ESTADO_CONFIG.pendiente
                        const total = ev.adultos + ev.adolescentes + ev.ninos + (ev.personasDietasEspeciales || 0)
                        const pagosSum = (ev.pagos || []).reduce((s, p) => s + p.monto, 0)
                        return (
                          <div
                            key={ev.id}
                            className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent/30 cursor-pointer transition-colors"
                            onClick={() => handleSelectEvento(ev)}
                          >
                            <div className={`h-2.5 w-2.5 rounded-full shrink-0 ${estadoCfg.dotColor}`} />
                            <div className="min-w-0 flex-1">
                              <p className="font-medium truncate">{ev.nombre || ev.tipoEvento || "Evento"}</p>
                              <p className="text-sm text-muted-foreground">
                                {fechaEventoCorta(ev.fecha)}
                                {ev.salon && ` - ${salonLabel(ev.salon)}`}
                                {ev.nombrePareja && ` - ${ev.nombrePareja}`}
                                {` - ${total} pax`}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <Badge variant="outline" className={`text-xs ${estadoCfg.className}`}>
                                {estadoCfg.label}
                              </Badge>
                              {pagosSum > 0 && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  Pagado: {formatCurrency(pagosSum)}
                                </p>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Planilla de cuotas (eventos × meses) - only when no event selected */}
        {!selectedEvento && (
          <PlanillaCuotas eventos={eventos} hoy={fechaNegocio()} onCobrarCuota={handleCobrarDesdePlanilla} />
        )}

        {/* Selected Event Detail */}
        {selectedEvento && (
          <>
            <div className="grid gap-4 items-start lg:grid-cols-2">
            {/* Left column: Event info, plan de cuotas y próximo pago */}
            <div className="space-y-4">
            {/* Event Info Card */}
            <Card className="gap-3 py-4">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-xl">
                      {selectedEvento.nombre || selectedEvento.tipoEvento || "Evento"}
                    </CardTitle>
                    {selectedEvento.nombrePareja && (
                      <CardDescription className="text-base mt-1">{selectedEvento.nombrePareja}</CardDescription>
                    )}
                    {selectedEvento.createdAt && (
                      <Badge
                        variant="outline"
                        className="mt-2 border-border bg-muted/50 text-xs font-normal text-muted-foreground"
                      >
                        Creado el {new Date(selectedEvento.createdAt).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })}
                      </Badge>
                    )}
                    {/* Fecha de alta (fecha real de venta): solo lectura; la corrige Administración */}
                    <FechaAltaEvento
                      key={selectedEvento.id}
                      fechaAlta={(eventos.find((e) => e.id === selectedEvento.id) ?? selectedEvento).fechaAlta}
                      puedeEditar={puedeEditarFechaAlta(perfilActivo?.id)}
                      onGuardar={(fechaAlta) => updateEvento(selectedEvento.id, { fechaAlta })}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={ESTADO_CONFIG[selectedEvento.estado]?.className || ""}>
                      {ESTADO_CONFIG[selectedEvento.estado]?.label || selectedEvento.estado}
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1 bg-transparent"
                      onClick={() => setShowContractPreview(true)}
                    >
                      <FileText className="h-3 w-3" />
                      Contrato
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">Fecha:</span>
                    <span className="font-medium">{fechaEventoCorta(selectedEvento.fecha)}</span>
                  </div>
                  {selectedEvento.horario && (
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">Horario:</span>
                      <span className="font-medium">{selectedEvento.horario}</span>
                    </div>
                  )}
                  {selectedEvento.salon && (
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <span className="text-muted-foreground">Salon:</span>
                      <span className="font-medium">{selectedEvento.salon}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">Personas:</span>
                    <span className="font-medium">{detailTotal}</span>
                  </div>
                  {selectedEvento.dniNovio1 && (
                    <div>
                      <span className="text-muted-foreground">DNI 1:</span>{" "}
                      <span className="font-medium">{selectedEvento.dniNovio1}</span>
                    </div>
                  )}
                  {selectedEvento.dniNovio2 && (
                    <div>
                      <span className="text-muted-foreground">DNI 2:</span>{" "}
                      <span className="font-medium">{selectedEvento.dniNovio2}</span>
                    </div>
                  )}
                </div>
                {selectedEvento.notasInternas && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-amber-800 mb-1">Observaciones del evento</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 gap-1 text-destructive hover:text-destructive shrink-0"
                        onClick={async () => {
                          if (!confirm("¿Seguro que queres borrar la observacion del evento? Esta accion no se puede deshacer.")) return
                          await updateEvento(selectedEvento.id, { notasInternas: "" })
                          setSelectedEvento({ ...selectedEvento, notasInternas: "" })
                          toast({ title: "Observacion borrada", description: "La observacion del evento fue eliminada" })
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Borrar
                      </Button>
                    </div>
                    <p className="text-sm text-amber-900 whitespace-pre-line">{selectedEvento.notasInternas}</p>
                  </div>
                )}
                {puedeEditarNotaStaff && (
                  // Plegado al entrar, para que el perfil entre en la pantalla
                  // sin scroll (pedido del dueño, 30/10/2026). El título dice
                  // qué hay cargado, así no hace falta abrirlo para saberlo.
                  <Collapsible className="mt-3 rounded-lg border border-sky-200 bg-sky-50">
                    <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 px-3 py-2 text-left">
                      <span className="text-xs font-semibold text-sky-800">Notas y cronograma para el staff</span>
                      <span className="flex items-center gap-2 text-[11px] text-sky-700/80">
                        {resumenStaffPerfil({ notaTodos: notaStaffDraft, notasPerfil: notasPerfilDraft, cronograma: selectedEvento.cronograma })}
                        <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
                      </span>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="space-y-3 px-3 pb-3">
                        <div>
                          <Label className="text-xs font-semibold text-sky-800 mb-1.5 block">
                            Nota para todo el staff (DJ/Foto/Vestido/Pantalla/Coordinación)
                          </Label>
                          <Textarea
                            value={notaStaffDraft}
                            onChange={(e) => setNotaStaffDraft(e.target.value)}
                            placeholder="Instrucciones o info para todo el staff del evento (la ven de solo lectura)..."
                            className="bg-white text-sm"
                            rows={2}
                          />
                        </div>
                        {/* Una nota por oficio: lo que es solo para el DJ no lo lee el
                            fotógrafo. Coordinación las ve todas. */}
                        <Collapsible defaultOpen={Object.keys(notasPerfilDraft).length > 0}>
                          <CollapsibleTrigger className="text-xs font-semibold text-sky-800 underline-offset-2 hover:underline">
                            Notas para un solo oficio
                            {Object.keys(normalizarNotasStaffPerfil(notasPerfilDraft)).length > 0 &&
                              ` (${Object.keys(normalizarNotasStaffPerfil(notasPerfilDraft)).length})`}
                          </CollapsibleTrigger>
                          <CollapsibleContent className="mt-2 space-y-2">
                            {PERFILES_STAFF.map((p) => (
                              <div key={p}>
                                <Label className="mb-1 block text-[11px] font-medium text-sky-800">Solo para {NOMBRE_PERFIL_STAFF[p]}</Label>
                                <Textarea
                                  value={notasPerfilDraft[p] ?? ""}
                                  onChange={(e) => setNotasPerfilDraft((prev) => ({ ...prev, [p]: e.target.value }))}
                                  className="bg-white text-sm"
                                  rows={1}
                                />
                              </div>
                            ))}
                          </CollapsibleContent>
                        </Collapsible>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] text-sky-700/80">
                            Cada uno ve la nota para todos y la de su oficio en su calendario. Coordinación ve todas.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="shrink-0 bg-white"
                            disabled={guardandoNotaStaff || notasStaffSinCambios}
                            onClick={guardarNotaStaff}
                          >
                            {guardandoNotaStaff ? "Guardando..." : "Guardar"}
                          </Button>
                        </div>
                        <div className="rounded-lg border border-sky-200 bg-white p-3">
                          <CronogramaEvento
                            eventoId={selectedEvento.id}
                            tipoEvento={selectedEvento.tipoEvento}
                            horario={selectedEvento.horario}
                            cronograma={selectedEvento.cronograma}
                            editable
                            onGuardado={(cronograma) => setSelectedEvento({ ...selectedEvento, cronograma })}
                          />
                        </div>
                    </CollapsibleContent>
                  </Collapsible>
                )}
              </CardContent>
            </Card>

            {/* Cuotas & Monto Total Config */}
            <Card className="gap-3 py-4">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="text-lg">Plan de Cuotas</CardTitle>
                    {(() => {
                      const plan = selectedEvento.planDeCuotas
                      if (plan && plan.numeroCuotas > 0) {
                        const modalidad = plan.modalidadPago || "cuotas"
                        const modalidadLabel =
                          modalidad === "completo"
                            ? "Pago completo"
                            : modalidad === "sena"
                              ? "Seña + Cuotas"
                              : "Solo Cuotas"
                        return (
                          <CardDescription className="space-y-1">
                            <span className="block">
                              <span className="font-semibold text-foreground">{modalidadLabel}</span>
                              {modalidad === "completo"
                                ? ` · 1 pago de ${formatCurrency(plan.montoCuota || plan.montoTotal)}`
                                : ` · ${plan.numeroCuotas} cuotas de ${formatCurrency(plan.montoCuota || 0)}`}
                            </span>
                            <span className="flex flex-wrap items-center gap-1.5">
                              {modalidad === "sena" && (plan.montoSena || 0) > 0 && (
                                <Badge variant="secondary" className="text-[11px]">
                                  Seña: {formatCurrency(plan.montoSena!)}
                                </Badge>
                              )}
                              {(plan.porcentajeRecargo || 0) > 0 && (
                                <Badge variant="secondary" className="text-[11px]">
                                  Recargo financiación: {plan.porcentajeRecargo}%
                                </Badge>
                              )}
                              {plan.ajustaPorIPC === true && (
                                <Badge variant="secondary" className="text-[11px] text-amber-700">
                                  Ajusta por IPC
                                </Badge>
                              )}
                            </span>
                          </CardDescription>
                        )
                      }
                      if (selectedEvento.planCuotas && selectedEvento.planCuotas > 0) {
                        return (
                          <CardDescription>
                            Plan guardado: {selectedEvento.planCuotas} cuotas de {formatCurrency((selectedEvento.montoTotalPlan || 0) / selectedEvento.planCuotas)}
                          </CardDescription>
                        )
                      }
                      return (
                        <CardDescription>
                          El plan de cuotas y el monto total se configuran desde Contratos. Aquí solo se registran y consultan los pagos.
                        </CardDescription>
                      )
                    })()}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 bg-transparent"
                    onClick={() => {
                      setPinContrato("")
                      setPinContratoError("")
                      setShowPinContrato(true)
                    }}
                  >
                    <FileText className="h-4 w-4 mr-1.5" />
                    Editar Contrato
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {montoTotal > 0 && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="text-center p-2 rounded-lg bg-muted/50">
                      <p className="text-xs text-muted-foreground">Monto Total</p>
                      <p className="text-base font-bold">{formatCurrency(montoTotal)}</p>
                    </div>
                    <div className="text-center p-2 rounded-lg bg-muted/50">
                      <p className="text-xs text-muted-foreground">Cuota ({cuotasTotal}x)</p>
                      <p className="text-base font-bold">{formatCurrency(montoPorCuota)}</p>
                    </div>
                    <div className="text-center p-2 rounded-lg bg-muted/50">
                      <p className="text-xs text-muted-foreground">Cuotas Restantes</p>
                      <p className="text-base font-bold">{cuotasRestantes} de {cuotasTotal}</p>
                    </div>
                  </div>
                )}

                {montoTotal > 0 && (
                  <div className="rounded-lg border-2 border-foreground/10 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground">Total Pagado</p>
                        <p className="text-lg font-bold text-emerald-600">{formatCurrency(totalCubierto)}</p>
                        {montoSenaPlan > 0 && (
                          <p className="text-xs text-muted-foreground">Incluye seña de {formatCurrency(montoSenaPlan)}</p>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-muted-foreground">Saldo Pendiente</p>
                        <p className={`text-lg font-bold ${saldoPendiente > 0 ? "text-amber-600" : "text-emerald-600"}`}>
                          {formatCurrency(Math.max(0, saldoPendiente))}
                        </p>
                      </div>
                    </div>
                    {totalIPCAcumulado > 0 && (
                      <div className="flex items-center justify-between rounded-md bg-amber-50 border border-amber-200 px-3 py-2">
                        <span className="text-xs font-medium text-amber-800">IPC acumulado en pagos</span>
                        <span className="text-sm font-bold text-amber-700">+ {formatCurrency(totalIPCAcumulado)}</span>
                      </div>
                    )}
                    {montoTotal > 0 && (
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                          style={{ width: `${Math.min(100, (totalCubierto / montoTotal) * 100)}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            </div>

            {/* Right column: próximo pago y pagos registrados */}
            <div className="space-y-4">
            {/* Next Pending Payment Card */}
            {(() => {
              // Get the fresh event data from the store to compute next cuota
              const freshEvento = eventos.find(e => e.id === selectedEvento.id) || selectedEvento
              const calendarioCuotas = generarCalendarioCuotas(freshEvento)
              const opcionesCobroEvento = opcionesCobro(freshEvento)
              const proximaCuota = opcionesCobroEvento[0]
              // Otras cuotas parciales, aparte de la principal (ej. una cuota
              // vieja dejada "aparte" mientras el evento ya sigue con las
              // siguientes): se listan como saldos independientes más abajo.
              const otrosSaldosAbiertos = opcionesCobroEvento.slice(1)
              const resultadoIPC = calcularIPCPeriodo(freshEvento, historialIPC)
              const montoCuotaOriginal = resultadoIPC.estado === "listo" ? resultadoIPC.calculo.base : freshEvento.planDeCuotas?.montoCuota || 0
              // Estricto: solo eventos marcados explícitamente como ajustables por IPC
              const ajustaPorIPC = aplicaIPC(freshEvento)
              const cuotaFueAjustada = ajustaPorIPC && proximaCuota != null && montoCuotaOriginal > 0 && proximaCuota.monto > montoCuotaOriginal

              const esPagoUnico = freshEvento.planDeCuotas?.modalidadPago === "completo"

              if (proximaCuota && proximaCuota.fechaVencimiento) {
                // Si la principal ya es una cuota parcial (saldo de un pago
                // anterior), su cifra oficial ya está fija: no hay IPC ni
                // mora para recalcular, solo un saldo pendiente a cobrar.
                const esParcialDestino = proximaCuota.estado === "parcial"
                const hoy = new Date()
                hoy.setHours(0, 0, 0, 0)
                const fechaVenc = new Date(proximaCuota.fechaVencimiento + "T00:00:00")
                const diasAtraso = esParcialDestino ? 0 : Math.max(0, Math.floor((hoy.getTime() - fechaVenc.getTime()) / 86400000))
                // Con un click se puede quitar el recargo (queda en $0 pero se muestra que fue quitado)
                const recargoAtraso = esParcialDestino || recargoAtrasoOmitido ? 0 : diasAtraso * RECARGO_POR_DIA_ATRASO
                // Cálculo que se va a guardar, según lo tildado (IPC sí/no y base manual si el automático quedó pendiente)
                const sugerencia = !esParcialDestino && resultadoIPC.estado === "pendiente" ? sugerirBaseManual(freshEvento, historialIPC) : null
                // Si la cuota anterior se cobró por otro monto, esta vista ya
                // muestra el sugerido calculado sobre lo cobrado (pedido del
                // dueño, 27/10/2026). Es solo para mostrar: al registrar el
                // pago se sigue preguntando sobre qué valor calcularlo.
                const preguntaPrincipal = !esParcialDestino && !modoHistorico ? preguntaBaseCobrada(freshEvento, historialIPC) : null
                const resuelto = ajustaPorIPC && !esParcialDestino
                  ? resolverCalculoCobro(freshEvento, historialIPC, fechaNegocio(), { aplicarIPC: aplicarIPCCobro, baseManual: baseManualCobro ?? preguntaPrincipal?.cobrado ?? undefined })
                  : { calculo: null }
                const calculoCobro = "calculo" in resuelto ? resuelto.calculo : null
                const errorCobro = "error" in resuelto ? resuelto.error : null
                const esManual = !esParcialDestino && resultadoIPC.estado === "pendiente"
                const baseMostrada = baseManualCobro ?? sugerencia?.base ?? 0
                const porcentajeMes = resultadoIPC.estado === "listo" ? resultadoIPC.calculo.porcentaje : sugerencia?.porcentaje ?? null
                // Meses que se aplican (regla por vencimiento: pueden ser varios) e IPC del último, para el estimado.
                const mesesIPC = resultadoIPC.estado === "listo" ? etiquetaMesesIPC(resultadoIPC.calculo) : null
                const ipcUltimoMes = resultadoIPC.estado === "listo" ? resultadoIPC.calculo.meses?.at(-1)?.porcentaje ?? porcentajeMes : porcentajeMes
                const avisoProvisorio = etiquetaIPCProvisorio(resultadoIPC.estado === "listo" ? resultadoIPC.calculo : sugerencia)
                const cuotaNeta = esParcialDestino ? proximaCuota.saldoRestante : calculoCobro ? calculoCobro.monto : ajustaPorIPC ? 0 : proximaCuota.monto
                const totalSimulado = cuotaNeta + recargoAtraso
                const puedeCobrar = esParcialDestino || !ajustaPorIPC || (calculoCobro != null && cuotaNeta > 0)
                // Siempre arranca plegado al entrar; solo se abre si lo pide
                // quien está cobrando (aunque el cálculo automático esté
                // pendiente o haya un error, que se avisan igual más arriba).
                const detalleAbierto = mostrarDetalleCalculo

                return (
                  <Card className="border-2 border-primary/30 bg-primary/5 gap-3 py-4">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-lg flex items-center gap-2">
                          <Clock className="h-5 w-5 text-primary" />
                          {esPagoUnico ? "Pago único" : "Proximo Pago"}
                        </CardTitle>
                        {!esPagoUnico && (
                          <label
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                              modoHistorico
                                ? "border-amber-300 bg-amber-100 text-amber-800"
                                : "border-border text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            <Switch
                              checked={modoHistorico}
                              onCheckedChange={(checked) => {
                                setModoHistorico(checked)
                                setRecargoAtrasoOmitido(!checked)
                              }}
                              className="data-[state=checked]:bg-amber-500 data-[state=unchecked]:bg-muted-foreground/30"
                            />
                            {modoHistorico ? "Cargando pagos atrasados" : "Cargar pago atrasado"}
                          </label>
                        )}
                      </div>
                      {modoHistorico && (
                        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mt-2 leading-relaxed">
                          Elegí la fecha real en que se cobró cada cuota (no la de hoy). Cargalas en orden, de la más
                          vieja a la más nueva: el sistema calcula cada una en base a la anterior. Si este evento solo
                          tiene una seña grande registrada, no la cargues acá — empezá directo por la Cuota 1.
                        </p>
                      )}
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm text-muted-foreground font-bold">
                            {esPagoUnico
                              ? "Pago completo del evento"
                              : `Cuota ${proximaCuota.numeroCuota} de ${calendarioCuotas.length}`}
                          </p>
                          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1">
                            <CalendarIcon className="h-3.5 w-3.5" />
                            Vencimiento: {new Date(proximaCuota.fechaVencimiento + "T12:00:00").toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {cuotaFueAjustada && (
                              <Badge variant="secondary" className="gap-1 text-emerald-700">
                                <TrendingUp className="h-3.5 w-3.5" />
                                Ajustada por IPC
                              </Badge>
                            )}
                            {avisoProvisorio && aplicarIPCCobro && (
                              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 whitespace-normal text-left">
                                {avisoProvisorio}
                              </Badge>
                            )}
                            {diasAtraso > 0 && !recargoAtrasoOmitido && (
                              <button
                                type="button"
                                onClick={() => setRecargoAtrasoOmitido(true)}
                                title="Quitar el recargo por atraso"
                                className="inline-flex"
                              >
                                <Badge variant="secondary" className="gap-1 text-red-600 hover:bg-red-100">
                                  <Clock className="h-3.5 w-3.5" />
                                  {diasAtraso} {diasAtraso === 1 ? "día" : "días"} de atraso
                                  <X className="h-3 w-3" />
                                </Badge>
                              </button>
                            )}
                            {diasAtraso > 0 && recargoAtrasoOmitido && (
                              <button
                                type="button"
                                onClick={() => setRecargoAtrasoOmitido(false)}
                                title="Volver a aplicar el recargo por atraso"
                                className="inline-flex"
                              >
                                <Badge variant="outline" className="gap-1 text-muted-foreground line-through hover:bg-muted">
                                  <Clock className="h-3.5 w-3.5" />
                                  Recargo quitado
                                </Badge>
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          {cuotaFueAjustada && (
                            <p className="text-sm text-muted-foreground line-through">{formatCurrency(montoCuotaOriginal)}</p>
                          )}
                          <p className="text-2xl font-bold text-primary">{puedeCobrar ? formatCurrency(totalSimulado) : "A definir"}</p>
                          {puedeCobrar && ajustaPorIPC && preguntaPrincipal && baseManualCobro == null && aplicarIPCCobro && (
                            <p className="text-[11px] text-emerald-700 leading-tight max-w-[200px] ml-auto">
                              Calculado sobre lo cobrado en la cuota {preguntaPrincipal.numero} ({formatCurrency(preguntaPrincipal.cobrado)})
                            </p>
                          )}
                          {!puedeCobrar && modoHistorico && (
                            <p className="text-[11px] text-muted-foreground leading-tight max-w-[180px] ml-auto">
                              Se calcula con la fecha de cobro que elijas en el formulario.
                            </p>
                          )}
                          <Button
                            size="sm"
                            className="mt-2"
                            // En modo histórico se abre igual: el cálculo con la
                            // fecha de hoy no cuenta, se hace con la fecha elegida.
                            disabled={!puedeCobrar && !modoHistorico}
                            onClick={() => abrirCobroPara(freshEvento, proximaCuota.numeroCuota)}
                          >
                            <Plus className="h-4 w-4 mr-1" /> {esParcialDestino ? "Cobrar saldo" : esPagoUnico ? "Registrar pago" : "Registrar este pago"}
                            {/* Punto verde: al registrar se va a preguntar sobre qué valor calcular el sugerido. */}
                            {preguntaPrincipal && (
                              <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-100" aria-label="Hay una pregunta antes de cobrar" />
                            )}
                          </Button>
                        </div>
                      </div>

                      {creditoDisponible(freshEvento.pagos) > 0 && (
                        <p className="mt-3 text-xs text-emerald-800 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2">
                          Saldo a favor: {formatCurrency(creditoDisponible(freshEvento.pagos))}. Se descuenta solo al registrar este pago.
                        </p>
                      )}

                      {esParcialDestino && (
                        <p className="mt-3 text-xs text-muted-foreground rounded-md border border-dashed border-border bg-muted/30 px-3 py-2">
                          Esta cuota ya tiene pagos parciales registrados (llevás {formatCurrency(proximaCuota.montoAcumulado)} de {formatCurrency(proximaCuota.monto)}).
                          El saldo no lleva IPC ni mora nuevos: es lo que quedó pendiente de la cifra ya fijada.
                        </p>
                      )}

                      {ajustaPorIPC && !esParcialDestino && (
                        <Collapsible open={detalleAbierto} onOpenChange={setMostrarDetalleCalculo} className="mt-4">
                          <CollapsibleTrigger asChild>
                            <button
                              type="button"
                              className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground"
                            >
                              <span>{detalleAbierto ? "Ocultar detalle del cálculo" : "Ver detalle del cálculo"}</span>
                              <span aria-hidden="true">{detalleAbierto ? "−" : "+"}</span>
                            </button>
                          </CollapsibleTrigger>
                          <CollapsibleContent className="space-y-3">
                            <fieldset className="mt-3 flex flex-col gap-3 rounded-lg border border-border bg-background p-4 text-sm">
                              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Qué se cobra</legend>
                              {esManual && (
                                <div className="grid gap-1">
                                  <Label htmlFor="base-manual-cobro" className="text-xs">Base de la cuota (sin mora)</Label>
                                  <MoneyInput
                                    id="base-manual-cobro"
                                    value={baseMostrada}
                                    onValueChange={(valor) => setBaseManualCobro(valor > 0 ? valor : null)}
                                    className="h-9 font-mono"
                                  />
                                  <p className="text-[11px] leading-tight text-muted-foreground">
                                    {sugerencia?.origen === "pago" ? "Sugerida desde el último pago registrado." : "Sugerida desde la cuota original del plan."} Podés corregirla.
                                  </p>
                                </div>
                              )}
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <label className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-md border border-border/60 px-3 py-2">
                                  <Checkbox
                                    checked={aplicarIPCCobro}
                                    onCheckedChange={(v) => setAplicarIPCCobro(v === true)}
                                    aria-label="Aplicar el IPC del mes"
                                  />
                                  <span className="flex min-w-0 flex-col">
                                    <span className="truncate">
                                      Aplicar IPC {mesesIPC ? `de ${mesesIPC}` : "del mes"}
                                      {porcentajeMes != null && <span className="text-muted-foreground"> ({porcentajeMes.toLocaleString("es-AR", { maximumFractionDigits: 2 })}%)</span>}
                                      {porcentajeMes == null && <span className="text-destructive"> (índice no cargado)</span>}
                                    </span>
                                    {avisoProvisorio && <span className="text-[11px] leading-tight text-amber-700">{avisoProvisorio}</span>}
                                    <span className="font-mono font-semibold">
                                      {porcentajeMes != null && baseMostrada > 0
                                        ? formatCurrency(Math.round(baseMostrada * (1 + porcentajeMes / 100)))
                                        : resultadoIPC.estado === "listo" ? formatCurrency(resultadoIPC.calculo.monto) : "—"}
                                    </span>
                                  </span>
                                </label>
                                <label className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-md border border-border/60 px-3 py-2">
                                  <Checkbox
                                    checked={!recargoAtrasoOmitido}
                                    disabled={diasAtraso === 0}
                                    onCheckedChange={(v) => setRecargoAtrasoOmitido(v !== true)}
                                    aria-label="Aplicar mora por atraso"
                                  />
                                  <span className="flex min-w-0 flex-col">
                                    <span className="truncate">
                                      Aplicar mora
                                      <span className="text-muted-foreground"> ({diasAtraso} {diasAtraso === 1 ? "día" : "días"} × {formatCurrency(RECARGO_POR_DIA_ATRASO)})</span>
                                    </span>
                                    <span className="font-mono font-semibold">{formatCurrency(diasAtraso * RECARGO_POR_DIA_ATRASO)}</span>
                                  </span>
                                </label>
                              </div>
                              {errorCobro && <p role="alert" className="text-xs font-medium text-destructive">{errorCobro}</p>}
                            </fieldset>

                            {/* Nota: costo simulado (desglose de cómo se llega al total) */}
                            <DesgloseIPCPago
                              resultado={resultadoIPC}
                              montoCuota={proximaCuota.monto}
                              diasAtraso={diasAtraso}
                              recargoPorDia={RECARGO_POR_DIA_ATRASO}
                              recargoOmitido={recargoAtrasoOmitido}
                              manual={esManual ? calculoCobro : null}
                              aplicarIPC={aplicarIPCCobro}
                            />

                            {cuotaNeta > 0 && proximaCuota.numeroCuota < calendarioCuotas.length && (
                              <p className="rounded-md border border-dashed border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                                <span className="font-semibold text-foreground">Estimado para el mes que viene:</span>{" "}
                                si el IPC se mantiene en {ipcUltimoMes != null ? `${ipcUltimoMes.toLocaleString("es-AR")}%` : "el valor de este mes"},
                                la cuota {proximaCuota.numeroCuota + 1} rondaría{" "}
                                <span className="font-mono font-semibold text-foreground">
                                  {formatCurrency(Math.round(cuotaNeta * (1 + (ipcUltimoMes ?? 0) / 100)))}
                                </span>
                                . Es solo una referencia: el valor real depende del IPC que se publique ese mes.
                              </p>
                            )}
                          </CollapsibleContent>
                        </Collapsible>
                      )}
                    </CardContent>
                  </Card>
                )
              }

              // All cuotas paid
              if (calendarioCuotas.length > 0 && !proximaCuota) {
                return (
                  <Card className="border-2 border-emerald-300 bg-emerald-50">
                    <CardContent className="py-6">
                      <div className="flex items-center justify-center gap-3">
                        <div className="flex items-center justify-center h-10 w-10 rounded-full bg-emerald-500 text-white">
                          <CreditCard className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="font-semibold text-emerald-800">
                            {esPagoUnico ? "Pago completo registrado" : "Todas las cuotas estan pagadas"}
                          </p>
                          <p className="text-sm text-emerald-600">
                            {esPagoUnico ? "El evento está totalmente pagado" : `${calendarioCuotas.length} cuotas completadas`}
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )
              }

              return null
            })()}

            {/* Otros saldos abiertos: cuotas viejas parciales aparte de la
                principal (ej. se dejaron "aparte" mientras el evento sigue
                con las cuotas siguientes). Cada una se cobra por separado. */}
            {(() => {
              const freshEvento = eventos.find(e => e.id === selectedEvento.id) || selectedEvento
              const otros = opcionesCobro(freshEvento).slice(1)
              if (!otros.length) return null
              return (
                <Card className="border-amber-300 bg-amber-50/60">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2 text-amber-800">
                      <Clock className="h-4 w-4" /> Otros saldos pendientes (aparte)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {otros.map((c) => (
                      <div key={c.numeroCuota} className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-background px-3 py-2">
                        <div>
                          <p className="text-sm font-medium">Cuota {c.numeroCuota}/{freshEvento.planDeCuotas?.numeroCuotas ?? 0}</p>
                          <p className="text-xs text-muted-foreground">
                            Saldo {formatCurrency(c.saldoRestante)} de {formatCurrency(c.monto)}
                            {c.saldoDecision === "aparte" ? " · dejado aparte" : c.saldoDecision === "acumular" ? " · acumulado a la siguiente" : ""}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => abrirCobroPara(freshEvento, c.numeroCuota)}>
                          Cobrar saldo
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )
            })()}

            {/* Payments List */}
            <Card className="gap-3 py-4">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <CreditCard className="h-5 w-5" />
                  Pagos Registrados
                </CardTitle>
              </CardHeader>
              <CardContent>
                {(selectedEvento.pagos || []).length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-4 text-center">
                    <CreditCard className="h-8 w-8 text-muted-foreground/40 mb-2" />
                    <p className="text-muted-foreground font-medium">No hay pagos registrados</p>
                    <p className="text-sm text-muted-foreground mt-1">Registra el primer pago para este evento</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(selectedEvento.pagos || []).map((pago, index) => (
                      <div key={pago.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="flex items-center justify-center h-8 w-8 rounded-full bg-emerald-100 text-emerald-700 text-sm font-bold shrink-0">
                            {index + 1}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{formatCurrency(pago.monto)}</span>
                              {pago.porcentajeIPC > 0 && (
                                <Badge variant="secondary" className="text-xs">
                                  IPC +{pago.porcentajeIPC}%
                                </Badge>
                              )}
                            </div>
                            {pago.porcentajeIPC > 0 && (() => {
                              const montoBase = pago.calculoIPC?.base ?? pago.monto / (1 + pago.porcentajeIPC / 100)
                              const ipcMonto = (pago.montoCuotaNeto ?? pago.monto) - montoBase
                              return (
                                <p className="text-xs text-amber-600 mt-0.5">
                                  Cuota base: {formatCurrency(montoBase)} + IPC: {formatCurrency(ipcMonto)}
                                </p>
                              )
                            })()}
                            <p className="text-sm text-muted-foreground">
                              {pago.fecha} - {pago.pagadoPor}
                              {pago.notas && ` - ${pago.notas}`}
                            </p>
                            {(pago.saldoAFavor ?? 0) > 0 && (
                              <p className="text-xs text-emerald-700 mt-0.5">
                                Cuota: {formatCurrency(pago.montoCuotaNeto ?? 0)} | Quedó a favor: {formatCurrency(pago.saldoAFavor!)}
                              </p>
                            )}
                            {(pago.creditoAplicado ?? 0) > 0 && (
                              <p className="text-xs text-emerald-700 mt-0.5">
                                Se usó saldo a favor: {formatCurrency(pago.creditoAplicado!)}
                              </p>
                            )}
                            {(pago.ajusteCuota ?? 0) !== 0 && (
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {pago.ajusteCuota! > 0 ? "Cobrado de más" : "Descuento"} sobre el sugerido: {formatCurrency(Math.abs(pago.ajusteCuota!))} (solo esta cuota)
                              </p>
                            )}
                            {pago.montoRecibido && pago.montoRecibido > 0 && (
                              <p className="text-xs text-emerald-600 mt-0.5">
                                Recibido: {formatCurrency(pago.montoRecibido)} | Vuelto: {formatCurrency(pago.vuelto || 0)}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <PaymentReceipt evento={selectedEvento} pago={pago} historialIPC={historialIPC} />
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-destructive hover:text-destructive"
                            onClick={() => setPagoToDelete(pago)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}

                    <div className="pt-3 border-t border-border space-y-1">
                      <div className="flex justify-between">
                        <span className="font-semibold">Total pagado:</span>
                        <span className="text-lg font-bold">{formatCurrency(totalPagos)}</span>
                      </div>
                      {totalIPCAcumulado > 0 && (
                        <div className="flex justify-between">
                          <span className="text-xs text-amber-600">Del total, por IPC aplicado:</span>
                          <span className="text-sm font-semibold text-amber-600">+ {formatCurrency(totalIPCAcumulado)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
            </div>
            </div>

            {/* Vista previa del contrato (modal) */}
            {showContractPreview && (
              <div
                className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4"
                onClick={() => setShowContractPreview(false)}
              >
                <div
                  className="flex h-[90vh] w-full max-w-4xl flex-col rounded-xl bg-background shadow-2xl overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between border-b border-border px-6 py-4 shrink-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-primary" />
                      <span className="font-semibold">Vista Previa del Contrato</span>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setShowContractPreview(false)}>
                      Cerrar
                    </Button>
                  </div>
                  <iframe
                    srcDoc={buildUltimaVersionContratoHTML(
                      selectedEvento,
                      state.recetas || [],
                      state.servicios || [],
                      state.pagosPersonal || [],
                      state.barrasTemplates || [],
                      state.cocteles || [],
                    )}
                    className="flex-1 w-full"
                    title="Vista previa del contrato"
                  />
                </div>
              </div>
            )}

            {/* Panel lateral de contrato (sin salir de esta pantalla) */}
            <ContratoPanel
              eventoId={selectedEvento.id}
              open={showContratoPanel}
              onClose={() => setShowContratoPanel(false)}
            />
          </>
        )}

        {/* Empty state when no event selected */}
        {!selectedEvento && !hayBusquedaActiva && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Search className="h-16 w-16 text-muted-foreground/30 mb-4" />
            <h2 className="text-xl font-semibold text-muted-foreground">Busca un evento</h2>
            <p className="text-muted-foreground mt-2 max-w-sm">
              {searchMode === "texto"
                ? "Escribe el nombre del evento, festejados o DNI para ver y gestionar los pagos"
                : "Elegí una fecha y/o un salón para ver los eventos y gestionar sus pagos"}
            </p>
          </div>
        )}
      </main>

      {/* Payment Registration Dialog */}
      <Dialog
        open={showPagoDialog}
        onOpenChange={(open) => {
          setShowPagoDialog(open)
          if (!open) setPasoPago(1)
        }}
      >
        <DialogContent className="max-w-md max-h-[90vh] flex flex-col overflow-hidden p-0">
          <DialogHeader className="px-5 pt-5 pb-2">
            <DialogTitle className="text-base">
              {modoHistorico ? "Registrar pago histórico" : "Registrar Pago"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedEvento?.nombre || selectedEvento?.tipoEvento || "Este evento"}
            </DialogDescription>
            <div className="flex items-center gap-1.5 pt-2">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${n <= pasoPago ? "bg-primary" : "bg-muted"}`}
                />
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground pt-1">
              Paso {pasoPago} de 3 — {pasoPago === 1 ? "Cuándo y cuánto" : pasoPago === 2 ? "El cliente entrega" : "Quién paga y quién recibe"}
            </p>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-5 pb-2">
            {pasoPago === 1 && (() => {
              const ajustaPorIPC = selectedEvento ? aplicaIPC(selectedEvento) : false
              const resultadoIPC = selectedEvento ? calcularIPCPeriodo(selectedEvento, historialIPC, pagoForm.fecha) : { estado: "no_aplica" as const }
              const sugerencia = selectedEvento && resultadoIPC.estado === "pendiente" ? sugerirBaseManual(selectedEvento, historialIPC, pagoForm.fecha) : null
              const baseActual = baseManualCobro ?? sugerencia?.base ?? (resultadoIPC.estado === "listo" ? resultadoIPC.calculo.base : montoCuotaBase)
              const porcentajeMes = resultadoIPC.estado === "listo" ? resultadoIPC.calculo.porcentaje : sugerencia?.porcentaje ?? null
              const mesesIPCForm = resultadoIPC.estado === "listo" ? etiquetaMesesIPC(resultadoIPC.calculo) : null
              const avisoProvisorio = etiquetaIPCProvisorio(resultadoIPC.estado === "listo" ? resultadoIPC.calculo : sugerencia)
              const montoConIPC = porcentajeMes != null && baseActual > 0 ? Math.round(baseActual * (1 + porcentajeMes / 100)) : null

              // Saldo de una cuota que ya tiene su cifra oficial fijada por un
              // pago anterior: no hay IPC ni mora para recalcular, solo se
              // pide un monto contra lo que quedó pendiente.
              if (topeParcialCobro) {
                const saldoObjetivo = montoCuotaBase
                return (
                  <div className="grid gap-3">
                    <div className="grid gap-1">
                      <Label className="text-xs">Fecha de cobro</Label>
                      <Input
                        type="date"
                        value={pagoForm.fecha}
                        onChange={(e) => recalcularCobro({ fecha: e.target.value })}
                        className="h-9"
                      />
                    </div>
                    <div className="rounded-md border border-border bg-muted/50 px-3 py-2 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold">Saldo pendiente de esta cuota</span>
                        <span className="font-mono font-bold text-sm text-primary">{formatCurrency(saldoObjetivo)}</span>
                      </div>
                      <p className="text-[11px] leading-tight text-muted-foreground">
                        Ya lleva {formatCurrency(acumuladoPrevioCobro)} de {formatCurrency(acumuladoPrevioCobro + saldoObjetivo)} pagados.
                        Esta cifra ya está fija: no lleva IPC ni mora nuevos.
                      </p>
                    </div>
                    <p className="text-[11px] leading-tight text-muted-foreground">
                      En el paso siguiente cargás cuánto entrega el cliente.
                    </p>
                  </div>
                )
              }

              return (
              <div className="grid gap-3">
                {modoHistorico && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 leading-relaxed">
                    Elegí la fecha real en que se cobró esta cuota, no la de hoy.
                  </p>
                )}
                {modoHistorico && historialIPC.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    No hay ningún IPC cargado todavía en Finanzas &gt; IPC.
                  </p>
                )}
                {/* La cuota anterior se cobró con otro monto que el sugerido:
                    se elige sobre qué valor se calcula el sugerido de esta. */}
                {preguntaBase && (
                  <fieldset className="grid gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm">
                    <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-emerald-800">
                      ¿Sobre qué valor calculamos el sugerido?
                    </legend>
                    <p className="text-[11px] leading-tight text-emerald-900">
                      La cuota {preguntaBase.numero} valía {formatCurrency(preguntaBase.oficial)} y se cobró {formatCurrency(preguntaBase.cobrado)}.
                    </p>
                    <RadioGroup
                      value={eleccionBase ?? ""}
                      onValueChange={(v) => {
                        const eleccion = v as "oficial" | "cobrado"
                        setEleccionBase(eleccion)
                        recalcularCobro({ baseManual: eleccion === "cobrado" ? preguntaBase.cobrado : null })
                      }}
                      className="grid gap-2"
                    >
                      <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${eleccionBase === "cobrado" ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
                        <RadioGroupItem value="cobrado" /> Lo que se cobró en la cuota {preguntaBase.numero} ({formatCurrency(preguntaBase.cobrado)})
                      </label>
                      <label className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs ${eleccionBase === "oficial" ? "border-primary bg-primary/5" : "border-border/60 bg-background"}`}>
                        <RadioGroupItem value="oficial" /> El valor de la cuota {preguntaBase.numero} ({formatCurrency(preguntaBase.oficial)})
                      </label>
                    </RadioGroup>
                  </fieldset>
                )}
                {/* Fecha */}
                <div className="grid gap-1">
                  <Label className="text-xs">Fecha de cobro</Label>
                  <Input
                    type="date"
                    value={pagoForm.fecha}
                    onChange={(e) => recalcularCobro({ fecha: e.target.value })}
                    className="h-9"
                  />
                  <p className="text-[11px] text-muted-foreground leading-tight">
                    El ingreso se registra en las cajas con esta fecha. Para cuotas atrasadas, elegí el mes real en que se cobró.
                  </p>
                  {/* Modo histórico: por qué no se puede calcular con esta fecha */}
                  {modoHistorico && errorCalculoCobro && (
                    <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 leading-relaxed">
                      No se puede cobrar con esta fecha: {errorCalculoCobro}
                    </p>
                  )}
                </div>

                {/* Total sugerido (cuota + mora) */}
                <div className="rounded-md border border-border bg-muted/50 px-3 py-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Total sugerido</span>
                    <span className="font-mono font-bold text-sm text-primary">{formatCurrency(totalSugeridoCobro)}</span>
                  </div>
                  {/* En modo histórico no está el check "Aplicar IPC del mes" (que ya lo muestra) */}
                  {modoHistorico && aplicarIPCCobro && avisoProvisorio && (
                    <p className="mt-1 text-[11px] leading-tight text-amber-700">{avisoProvisorio}</p>
                  )}
                </div>

                {ajustaPorIPC ? (
                  <fieldset className="grid gap-2 rounded-lg border border-border bg-background p-3 text-sm">
                    <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Qué se cobra</legend>
                    {modoHistorico && historialIPC.length > 0 ? (
                      [...historialIPC]
                        .sort((a, b) => (a.anio !== b.anio ? a.anio - b.anio : a.mes - b.mes))
                        .map((entry) => {
                          const fechaActual = pagoForm.fecha ? new Date(pagoForm.fecha + "T00:00:00") : null
                          const esMesActivo =
                            !!fechaActual && fechaActual.getMonth() === entry.mes && fechaActual.getFullYear() === entry.anio
                          const marcado = esMesActivo && aplicarIPCCobro
                          const montoEsteMes = baseActual > 0 ? Math.round(baseActual * (1 + entry.porcentaje / 100)) : null
                          const periodoEntry = `${entry.anio}-${String(entry.mes + 1).padStart(2, "0")}`
                          const esElEsperado = mesEsperadoPago === periodoEntry
                          return (
                            <label
                              key={entry.id ?? `${entry.mes}-${entry.anio}`}
                              className={`flex min-w-0 cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 ${
                                esElEsperado ? "border-emerald-400 bg-emerald-50" : "border-border/60"
                              }`}
                            >
                              <Checkbox
                                checked={marcado}
                                onCheckedChange={(v) => {
                                  if (v === true) {
                                    const dia15 = new Date(entry.anio, entry.mes, 15)
                                    const fechaISO = `${dia15.getFullYear()}-${String(dia15.getMonth() + 1).padStart(2, "0")}-15`
                                    recalcularCobro({ fecha: fechaISO, aplicarIPC: true })
                                  } else {
                                    recalcularCobro({ aplicarIPC: false })
                                  }
                                }}
                                aria-label={`Aplicar IPC de ${MESES_RECIBO[entry.mes]} ${entry.anio}`}
                              />
                              <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                                <span className="truncate">
                                  {MESES_RECIBO[entry.mes]} {entry.anio}
                                  <span className="text-muted-foreground"> ({entry.porcentaje}%)</span>
                                  {esElEsperado && (
                                    <span className="ml-1.5 rounded-full bg-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                      Corresponde
                                    </span>
                                  )}
                                </span>
                                <span className="shrink-0 font-mono font-semibold">
                                  {esMesActivo && montoConIPC != null
                                    ? formatCurrency(montoConIPC)
                                    : montoEsteMes != null
                                      ? formatCurrency(montoEsteMes)
                                      : "—"}
                                </span>
                              </span>
                            </label>
                          )
                        })
                    ) : (
                      <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-md border border-border/60 px-3 py-2">
                        <Checkbox
                          checked={aplicarIPCCobro}
                          onCheckedChange={(v) => recalcularCobro({ aplicarIPC: v === true })}
                          aria-label="Aplicar el IPC del mes"
                        />
                        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block">
                              Aplicar IPC {mesesIPCForm ? `de ${mesesIPCForm}` : "del mes"}
                              {porcentajeMes != null && <span className="text-muted-foreground"> ({porcentajeMes.toLocaleString("es-AR", { maximumFractionDigits: 2 })}%)</span>}
                              {porcentajeMes == null && <span className="text-destructive"> (índice no cargado)</span>}
                            </span>
                            {avisoProvisorio && <span className="block text-[11px] leading-tight text-amber-700">{avisoProvisorio}</span>}
                          </span>
                          <span className="shrink-0 font-mono font-semibold">
                            {montoConIPC != null ? formatCurrency(montoConIPC) : "—"}
                          </span>
                        </span>
                      </label>
                    )}
                    <label className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-md border border-border/60 px-3 py-2">
                      <Checkbox
                        checked={!recargoAtrasoOmitido}
                        disabled={diasAtrasoPago === 0}
                        onCheckedChange={(v) => recalcularCobro({ recargoOmitido: v !== true })}
                        aria-label="Aplicar mora por atraso"
                      />
                      <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                        <span className="truncate">
                          Aplicar mora
                          <span className="text-muted-foreground"> ({diasAtrasoPago} {diasAtrasoPago === 1 ? "día" : "días"} × {formatCurrency(RECARGO_POR_DIA_ATRASO)})</span>
                        </span>
                        <span className="shrink-0 font-mono font-semibold">{formatCurrency(diasAtrasoPago * RECARGO_POR_DIA_ATRASO)}</span>
                      </span>
                    </label>
                    {saltaOrden && (
                      <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 space-y-2">
                        <p className="leading-relaxed">
                          El mes elegido no es el que corresponde cronológicamente a esta cuota
                          {mesEsperadoPago && (
                            <>
                              {" "}(correspondería {MESES_RECIBO[Number(mesEsperadoPago.slice(5, 7)) - 1]}{" "}
                              {mesEsperadoPago.slice(0, 4)})
                            </>
                          )}
                          . Usar un mes distinto altera el orden del cálculo de IPC para las cuotas siguientes.
                        </p>
                        <label className="flex cursor-pointer items-center gap-2">
                          <Checkbox
                            checked={confirmoSaltoMes}
                            onCheckedChange={(v) => setConfirmoSaltoMes(v === true)}
                            aria-label="Entiendo el riesgo y quiero usar este mes igual"
                          />
                          <span>Entiendo el riesgo y quiero usar este mes igual</span>
                        </label>
                      </div>
                    )}
                  </fieldset>
                ) : null}

                {/* Monto a cobrar: arranca en el sugerido y se puede cambiar
                    (redondeo o descuento). La diferencia es un ajuste solo de
                    esta cuota: el IPC de las siguientes no cambia. Lo que
                    entrega el cliente se carga en el paso 2. */}
                <div className="grid gap-1">
                  <Label className="text-xs">Monto a cobrar ($)</Label>
                  <MoneyInput
                    value={montoACobrarCobro}
                    onValueChange={cambiarMontoACobrar}
                    placeholder="0"
                    className="h-10 text-base font-semibold"
                  />
                  {montoACobrarCobro > 0 && montoACobrarCobro <= moraPago && (
                    <p className="text-[11px] text-destructive">El monto tiene que superar la mora para cubrir algo de la cuota.</p>
                  )}
                  {ajusteCobroForm !== 0 && montoACobrarCobro > moraPago && (
                    <p className="text-[11px] leading-tight text-muted-foreground">
                      {ajusteCobroForm > 0 ? "Cobrás" : "Descontás"} {formatCurrency(Math.abs(ajusteCobroForm))} {ajusteCobroForm > 0 ? "más" : ""} que el sugerido. Es un ajuste solo de esta cuota: el IPC de las siguientes se sigue calculando sobre {formatCurrency(montoCuotaBase)}, y al cobrar la siguiente te preguntamos si querés usar lo cobrado.
                    </p>
                  )}
                </div>
              </div>
              )
            })()}

            {pasoPago === 2 && (
              <div className="grid gap-3">
                <div className="rounded-md border border-border bg-muted/50 px-3 py-2 flex items-center justify-between text-xs">
                  <span className="font-semibold">Monto a cobrar</span>
                  <span className="font-mono font-bold text-sm text-primary">{formatCurrency(totalACobrarCobro)}</span>
                </div>
                {/* Lo que entrega el cliente: si falta, se decide qué pasa con
                    el saldo; si sobra, queda a favor para la cuota siguiente. */}
                <div className="grid gap-1">
                  <Label className="text-xs">El cliente entrega ($)</Label>
                  <MoneyInput
                    value={pagoForm.monto}
                    onValueChange={(monto) => {
                      setPagoForm((prev) => ({ ...prev, monto: Math.max(0, monto) }))
                      setEleccionExcedente(null)
                    }}
                    placeholder="0"
                    className="h-10 text-base font-semibold"
                  />
                  {pagoForm.monto > 0 && pagoForm.monto + creditoCobro <= moraPago && (
                    <p className="text-[11px] text-destructive">Tiene que cubrir la mora y algo de la cuota.</p>
                  )}
                </div>
                {renderSaldoAFavorCobro()}
                {renderOpcionesExcedente()}
                {pagoForm.monto + creditoCobro > 0 && pagoForm.monto + creditoCobro < totalACobrarCobro - 0.01 && renderSaldoDecisionForm()}
              </div>
            )}

            {pasoPago === 3 && (
              <div className="grid gap-3">
                {/* Pagado por + DNI */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-1">
                    <Label className="text-xs">Pagado por</Label>
                    <Input
                      value={pagoForm.pagadoPor}
                      onChange={(e) => setPagoForm({ ...pagoForm, pagadoPor: e.target.value })}
                      placeholder="Nombre de quien paga"
                      className="h-9"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label className="text-xs">D.N.I.</Label>
                    <Input
                      value={pagoForm.dni}
                      onChange={(e) => setPagoForm({ ...pagoForm, dni: e.target.value })}
                      placeholder="DNI de quien paga"
                      inputMode="numeric"
                      className="h-9"
                    />
                  </div>
                </div>

                {/* Quién registra/recibe el pago (obligatorio) */}
                <div className="grid gap-1">
                  <Label className="text-xs">
                    {"¿Quién registra el pago?"} <span className="text-red-600">*</span>
                  </Label>
                  <Input
                    value={pagoForm.recibidoPor}
                    onChange={(e) => setPagoForm({ ...pagoForm, recibidoPor: e.target.value })}
                    placeholder="Nombre de quien recibe el pago"
                    className={`h-9 ${!pagoForm.recibidoPor.trim() ? "border-red-300" : ""}`}
                  />
                  <p className="text-[11px] text-muted-foreground leading-tight">
                    Obligatorio: queda asentado en el registro de actividad y en el comprobante.
                  </p>
                </div>

                {/* Notas */}
                <div className="grid gap-1">
                  <Label className="text-xs">Notas (opcional)</Label>
                  <Input
                    value={pagoForm.notas}
                    onChange={(e) => setPagoForm({ ...pagoForm, notas: e.target.value })}
                    placeholder="Observaciones..."
                    className="h-9"
                  />
                </div>
              </div>
            )}

          </div>
          <DialogFooter className="px-5 pb-4 pt-2 border-t border-border flex items-center justify-between gap-2 sm:justify-between">
            {pasoPago === 1 ? (
              <Button variant="outline" size="sm" onClick={() => setShowPagoDialog(false)}>Cancelar</Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setPasoPago((p) => (p - 1) as 1 | 2 | 3)}>Atrás</Button>
            )}
            {pasoPago < 3 ? (
              <Button
                size="sm"
                onClick={() => setPasoPago((p) => (p + 1) as 1 | 2 | 3)}
                disabled={
                  pasoPago === 1
                    ? !topeParcialCobro && (
                        montoACobrarCobro <= moraPago || (preguntaBase != null && eleccionBase == null) ||
                        (saltaOrden && !confirmoSaltoMes) || (modoHistorico && errorCalculoCobro != null)
                      )
                    : pagoForm.monto < moraPago || pagoForm.monto + creditoCobro <= moraPago ||
                      (pagoForm.monto + creditoCobro < totalACobrarCobro - 0.01 && (saldoDecisionCobro == null || recargoSaldoCobro == null)) ||
                      (excedenteCobro > 0.005 && !eleccionExcedenteValida)
                }
              >
                Siguiente
              </Button>
            ) : (
              <Button size="sm" onClick={handleAddPago} disabled={guardandoPago || pagoForm.monto < moraPago || pagoForm.monto + creditoCobro <= moraPago || !pagoForm.pagadoPor || !pagoForm.recibidoPor.trim() || (modoHistorico && errorCalculoCobro != null) || (excedenteCobro > 0.005 && !eleccionExcedenteValida)}>
                Registrar {formatCurrency(montoQueEntraCobro)}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Aviso final del cobro normal: cuota cobrada + recibo de ese pago */}
      <Dialog open={!!cobroConfirmado} onOpenChange={(open) => !open && setCobroConfirmado(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              {cobroConfirmado?.pago.numeroCuota ? `Cuota ${cobroConfirmado.pago.numeroCuota} cobrada` : "Pago cobrado"}: {formatCurrency(cobroConfirmado?.pago.monto ?? 0)}
            </DialogTitle>
            <DialogDescription>
              {cobroConfirmado ? `${cobroConfirmado.evento.nombre || cobroConfirmado.evento.nombrePareja || "Evento"} · pagó ${cobroConfirmado.pago.pagadoPor}` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row flex-wrap justify-end gap-2">
            {cobroConfirmado && (
              <PaymentReceipt
                key={cobroConfirmado.pago.id}
                evento={cobroConfirmado.evento}
                pago={cobroConfirmado.pago}
                historialIPC={historialIPC}
                conTexto
              />
            )}
            <Button variant="outline" size="sm" onClick={() => setCobroConfirmado(null)}>Listo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmación de eliminación de comprobante/pago */}
      <Dialog open={!!pagoToDelete} onOpenChange={(open) => !open && setPagoToDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>¿Eliminar este comprobante de pago?</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2 pt-1">
                <p>
                  Vas a eliminar el registro del pago de{" "}
                  <span className="font-semibold text-foreground">
                    {pagoToDelete ? formatCurrency(pagoToDelete.monto) : ""}
                  </span>
                  {pagoToDelete?.notas ? ` (${pagoToDelete.notas})` : ""}. Esta acción:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-sm">
                  <li>Descuenta el monto de la Caja Eventos y la Caja Jazmines.</li>
                  <li>Vuelve a marcar la cuota como impaga (el cliente la vuelve a adeudar).</li>
                  <li>Queda registrada en Configuración &gt; Actividad.</li>
                </ul>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={borrandoPago} onClick={() => setPagoToDelete(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={borrandoPago}
              onClick={() => pagoToDelete && handleDeletePago(pagoToDelete.id)}
            >
              {borrandoPago ? "Eliminando..." : "Eliminar pago"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PIN de administración para editar el contrato */}
      <Dialog
        open={showPinContrato}
        onOpenChange={(open) => {
          if (!open) {
            setShowPinContrato(false)
            setPinContrato("")
            setPinContratoError("")
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Editar contrato</DialogTitle>
            <DialogDescription>
              Ingres&aacute; el PIN de administraci&oacute;n para acceder a la edici&oacute;n del contrato.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              type="password"
              inputMode="numeric"
              placeholder="PIN"
              value={pinContrato}
              autoFocus
              onChange={(e) => {
                setPinContrato(e.target.value)
                setPinContratoError("")
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  handleVerificarPinContrato()
                }
              }}
            />
            {pinContratoError && <p className="text-sm text-destructive">{pinContratoError}</p>}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowPinContrato(false)
                setPinContrato("")
                setPinContratoError("")
              }}
            >
              Cancelar
            </Button>
            <Button onClick={handleVerificarPinContrato} disabled={!pinContrato.trim() || verificandoPinContrato}>
              {verificandoPinContrato ? "Verificando..." : "Acceder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default function PagosPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <PagosPageContent />
    </Suspense>
  )
}
