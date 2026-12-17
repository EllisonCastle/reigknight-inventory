import { doc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import type { InventoryItem, MissingRecord, StorageEntry } from '../types'

const BATCH_SIZE = 400

export interface BatchMoveResult {
  movedCount: number
}

/**
 * Merges all of an item's storage entries at `sourceLocationId` into one entry at the target
 * location/sub-location — bins are location-specific, so they're cleared on move (along with any
 * pack size, since that's tied to a physical bin that no longer applies).
 */
function moveItemEntries(
  entries: StorageEntry[],
  sourceLocationId: string,
  targetLocationId: string,
  targetSubLocationId: string | null,
): { entries: StorageEntry[]; movedEntryIds: Set<string>; newEntry: StorageEntry | null } {
  const atSource = entries.filter((e) => e.locationId === sourceLocationId)
  if (atSource.length === 0) return { entries, movedEntryIds: new Set(), newEntry: null }
  const elsewhere = entries.filter((e) => e.locationId !== sourceLocationId)
  const movedQuantity = atSource.reduce((sum, e) => sum + e.quantity, 0)
  const newEntry: StorageEntry = {
    id: crypto.randomUUID(),
    locationId: targetLocationId,
    subLocationId: targetSubLocationId,
    bin: '',
    quantity: movedQuantity,
    packSize: null,
  }
  return { entries: [...elsewhere, newEntry], movedEntryIds: new Set(atSource.map((e) => e.id)), newEntry }
}

/** Missing units that were in a moved bin now belong in the merged entry at the new location. */
function moveMissingRecords(records: MissingRecord[], moved: Set<string>, newEntry: StorageEntry | null): MissingRecord[] {
  if (!newEntry) return records
  return records.map((r) =>
    r.storageEntryId && moved.has(r.storageEntryId)
      ? { ...r, storageEntryId: newEntry.id, locationId: newEntry.locationId, subLocationId: newEntry.subLocationId, bin: '' }
      : r,
  )
}

/** Batch-moves selected items' storage entries out of one location into another, in one write pass. */
export async function runBatchMove(
  items: InventoryItem[],
  itemIds: string[],
  sourceLocationId: string,
  targetLocationId: string,
  targetSubLocationId: string | null,
): Promise<BatchMoveResult> {
  const selected = items.filter((i) => itemIds.includes(i.id))
  const writes: { id: string; storageEntries: StorageEntry[]; missingRecords?: MissingRecord[] }[] = []

  for (const item of selected) {
    const entries = item.storageEntries ?? []
    if (!entries.some((e) => e.locationId === sourceLocationId)) continue
    const moved = moveItemEntries(entries, sourceLocationId, targetLocationId, targetSubLocationId)
    writes.push({
      id: item.id,
      storageEntries: moved.entries,
      ...(item.missingRecords?.length
        ? { missingRecords: moveMissingRecords(item.missingRecords, moved.movedEntryIds, moved.newEntry) }
        : {}),
    })
  }

  for (let i = 0; i < writes.length; i += BATCH_SIZE) {
    const chunk = writes.slice(i, i + BATCH_SIZE)
    const batch = writeBatch(db)
    for (const w of chunk) {
      const { id, ...fields } = w
      batch.update(doc(db, 'inventoryItems', id), { ...fields, updatedAt: serverTimestamp() })
    }
    await batch.commit()
  }

  return { movedCount: writes.length }
}
