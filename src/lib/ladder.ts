/**
 * Read a Mitsubishi GX Works3 project (.gx3) in the browser: it is a zip of SQLite files.
 * - *_LDDB.db  → LadderBlocks: one row per rung, text-encoded grid
 * - *_DC.db    → device comments
 * Only what a viewer/simulator needs is decoded: contacts, coils, lines, instruction boxes.
 */

export interface Operand {
  text: string // display, e.g. M50, X17, K1, K1M1000, "abc"
  dev?: string // device key when it is a device (M50, X17, D1000, T5)
  digit?: { n: number; base: string } // K1M1000 → n=1, base=M1000
  value?: number // constant value
}

export interface Elem {
  col: number
  row: number
  w: number
  pos: 'contact' | 'coil' | 'line'
  mnem: string // a / b / c(OUT) / = / MOV / SET …
  edge: 'a' | 'p' | 'f'
  ops: Operand[]
  note?: string
}

export interface Rung {
  kind: 'ladder' | 'statement' | 'end'
  cols: number
  rows: number
  elems: Elem[]
  verts: { col: number; row: number }[] // line on the left edge of `col`, joining row-1 and row
  text?: string
}

export interface LadderProgram {
  id: string
  title: string
  /** program file name (Program setting) */
  file?: string
  /** POU name */
  pou?: string
  rungs: Rung[]
}

export interface LadderProject {
  cpu: string
  programs: LadderProgram[]
  comments: Record<string, string>
}

type V = string | V[] | { [k: string]: V }

function parseValue(s: string, i: number): [V, number] {
  if (s[i] === '[') {
    i++
    const out: V[] = []
    if (s[i] === ']') return [out, i + 1]
    for (;;) {
      const [v, j] = parseValue(s, i)
      out.push(v)
      i = j
      if (s[i] === ':') { i++; continue }
      if (s[i] !== ']') throw new Error('ladder parse ]')
      return [out, i + 1]
    }
  }
  let j = i
  while (j < s.length && !':{}[]'.includes(s[j])) j++
  const word = s.slice(i, j)
  if (s[j] !== '{') return [word, j]
  const obj: Record<string, V> = { _: word }
  j++
  if (s[j] === '}') return [obj, j + 1]
  for (;;) {
    const eq = s.indexOf('=', j)
    const key = s.slice(j, eq)
    const [v, k] = parseValue(s, eq + 1)
    obj[key] = v
    j = k
    if (s[j] === ':') { j++; continue }
    if (s[j] !== '}') throw new Error('ladder parse }')
    return [obj, j + 1]
  }
}

/** "V1:n:len1:…:lenN:tok1:…:tokN:body" — tokens are length-prefixed, so ':' inside them is safe. */
function splitBlock(d: string): { toks: string[]; body: string } {
  let p = d.indexOf(':') + 1
  const q = d.indexOf(':', p)
  const n = Number(d.slice(p, q))
  p = q + 1
  const lens: number[] = []
  for (let i = 0; i < n; i++) {
    const e = d.indexOf(':', p)
    lens.push(Number(d.slice(p, e)))
    p = e + 1
  }
  const toks: string[] = []
  for (const L of lens) {
    toks.push(d.substr(p, L))
    p += L + 1
  }
  return { toks, body: d.slice(p) }
}

const HEX_DEV = new Set(['B', 'W', 'SB', 'SW', 'DX', 'DY'])
const OCT_DEV = new Set(['X', 'Y'])
export function devText(letter: string, n: number, bit?: number) {
  const num = OCT_DEV.has(letter) ? n.toString(8).toUpperCase() : HEX_DEV.has(letter) ? n.toString(16).toUpperCase() : String(n)
  return `${letter}${num}${bit != null && bit >= 0 && letter === 'D' ? '.' + bit.toString(16).toUpperCase() : ''}`
}

const DC_CODE: Record<number, string> = { 1: 'M', 2: 'SM', 3: 'L', 4: 'F', 5: 'V', 16: 'X', 17: 'Y', 20: 'B', 32: 'D', 33: 'SD', 34: 'W', 35: 'SW', 66: 'T', 67: 'ST', 70: 'C', 72: 'LC', 80: 'R' }

