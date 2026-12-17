import { getItemTotalQuantity, getMissingQuantity, reduceStorageEntriesBy } from './inventoryStatus'
import type { InventoryItem, LocationDoc, MissingRecord, StorageEntry } from '../types'

/**
 * The storage entry (bin) a missing record belongs to. Entries get new ids when they're merged
 * (batch move) or rebuilt (vendor items), so fall back to matching the location/bin copied onto the record.
 */
export function findEntry(item: Pick<InventoryItem, 'storageEntries'>, record: MissingRecord): StorageEntry | null {
  const entries = item.storageEntries ?? []
  return (
    entries.find((e) => e.id === record.storageEntryId) ??
    entries.find(
      (e) =>
        e.locationId === record.locationId &&
        (e.subLocationId ?? null) === (record.subLocationId ?? null) &&
        (e.bin || '') === (record.bin || ''),
    ) ??
    null
  )
}

export function placeLabel(
  locationId: string,
  subLocationId: string | null,
  bin: string,
  locationsById: Map<string, LocationDoc>,
): string {
  if (!locationId) return 'Location not recorded'
  const loc = locationsById.get(locationId)
  const sub = loc?.subLocations.find((s) => s.id === subLocationId)
  return `${loc?.name ?? 'Unknown location'}${sub ? ` › ${sub.name}` : ''}${bin ? ` · ${bin}` : ''}`
}

/** Where missing units go back to: the current bin if it still exists, otherwise where it was when reported. */
export function returnPlace(
  item: Pick<InventoryItem, 'storageEntries'>,
  record: MissingRecord,
  locationsById: Map<string, LocationDoc>,
): string {
  const entry = findEntry(item, record)
  return entry
    ? placeLabel(entry.locationId, entry.subLocationId, entry.bin, locationsById)
    : placeLabel(record.locationId, record.subLocationId, record.bin, locationsById)
}

/** How many more units from this bin could still be reported missing. */
export function entryCapacity(item: InventoryItem, entry: StorageEntry): number {
  const alreadyMissing = (item.missingRecords ?? [])
    .filter((r) => findEntry(item, r)?.id === entry.id)
    .reduce((sum, r) => sum + r.quantity, 0)
  return Math.max(0, entry.quantity - alreadyMissing)
}

/** Units that are neither broken, replaced-pending nor already missing. */
export function reportableQuantity(item: InventoryItem): number {
  return Math.max(
    0,
    getItemTotalQuantity(item) -
      item.statusBreakdown.needsRepair -
      item.statusBreakdown.needsReplacement -
      getMissingQuantity(item),
  )
}

/**
 * New missing records from `quantities`, keyed by storage entry id ('' when the item has no
 * storage entries). Throws a readable message when the numbers can't be right.
 */
export function buildMissingRecords(
  item: InventoryItem,
  quantities: Record<string, number>,
  eventId: string | null,
  note: string,
  now = Date.now(),
): MissingRecord[] {
  const entries = item.storageEntries ?? []
  const records: MissingRecord[] = []
  let total = 0
  for (const [entryId, raw] of Object.entries(quantities)) {
    const quantity = Math.floor(Number(raw) || 0)
    if (quantity <= 0) continue
    const entry = entries.find((e) => e.id === entryId) ?? null
    if (entryId && !entry) throw new Error('That storage location no longer exists. Close this and try again.')
    if (entry && quantity > entryCapacity(item, entry)) {
      throw new Error(`Only ${entryCapacity(item, entry)} more can be reported missing from that bin.`)
    }
    total += quantity
    records.push({
      id: crypto.randomUUID(),
      storageEntryId: entry?.id ?? null,
      locationId: entry?.locationId ?? '',
      subLocationId: entry?.subLocationId ?? null,
      bin: entry?.bin ?? '',
      quantity,
      eventId,
      note: note.trim(),
      reportedAt: now,
    })
  }
  if (total === 0) throw new Error('Enter how many are missing.')
  if (total > reportableQuantity(item)) {
    throw new Error(`Only ${reportableQuantity(item)} units are not already damaged or missing.`)
  }
  return records
}

export type ResolveMode = 'restore' | 'remove'

/**
 * Field changes for resolving `quantity` of a missing record.
 * restore — found, or replaced with new units: the units are back in their bin and rentable again.
 * remove — not coming back: also takes them out of that bin's quantity and the item's total.
 */
export function resolveMissing(
  item: InventoryItem,
  recordId: string,
  quantity: number,
  mode: ResolveMode,
): Pick<InventoryItem, 'missingRecords'> & Partial<Pick<InventoryItem, 'storageEntries' | 'statusBreakdown'>> {
  const records = item.missingRecords ?? []
  const record = records.find((r) => r.id === recordId)
  if (!record) throw new Error('That missing record no longer exists.')
  const qty = Math.min(Math.max(1, Math.floor(Number(quantity) || 0)), record.quantity)

  const result: ReturnType<typeof resolveMissing> = {
    missingRecords: records
      .map((r) => (r.id === recordId ? { ...r, quantity: r.quantity - qty } : r))
      .filter((r) => r.quantity > 0),
  }

  const entries = item.storageEntries ?? []
  if (mode === 'remove' && entries.length > 0) {
    const entry = findEntry(item, record)
    result.storageEntries = entry
      ? entries.map((e) => (e.id === entry.id ? { ...e, quantity: Math.max(0, e.quantity - qty) } : e))
      : reduceStorageEntriesBy(entries, qty)
    result.statusBreakdown = {
      ...item.statusBreakdown,
      good: Math.max(0, item.statusBreakdown.good - qty),
    }
  }
  return result
}
