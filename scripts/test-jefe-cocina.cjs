// Jefe de cocina (pedido de Diego y Rodrigo, 16/12/2026): no es un perfil
// aparte, es Cocina con una clave más (PIN_JEFE_COCINA). Con ella Cocina crea
// y edita recetas, los insumos de cocina y corrige el stock de cada salón.
// Usa lib/auth/server.ts, lib/stock-salones-server.ts y la ruta REALES, con
// la base de mentira. No toca ninguna base.

process.env.AUTH_SECRET = "secreto-solo-para-esta-prueba"
process.env.PIN_COCINA = "1111"
process.env.PIN_BARRA = "2222"
process.env.PIN_JEFE_COCINA = "7788"
delete process.env.PIN_MAESTRO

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

const load = Module._load
Module._load = function (request, ...args) {
  if (request === "@/lib/db") return { sql: async () => [] }
  return load.call(this, request, ...args)
}
const auth = require(path.join(RAIZ, "lib", "auth", "server.ts"))
const server = require(path.join(RAIZ, "lib", "stock-salones-server.ts"))
const ruta = require(path.join(RAIZ, "app", "api", "auth", "jefe-cocina", "route.ts"))
const jefe = require(path.join(RAIZ, "lib", "jefe-cocina.ts"))
const recetas = require(path.join(RAIZ, "lib", "recetas-permisos.ts"))
const insumos = require(path.join(RAIZ, "lib", "insumos-permisos.ts"))
const stock = require(path.join(RAIZ, "lib", "stock-salones.ts"))
const cocteles = require(path.join(RAIZ, "lib", "cocteles-permisos.ts"))
Module._load = load

const pedido = (headers = {}, body) =>
  new Request("http://localhost/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const ponerClave = async (perfilId, pin) => {
  const token = perfilId ? await auth.signToken(perfilId) : null
  const res = await ruta.POST(pedido(token ? { "x-lj-session": token } : {}, { pin }))
  return { status: res.status, data: await res.json() }
}

// ── Permisos (lógica pura) ──────────────────────────────────────────────
test("el Jefe de cocina edita recetas e insumos de cocina; Cocina común no", () => {
  assert.equal(recetas.puedeEditarRecetas("jefe_cocina"), true)
  assert.equal(recetas.puedeEditarRecetas("cocina"), false)
  for (const accion of ["crear", "editar", "borrar"]) {
    assert.equal(insumos.permisoInsumo({ perfilId: "jefe_cocina", sector: "cocina", accion }).ok, true, accion)
    assert.equal(insumos.permisoInsumo({ perfilId: "cocina", sector: "cocina", accion }).ok, false, accion)
  }
  assert.equal(insumos.puedeEditarCatalogo("jefe_cocina"), true)
  assert.equal(insumos.puedeEditarCatalogo("jefe_cocina", "cocina"), true)
})

test("el Jefe de cocina NO toca bebidas, cócteles ni Costos a revisar", () => {
  for (const accion of ["crear", "editar", "borrar"]) {
    assert.equal(insumos.permisoInsumo({ perfilId: "jefe_cocina", sector: "barra", accion }).ok, false, accion)
  }
  assert.equal(insumos.puedeEditarCatalogo("jefe_cocina", "barra"), false)
  assert.equal(insumos.puedeVerCostosARevisar("jefe_cocina"), false)
  assert.equal(insumos.puedeVerCostosARevisar("administracion"), true)
  assert.equal(cocteles.puedeEditarCocteles("jefe_cocina"), false)
  assert.equal(cocteles.puedeVerCostosCocteles("jefe_cocina"), false)
})

test("stock: el Jefe de cocina corrige cocina y vajilla con el lapicito, no barra ni limpieza", () => {
  assert.equal(stock.puedeVerStockSector("jefe_cocina", "cocina"), true)
  assert.equal(stock.puedeVerStockSector("jefe_cocina", "vajilla"), true)
  assert.equal(stock.puedeVerStockSector("jefe_cocina", "barra"), false)
  assert.equal(stock.puedeVerStockSector("jefe_cocina", "limpieza"), false)
  assert.equal(stock.puedeVerStockSector("cocina", "cocina"), false, "Cocina común sigue sin el lapicito de insumos")
  assert.deepEqual(stock.sectoresPermitidos("jefe_cocina"), ["cocina", "vajilla"])
  assert.equal(stock.puedeEditarCatalogoVajilla("jefe_cocina"), true)
  assert.equal(stock.puedeVerConsolidado("jefe_cocina"), false)
})

test("perfilEfectivo: solo Cocina con pase vigente pasa a jefe_cocina", () => {
  assert.equal(jefe.perfilEfectivo("cocina", true), "jefe_cocina")
  assert.equal(jefe.perfilEfectivo("cocina", false), "cocina")
  assert.equal(jefe.perfilEfectivo("barra", true), "barra")
  assert.equal(jefe.perfilEfectivo(null, true), null)
  const ahora = 1_000_000
  assert.equal(jefe.paseJefeCocinaVigente(`pase-jefe-cocina.${ahora + 5}.firma`, ahora), true)
  assert.equal(jefe.paseJefeCocinaVigente(`pase-jefe-cocina.${ahora - 5}.firma`, ahora), false)
  assert.equal(jefe.paseJefeCocinaVigente(`pase-admin.${ahora + 5}.firma`, ahora), false)
  assert.equal(jefe.paseJefeCocinaVigente(null, ahora), false)
})

