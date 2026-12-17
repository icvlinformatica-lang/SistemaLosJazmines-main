// Historial de lo que hace Cocina (pedido de Rodrigo, 17/12/2026: "que deje
// registro de todas las modificaciones que haga cocina"). Editar un insumo o
// una receta ahora deja qué cambió, borrar deja el nombre (no el id), y lo que
// hace el Jefe de cocina queda firmado "Por Jefe de cocina".
// Lógica pura y las rutas REALES con la base de mentira.

const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const Module = require("node:module")
const ts = require("typescript")

const RAIZ = path.join(__dirname, "..")
const resolver = Module._resolveFilename
Module._resolveFilename = function (request, ...args) {
  return resolver.call(this, request.startsWith("@/") ? path.join(RAIZ, request.slice(2)) : request, ...args)
}
require.extensions[".ts"] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename)

let perfil = "jefe_cocina"
let actividad = []
let filas = {}
const sql = async (parts, ...values) => {
  const q = parts.join("?")
  for (const [clave, resp] of Object.entries(filas)) if (q.includes(clave)) return typeof resp === "function" ? resp(values) : resp
  return []
}
sql.begin = async (fn) => fn(sql)

const cargar = Module._load
Module._load = function (request, ...args) {
  if (request === "@/lib/db") return { sql, generateId: () => "id-nuevo" }
  if (request === "@/lib/stock-salones-server") return { perfilDesdeRequest: async () => perfil, perfilEfectivoDesdeRequest: async () => perfil }
  if (request === "@/lib/activity-logger") return { logActivity: async (...a) => actividad.push(a) }
  return cargar.call(this, request, ...args)
}
const ruta = (...p) => require(path.join(RAIZ, "app", "api", ...p, "route.ts"))
const insumo = ruta("insumos", "[id]")
const insumos = ruta("insumos")
const receta = ruta("recetas", "[id]")
const recetas = ruta("recetas")
const { cambiosInsumo, cambiosReceta } = require(path.join(RAIZ, "lib", "actividad-catalogo.ts"))
const { detalleConFirma } = require(path.join(RAIZ, "lib", "jefe-cocina.ts"))
Module._load = cargar

const params = (id) => ({ params: Promise.resolve({ id }) })
const req = (method, body) =>
  new Request("http://localhost/api/x", { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) })
const reiniciar = (p, f = {}) => { perfil = p; actividad = []; filas = f }

// ── Lógica pura ─────────────────────────────────────────────────────────
test("firma: Jefe de cocina y Cocina firman; los demás no (logActivity ya firma con su nombre)", () => {
  assert.equal(detalleConFirma("Precio: $1 → $2", "jefe_cocina"), "Precio: $1 → $2 · Por Jefe de cocina")
  assert.equal(detalleConFirma(undefined, "jefe_cocina"), "Por Jefe de cocina")
  assert.equal(detalleConFirma("x", "cocina"), "x · Por Cocina")
  assert.equal(detalleConFirma("x", "administracion"), "x")
  assert.equal(detalleConFirma(undefined, null), undefined)
})

test("cambiosInsumo dice qué cambió, en pesos, y nada si no cambió nada", () => {
  const antes = { descripcion: "Harina", unidad: "KG", precio_unitario: "1000", proveedor: null, stock_actual: 5, contenido_cantidad: null }
  assert.equal(cambiosInsumo(antes, { ...antes }), "")
  assert.equal(
    cambiosInsumo(antes, { ...antes, precio_unitario: 1250.5, proveedor: "Norte" }),
    "Precio: $1.000 → $1.250,5 · Proveedor: — → Norte",
  )
  assert.equal(cambiosInsumo({ ...antes, unidad: "UN" }, { ...antes, unidad: "UN", contenido_cantidad: 400, contenido_unidad: "GRS" }), "Contenido: — → 400 GRS")
})

test("cambiosReceta lista ingredientes agregados, sacados y con otra cantidad", () => {
  const nombre = (id) => ({ i1: "Harina", i2: "Huevo", i3: "Leche" })[id]
  const r = { nombre: "Tarta", categoria: "Postre", factor_rendimiento: 1 }
  const antes = [
    { insumo_id: "i1", cantidad_base_por_persona: "100", unidad_receta: "GRS" },
    { insumo_id: "i2", cantidad_base_por_persona: 1, unidad_receta: "UN" },
  ]
  const despues = [
    { insumo_id: "i1", cantidad_base_por_persona: 120, unidad_receta: "GRS" },
    { insumo_id: "i3", cantidad_base_por_persona: 50, unidad_receta: "CC" },
  ]
  assert.equal(
    cambiosReceta(r, { ...r, categoria: "Entrada" }, antes, despues, nombre),
    "Categoría: Postre → Entrada · Harina: 100 GRS → 120 GRS · + Leche (50 CC) · − Huevo (1 UN)",
  )
  assert.equal(cambiosReceta(r, r, antes, antes, nombre), "")
  assert.equal(cambiosReceta(r, r, null, null, nombre), "", "sin ingredientes en el pedido, no se comparan")
})

