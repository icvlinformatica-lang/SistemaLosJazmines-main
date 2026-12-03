// node --test scripts/test-confirmacion-fecha-evento.cjs
const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")

const src = fs.readFileSync(path.join(__dirname, "../lib/confirmacion-fecha-evento.ts"), "utf8")
const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } })
const mod = { exports: {} }
new Function("module", "exports", "require", outputText)(mod, mod.exports, require)
const f = mod.exports

test("fecha larga con día de la semana", () => {
  assert.equal(f.fechaLargaEvento("2026-11-06"), "viernes 6 de noviembre de 2026")
  assert.equal(f.fechaLargaEvento("2027-11-06"), "sábado 6 de noviembre de 2027")
  assert.equal(f.fechaLargaEvento("2026-02-30"), null)
  assert.equal(f.fechaLargaEvento(""), null)
})

test("fecha pasada y distancia", () => {
  assert.equal(f.esFechaPasada("2026-03-11", "2026-03-12"), true)
  assert.equal(f.esFechaPasada("2026-03-12", "2026-03-12"), false)
  assert.equal(f.textoDistanciaFecha("2026-03-22", "2026-03-12"), "Faltan 10 días")
  assert.equal(f.textoDistanciaFecha("2026-03-09", "2026-03-12"), "Ya pasó hace 3 días")
  assert.equal(f.hoyISO(new Date(2026, 2, 5)), "2026-03-05")
})

test("eventos del mismo día y salón", () => {
  const eventos = [
    { id: "a", fecha: "2026-11-06", salon: "Quinta" },
    { id: "b", fecha: "2026-11-06T00:00:00", salon: "Quinta" },
    { id: "c", fecha: "2026-11-06", salon: "Casona" },
    { id: "d", fecha: "2026-11-06", salon: "Quinta", deleted_at: "2026-01-01" },
    { id: "e", fecha: "2026-11-07", salon: "Quinta" },
  ]
  const r = f.eventosMismoDiaYSalon(eventos, { fecha: "2026-11-06", salon: "Quinta", excluirId: "a" })
  assert.deepEqual(r.map((e) => e.id), ["b"])
  assert.deepEqual(f.eventosMismoDiaYSalon(eventos, { fecha: "2026-11-06", salon: "" }), [])
})

test("cuándo confirmar", () => {
  assert.equal(f.debeConfirmarFecha({ fecha: "2026-11-06", salon: "Quinta" }), true)
  assert.equal(f.debeConfirmarFecha({ fecha: "", salon: "Quinta" }), false)
  const guardado = { fecha: "2026-11-06", salon: "Quinta" }
  assert.equal(f.debeConfirmarFecha({ fecha: "2026-11-06", salon: "Quinta", guardado }), false)
  assert.equal(f.debeConfirmarFecha({ fecha: "2027-11-06", salon: "Quinta", guardado }), true)
  assert.equal(f.debeConfirmarFecha({ fecha: "2026-11-06", salon: "Casona", guardado }), true)
})
