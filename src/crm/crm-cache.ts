/**
 * A tiny persisted snapshot store for CRM board reads.
 *
 * React Query keeps data in memory only, so a full page reload always started
 * the pipeline board from an empty state and the user waited for the network
 * before seeing anything. Seeding a query with the last good response — and
 * marking it stale so a background refetch runs immediately — makes the board
 * paint instantly while fresh data arrives behind it.
 *
 * The snapshot is intentionally best-effort: quota errors, disabled storage and
 * corrupt payloads are all treated as "no snapshot" rather than surfaced.
 */

const STORAGE_PREFIX = "experthub:crm:snapshot:v2:"

/** Snapshots older than this are ignored, so nobody sees week-old figures. */
const MAX_SNAPSHOT_AGE_MS = 60 * 60 * 1000

/**
 * Upper bound on a single serialized snapshot. Large boards would otherwise
 * consume the whole origin quota and start evicting other app state.
 */
const MAX_SNAPSHOT_BYTES = 1_500_000

type Snapshot<T> = { data: T; updatedAt: number }

const storage = (): Storage | null => {
  try {
    if (typeof window === "undefined") return null
    return window.localStorage
  } catch {
    // Storage access throws in private modes and sandboxed iframes.
    return null
  }
}

const currentUserScope = () => {
  if (typeof document === "undefined") return "anonymous"
  const match = document.cookie.match(/(?:^|; )user_id=([^;]*)/)
  return match ? decodeURIComponent(match[1]) : "anonymous"
}

const keyFor = (parts: Array<string | undefined>) =>
  `${STORAGE_PREFIX}${currentUserScope()}|${parts.map((part) => String(part ?? "")).join("|")}`

export function readCrmSnapshot<T>(parts: Array<string | undefined>): Snapshot<T> | null {
  const store = storage()
  if (!store) return null

  try {
    const raw = store.getItem(keyFor(parts))
    if (!raw) return null

    const parsed = JSON.parse(raw) as Snapshot<T>
    const updatedAt = Number(parsed?.updatedAt || 0)
    if (!updatedAt || typeof parsed?.data === "undefined") return null
    if (Date.now() - updatedAt > MAX_SNAPSHOT_AGE_MS) {
      store.removeItem(keyFor(parts))
      return null
    }

    return { data: parsed.data, updatedAt }
  } catch {
    return null
  }
}

export function writeCrmSnapshot<T>(parts: Array<string | undefined>, data: T): void {
  const store = storage()
  if (!store) return

  try {
    const serialized = JSON.stringify({ data, updatedAt: Date.now() })
    if (serialized.length > MAX_SNAPSHOT_BYTES) return
    store.setItem(keyFor(parts), serialized)
  } catch {
    // Out of quota or serialization cycle: the snapshot is an optimization,
    // never a correctness requirement.
  }
}

export function clearCrmSnapshots(orgId?: string): void {
  const store = storage()
  if (!store) return

  try {
    const needle = orgId ? String(orgId) : ""
    for (let index = store.length - 1; index >= 0; index -= 1) {
      const key = store.key(index)
      if (!key || !key.startsWith(STORAGE_PREFIX)) continue
      if (needle && !key.includes(needle)) continue
      store.removeItem(key)
    }
  } catch {
    // Ignore: clearing is opportunistic.
  }
}