const asObj = (v: V | undefined) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, V>) : undefined)
const asArr = (v: V | undefined) => (Array.isArray(v) ? v : [])

function decodeRung(d: string, blocktype: number): Rung {
  if (blocktype === 5) return { kind: 'end', cols: 1, rows: 1, elems: [], verts: [] }
  const { toks, body } = splitBlock(d)
  if (blocktype === 1) return { kind: 'statement', cols: 1, rows: 1, elems: [], verts: [], text: toks.join(' ') }
  const [root] = parseValue(body, 0)
  const fg = asObj(asObj(root)?.fg)
  const [cols, rows] = String(fg?.dim ?? '1x1').split('x').map(Number)
  const elems: Elem[] = []
  let t = 0
  const take = () => toks[t++] ?? ''
  for (const ev of asArr(fg?.es)) {
    const e = asObj(ev)!
    const [col, row] = String(e.pos).split(',').map(Number)
    if (typeof e.s === 'string') {
      elems.push({ col, row, w: 1, pos: 'line', mnem: '-', edge: 'a', ops: [] })
      continue
    }
    const ce = asObj(e.s)!
    const op = asObj(ce.op)!
    const kind = String(op._) === 'cl' ? 'coil' : 'contact'
    const mnem = take()
    const ops: Operand[] = []
    for (const av of asArr(ce.args)) {
      const a = asObj(av)!
      if (a._ === 'd') {
        const letter = take()
        const n = Number(a.a)
        const bit = a.b != null ? Number(a.b) : undefined
        const text = devText(letter, n, bit)
        ops.push({ text, dev: text })
      } else if (a._ === 'c') {
        if (a.v === '#') {
          take()
          take()
          ops.push({ text: take() })
        } else {
          const tk = take()
          const v = Number(a.v)
          const pre = /^H/.test(tk) ? 'H' : /^E/.test(tk) ? 'E' : 'K'
          ops.push({ text: pre === 'H' ? `H${v.toString(16).toUpperCase()}` : `${pre}${a.v}`, value: v })
        }
      } else if (a._ === 'M') {
        const letter = take()
        take()
        const b = asObj(a.b)!
        const m = asObj(a.m)!
        const base = devText(letter, Number(b.a))
        ops.push({ text: `K${m.v}${base}`, digit: { n: Number(m.v), base } })
      } else {
        ops.push({ text: '?' })
      }
    }
    let note: string | undefined
    if (ce.note) {
      take()
      note = take()
    }
    const plain = mnem === 'a' || mnem === 'b'
    const w = kind === 'coil' ? Math.max(1, cols - col) : plain ? 1 : 1 + ops.length
    const edgeT = String(op.ct)
    const name = kind === 'coil' && mnem === 'c' ? 'OUT' : mnem === 'ME' ? (edgeT === 'f' ? 'MEF' : 'MEP') : mnem
    elems.push({ col, row, w, pos: kind, mnem: name, edge: (String(op.ct) as Elem['edge']) || 'a', ops, note })
  }
  const verts = asArr(fg?.vs).map((v) => {
    const [col, row] = String(asObj(v)!.pos).split(',').map(Number)
    return { col, row }
  })
  return { kind: 'ladder', cols, rows, elems, verts }
}

let sqlPromise: Promise<import('sql.js').SqlJsStatic> | null = null
async function sql() {
  if (!sqlPromise) {
    sqlPromise = (async () => {
      const [{ default: init }, { default: wasmUrl }] = await Promise.all([import('sql.js'), typeof window === 'undefined' ? Promise.resolve({ default: '' }) : import('sql.js/dist/sql-wasm.wasm?url')])
      return init(wasmUrl ? { locateFile: () => wasmUrl } : undefined)
    })()
  }
  return sqlPromise
}

