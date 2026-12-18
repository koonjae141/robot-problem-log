import { db, uid, type Photo, type PhotoTag } from './db'
import { processPhoto } from './image'

/** A small JPEG "icon" for files that are not pictures (so sync and lists can treat them like photos). */
async function fileIcon(label: string, name: string): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = 400
  c.height = 300
  const g = c.getContext('2d')!
  const grd = g.createLinearGradient(0, 0, 400, 300)
  grd.addColorStop(0, '#1d3a55')
  grd.addColorStop(1, '#12324a')
  g.fillStyle = grd
  g.fillRect(0, 0, 400, 300)
  g.fillStyle = '#a9cff2'
  g.font = 'bold 72px sans-serif'
  g.textAlign = 'center'
  g.fillText(label, 200, 160)
  g.fillStyle = '#dbe9f6'
  g.font = '22px sans-serif'
  g.fillText(name.length > 30 ? name.slice(0, 28) + '…' : name, 200, 220)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('icon'))), 'image/jpeg', 0.8))
}

export async function addAttachment(ownerType: Photo['ownerType'], ownerId: string, file: File, caption = '', max = 1600, tag: PhotoTag = 'file'): Promise<string> {
  const id = uid()
  const now = Date.now()
  if (file.type.startsWith('image/')) {
    const { blob, thumb } = await processPhoto(file, max)
    await db.photos.add({ id, ownerType, ownerId, tag, caption: caption || (tag === 'file' ? file.name : ''), blob, thumb, createdAt: now, name: file.name, mime: 'image/jpeg' })
  } else {
    const ext = (file.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 4)
    const thumb = await fileIcon(ext, file.name)
    await db.photos.add({ id, ownerType, ownerId, tag: 'file', caption: caption || file.name, blob: file, thumb, createdAt: now, name: file.name, mime: file.type || 'application/octet-stream' })
  }
  return id
}

export function openAttachment(p: Photo) {
  const blob = new Blob([p.blob], { type: p.mime || 'image/jpeg' })
  const url = URL.createObjectURL(blob)
  if (p.mime && !p.mime.startsWith('image/') && !p.mime.includes('pdf')) {
    const a = document.createElement('a')
    a.href = url
    a.download = p.name || 'file'
    a.click()
  } else window.open(url, '_blank')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
