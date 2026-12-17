import { useState } from 'react'
import { placeLabel } from '../../lib/missing'
import type { EventDoc, LocationDoc, MissingHistoryEntry, MissingResolution } from '../../types'

export const RESOLUTION_LABELS: Record<MissingResolution, string> = {
  found: 'Found',
  replaced: 'Replaced',
  removed: 'Removed (not coming back)',
}

interface MissingHistoryProps {
  entries: MissingHistoryEntry[]
  locationsById: Map<string, LocationDoc>
  eventsById: Map<string, EventDoc>
}

/** Collapsed trail of what happened to units that were once missing, newest first. */
export function MissingHistory({ entries, locationsById, eventsById }: MissingHistoryProps) {
  const [open, setOpen] = useState(false)
  const newestFirst = [...entries].sort((a, b) => b.resolvedAt - a.resolvedAt)
  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="min-h-[44px] text-base font-medium text-gray-500 hover:text-charcoal"
      >
        {open ? '▾' : '▸'} Missing history ({entries.length})
      </button>
      {open && (
        <div className="mt-1 flex flex-col gap-2">
          {newestFirst.map((h) => (
            <div key={h.id} className="rounded-lg border border-l-4 border-gray-200 border-l-green-400 bg-white p-3">
              <p className="text-base text-charcoal">
                {h.quantity} {RESOLUTION_LABELS[h.action].toLowerCase()}
              </p>
              <p className="text-sm text-gray-500">
                {placeLabel(h.locationId, h.subLocationId, h.bin, locationsById)}
                {h.eventId && eventsById.get(h.eventId) ? ` · from ${eventsById.get(h.eventId)!.name}` : ''}
                {' · reported '}
                {new Date(h.reportedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                {', resolved '}
                {new Date(h.resolvedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
              </p>
              {h.reportedNote && <p className="text-sm text-gray-600">Reported: “{h.reportedNote}”</p>}
              {h.resolvedNote && <p className="text-sm text-gray-600">Resolved: “{h.resolvedNote}”</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