// ── Clave y pase (servidor) ─────────────────────────────────────────────
test("Cocina con la clave correcta recibe un pase válido de 12 horas", async () => {
  const r = await ponerClave("cocina", "7788")
  assert.equal(r.status, 200)
  assert.equal(await auth.verifyPaseJefeCocina(r.data.pase), true)
  const exp = jefe.vencimientoPaseJefeCocina(r.data.pase)
  assert.ok(Math.abs(exp - (Date.now() + 12 * 60 * 60 * 1000)) < 60_000)
})

test("clave incorrecta: 401; otro perfil o sin sesión: 403 aunque sepa la clave", async () => {
  assert.equal((await ponerClave("cocina", "1111")).status, 401, "el PIN de Cocina no abre el modo jefe")
  assert.equal((await ponerClave("cocina", "")).status, 401)
  assert.equal((await ponerClave("barra", "7788")).status, 403)
  assert.equal((await ponerClave("dj", "7788")).status, 403)
  assert.equal((await ponerClave(null, "7788")).status, 403)
})

test("sin PIN_JEFE_COCINA nadie lo abre con PIN; la clave maestra sí", async () => {
  delete process.env.PIN_JEFE_COCINA
  assert.equal(auth.verifyPinJefeCocina(""), false)
  assert.equal(auth.verifyPinJefeCocina("1234"), false)
  process.env.PIN_MAESTRO = "12345678"
  assert.equal(auth.verifyPinJefeCocina("12345678"), true)
  delete process.env.PIN_MAESTRO
  process.env.PIN_JEFE_COCINA = "7788"
})

test("el pase no sirve como sesión ni como pase de Administración, y cambiar la clave lo anula", async () => {
  const pase = await auth.signPaseJefeCocina()
  assert.equal(await auth.verifyToken(pase), null)
  assert.equal(await auth.verifyPaseAdmin(pase), false)
  assert.equal(await auth.verifyPaseJefeCocina(await auth.signPaseAdmin()), false)
  assert.equal(await auth.verifyPaseJefeCocina(pase.slice(0, -2) + "xx"), false)
  assert.equal(await auth.verifyPaseJefeCocina(await auth.signPaseJefeCocina(-1000)), false, "vencido")
  process.env.PIN_JEFE_COCINA = "9900"
  assert.equal(await auth.verifyPaseJefeCocina(pase), false)
  process.env.PIN_JEFE_COCINA = "7788"
  assert.equal(await auth.verifyPaseJefeCocina(pase), true)
})

test("perfilEfectivoDesdeRequest: Cocina + pase = jefe_cocina; sin pase o con otro perfil, igual que antes", async () => {
  const pase = await auth.signPaseJefeCocina()
  const cocina = await auth.signToken("cocina")
  const barra = await auth.signToken("barra")
  const conPase = (token, p = pase) => pedido({ "x-lj-session": token, "x-lj-jefe-cocina": p })
  assert.equal(await server.perfilEfectivoDesdeRequest(conPase(cocina)), "jefe_cocina")
  assert.equal(await server.perfilEfectivoDesdeRequest(pedido({ "x-lj-session": cocina })), "cocina")
  assert.equal(await server.perfilEfectivoDesdeRequest(conPase(cocina, "pase-jefe-cocina.9999999999999.trucho")), "cocina")
  assert.equal(await server.perfilEfectivoDesdeRequest(conPase(barra)), "barra")
  assert.equal(await server.perfilEfectivoDesdeRequest(pedido({ "x-lj-jefe-cocina": pase })), null, "sin sesión no hay perfil")
  // perfilDesdeRequest (el que usan el resto de las rutas) no cambia.
  assert.equal(await server.perfilDesdeRequest(conPase(cocina)), "cocina")
})

test("las rutas de recetas, insumos de cocina y el lapicito miran el perfil efectivo; bebidas y costos a revisar no", () => {
  const leer = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8")
  for (const r of [
    "app/api/recetas/route.ts",
    "app/api/recetas/[id]/route.ts",
    "app/api/insumos/route.ts",
    "app/api/insumos/[id]/route.ts",
    "app/api/stock-salones/ajuste/route.ts",
    "app/api/stock-salones/por-insumo/route.ts",
  ]) {
    assert.match(leer(r), /perfilEfectivoDesdeRequest\(/, r)
  }
  for (const r of ["app/api/insumos-barra/route.ts", "app/api/diagnostico-costos/route.ts", "app/api/stock-salones/consumo/route.ts"]) {
    assert.doesNotMatch(leer(r), /perfilEfectivoDesdeRequest/, r)
  }
})

test("el login no muestra un perfil aparte: Jefe de cocina vive dentro de Cocina", () => {
  const perfiles = fs.readFileSync(path.join(RAIZ, "lib/profile-context.tsx"), "utf8")
  assert.doesNotMatch(perfiles, /id: "jefe_cocina"/)
  assert.equal("jefe_cocina" in auth.getPins(), false)
  const login = fs.readFileSync(path.join(RAIZ, "app/api/auth/login/route.ts"), "utf8")
  assert.doesNotMatch(login, /jefe_cocina/)
})
