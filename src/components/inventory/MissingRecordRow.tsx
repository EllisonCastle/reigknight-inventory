import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'
import type { EventDoc, MissingRecord, MissingResolution } from '../../types'

interface MissingRecordRowProps {
  record: MissingRecord
  /** Where the units go back to, already worded (Location › Sub-location · Bin). */
  returnTo: string
  event?: EventDoc
  /** Only shown on the Missing page, where the row isn't already under its item. */
  itemName?: string
  itemId?: string
  canEdit: boolean
  onResolve: (action: MissingResolution, quantity: number, note: string) => Promise<void>
}

/** One batch of missing units: what, how many, where it goes back, and the ways to close it out. */
export function MissingRecordRow({ record, returnTo, event, itemName, itemId, canEdit, onResolve }: MissingRecordRowProps) {
  const [open, setOpen] = useState(false)
  const [quantity, setQuantity] = useState(String(record.quantity))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (action: MissingResolution) => {
    const qty = Number(quantity) || 0
    if (qty < 1 || qty > record.quantity) {
      setError(`Enter a number from 1 to ${record.quantity}.`)
      return
    }
    if (action === 'removed' && !confirm(`Remove ${qty} from inventory for good? Your total quantity goes down by ${qty}.`)) return
    setBusy(true)
    setError('')
    try {
      await onResolve(action, qty, note)
      setOpen(false)
      setNote('')
      setQuantity(String(Math.max(1, record.quantity - qty)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border border-l-4 border-gray-200 border-l-red-500 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-base font-medium text-charcoal">
            {record.quantity} missing
            {itemName && (
              <>
                {' · '}
                {itemId ? (
                  <Link to={`/inventory/${itemId}`} className="hover:underline">
                    {itemName}
                  </Link>
                ) : (
                  itemName
                )}
              </>
            )}
          </p>
          <p className="text-base text-charcoal">
            <span className="text-sm text-gray-500">Put back in: </span>
            {returnTo}
          </p>
          <p className="text-sm text-gray-500">
            {event ? (
              <>
                From{' '}
                <Link to={`/events/${event.id}`} className="hover:underline">
                  {event.name}
                </Link>
              </>
            ) : record.eventId ? (
              'From a deleted event'
            ) : (
              'No event recorded'
            )}
            {' · reported '}
            {new Date(record.reportedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
          </p>
          {record.note && <p className="text-sm text-gray-600">“{record.note}”</p>}
        </div>
        {canEdit && !open && (
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
            Resolve
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-3 border-t border-gray-100 pt-3">
          <div className="mb-2 flex items-center gap-2">
            <label className="text-sm text-gray-600" htmlFor={`qty-${record.id}`}>
              How many?
            </label>
            <div className="w-24">
              <Input
                id={`qty-${record.id}`}
                type="number"
                inputMode="numeric"
                min={1}
                max={record.quantity}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <span className="text-sm text-gray-500">of {record.quantity}</span>
          </div>
          <div className="mb-2">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (optional) — e.g. found behind the stage"
              aria-label="Note (optional)"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} onClick={() => run('found')}>
              Found — put back
            </Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => run('replaced')}>
              Replaced with new
            </Button>
            <Button type="button" variant="danger" disabled={busy} onClick={() => run('removed')}>
              Not coming back
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
          {error && <p className="mt-2 text-base text-red-600">{error}</p>}
        </div>
      )}
    </div>
  )
}
