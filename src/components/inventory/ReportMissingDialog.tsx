import { useMemo, useState, type FormEvent } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { FormRow, Input, Select } from '../ui/Field'
import { useEvents } from '../../hooks/useEvents'
import { useLocations } from '../../hooks/useLocations'
import { useSaveFlash } from '../../hooks/useSaveFlash'
import { buildMissingRecords, entryCapacity, placeLabel, reportableQuantity } from '../../lib/missing'
import { formatDate } from '../../lib/datetime'
import type { InventoryItem, MissingRecord } from '../../types'

interface ReportMissingDialogProps {
  /** The item to report on; nothing renders (and no listeners start) while this is null. */
  item: InventoryItem | null
  onClose: () => void
  /** Receives the new records, to be appended to the item's existing ones. */
  onSave: (item: InventoryItem, records: MissingRecord[]) => Promise<void>
  defaultEventId?: string
}

export function ReportMissingDialog({ item, onClose, onSave, defaultEventId }: ReportMissingDialogProps) {
  if (!item) return null
  return <Form item={item} onClose={onClose} onSave={onSave} defaultEventId={defaultEventId} />
}

function Form({
  item,
  onClose,
  onSave,
  defaultEventId,
}: { item: InventoryItem; onClose: () => void; onSave: ReportMissingDialogProps['onSave']; defaultEventId?: string }) {
  const { events } = useEvents()
  const { locations } = useLocations()
  const locationsById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations])
  const sortedEvents = useMemo(
    () => [...events].sort((a, b) => b.startAt.toMillis() - a.startAt.toMillis()),
    [events],
  )

  const entries = item.storageEntries ?? []
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [eventId, setEventId] = useState(defaultEventId ?? '')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { saved, flash } = useSaveFlash()

  const rows = entries.length
    ? entries.map((e) => ({
        key: e.id,
        label: placeLabel(e.locationId, e.subLocationId, e.bin, locationsById),
        capacity: entryCapacity(item, e),
      }))
    : [{ key: '', label: 'Quantity missing', capacity: reportableQuantity(item) }]

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const numeric: Record<string, number> = {}
      for (const [k, v] of Object.entries(quantities)) numeric[k] = Number(v) || 0
      const records = buildMissingRecords(item, numeric, eventId || null, note)
      await onSave(item, records)
      flash(onClose)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={`Report missing — ${item.name}`}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <p className="mb-1 text-sm font-medium text-charcoal">
            How many are missing{rows.length > 1 ? ', from which bin?' : '?'}
          </p>
          <div className="flex flex-col gap-2">
            {rows.map((row) => (
              <div key={row.key || 'none'} className="flex items-center gap-3 rounded-md border border-gray-200 p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base text-charcoal">{row.label}</p>
                  <p className="text-sm text-gray-500">up to {row.capacity}</p>
                </div>
                <div className="w-24">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={row.capacity}
                    value={quantities[row.key] ?? ''}
                    onChange={(e) => setQuantities((q) => ({ ...q, [row.key]: e.target.value }))}
                    placeholder="0"
                    aria-label={`Missing from ${row.label}`}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-1 text-sm text-gray-500">
            The bin is remembered so the units can be put back where they belong.
          </p>
        </div>

        <FormRow label="Which event was it missing from? (optional)">
          <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">Not sure / no event</option>
            {sortedEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name} · {formatDate(ev.startAt)}
              </option>
            ))}
          </Select>
        </FormRow>

        <FormRow label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Last seen at the ceremony lawn…" />
        </FormRow>

        {error && <p className="text-base text-red-600">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || saved}>
            {saved ? 'Saved ✓' : saving ? 'Saving…' : 'Report missing'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
