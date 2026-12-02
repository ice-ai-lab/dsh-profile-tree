/**
 * Browser half of the profile tree plugin: register the right-sidebar tab
 * type, its body, and the catalog loader that talks to the Host service.
 * @module dsh-profile-tree/client
 */

import type { Context } from '@deepseek-ai/cordis'
/** The face of `ctx.connection` this plugin calls: one RPC channel request. */
interface ConnectionRpcFace {
  readonly rpc: {
    call(channel: string, endpoint: string, payload: unknown, signal: AbortSignal): Promise<{
      ok: true
      value: unknown
    } | {
      ok: false
      error: { message: string }
    }>
  }
}
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Panel, type PanelInjected } from './Panel.tsx'
import { createViewStore, type ViewState } from './store.ts'
import { dictionaries, NS } from './locales.ts'
import { PROFILE_TREE_CATALOG, PROFILE_TREE_CHANNEL, parseCatalog } from '../shared/protocol.ts'
import type { ProfileTreeCatalog } from '../shared/snapshot.ts'


/** Required browser services. */
export const inject = ['slots', 'locale', 'connection', 'sidebarRight', 'sidebarRightTabs'] as const

/** This package's tab-type identity, unique across every registration. */
export const TAB_ID = 'dsh-profile-tree'
/** The tab kind, also the `openTab` name. */
export const TAB_KIND = 'profile-tree'
/** Reserved hooks-compartment name the renderer binds to `useCatalog`. */
const CATALOG_HOOK = 'catalog'

/** Fetch one fresh catalog from the Host service. */
async function loadCatalog(connection: ConnectionRpcFace, signal: AbortSignal): Promise<ProfileTreeCatalog> {
  const result = await connection.rpc.call(PROFILE_TREE_CHANNEL, PROFILE_TREE_CATALOG, {}, signal)
  if (!result.ok) throw new Error(result.error.message)
  return parseCatalog(result.value)
}

/**
 * Register the locale dictionaries, the sidebar tab type, and its body.
 * Every registration rides the caller's fiber, so unloading the plugin
 * removes the tab with it.
 * @param ctx - client root context.
 */
export function apply(ctx: Context): void {
  const viewStore = createViewStore()
  if (ctx.get('connection') === undefined) {
    throw new Error('profile-tree client requires the connection service; enable it in this profile')
  }
  const t = ctx.locale.bind(NS)
  const connection = ctx.get('connection') as unknown as ConnectionRpcFace
  // One request lifetime per plugin instance: the loader refreshes while the
  // tab is mounted and stops in-flight calls when the plugin unloads.
  const lifecycle = new AbortController()
  ctx.effect(() => () => {
    lifecycle.abort()
  }, 'profile-tree: request lifetime')

  // The tab-agnostic catalog mirror; the tab body reads it through the
  // reserved hooks compartment and never sees the apply closure's services.
  const catalog: SnapshotStore<ProfileTreeCatalog | null> = createSnapshotStore<ProfileTreeCatalog | null>(null)

  /**
   * Load one catalog, publish it, and report progress on one view instance.
   * @param view - the tab body's current store instance, or `undefined` for
   *   the initial load no body observes yet.
   */
  const request = async (view: { setProgress: (loading: boolean, error: string | null) => void } | undefined): Promise<void> => {
    view?.setProgress(true, null)
    try {
      catalog.set(await loadCatalog(connection, lifecycle.signal))
      view?.setProgress(false, null)
    } catch (error) {
      // A failed refresh keeps the previous snapshot; the body shows its
      // stale-state hint through the error flag the store carries.
      view?.setProgress(false, t('refreshFailed'))
      console.error('profile-tree: catalog refresh failed', error)
    }
  }

  // register() returns the disposer; returning it from the effect body lets
  // the fiber remove the namespace when the plugin unloads.
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'profile-tree: dictionaries')
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: TAB_ID,
    kind: TAB_KIND,
    priority: 'extension',
    title: () => t('tab.title'),
    guide: [{
      id: 'open',
      order: 70,
      title: () => t('tab.title'),
      description: () => t('guide.description'),
    }],
  }), 'profile-tree: sidebar tab')

  ctx.effect(() => {
    void request(undefined)
    return () => {}
  }, 'profile-tree: initial catalog load')

  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: TAB_ID,
    locale: NS,
    store: viewStore,
    inject: (_sessionId: SessionId, actions): PanelInjected => ({
      // The baked actions carry the same instance the body reads, so a
      // refresh from any mount reports on the view that body shows.
      hooks: { [CATALOG_HOOK]: catalog },
      refresh: () => {
        void request({
          setProgress: (loading, error) => {
            actions.setLoading(loading)
            actions.setError(error)
          },
        })
      },
    }),
  }, Panel))
}

export { createViewStore }
export type { ViewState }