export async function readGx3(data: ArrayBuffer | Blob): Promise<LadderProject> {
  const buf = new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data)
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(buf)
  const names = Object.keys(files)
  const base = (n: string) => n.split(/[\\/]/).pop()!
  const SQL = await sql()
  let cpu = ''
  const cfg = names.find((n) => base(n) === 'Config.xml')
  if (cfg) cpu = /Unit="([^"]+)"/.exec(strFromU8(files[cfg]))?.[1] ?? ''

  const comments: Record<string, string> = {}
  for (const n of names.filter((x) => base(x).endsWith('_DC.db'))) {
    const db = new SQL.Database(files[n])
    try {
      const r = db.exec('select d.DevCode, d.DevNoLow, d.DevNoHigh, d.BitNo, c.CmtData from DEVICE_DATA d join COMMENT_DATA c on c.DeviceSEQ = d.SEQ where c.DelFlag = 0 or c.DelFlag is null')
      for (const [code, lo, hi, bit, txt] of r[0]?.values ?? []) {
        const letter = DC_CODE[Number(code)]
        if (!letter || !txt) continue
        const n = Number(lo) + Number(hi) * 65536
        comments[devText(letter, n, letter === 'D' && Number(bit) > 0 ? Number(bit) : undefined)] = String(txt)
      }
    } catch {
      /* not a comment db */
    } finally {
      db.close()
    }
  }

  // ── real program names ──
  // LDDB block ids == <pouId>_StepInfo.db T_Block ids; ConvertData/<progFile>/PouLinkOrder.info → pouId;
  // ConvertData/<progFile>/Program.qpg holds the POU name; a .w3pa holds program-file names in execution order.
  const norm = (g: string) => g.replace('_guid/', '').replace(/[{}]/g, '').toLowerCase()
  const pouBlocks = new Map<string, Set<string>>()
  for (const n of names.filter((x) => base(x).endsWith('_StepInfo.db'))) {
    const db = new SQL.Database(files[n])
    try {
      const r = db.exec('select BlockID from T_Block')
      pouBlocks.set(base(n).replace('_StepInfo.db', ''), new Set((r[0]?.values ?? []).map((v) => norm(String(v[0])))))
    } catch {
      /* skip */
    } finally {
      db.close()
    }
  }
  const pouName = new Map<string, string>()
  for (const n of names.filter((x) => base(x) === 'PouLinkOrder.info')) {
    const dir = n.slice(0, n.length - 'PouLinkOrder.info'.length)
    const pou = strFromU8(files[n]).trim().split(/\s+/)[0]
    const qpg = files[dir + 'Program.qpg']
    const nm = qpg ? qpgName(qpg) : ''
    if (pou && nm) pouName.set(pou, nm)
  }
  const fileNames = bestW3paNames(names.filter((x) => x.endsWith('.w3pa')).map((x) => files[x]), [...pouName.values()])

  const programs: LadderProgram[] = []
  for (const n of names.filter((x) => base(x).endsWith('_LDDB.db'))) {
    const db = new SQL.Database(files[n])
    try {
      const r = db.exec('select id, blocktype, data from LadderBlocks order by pos')
      const rungs: Rung[] = []
      const ids = new Set<string>()
      for (const [id, bt, d] of r[0]?.values ?? []) {
        ids.add(norm(String(id)))
        try {
          rungs.push(decodeRung(String(d), Number(bt)))
        } catch {
          rungs.push({ kind: 'statement', cols: 1, rows: 1, elems: [], verts: [], text: '(อ่าน rung นี้ไม่ได้)' })
        }
      }
      if (!rungs.some((x) => x.kind === 'ladder')) continue
      let pou = ''
      for (const [k, set] of pouBlocks) if ([...ids].some((i) => set.has(i))) { pou = pouName.get(k) ?? ''; break }
      programs.push({ id: base(n).replace('_LDDB.db', ''), title: '', pou, rungs })
    } finally {
      db.close()
    }
  }
  // program-file name: same as POU name (case-insensitive), else the one file name left over (e.g. MAIN ↔ ProgPou)
  const used = new Set<string>()
  for (const p of programs) {
    const f = fileNames.find((x) => x.toLowerCase() === (p.pou ?? '').toLowerCase())
    if (f) { p.file = f; used.add(f) }
  }
  const mainP = programs.find((p) => !p.file && /^progpou$/i.test(p.pou ?? ''))
  if (mainP && fileNames.includes('MAIN') && !used.has('MAIN')) { mainP.file = 'MAIN'; used.add('MAIN') }
  const left = fileNames.filter((x) => !used.has(x))
  const noFile = programs.filter((p) => !p.file)
  if (left.length === noFile.length) noFile.forEach((p, i) => (p.file = left[i]))
  const order = (p: LadderProgram) => { const i = fileNames.indexOf(p.file ?? ''); return i < 0 ? 999 : i }
  programs.sort((a, b) => order(a) - order(b))
  programs.forEach((p, i) => {
    const name = p.file || p.pou
    const first = p.rungs.find((x) => x.kind === 'statement')?.text
    p.title = name ? (p.pou && p.file && p.pou.toLowerCase() !== p.file.toLowerCase() ? `${p.file} (${p.pou})` : name) : `Program ${i + 1}${first ? ' · ' + first : ''}`
  })
  return { cpu, programs, comments }
}

