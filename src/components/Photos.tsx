import { useRef, useState } from 'react'
import type { PhotoTag } from '../lib/db'
import { useBlobUrl } from '../lib/hooks'
import { processPhoto } from '../lib/image'
import { IconCamera } from './Icons'
import { Sheet } from './ui'

/** A photo while editing: either stored (has id) or new (not saved yet). */
export interface DraftPhoto {
  key: string
  id?: string
  tag: PhotoTag
  caption: string
  blob: Blob
  thumb: Blob
  removed?: boolean
}

export const TAG_LABEL: Record<PhotoTag, string> = { before: 'ก่อนแก้', after: 'หลังแก้', machine: 'เครื่อง', other: 'อื่นๆ', file: 'ไฟล์' }

export function Thumb({ blob, alt, className }: { blob?: Blob; alt: string; className?: string }) {
  const url = useBlobUrl(blob)
  return url ? <img src={url} alt={alt} className={className} loading="lazy" /> : null
}

export function PhotoTile({ p, onClick }: { p: { thumb: Blob; tag: PhotoTag; caption: string }; onClick: () => void }) {
  return (
    <button type="button" className="ph" onClick={onClick} aria-label={`รูป ${TAG_LABEL[p.tag]} ${p.caption}`}>
      <Thumb blob={p.thumb} alt="" />
      <span className={'tag ' + p.tag}>{TAG_LABEL[p.tag]}</span>
    </button>
  )
}

export function Lightbox({ blob, caption, onClose, children }: { blob: Blob; caption?: string; onClose: () => void; children?: React.ReactNode }) {
  const url = useBlobUrl(blob)
  return (
    <Sheet onClose={onClose} label="ดูรูป">
      <div className="lightbox">{url && <img src={url} alt={caption || 'รูปภาพ'} />}</div>
      {caption && <div className="muted">{caption}</div>}
      {children}
      <button type="button" className="btn" onClick={onClose}>
        ปิด
      </button>
    </Sheet>
  )
}

export function PhotoPicker({
  photos,
  onChange,
  max = 10,
  defaultTag = 'before',
  tags = ['before', 'after', 'other'],
}: {
  photos: DraftPhoto[]
  onChange: (p: DraftPhoto[]) => void
  max?: number
  defaultTag?: PhotoTag
  tags?: PhotoTag[]
}) {
  const camRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const visible = photos.filter((p) => !p.removed)
  const current = visible.find((p) => p.key === open)

  async function add(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    const room = max - visible.length
    const out: DraftPhoto[] = []
    for (const f of Array.from(files).slice(0, room)) {
      try {
        const { blob, thumb } = await processPhoto(f)
        out.push({ key: Math.random().toString(36).slice(2), tag: defaultTag, caption: '', blob, thumb })
      } catch {
        /* skip unreadable files */
      }
    }
    onChange([...photos, ...out])
    setBusy(false)
  }

  const update = (key: string, patch: Partial<DraftPhoto>) => onChange(photos.map((p) => (p.key === key ? { ...p, ...patch } : p)))

  return (
    <>
      <div className="photos">
        {visible.map((p) => (
          <PhotoTile key={p.key} p={p} onClick={() => setOpen(p.key)} />
        ))}
        {visible.length < max && (
          <>
            <button type="button" className="add" onClick={() => camRef.current?.click()} disabled={busy}>
              <IconCamera />
              {busy ? 'กำลังย่อรูป…' : 'ถ่ายรูป'}
            </button>
            <button type="button" className="add" onClick={() => fileRef.current?.click()} disabled={busy}>
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></svg>
              เลือกจากเครื่อง
            </button>
          </>
        )}
      </div>
      <input ref={camRef} className="sr" type="file" accept="image/*" capture="environment" onChange={(e) => { add(e.target.files); e.target.value = '' }} tabIndex={-1} aria-hidden="true" />
      <input ref={fileRef} className="sr" type="file" accept="image/*" multiple onChange={(e) => { add(e.target.files); e.target.value = '' }} tabIndex={-1} aria-hidden="true" />
      <div className="sub">{visible.length} / {max} รูป · แตะรูปเพื่อเปลี่ยนแท็กหรือใส่คำบรรยาย</div>
      {current && (
        <Lightbox blob={current.blob} onClose={() => setOpen(null)}>
          <div className="seg">
            {tags.map((t) => (
              <button key={t} type="button" className={current.tag === t ? 'on' : ''} onClick={() => update(current.key, { tag: t })}>
                {TAG_LABEL[t]}
              </button>
            ))}
          </div>
          <input className="input" placeholder="คำบรรยายรูป" value={current.caption} onChange={(e) => update(current.key, { caption: e.target.value })} aria-label="คำบรรยายรูป" />
          <button type="button" className="btn danger" onClick={() => { update(current.key, { removed: true }); setOpen(null) }}>
            ลบรูปนี้
          </button>
        </Lightbox>
      )}
    </>
  )
}
