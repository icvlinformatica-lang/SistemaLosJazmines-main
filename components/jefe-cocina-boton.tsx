"use client"

// Botón dorado "Jefe de cocina" del menú de Cocina (pedido de Diego y
// Rodrigo, 16/12/2026). Mismo estilo que "Generar Contrato". Sin el modo
// jefe, pide la clave (PIN_JEFE_COCINA); con el modo jefe, deja volver a
// Cocina común. Qué abre la clave: ver lib/jefe-cocina.ts.

import { useState } from "react"
import { ChefHat, Lock, LogOut } from "lucide-react"
import { useRouter } from "next/navigation"
import { useProfile } from "@/lib/profile-context"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function JefeCocinaBoton({ alElegir }: { alElegir?: () => void }) {
  const { jefeCocinaActivo, activarJefeCocina, salirJefeCocina } = useProfile()
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [pin, setPin] = useState("")
  const [error, setError] = useState("")
  const [cargando, setCargando] = useState(false)

  const abrir = () => {
    alElegir?.()
    setPin("")
    setError("")
    setAbierto(true)
  }

  const entrar = async () => {
    if (!pin || cargando) return
    setCargando(true)
    const err = await activarJefeCocina(pin)
    setCargando(false)
    if (err) {
      setError(err)
      setPin("")
      return
    }
    setAbierto(false)
    router.push("/admin/recetario")
  }

  const salir = () => {
    alElegir?.()
    salirJefeCocina()
    router.push("/")
  }

  if (jefeCocinaActivo) {
    return (
      <div className="flex items-center gap-2 w-full px-4 py-3 bajo:py-2 rounded-lg bg-[#d4a533] text-[#1a1a1a] font-semibold text-sm shadow-md">
        <ChefHat className="h-5 w-5 shrink-0" />
        <span className="flex-1 min-w-0 text-left whitespace-nowrap">Jefe de cocina</span>
        <button
          type="button"
          onClick={salir}
          className="flex shrink-0 items-center justify-center rounded-md bg-[#1a1a1a]/10 hover:bg-[#1a1a1a]/20 h-7 w-7 transition-colors"
          aria-label="Salir de Jefe de cocina"
          title="Salir de Jefe de cocina"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className="flex items-center gap-2 w-full px-4 py-3 bajo:py-2 rounded-lg bg-[#d4a533] hover:bg-[#e0b040] text-[#1a1a1a] font-semibold text-sm transition-colors shadow-md"
      >
        <ChefHat className="h-5 w-5 shrink-0" />
        <span className="flex-1 text-left">Jefe de cocina</span>
        <Lock className="h-4 w-4 shrink-0 opacity-60" />
      </button>

      <Dialog open={abierto} onOpenChange={(v) => !cargando && setAbierto(v)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Jefe de cocina</DialogTitle>
            <DialogDescription>
              Poné la clave de Jefe de cocina para crear y editar recetas, los insumos de cocina y corregir el stock de
              cada salón.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              entrar()
            }}
            className="space-y-3"
          >
            <Input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              placeholder="Clave"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, "").slice(0, 12))
                setError("")
              }}
              className="text-center text-lg tracking-widest"
              aria-label="Clave de Jefe de cocina"
            />
            {error && <p className="text-sm text-red-600 text-center">{error}</p>}
            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={() => setAbierto(false)} disabled={cargando}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!pin || cargando} className="bg-[#d4a533] hover:bg-[#e0b040] text-[#1a1a1a]">
                {cargando ? "Entrando…" : "Entrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