/* ---------------- cross reference ---------------- */
export interface XRef {
  program: number
  rung: number
  role: 'อ่าน' | 'เขียน'
  elem: Elem
}

const WRITES = /^(OUT|SET|RST|MOV|MOVP|\$MOV|\$MOVP|INC|INCP|DEC|DECP|BMOV|FMOV|PLS|PLF|ALT|ALTP|ZRST|ADD|SUB|MUL|DIV|\+|-|\*|\/|OUT__16|OUT__32|DMOV|DMOVP)/
export function buildXref(p: LadderProject) {
  const map = new Map<string, XRef[]>()
  p.programs.forEach((prog, pi) =>
    prog.rungs.forEach((r, ri) =>
      r.elems.forEach((e) =>
        e.ops.forEach((o, oi) => {
          const key = o.dev ?? o.digit?.base
          if (!key) return
          const writes = e.pos === 'coil' && WRITES.test(e.mnem) && (e.mnem === 'OUT' || /^OUT__/.test(e.mnem) || /^(SET|RST|INC|INCP|DEC|DECP|PLS|PLF|ALT|ALTP)$/.test(e.mnem) ? oi === 0 : oi === e.ops.length - 1)
          const list = map.get(key) ?? []
          list.push({ program: pi, rung: ri, role: writes ? 'เขียน' : 'อ่าน', elem: e })
          map.set(key, list)
        }),
      ),
    ),
  )
  return map
}

/* ---------------- simulator ---------------- */
export class Sim {
  bits = new Map<string, boolean>()
  words = new Map<string, number>()
  prevBits = new Map<string, boolean>()
  prevPower = new Map<Elem, boolean>()
  timers = new Map<string, number>()
  forced = new Map<string, boolean>()
  /** node power per rung, for drawing */
  power = new Map<Rung, Set<string>>()
  closed = new Map<Elem, boolean>()

  proj: LadderProject
  constructor(proj: LadderProject) {
    this.proj = proj
    this.bits.set('SM400', true)
    this.bits.set('SM8000', true)
  }

  bit(k: string) {
    if (this.forced.has(k)) return this.forced.get(k)!
    if (/^D\d+\.[0-9A-F]$/.test(k)) {
      const [d, b] = k.split('.')
      return ((this.words.get(d) ?? 0) >> parseInt(b, 16)) & 1 ? true : false
    }
    return this.bits.get(k) ?? false
  }
  setBit(k: string, v: boolean) {
    if (this.forced.has(k)) return
    this.bits.set(k, v)
  }
  word(o: Operand): number {
    if (o.value != null) return o.value
    if (o.digit) {
      const m = /^([A-Z]+)([0-9A-F]+)$/.exec(o.digit.base)
      if (!m) return 0
      const oct = OCT_DEV.has(m[1])
      const start = parseInt(m[2], oct ? 8 : 10)
      let v = 0
      for (let i = 0; i < o.digit.n * 4; i++) if (this.bit(devText(m[1], start + i))) v |= 1 << i
      return v
    }
    if (o.dev) {
      if (/^[TC]\d+$/.test(o.dev)) return this.timers.get(o.dev) ?? 0
      return this.words.get(o.dev) ?? 0
    }
    return 0
  }
  setWord(o: Operand, v: number) {
    if (o.digit) {
      const m = /^([A-Z]+)([0-9A-F]+)$/.exec(o.digit.base)
      if (!m) return
      const oct = OCT_DEV.has(m[1])
      const start = parseInt(m[2], oct ? 8 : 10)
      for (let i = 0; i < o.digit.n * 4; i++) this.setBit(devText(m[1], start + i), ((v >> i) & 1) === 1)
    } else if (o.dev) {
      if (/^[TC]\d+$/.test(o.dev)) this.timers.set(o.dev, v)
      else this.words.set(o.dev, v | 0)
    }
  }

