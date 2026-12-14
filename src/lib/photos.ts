import type { DraftPhoto } from '../components/Photos'
import { db, removeSynced, uid } from './db'

export async function loadDraftPhotos(ownerType: 'log' | 'machine', ownerId: string): Promise<DraftPhoto[]> {
  const rows = await db.photos.where('[ownerType+ownerId]').equals([ownerType, ownerId]).sortBy('createdAt')
  return rows.map((p) => ({ key: p.id, id: p.id, tag: p.tag, caption: p.caption, blob: p.blob, thumb: p.thumb }))
}

export async function saveDraftPhotos(ownerType: 'log' | 'machine', ownerId: string, photos: DraftPhoto[]) {
  const now = Date.now()
  let i = 0
  for (const p of photos) {
    i++
    if (p.removed) {
      if (p.id) await removeSynced('photo', 'photos', p.id)
      continue
    }
    if (p.id) {
      const cur = await db.photos.get(p.id)
      if (cur && (cur.tag !== p.tag || cur.caption !== p.caption)) await db.photos.update(p.id, { tag: p.tag, caption: p.caption })
    }
    else await db.photos.add({ id: uid(), ownerType, ownerId, tag: p.tag, caption: p.caption, blob: p.blob, thumb: p.thumb, createdAt: now + i })
  }
}
