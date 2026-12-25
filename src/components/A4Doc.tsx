import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SaveButton } from './Micro'
import { useToast } from './ui'

export const PAGE_W = 794 // A4 at 96 dpi
export const PAGE_H = 1123
const PAD = 44
const FOOT = 34
const BODY_H = PAGE_H - PAD * 2 - FOOT

export type DocBlock = { key: string; node: ReactNode }

/** Image as a data URL, so the PDF capture can always read it. */
export function PdfImg({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const r = new FileReader()
    r.onload = () => setUrl(String(r.result))
    r.readAsDataURL(blob)
  }, [blob])
  return url ? <img src={url} alt="" /> : <span className="rp-img-wait" />
}

/**
 * A4 document: packs blocks into pages (a block never splits), shows a scaled preview,
 * and turns the pages into a PDF to share (LINE, email…) or download.
 * `children` are the controls shown above the buttons.
 */
export function A4Doc({ blocks, foot, fileName, shareText, onExported, children }: { blocks: DocBlock[]; foot: string; fileName: string; shareText: string; onExported?: (how: 'ส่ง' | 'ส่งออก') => Promise<void> | void; children?: ReactNode }) {
  const toast = useToast()
  const [busy, setBusy] = useState('')

  // pagination: measure each block, then pack them into pages
  const measure = useRef<HTMLDivElement>(null)
  const [pages, setPages] = useState<string[][]>([])
  useLayoutEffect(() => {
    const el = measure.current
    if (!el) return
    const run = () => {
      const out: string[][] = [[]]
      let used = 0
      for (const child of Array.from(el.children) as HTMLElement[]) {
        const hgt = child.offsetHeight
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

  // fit the preview to the screen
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
  }, [])

  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const byKey = new Map(blocks.map((b) => [b.key, b.node]))

  async function makePdf(): Promise<File> {
    const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
    await document.fonts.ready
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    const nodes = pageRefs.current.slice(0, pages.length)
    for (let i = 0; i < nodes.length; i++) {
      setBusy(`กำลังสร้าง PDF หน้า ${i + 1}/${nodes.length}`)
      const img = await toJpeg(nodes[i]!, { quality: 0.9, pixelRatio: 2, backgroundColor: '#ffffff', width: PAGE_W, height: PAGE_H, style: { transform: 'none', margin: '0' } })
      if (i) pdf.addPage()
      pdf.addImage(img, 'JPEG', 0, 0, 210, 297)
    }
    pdf.setProperties({ title: fileName.replace(/\.pdf$/, ''), creator: 'Robot Problem Log' })
    return new File([pdf.output('blob')], fileName, { type: 'application/pdf' })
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

  async function share() {
    try {
      const f = await makePdf()
      setBusy('')
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
      if (nav.canShare?.({ files: [f] })) {
        try {
          await navigator.share({ files: [f], title: f.name, text: shareText })
        } catch (e) {
          if ((e as Error).name === 'AbortError') return false
          throw e
        }
        await onExported?.('ส่ง')
        return
      }
      download(f)
      await onExported?.('ส่งออก')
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
      await onExported?.('ส่งออก')
    } catch (e) {
      setBusy('')
      toast('สร้าง PDF ไม่สำเร็จ: ' + (e as Error).message)
      return false
    }
  }

  return (
    <>
      <section className="card glass">
        {children}
        <div className="row">
          <SaveButton style={{ flex: 1 }} onClick={share} disabled={!!busy}>ส่ง PDF (LINE / อีเมล)</SaveButton>
          <SaveButton className="btn" onClick={save} disabled={!!busy}>ดาวน์โหลด</SaveButton>
        </div>
        <div className="sub" role="status">{busy || `${pages.length} หน้า A4`}</div>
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
              <div className="rp-body">{keys.map((key) => <div key={key} className="rp-block">{byKey.get(key)}</div>)}</div>
              <div className="rp-foot">
                <span>{foot}</span>
                <span>หน้า {i + 1}/{pages.length}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