  private contact(e: Elem): boolean {
    const o = e.ops[0]
    if (e.mnem === 'a' || e.mnem === 'b') {
      const k = o?.dev ?? ''
      const now = this.bit(k)
      let v = now
      if (e.edge === 'p') v = now && !(this.prevBits.get(k) ?? false)
      else if (e.edge === 'f') v = !now && (this.prevBits.get(k) ?? false)
      return e.mnem === 'b' ? !v : v
    }
    const [x, y] = [this.word(e.ops[0] ?? { text: '' }), this.word(e.ops[1] ?? { text: '' })]
    switch (e.mnem.replace(/^D|^\$/, '')) {
      case '=': return x === y
      case '<>': return x !== y
      case '>': return x > y
      case '<': return x < y
      case '>=': return x >= y
      case '<=': return x <= y
      case 'INV': return true // handled in flow
      default: return true
    }
  }

  private exec(e: Elem, on: boolean, dt: number) {
    const rising = on && !(this.prevPower.get(e) ?? false)
    this.prevPower.set(e, on)
    const m = e.mnem
    const o0 = e.ops[0]
    if (m === 'OUT' || /^OUT__/.test(m)) {
      const k = o0?.dev ?? ''
      if (/^T\d+$/.test(k)) {
        const pre = e.ops[1] ? this.word(e.ops[1]) : 0
        const acc = on ? Math.min(pre, (this.timers.get(k) ?? 0) + dt / 100) : 0
        this.timers.set(k, acc)
        this.bits.set(k, on && acc >= pre)
      } else if (/^C\d+$/.test(k)) {
        const pre = e.ops[1] ? this.word(e.ops[1]) : 0
        if (rising) this.timers.set(k, (this.timers.get(k) ?? 0) + 1)
        this.bits.set(k, (this.timers.get(k) ?? 0) >= pre)
      } else this.setBit(k, on)
      return
    }
    const pulse = /P$/.test(m) && m !== 'OUT'
    const go = pulse ? rising : on
    if (!go) return
    const base = m.replace(/P$/, '')
    if (base === 'SET') this.setBit(o0?.dev ?? '', true)
    else if (base === 'RST') {
      const k = o0?.dev ?? ''
      if (/^[TC]\d+$/.test(k)) { this.timers.set(k, 0); this.bits.set(k, false) }
      else if (/^[DRW]/.test(k)) this.words.set(k, 0)
      else this.setBit(k, false)
    } else if (base === 'MOV' || base === 'DMOV') this.setWord(e.ops[1], this.word(o0))
    else if (base === 'INC') this.setWord(o0, this.word(o0) + 1)
    else if (base === 'DEC') this.setWord(o0, this.word(o0) - 1)
    else if (base === 'ZRST') {
      const a = /^([A-Z]+)(\d+)$/.exec(o0?.dev ?? '')
      const b = /^([A-Z]+)(\d+)$/.exec(e.ops[1]?.dev ?? '')
      if (a && b && a[1] === b[1] && !OCT_DEV.has(a[1])) for (let i = +a[2]; i <= +b[2]; i++) this.setBit(`${a[1]}${i}`, false)
    } else if (base === 'ALT') {
      if (rising || !pulse) this.setBit(o0?.dev ?? '', !this.bit(o0?.dev ?? ''))
    } else if (base === 'PLS') this.setBit(o0?.dev ?? '', rising)
  }

  /** One scan of every program. dt in ms (for timers). */
  scan(dt = 100) {
    const snapshot = new Map(this.bits)
    for (const prog of this.proj.programs) for (const r of prog.rungs) if (r.kind === 'ladder') this.rung(r, dt)
    this.prevBits = snapshot
  }

