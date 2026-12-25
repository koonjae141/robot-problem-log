import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { A4Doc, PdfImg, type DocBlock } from '../components/A4Doc'
import { TAG_LABEL } from '../components/Photos'
import { PageHeader } from '../components/ui'
import { db, getSetting, REPORTER_DEFAULT } from '../lib/db'
import { fmtDate, fmtDateTime } from '../lib/format'
import { TRIAL_LABEL } from './TrialForm'

export default function TrialReport() {
  const { id } = useParams()
  const t = useLiveQuery(() => db.trials.get(id!), [id])
  const machine = useLiveQuery(async () => (t?.machineId ? db.machines.get(t.machineId) : undefined), [t?.machineId])
  const log = useLiveQuery(async () => (t?.logId ? db.logs.get(t.logId) : undefined), [t?.logId])
  const photos = useLiveQuery(() => db.photos.where('[ownerType+ownerId]').equals(['trial', id!]).sortBy('createdAt'), [id])
  const [withPhotos, setWithPhotos] = useState(true)
  const [withHistory, setWithHistory] = useState(true)
  const [blank, setBlank] = useState(false) // empty result boxes, for a colleague to fill in by hand
  const images = (photos ?? []).filter((p) => !p.mime || p.mime.startsWith('image/'))

  const blocks = useMemo(() => {
    if (!t) return [] as DocBlock[]
    const b: DocBlock[] = []
    const now = new Date()
    b.push({
      key: 'head',
      node: (
        <div className="rp-head">
          <div className="rp-brand">
            <img src="./pwa-192.png" alt="" />
            <div>
              <div className="rp-title">ใบทดสอบ / Trial</div>
              <div className="rp-small">Robot Problem Log · Die Casting</div>
            </div>
          </div>
          <div className="rp-no">
            <div className="rp-logno">{t.trialNo}</div>
            <div className="rp-small">ออกเอกสาร {fmtDateTime(now.toISOString())}</div>
          </div>
        </div>
      ),
    })
    b.push({ key: 'title', node: <div className="rp-bigtitle">{t.title}</div> })
    b.push({
      key: 'badges',
      node: (
        <div className="rp-badges">
          <span className={'rp-pill' + (t.status === 'Done' ? ' green' : t.status === 'Plan' ? ' st-Open' : ' st-InProgress')}>{TRIAL_LABEL[t.status]}</span>
          {t.result && !blank && <span className={'rp-pill ' + (t.result === 'OK' ? 'green' : 'red')}>ผลรวม {t.result}</span>}
        </div>
      ),
    })
    const info: [string, string][] = [
      ['เครื่องจักร', machine ? `${machine.code} · ${machine.name}` : '-'],
      ['Model', t.model || '-'],
      ['Program', t.program || '-'],
      ['ปัญหาที่เกี่ยวข้อง', log ? log.logNo : '-'],
      ['ผู้ขอทดสอบ', t.requestedBy || '-'],
      ['ผู้ทดสอบ', t.owner || '-'],
      ['วันที่ทดสอบ', t.planDate ? fmtDate(t.planDate) : '-'],
      ['ต้องการผลภายใน', t.due ? fmtDate(t.due) : '-'],
    ]
    b.push({
      key: 'info',
      node: (
        <table className="rp-info">
          <tbody>
            {Array.from({ length: info.length / 2 }, (_, r) => (
              <tr key={r}><th>{info[r * 2][0]}</th><td>{info[r * 2][1]}</td><th>{info[r * 2 + 1][0]}</th><td>{info[r * 2 + 1][1]}</td></tr>
            ))}
          </tbody>
        </table>
      ),
    })
    const text = (key: string, label: string, v: string, tone = '') =>
      v.trim() && b.push({ key, node: <div className={'rp-sec ' + tone}><div className="rp-h">{label}</div><div className="rp-text">{v}</div></div> })
    text('purpose', 'วัตถุประสงค์ / ที่มา', t.purpose, 'amber')
    if (log) text('logsym', `ปัญหา ${log.logNo}`, log.symptom)
    b.push({
      key: 'items',
      node: (
        <div className="rp-sec blue">
          <div className="rp-h">รายการทดสอบ</div>
          <table className="rp-grid">
            <thead><tr><th style={{ width: 34 }}>#</th><th>รายการ</th><th style={{ width: 60 }} className="c">OK</th><th style={{ width: 60 }} className="c">NG</th><th style={{ width: 190 }}>ค่าที่วัดได้ / หมายเหตุ</th></tr></thead>
            <tbody>
              {t.items.map((it, i) => (
                <tr key={i}>
                  <td className="c">{i + 1}</td>
                  <td>{it.text}</td>
                  <td className="c rp-ok">{!blank && it.result === 'OK' ? '☑' : '☐'}</td>
                  <td className="c rp-ng">{!blank && it.result === 'NG' ? '☒' : '☐'}</td>
                  <td>{blank ? '' : it.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ),
    })
    text('method', 'วิธีทดสอบ / เงื่อนไข', t.method, 'blue')
    text('crit', 'เกณฑ์ผ่าน', t.criteria, 'blue')
    text('note', 'หมายเหตุ', t.note)
    b.push({
      key: 'summary',
      node: (
        <div className="rp-sec green">
          <div className="rp-h">สรุปผล{!blank && t.result ? ` · ${t.result}` : ''}</div>
          {blank || !t.summary.trim() ? <div className="rp-lines"><i /><i /><i /></div> : <div className="rp-text">{t.summary}</div>}
        </div>
      ),
    })
    b.push({
      key: 'sign',
      node: (
        <div className="rp-sign">
          {['ผู้ขอทดสอบ', 'ผู้ทดสอบ', 'ผู้ตรวจสอบ / อนุมัติ'].map((r) => (
            <div key={r}><div className="rp-line" /><div>{r}</div><div className="rp-small">วันที่ ____/____/______</div></div>
          ))}
        </div>
      ),
    })
    if (withHistory && t.history.length)
      for (let i = 0; i < t.history.length; i += 8)
        b.push({
          key: 'hist' + i,
          node: (
            <div className="rp-sec">
              {i === 0 && <div className="rp-h">ประวัติ</div>}
              <table className="rp-grid"><tbody>
                {t.history.slice(i, i + 8).map((e, j) => <tr key={j}><td style={{ width: 130 }}>{fmtDateTime(new Date(e.at).toISOString())}</td><td>{e.text}</td><td style={{ width: 130 }}>{e.by}</td></tr>)}
              </tbody></table>
            </div>
          ),
        })
    if (withPhotos && images.length)
      for (let i = 0; i < images.length; i += 2)
        b.push({
          key: 'ph' + i,
          node: (
            <div className="rp-sec">
              {i === 0 && <div className="rp-h">รูปภาพ ({images.length})</div>}
              <div className="rp-photos">
                {images.slice(i, i + 2).map((p) => <figure key={p.id}><PdfImg blob={p.blob} /><figcaption>{TAG_LABEL[p.tag]}{p.caption ? ` · ${p.caption}` : ''}</figcaption></figure>)}
              </div>
            </div>
          ),
        })
    return b
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, machine, log, photos, withPhotos, withHistory, blank])

  if (t === undefined) return null
  if (!t) return <div className="empty glass">ไม่พบการทดลองนี้</div>

  async function remember(how: string) {
    const by = String(await getSetting('userName', '')) || REPORTER_DEFAULT
    const at = Date.now()
    await db.trials.update(t!.id, { history: [...t!.history, { at, by, text: `${how} PDF ใบทดสอบ${t!.owner ? ` ให้ ${t!.owner}` : ''}` }], updatedAt: at })
  }

  return (
    <div className="page">
      <PageHeader back title="ส่งใบทดสอบ PDF" sub={`${t.trialNo} · ${t.title}`} />
      <A4Doc blocks={blocks} foot={`${t.trialNo} · ใบทดสอบ / Trial`} fileName={`${t.trialNo}_Trial.pdf`} shareText={`${t.trialNo} ${t.title}`} onExported={remember}>
        <div className="row">
          <label className="rp-check"><input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} /> ช่องผลว่าง (ให้เพื่อนกรอกเอง)</label>
          <label className="rp-check"><input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} /> แนบรูป ({images.length})</label>
          <label className="rp-check"><input type="checkbox" checked={withHistory} onChange={(e) => setWithHistory(e.target.checked)} /> แนบประวัติ</label>
        </div>
      </A4Doc>
    </div>
  )
}
