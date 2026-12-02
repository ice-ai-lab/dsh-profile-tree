import { defineStore } from '@deepseek-ai/dsh-client-store'
import type { EngineStoreHandle } from '@deepseek-ai/dsh-client-store'
import type { EntryRuntimeState, ProfileTreeCatalog, ProfileTreeSnapshot, SnapshotNode } from '../shared/snapshot.ts'

/** Which entries the tree shows, independent of the snapshot data. */
export type TreeFilter = 'all' | 'active' | 'disabled' | 'failed'

/** Browser-local viewing state shared across the tab's remounts. */
export interface ViewState {
  /** Selected entry id within the expanded profile, for the detail panel. */
  selected: { readonly profile: string; readonly id: string } | null
  /** Row filter applied to every tree. */
  filter: TreeFilter
  /** True while a catalog request is in flight. */
  loading: boolean
  /** Last load failure message; `null` when the last load succeeded. */
  error: string | null
}

/**
 * Session-scoped viewing state, owned and instantiated by slot registration.
 * @returns a handle that creates independent session views.
 */
export function createViewStore(): EngineStoreHandle<ViewState, {
  setLoading: (state: ViewState, loading: boolean) => void
  setError: (state: ViewState, error: string | null) => void
  select: (state: ViewState, selection: ViewState['selected']) => void
  setFilter: (state: ViewState, filter: TreeFilter) => void
}> {
  return defineStore({
    init: (): ViewState => ({
      selected: null,
      filter: 'all',
      loading: false,
      error: null,
    }),
    actions: {
      setLoading(state, loading) { state.loading = loading },
      setError(state, error) { state.error = error },
      select(state, selection) { state.selected = selection },
      setFilter(state, filter) { state.filter = filter },
    },
  })
}

/** Find one profile's snapshot in the loaded catalog. */
export function snapshotOf(catalog: ProfileTreeCatalog | null, profile: string | null): ProfileTreeSnapshot | null {
  if (catalog === null || profile === null) return null
  return catalog.profiles.find(entry => entry.profile.name === profile) ?? null
}

/** Whether one wire node passes the active filter. */
export function matchesFilter(state: EntryRuntimeState, filter: TreeFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'active') return state === 'active'
  if (filter === 'disabled') return state === 'disabled'
  return state === 'failed'
}

/**
 * Keep the ancestors of a matching node visible: a node passes when it
 * matches or any descendant does, so filtering never hides a subtree's path.
 * @param node - wire node to test.
 * @param filter - the active filter.
 * @returns whether the node or one of its descendants matches.
 */
export function nodeVisible(node: SnapshotNode, filter: TreeFilter): boolean {
  if (matchesFilter(node.state, filter)) return true
  return (node.children ?? []).some(child => nodeVisible(child, filter))
}