// ── Rutas ───────────────────────────────────────────────────────────────
test("editar un insumo deja 'modificado' con el cambio y la firma del Jefe de cocina", async () => {
  reiniciar("jefe_cocina", {
    "FROM insumos WHERE id": [{ descripcion: "Harina", unidad: "KG", precio_unitario: 1000, proveedor: "Norte", stock_actual: 5 }],
    "UPDATE insumos": [{ id: "i1", codigo: "INS1", descripcion: "Harina", unidad: "KG", precio_unitario: 1200, proveedor: "Norte", stock_actual: 5 }],
  })
  const res = await insumo.PATCH(req("PATCH", { precioUnitario: 1200 }), params("i1"))
  assert.equal(res.status, 200)
  assert.deepEqual(actividad, [["insumo", "modificado", "Harina", "Precio: $1.000 → $1.200 · Por Jefe de cocina"]])
})

test("guardar un insumo sin cambios no ensucia el historial", async () => {
  const fila = { descripcion: "Harina", unidad: "KG", precio_unitario: 1000, proveedor: "Norte", stock_actual: 5 }
  reiniciar("jefe_cocina", { "FROM insumos WHERE id": [fila], "UPDATE insumos": [{ id: "i1", ...fila }] })
  await insumo.PATCH(req("PATCH", { precioUnitario: 1000 }), params("i1"))
  assert.equal(actividad.length, 0)
})

test("crear y borrar un insumo: firma y el nombre (antes quedaba el id)", async () => {
  reiniciar("jefe_cocina", { "INSERT INTO insumos": [{ id: "id-nuevo", codigo: "INS9", descripcion: "Azúcar", precio_unitario: 0 }] })
  await insumos.POST(req("POST", { descripcion: "Azúcar", unidad: "KG" }))
  assert.deepEqual(actividad[0], ["insumo", "creado", "Azúcar", "Código: INS9 · Por Jefe de cocina"])
  reiniciar("jefe_cocina", { "SELECT descripcion FROM insumos": [{ descripcion: "Azúcar" }] })
  await insumo.DELETE(req("DELETE"), params("i9"))
  assert.deepEqual(actividad[0], ["insumo", "eliminado", "Azúcar", "Por Jefe de cocina"])
})

test("editar una receta deja qué ingredientes cambiaron, con nombres", async () => {
  let leidas = 0
  reiniciar("jefe_cocina", {
    "SELECT nombre, categoria": [{ nombre: "Tarta", categoria: "Postre", factor_rendimiento: 1 }],
    "UPDATE recetas": [{ id: "r1", nombre: "Tarta", categoria: "Postre", factor_rendimiento: 1 }],
    "FROM receta_insumos": () =>
      leidas++ === 0
        ? [{ insumo_id: "i1", cantidad_base_por_persona: 100, unidad_receta: "GRS" }]
        : [{ insumo_id: "i1", cantidad_base_por_persona: 150, unidad_receta: "GRS" }],
    "FROM insumos WHERE id = ANY": [{ id: "i1", descripcion: "Harina" }],
  })
  const res = await receta.PUT(req("PUT", { insumos: [{ insumoId: "i1", cantidadBasePorPersona: 150, unidadReceta: "GRS" }] }), params("r1"))
  assert.equal(res.status, 200)
  assert.deepEqual(actividad, [["receta", "modificado", "Tarta", "Harina: 100 GRS → 150 GRS · Por Jefe de cocina"]])
})

test("crear y borrar una receta: firma y nombre", async () => {
  reiniciar("jefe_cocina", { "INSERT INTO recetas": [{ id: "id-nuevo", nombre: "Flan" }] })
  await recetas.POST(req("POST", { nombre: "Flan", categoria: "Postre" }))
  assert.deepEqual(actividad[0], ["receta", "creado", "Flan", "Categoria: Postre · Por Jefe de cocina"])
  reiniciar("jefe_cocina", { "SELECT nombre FROM recetas": [{ nombre: "Flan" }] })
  await receta.DELETE(req("DELETE"), params("r2"))
  assert.deepEqual(actividad[0], ["receta", "eliminado", "Flan", "Por Jefe de cocina"])
})

test("Administración: mismo registro, sin firma de cocina (la pone logActivity con su nombre)", async () => {
  reiniciar("administracion", { "SELECT descripcion FROM insumos": [{ descripcion: "Azúcar" }] })
  await insumo.DELETE(req("DELETE"), params("i9"))
  assert.deepEqual(actividad[0], ["insumo", "eliminado", "Azúcar", undefined])
})
