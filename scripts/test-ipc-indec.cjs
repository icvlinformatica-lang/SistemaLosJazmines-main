// IPC del INDEC cargado solo (pedido de Rodrigo, 16/12/2026) y aviso de
// "falta el IPC del mes". Correr: node --test scripts/test-ipc-indec.cjs
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const Module = require("node:module")
const ts = require("typescript")
const resolve = Module._resolveFilename
Module._resolveFilename = function (request, ...args) {
  return resolve.call(this, request.startsWith("@/") ? path.join(__dirname, "..", request.slice(2)) : request, ...args)
}
for (const extension of [".ts", ".tsx"]) require.extensions[extension] = (mod, filename) => {
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), { fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } })
  mod._compile(result.outputText, filename)
}
const { variacionesDesdeSerie, entradaParaDato, ipcPendientesDeCarga, faltaIPCDelMes } = require("../lib/ipc-indec.ts")
const { indiceParaPeriodo } = require("../lib/ipc-cuotas.ts")

// Niveles reales de la serie 148.3_INIVELNAL_DICI_M_26 (datos.gob.ar, leídos el 16/12/2026).
const serieReal = [
  ["2026-05-01", 11607.3937], ["2026-06-01", 11826.4103], ["2026-07-01", 12076.3937],
  ["2026-08-01", 12276.766], ["2026-09-01", 12514.1508], ["2026-10-01", 12785.9321],
]
// mes 0 a 11, como historial_ipc. Como en la base real al 16/12/2026.
const ipc = (mes, porcentaje, extra = {}) => ({ id: `h${mes}`, mes, anio: 2026, porcentaje, ...extra })
const historialReal = [ipc(5, 1.9), ipc(6, 1.9), ipc(7, 2.1), ipc(8, 1.7), ipc(9, 1.9), ipc(10, 2.2)]

test("la variación mensual coincide con lo que se cargó a mano (jul a nov 2026)", () => {
  const v = variacionesDesdeSerie(serieReal)
  const porDato = Object.fromEntries(v.map((x) => [x.periodoDato, x.porcentaje]))
  // Dato de junio → cargado como julio, etc.
  assert.equal(porDato["2026-06"], 1.9)
  assert.equal(porDato["2026-07"], 2.1)
  assert.equal(porDato["2026-08"], 1.7)
  assert.equal(porDato["2026-09"], 1.9)
  assert.equal(porDato["2026-10"], 2.2)
  for (const x of v.slice(1)) {
    const e = entradaParaDato(x.periodoDato)
    const h = historialReal.find((h) => h.mes === e.mes && h.anio === e.anio)
    assert.equal(h.porcentaje, x.porcentaje, x.periodoDato)
  }
})

test("el dato de diciembre va en enero del año siguiente", () => {
  assert.deepEqual(entradaParaDato("2026-12"), { mes: 0, anio: 2027 })
  assert.deepEqual(entradaParaDato("2026-11"), { mes: 11, anio: 2026 })
})

test("serie con basura o meses salteados: no inventa variaciones", () => {
  assert.deepEqual(variacionesDesdeSerie(null), [])
  assert.deepEqual(variacionesDesdeSerie([["2026-08-01", 100], ["2026-10-01", 110]]), [])
  assert.deepEqual(variacionesDesdeSerie([["2026-09-01", 100], ["2026-10-01", null], ["x", 3]]), [])
})

test("con el dato de noviembre publicado, carga diciembre (y nada más)", () => {
  const conNov = [...serieReal, ["2026-11-01", 12977.72]] // +1,5 %
  const r = ipcPendientesDeCarga(historialReal, variacionesDesdeSerie(conNov), "2026-12")
  assert.deepEqual(r.cargar, [{ mes: 11, anio: 2026, porcentaje: 1.5, periodoDato: "2026-11" }])
  assert.deepEqual(r.reemplazar, [])
})

test("si el INDEC todavía no publicó, no carga nada", () => {
  const r = ipcPendientesDeCarga(historialReal, variacionesDesdeSerie(serieReal), "2026-12")
  assert.deepEqual(r, { cargar: [], reemplazar: [] })
})

test("nunca carga un mes posterior al de hoy", () => {
  const conNov = [...serieReal, ["2026-11-01", 12977.72]]
  // El 30/11 el dato de noviembre no existe todavía, pero si apareciera no se adelanta diciembre.
  const r = ipcPendientesDeCarga(historialReal, variacionesDesdeSerie(conNov), "2026-11")
  assert.deepEqual(r.cargar, [])
})

test("si faltan varios meses, los carga en orden y sin saltear", () => {
  const corto = historialReal.slice(0, 4) // hasta septiembre
  const r = ipcPendientesDeCarga(corto, variacionesDesdeSerie(serieReal), "2026-12")
  assert.deepEqual(r.cargar.map((c) => [c.mes, c.porcentaje]), [[9, 1.9], [10, 2.2]])
})

test("un provisorio cargado a mano pasa al oficial", () => {
  const conNov = [...serieReal, ["2026-11-01", 12977.72]]
  const h = [...historialReal, ipc(11, 2.0, { provisorio: true, id: "dic" })]
  const r = ipcPendientesDeCarga(h, variacionesDesdeSerie(conNov), "2026-12")
  assert.deepEqual(r.cargar, [])
  assert.deepEqual(r.reemplazar, [{ id: "dic", mes: 11, anio: 2026, porcentaje: 1.5, periodoDato: "2026-11", porcentajeAnterior: 2.0 }])
})

