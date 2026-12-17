import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useInventoryItems } from '../hooks/useInventoryItems'
import { useEvents } from '../hooks/useEvents'
import { useVenues } from '../hooks/useVenues'
import { useLocations } from '../hooks/useLocations'
import { usePermissions } from '../hooks/usePermissions'
import { MissingRecordRow } from '../components/inventory/MissingRecordRow'
import { Input, Select } from '../components/ui/Field'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { formatDate } from '../lib/datetime'
import { resolveMissing, returnPlace, type ResolveMode } from '../lib/missing'
import type { EventDoc, InventoryItem, MissingRecord } from '../types'

interface Entry {
  item: InventoryItem
  record: MissingRecord
}

const NO_EVENT = '__none__'

export function MissingPage() {
  const { items, loading, error, updateItem } = useInventoryItems()
  const { events } = useEvents()
  const { venues } = useVenues()
  const { locations } = useLocations()
  const { isAdminOrStaff } = usePermissions()
  const [eventFilter, setEventFilter] = useState('')
  const [search, setSearch] = useState('')

  const eventsById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])
  const venuesById = useMemo(() => new Map(venues.map((v) => [v.id, v])), [venues])
  const locationsById = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations])

  const all = useMemo(() => {
    const list: Entry[] = []
    for (const item of items) {
      for (const record of item.missingRecords ?? []) list.push({ item, record })
    }
    return list
  }, [items])

  const totalUnits = all.reduce((sum, e) => sum + e.record.quantity, 0)
  const itemCount = new Set(all.map((e) => e.item.id)).size

  const eventKey = (e: Entry) => (e.record.eventId && eventsById.has(e.record.eventId) ? e.record.eventId : NO_EVENT)

  // Only events that actually have something missing are offered in the filter.
  const eventOptions = useMemo(() => {
    const ids = new Set(all.map(eventKey))
    return [...ids].filter((id) => id !== NO_EVENT).map((id) => eventsById.get(id)!)
      .sort((a, b) => b.startAt.toMillis() - a.startAt.toMillis())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, eventsById])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter((e) => {
      if (eventFilter && eventKey(e) !== eventFilter) return false
      if (q && !e.item.name.toLowerCase().includes(q)) return false
      return true
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, eventFilter, search, eventsById])

  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>()
    for (const e of shown) {
      const key = eventKey(e)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(e)
    }
    return [...map.entries()]
      .map(([key, list]) => ({
        key,
        event: key === NO_EVENT ? undefined : (eventsById.get(key) as EventDoc),
        list: list.sort((a, b) => a.item.name.localeCompare(b.item.name)),
      }))
      .sort((a, b) => {
        if (!a.event) return 1
        if (!b.event) return -1
        return b.event.startAt.toMillis() - a.event.startAt.toMillis()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, eventsById])

  const handleResolve = async (item: InventoryItem, record: MissingRecord, mode: ResolveMode, quantity: number) => {
    await updateItem(item.id, resolveMissing(item, record.id, quantity, mode))
  }

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-xl font-semibold text-charcoal">Missing items</h1>
      <p className="mb-4 mt-1 text-base text-gray-600">
        {loading
          ? 'Loading…'
          : totalUnits === 0
            ? 'Nothing is reported missing.'
            : `${totalUnits} unit${totalUnits === 1 ? '' : 's'} missing across ${itemCount} item${itemCount === 1 ? '' : 's'}. Missing units can't be rented until they're found or replaced.`}
      </p>

      <ErrorNotice message={error} />

      {all.length > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input placeholder="Search by item name…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
            <option value="">All events</option>
            {eventOptions.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name} · {formatDate(ev.startAt)}
              </option>
            ))}
            {all.some((e) => eventKey(e) === NO_EVENT) && <option value={NO_EVENT}>No event recorded</option>}
          </Select>
        </div>
      )}

      {groups.length === 0 && all.length > 0 && <p className="text-base text-gray-500">No missing items match.</p>}

      <div className="flex flex-col gap-6">
        {groups.map((group) => (
          <section key={group.key}>
            <h2 className="mb-2 text-lg font-semibold text-charcoal">
              {group.event ? (
                <>
                  <Link to={`/events/${group.event.id}`} className="hover:underline">
                    {group.event.name}
                  </Link>
                  <span className="ml-2 text-base font-normal text-gray-500">
                    {venuesById.get(group.event.venueId)?.name ?? ''}
                    {venuesById.get(group.event.venueId) ? ' · ' : ''}
                    {formatDate(group.event.startAt)}
                  </span>
                </>
              ) : (
                'No event recorded'
              )}
            </h2>
            <div className="flex flex-col gap-2">
              {group.list.map(({ item, record }) => (
                <MissingRecordRow
                  key={record.id}
                  record={record}
                  itemName={item.name}
                  itemId={item.id}
                  returnTo={returnPlace(item, record, locationsById)}
                  event={group.event}
                  canEdit={isAdminOrStaff}
                  onResolve={(mode, qty) => handleResolve(item, record, mode, qty)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
