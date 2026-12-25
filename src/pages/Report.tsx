import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { LiquidSeg } from '../components/StatusSlider'
import { Field, PageHeader, useToast } from '../components/ui'
import { SaveButton } from '../components/Micro'
import { TAG_LABEL } from '../components/Photos'
import { db, getSetting, REPORTER_DEFAULT, type Handover, type Photo } from '../lib/db'
import { fmtDate, fmtDateTime } from '../lib/format'

type Kind = 'report' | 'test'
const PAGE_W = 794 // A4 at 96 dpi
const PAGE_H = 1123
const PAD = 44
const FOOT = 34
const BODY_H = PAGE_H - PAD * 2 - FOOT

const emptyHandover = (): Handover => ({ items: '', method: '', criteria: '', to: '', due: '', note: '', at: 0, by: '' })

function Img({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    // data URL instead of blob URL so the PDF capture can always read it
    const r = new FileReader()
    r.onload = () => setUrl(String(r.result))
    r.readAsDataURL(blob)
  }, [blob])
  return url ? <img src={url} alt="" /> : <span className="rp-img-wait" />
}

export default function Report() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const toast = useToast()
  const log = useLiveQuery(() => db.logs.get(id!), [id])
  const machine = useLiveQuery(async () => (log ? db.machines.get(log.machineId) : undefined), [log?.machineId])
  const photos = useLiveQuery(() => db.photos.where('[ownerType+ownerId]').equals(['log', id!]).sortBy('createdAt'), [id])
  const spares = useLiveQuery(async () => {
    const out: { name: string; partNo: string; unit: string; type: string; qty: number; at: number }[] = []
    for (const s of await db.spares.toArray()) for (const m of s.moves ?? []) if (m.logId === id) out.push({ name: s.name, partNo: s.partNo, unit: s.unit, type: m.type, qty: m.qty, at: m.at })
    return out.sort((a, b) => a.at - b.at)
  }, [id])

  const [kind, setKind] = useState<Kind>(sp.get('kind') === 'test' ? 'test' : 'report')
  const [h, setH] = useState<Handover>(emptyHandover)
  const [withPhotos, setWithPhotos] = useState(true)
  const [withHistory, setWithHistory] = useState(true)
  const [busy, setBusy] = useState('')
  const loaded = useRef(false)
  useEffect(() => {
    if (!log || loaded.current) return
    loaded.current = true
    if (log.handover) setH(log.handover)
    else setH((x) => ({ ...x, to: log.assignee || '' }))
  }, [log])
  const set = (k: keyof Handover, v: string) => setH((x) => ({ ...x, [k]: v }))

  const images = (photos ?? []).filter((p) => !p.mime || p.mime.startsWith('image/'))
  const now = new Date()

  // ---------- report blocks (each block stays whole on one page) ----------
  const blocks = useMemo(() => {
    if (!log) return [] as { key: string; node: ReactNode }[]
    const b: { key: string; node: ReactNode }[] = []
    const title = kind === 'test' ? 'ใบขอทดสอบ / ส่งต่องาน' : 'รายงานปัญหาเครื่องจักร'
    b.push({
      key: 'head',
      node: (
        <div className="rp-head">
          <div className="rp-brand">
            <img src="./pwa-192.png" alt="" />
            <div>
              <div className="rp-title">{title}</div>
              <div className="rp-small">Robot Problem Log · Die Casting</div>
            </div>
          </div>
          <div className="rp-no">
            <div className="rp-logno">{log.logNo}</div>
            <div className="rp-small">ออกเอกสาร {fmtDateTime(now.toISOString())}</div>
          </div>
        </div>
      ),
    })
    b.push({
      key: 'badges',
      node: (
        <div className="rp-badges">
          <span className={'rp-pill st-' + log.status.replace(/\s/g, '')}>{log.status}</span>
          <span className={'rp-pill' + (log.severity === 'Line Stop' ? ' red' : '')}>{log.severity}</span>
          {log.evaluation && <span className={'rp-pill ' + (log.evaluation === 'OK' ? 'green' : 'red')}>ผล {log.evaluation}</span>}
          <span className="rp-pill">{log.category}</span>
        </div>
      ),
    })
    const info: [string, string][] = [
      ['พบเมื่อ', `${fmtDateTime(log.foundAt)}${log.shift ? ` · กะ ${log.shift}` : ''}`],
      ['เครื่องจักร', machine ? `${machine.code} · ${machine.name}` : '-'],
      ['Model / วัสดุ', `${log.model || '-'}${log.material ? ` (${log.material})` : ''}`],
      ['Program (Main / Sub)', `${log.mainProgram || '-'} / ${log.subProgram || '-'}`],
      ['Alarm', log.alarmCode || '-'],
      ['Downtime', log.downtimeMin != null ? `${log.downtimeMin} นาที` : '-'],
      ['ผู้บันทึก', log.reporter || '-'],
      ['ผู้รับผิดชอบ', log.assignee || '-'],
      ['กำหนดเสร็จ', log.dueDate ? fmtDate(log.dueDate) : '-'],
      ['วันที่เสร็จ', log.completedDate ? fmtDate(log.completedDate) : '-'],
    ]
    b.push({
      key: 'info',
      node: (
        <table className="rp-info">
          <tbody>
            {Array.from({ length: Math.ceil(info.length / 2) }, (_, r) => (
              <tr key={r}>
                {info.slice(r * 2, r * 2 + 2).map(([k, v]) => (
                  <Fragment key={k}>
                    <th>{k}</th>
                    <td>{v}</td>
                  </Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ),
    })
    const text = (key: string, label: string, v: string, tone = '') =>
      b.push({
        key,
        node: (
          <div className={'rp-sec ' + tone}>
            <div className="rp-h">{label}</div>
            <div className="rp-text">{v.trim() || '—'}</div>
          </div>
        ),
      })
    text('sym', 'อาการที่พบ (Issue Found)', log.symptom, 'amber')
    if (kind === 'test') {
      const items = h.items.split('\n').map((s) => s.trim()).filter(Boolean)
      b.push({
        key: 'tests',
        node: (
          <div className="rp-sec blue">
            <div className="rp-h">สิ่งที่ต้องทดสอบ / งานที่ส่งต่อ</div>
            <table className="rp-grid">
              <thead>
                <tr><th style={{ width: 34 }}>#</th><th>รายการ</th><th style={{ width: 70 }}>OK</th><th style={{ width: 70 }}>NG</th><th style={{ width: 170 }}>หมายเหตุ / ค่าที่วัดได้</th></tr>
              </thead>
              <tbody>
                {(items.length ? items : ['', '', '']).map((it, i) => (
                  <tr key={i}><td className="c">{i + 1}</td><td>{it}</td><td className="c">☐</td><td className="c">☐</td><td /></tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      })
      if (h.method.trim()) text('method', 'วิธีทดสอบ / เงื่อนไข', h.method, 'blue')
      if (h.criteria.trim()) text('crit', 'เกณฑ์ผ่าน', h.criteria, 'blue')
      b.push({
        key: 'handto',
        node: (
          <table className="rp-info">
            <tbody>
              <tr><th>ส่งต่อให้</th><td>{h.to || '-'}</td><th>ต้องการภายใน</th><td>{h.due ? fmtDate(h.due) : '-'}</td></tr>
              {h.note.trim() && <tr><th>หมายเหตุ</th><td colSpan={3} className="rp-pre">{h.note}</td></tr>}
            </tbody>
          </table>
        ),
      })
    }
    if (kind === 'test')
      b.push({
        key: 'sign',
        node: (
          <div className="rp-sign">
            {['ผู้ส่งงาน', 'ผู้รับงาน / ผู้ทดสอบ', 'ผู้ตรวจสอบ'].map((r) => (
              <div key={r}><div className="rp-line" /><div>{r}</div><div className="rp-small">วันที่ ____/____/______</div></div>
            ))}
          </div>
        ),
      })
    text('root', 'สาเหตุ (Root Cause)', log.rootCause)
    text('fix', 'วิธีแก้ไข (Corrective Action)', log.correctiveAction, 'green')
    text('prev', 'การป้องกัน (Preventive Action)', log.preventiveAction)
    if (spares?.length)
      b.push({
        key: 'spares',
        node: (
          <div className="rp-sec">
            <div className="rp-h">อะไหล่ที่ใช้</div>
            <table className="rp-grid">
              <thead><tr><th>วันที่</th><th>อะไหล่</th><th>Part No.</th><th style={{ width: 90 }}>จำนวน</th></tr></thead>
              <tbody>
                {spares.map((s, i) => (
                  <tr key={i}><td>{fmtDate(s.at)}</td><td>{s.name}</td><td>{s.partNo || '-'}</td><td className="c">{s.type === 'in' ? '+' : s.type === 'out' ? '−' : '='}{s.qty} {s.unit}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      })
    if (withHistory && log.history.length) {
      // long histories split into chunks so a page break can fall between them
      const hs = log.history
      for (let i = 0; i < hs.length; i += 8)
        b.push({
          key: 'hist' + i,
          node: (
            <div className="rp-sec">
              {i === 0 && <div className="rp-h">ประวัติการดำเนินการ</div>}
              <table className="rp-grid">
                <tbody>
                  {hs.slice(i, i + 8).map((e, j) => (
                    <tr key={j}><td style={{ width: 130 }}>{fmtDateTime(new Date(e.at).toISOString())}</td><td>{e.text}</td><td style={{ width: 130 }}>{e.by}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ),
        })
    }
    if (withPhotos && images.length) {
      for (let i = 0; i < images.length; i += 2)
        b.push({
          key: 'ph' + i,
          node: (
            <div className="rp-sec">
              {i === 0 && <div className="rp-h">รูปภาพ ({images.length})</div>}
              <div className="rp-photos">
                {images.slice(i, i + 2).map((p: Photo) => (
                  <figure key={p.id}>
                    <Img blob={p.blob} />
                    <figcaption>{TAG_LABEL[p.tag]}{p.caption ? ` · ${p.caption}` : ''}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ),
        })
    }
    return b
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, machine, kind, h, withPhotos, withHistory, spares, photos])

  // ---------- pagination: measure each block, then pack them into A4 pages ----------
  const measure = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState<string[][]>([])
  useLayoutEffect(() => {
    const el = measure.current
    if (!el) return
    const run = () => {
      const out: string[][] = [[]]
      let used = 0
      for (const child of Array.from(el.children) as HTMLElement[]) {
        const style = getComputedStyle(child)
        const hgt = child.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
        if (used + hgt > BODY_H && out[out.length - 1].length) {
          out.push([])
          used = 0
        }
        out[out.length - 1].push(child.dataset.k!)
        used += hgt
      }
      setPages((old) => (JSON.stringify(old) === JSON.stringify(out) ? old : out))
    }
    run()
    // photos load later and change heights
    const ro = new ResizeObserver(run)
    for (const c of Array.from(el.children)) ro.observe(c)
    return () => ro.disconnect()
  }, [blocks])

  // ---------- fit the A4 preview to the screen ----------
  const wrap = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(1)
  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const fit = () => setK(Math.min(1, el.clientWidth / PAGE_W))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [!!log])

  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const byKey = new Map(blocks.map((b) => [b.key, b.node]))
  const fileName = log ? `${log.logNo}_${kind === 'test' ? 'TestRequest' : 'Report'}.pdf` : 'report.pdf'

  async function makePdf(): Promise<File> {
    const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
    await document.fonts.ready
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    const nodes = pageRefs.current.slice(0, pages.length)
    for (let i = 0; i < nodes.length; i++) {
      setBusy(`กำลังสร้าง PDF หน้า ${i + 1}/${nodes.length}`)
      const n = nodes[i]!
      const img = await toJpeg(n, { quality: 0.9, pixelRatio: 2, backgroundColor: '#ffffff', width: PAGE_W, height: PAGE_H, style: { transform: 'none', margin: '0' } })
      if (i) pdf.addPage()
      pdf.addImage(img, 'JPEG', 0, 0, 210, 297)
    }
    pdf.setProperties({ title: fileName.replace('.pdf', ''), creator: 'Robot Problem Log' })
    return new File([pdf.output('blob')], fileName, { type: 'application/pdf' })
  }

  async function remember(how: string) {
    if (!log) return
    const by = String(await getSetting('userName', '')) || REPORTER_DEFAULT
    const at = Date.now()
    const text = kind === 'test' ? `${how} ใบขอทดสอบ PDF${h.to ? ` ส่งต่อให้ ${h.to}` : ''}` : `${how} รีพอร์ต PDF`
    await db.logs.update(log.id, {
      ...(kind === 'test' ? { handover: { ...h, at, by } } : {}),
      history: [...log.history, { at, by, text }],
      updatedAt: at,
    })
  }

  async function share() {
    try {
      const f = await makePdf()
      setBusy('')
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
      if (nav.canShare?.({ files: [f] })) {
        try {
          await navigator.share({ files: [f], title: f.name, text: `${log!.logNo} ${kind === 'test' ? 'ใบขอทดสอบ' : 'รายงานปัญหา'}` })
        } catch (e) {
          if ((e as Error).name === 'AbortError') return false
          throw e
        }
        await remember('ส่ง')
        return
      }
      download(f)
      await remember('ส่งออก')
      toast('เครื่องนี้ส่งไฟล์ตรงไม่ได้ เลยดาวน์โหลดไว้ให้แทน')
    } catch (e) {
      setBusy('')
      toast('สร้าง PDF ไม่สำเร็จ: ' + (e as Error).message)
      return false
    }
  }

  async function save() {
    try {
      const f = await makePdf()
      setBusy('')
      download(f)
      await remember('ส่งออก')
    } catch (e) {
      setBusy('')
      toast('สร้าง PDF ไม่สำเร็จ: ' + (e as Error).message)
      return false
    }
  }

  function download(f: File) {
    const u = URL.createObjectURL(f)
    const a = document.createElement('a')
    a.href = u
    a.download = f.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(u), 4000)
  }

  if (log === undefined) return null
  if (!log) return <div className="empty glass">ไม่พบบันทึกนี้</div>

  return (
    <div className="page">
      <PageHeader back title="ส่งรีพอร์ต PDF" sub={`${log.logNo} · ส่งต่อให้เพื่อนร่วมงานทำงานต่อ`} />

      <section className="card glass">
        <LiquidSeg<Kind>
          value={kind}
          onChange={setKind}
          label="ชนิดเอกสาร"
          options={[
            { value: 'report', label: 'รายงานปัญหา', sub: 'สรุปปัญหา + การแก้', tint: '127,182,232' },
            { value: 'test', label: 'ใบขอทดสอบ', sub: 'ส่งต่องาน / สิ่งที่จะเทส', tint: '127,220,194' },
          ]}
        />
        {kind === 'test' && (
          <div className="rp-form">
            <Field label="สิ่งที่ต้องทดสอบ (บรรทัดละ 1 ข้อ)">
              <textarea className="input" rows={4} value={h.items} onChange={(e) => set('items', e.target.value)} placeholder={'เช่น\nเดินงาน Full Sequence 50 shot\nเช็คตำแหน่งวาง Jig 4 หลังสอนจุดใหม่'} />
            </Field>
            <Field label="วิธีทดสอบ / เงื่อนไข">
              <textarea className="input" rows={2} value={h.method} onChange={(e) => set('method', e.target.value)} placeholder="เช่น Speed 50%, Program 6/60, กะ Day" />
            </Field>
            <Field label="เกณฑ์ผ่าน">
              <textarea className="input" rows={2} value={h.criteria} onChange={(e) => set('criteria', e.target.value)} placeholder="เช่น ไม่มี Alarm, จับงานไม่หลุด 50/50" />
            </Field>
            <div className="grid2">
              <Field label="ส่งต่อให้">
                <input className="input" value={h.to} onChange={(e) => set('to', e.target.value)} placeholder="ชื่อเพื่อนร่วมงาน" />
              </Field>
              <Field label="ต้องการภายใน">
                <input className="input" type="date" value={h.due} onChange={(e) => set('due', e.target.value)} />
              </Field>
            </div>
            <Field label="หมายเหตุ">
              <textarea className="input" rows={2} value={h.note} onChange={(e) => set('note', e.target.value)} placeholder="ข้อควรระวัง, อะไหล่ที่เตรียมไว้, ติดต่อใคร" />
            </Field>
          </div>
        )}
        <div className="row">
          <label className="rp-check"><input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} /> แนบรูป ({images.length})</label>
          <label className="rp-check"><input type="checkbox" checked={withHistory} onChange={(e) => setWithHistory(e.target.checked)} /> แนบประวัติ</label>
          <span className="sub" style={{ marginLeft: 'auto' }}>{pages.length} หน้า A4</span>
        </div>
        <div className="row">
          <SaveButton style={{ flex: 1 }} onClick={share} disabled={!!busy}>ส่ง PDF (LINE / อีเมล)</SaveButton>
          <SaveButton className="btn" onClick={save} disabled={!!busy}>ดาวน์โหลด</SaveButton>
        </div>
        {busy && <div className="sub" role="status">{busy}</div>}
      </section>

      {/* hidden column used only to measure block heights */}
      <div className="rp-measure" aria-hidden="true">
        <div className="rp-body" ref={measure} style={{ width: PAGE_W - PAD * 2 }}>
          {blocks.map((b) => <div key={b.key} data-k={b.key} className="rp-block">{b.node}</div>)}
        </div>
      </div>

      <div className="rp-preview" ref={wrap} aria-label="ตัวอย่างเอกสาร">
        {pages.map((keys, i) => (
          <div key={i} className="rp-slot" style={{ height: PAGE_H * k, width: PAGE_W * k }}>
            <div className="rp-page" ref={(n) => void (pageRefs.current[i] = n)} style={{ width: PAGE_W, height: PAGE_H, padding: PAD, transform: `scale(${k})` }}>
              <div className="rp-body">
                {keys.map((key) => <div key={key} className="rp-block">{byKey.get(key)}</div>)}
              </div>
              <div className="rp-foot">
                <span>{log.logNo} · {kind === 'test' ? 'ใบขอทดสอบ / ส่งต่องาน' : 'รายงานปัญหา'}</span>
                <span>หน้า {i + 1}/{pages.length}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