test("historial con un mes duplicado o vacío: no toca nada", () => {
  const conNov = variacionesDesdeSerie([...serieReal, ["2026-11-01", 12977.72]])
  assert.deepEqual(ipcPendientesDeCarga([...historialReal, ipc(10, 2.2, { id: "dup" })], conNov, "2026-12"), { cargar: [], reemplazar: [] })
  assert.deepEqual(ipcPendientesDeCarga([], conNov, "2026-12"), { cargar: [], reemplazar: [] })
})

test("lo cargado solo es lo que usan los cobros de ese mes (ya no provisorio)", () => {
  const conNov = [...serieReal, ["2026-11-01", 12977.72]]
  const antes = indiceParaPeriodo(historialReal, "2026-12")
  assert.deepEqual(antes, { porcentaje: 2.2, periodoIndice: "2026-11", provisorio: true })
  const [c] = ipcPendientesDeCarga(historialReal, variacionesDesdeSerie(conNov), "2026-12").cargar
  const despues = indiceParaPeriodo([...historialReal, { ...c, id: "x", fechaAplicacion: "", eventosActualizados: 0 }], "2026-12")
  assert.deepEqual(despues, { porcentaje: 1.5, periodoIndice: "2026-12", provisorio: false })
})

test("aviso: falta el IPC de diciembre y se usa el de noviembre (2,2 %)", () => {
  assert.deepEqual(faltaIPCDelMes(historialReal, "2026-12"), { periodoFaltante: "2026-12", periodoUsado: "2026-11", porcentajeUsado: 2.2 })
  assert.equal(faltaIPCDelMes(historialReal, "2026-11"), null)
  assert.deepEqual(faltaIPCDelMes([], "2026-12"), { periodoFaltante: "2026-12", periodoUsado: null, porcentajeUsado: null })
  // Enero 2027 sin cargar: usa diciembre 2026.
  assert.equal(faltaIPCDelMes([...historialReal, ipc(11, 1.5)], "2027-01").periodoUsado, "2026-12")
})

// --- La ruta del cron, con la base y el INDEC de mentira ---
function rutaConMocks(historial) {
  const consultas = []
  const tx = (strings, ...values) => {
    const q = strings.join("?")
    consultas.push({ q, values })
    if (q.includes("FROM historial_ipc") && q.trim().startsWith("SELECT id")) return Promise.resolve(historial)
    if (q.includes("RETURNING id")) return Promise.resolve([{ id: "ok" }])
    return Promise.resolve([])
  }
  const sql = Object.assign(tx, { begin: async (fn) => fn(tx) })
  const load = Module._load
  Module._load = function (request, ...args) {
    if (request === "@/lib/db") return { sql }
    return load.call(this, request, ...args)
  }
  const ruta = path.join(__dirname, "..", "app/api/cron/ipc-indec/route.ts")
  delete require.cache[ruta]
  const { GET } = require(ruta)
  Module._load = load
  return { GET, consultas }
}

test("cron: sin CRON_SECRET correcto no hace nada", async () => {
  process.env.CRON_SECRET = "s"
  const { GET, consultas } = rutaConMocks(historialReal)
  const r = await GET(new Request("http://x/api/cron/ipc-indec", { headers: { authorization: "Bearer otro" } }))
  assert.equal(r.status, 401)
  assert.equal(consultas.length, 0)
})

test("cron: carga diciembre con id fijo, sin pisar un mes ya cargado, y deja activity_log", async () => {
  process.env.CRON_SECRET = "s"
  delete process.env.RESEND_API_KEY
  const fetchOriginal = global.fetch
  global.fetch = async () => new Response(JSON.stringify({ data: [...serieReal, ["2026-11-01", 12977.72]] }))
  try {
    const { GET, consultas } = rutaConMocks(historialReal.map((h) => ({ ...h, provisorio: false })))
    const r = await GET(new Request("http://x/api/cron/ipc-indec", { headers: { authorization: "Bearer s" } }))
    const body = await r.json()
    assert.equal(r.status, 200)
    assert.deepEqual(body.cargados, [{ mes: 11, anio: 2026, porcentaje: 1.5 }])
    const insert = consultas.find((c) => c.q.includes("INSERT INTO historial_ipc"))
    assert.ok(insert.q.includes("WHERE NOT EXISTS") && insert.q.includes("ON CONFLICT (id) DO NOTHING"))
    assert.equal(insert.values[0], "indec-2026-12")
    assert.ok(consultas.some((c) => c.q.includes("INSERT INTO activity_log")))
    assert.ok(consultas.some((c) => c.q.includes("pg_advisory_xact_lock")))
  } finally {
    global.fetch = fetchOriginal
  }
})

test("cron: si el INDEC no responde, no toca la base", async () => {
  process.env.CRON_SECRET = "s"
  const fetchOriginal = global.fetch
  global.fetch = async () => new Response("caído", { status: 503 })
  try {
    const { GET, consultas } = rutaConMocks(historialReal)
    const r = await GET(new Request("http://x/api/cron/ipc-indec", { headers: { authorization: "Bearer s" } }))
    assert.equal(r.status, 502)
    assert.equal(consultas.length, 0)
  } finally {
    global.fetch = fetchOriginal
  }
})
