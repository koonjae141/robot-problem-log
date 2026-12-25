import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { LiquidSeg } from '../components/StatusSlider'
import { Field, PageHeader } from '../components/ui'
import { A4Doc, PdfImg } from '../components/A4Doc'
import { TAG_LABEL } from '../components/Photos'
import { db, getSetting, REPORTER_DEFAULT, type Handover, type Photo } from '../lib/db'
import { fmtDate, fmtDateTime } from '../lib/format'

type Kind = 'report' | 'test'

const emptyHandover = (): Handover => ({ items: '', method: '', criteria: '', to: '', due: '', note: '', at: 0, by: '' })

export default function Report() {
  const { id } = useParams()
  const [sp] = useSearchParams()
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
                    <PdfImg blob={p.blob} />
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

  if (log === undefined) return null
  if (!log) return <div className="empty glass">ไม่พบบันทึกนี้</div>

  return (
    <div className="page">
      <PageHeader back title="ส่งรีพอร์ต PDF" sub={`${log.logNo} · ส่งต่อให้เพื่อนร่วมงานทำงานต่อ`} />

      <A4Doc
        blocks={blocks}
        foot={`${log.logNo} · ${kind === 'test' ? 'ใบขอทดสอบ / ส่งต่องาน' : 'รายงานปัญหา'}`}
        fileName={`${log.logNo}_${kind === 'test' ? 'TestRequest' : 'Report'}.pdf`}
        shareText={`${log.logNo} ${kind === 'test' ? 'ใบขอทดสอบ' : 'รายงานปัญหา'}`}
        onExported={remember}
      >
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
        </div>
      </A4Doc>
    </div>
  )
}