  /** Power flow over the grid: nodes "c,r" sit on the left edge of cell c. */
  rung(r: Rung, dt: number) {
    const powered = new Set<string>()
    const byRow = new Map<number, Elem[]>()
    for (const e of r.elems) byRow.set(e.row, [...(byRow.get(e.row) ?? []), e])
    for (const list of byRow.values()) list.sort((a, b) => a.col - b.col)
    const pass = new Map<Elem, boolean>()
    for (const e of r.elems) if (e.pos !== 'coil') pass.set(e, e.pos === 'line' ? true : this.contact(e))
    // relax until stable (grids are small)
    for (let r0 = 0; r0 < r.rows; r0++) if ((byRow.get(r0) ?? []).some((e) => e.col === 0)) powered.add(`0,${r0}`)
    let changed = true
    let guard = 0
    while (changed && guard++ < 64) {
      changed = false
      for (const e of r.elems) {
        if (e.pos === 'coil') continue
        const from = `${e.col},${e.row}`
        const to = `${e.col + e.w},${e.row}`
        let out = powered.has(from) && pass.get(e)!
        if (e.mnem === 'INV') out = !powered.has(from)
        else if (e.mnem === 'MEP') out = powered.has(from) && !(this.prevPower.get(e) ?? false)
        else if (e.mnem === 'MEF') out = !powered.has(from) && (this.prevPower.get(e) ?? false)
        if (out && !powered.has(to)) { powered.add(to); changed = true }
      }
      for (const v of r.verts) {
        const a = `${v.col},${v.row - 1}`
        const b = `${v.col},${v.row}`
        if (powered.has(a) && !powered.has(b)) { powered.add(b); changed = true }
        if (powered.has(b) && !powered.has(a)) { powered.add(a); changed = true }
      }
    }
    for (const e of r.elems) if (e.mnem === 'MEP' || e.mnem === 'MEF') this.prevPower.set(e, powered.has(`${e.col},${e.row}`))
    for (const e of r.elems) {
      if (e.pos === 'coil') this.exec(e, powered.has(`${e.col},${e.row}`), dt)
      else this.closed.set(e, pass.get(e)!)
    }
    this.power.set(r, powered)
  }
}

/** POU name inside ConvertData/…/Program.qpg: ff ff ff ff, u16 byte length, UTF-16LE name + NUL. */
function qpgName(b: Uint8Array): string {
  for (let i = 0; i + 8 < b.length; i++) {
    if (b[i] !== 0xff || b[i + 1] !== 0xff || b[i + 2] !== 0xff || b[i + 3] !== 0xff) continue
    const len = b[i + 4] | (b[i + 5] << 8)
    if (len < 4 || len > 128 || len % 2 || i + 6 + len > b.length) continue
    let t = ''
    let ok = true
    for (let k = 0; k < len - 2; k += 2) {
      const c = b[i + 6 + k] | (b[i + 7 + k] << 8)
      if (c < 0x20 || c === 0xffff) { ok = false; break }
      t += String.fromCharCode(c)
    }
    if (ok && b[i + 4 + len] === 0 && b[i + 5 + len] === 0 && t.trim()) return t.trim()
  }
  return ''
}

/** Length-prefixed (u32 bytes incl. NUL) UTF-16 strings; pick the .w3pa that lists the program files. */
function bestW3paNames(list: Uint8Array[], pous: string[]): string[] {
  const want = new Set(pous.map((x) => x.toLowerCase()))
  let best: string[] = []
  let bestHit = 0
  for (const b of list) {
    const out: string[] = []
    for (let i = 0; i + 6 < b.length; i++) {
      const len = b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)
      if (len < 4 || len > 128 || len % 2 || i + 4 + len > b.length) continue
      let t = ''
      let ok = true
      for (let k = 0; k < len - 2; k += 2) {
        const c = b[i + 4 + k] | (b[i + 5 + k] << 8)
        if (c < 0x21 || c > 0x7e) { ok = false; break }
        t += String.fromCharCode(c)
      }
      if (!ok || b[i + 2 + len] !== 0 || b[i + 3 + len] !== 0) continue
      out.push(t)
      i += 3 + len
    }
    const hit = out.filter((x) => want.has(x.toLowerCase())).length
    if (hit > bestHit) { bestHit = hit; best = [...new Set(out)] }
  }
  return best
}
