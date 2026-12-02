/**
 * Browser half of the profile tree plugin: register the right-sidebar tab
 * type, its body, the left-sidebar panel entry, the main-panel page that the
 * entry opens, and the catalog loader that talks to the Host service.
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
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Panel, type PanelInjected } from './Panel.tsx'
import { Page } from './Page.tsx'
import { ProfileTreePanelIcon } from './PanelIcon.tsx'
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
/** The main-panel identity shared by the sidebar entry and the `main` slot occupant. */
export const PANEL_ID = 'dsh-profile-tree' as MainPanelId
/**
 * Sidebar row order. dsh-context (Context insight) sits at 20; this entry
 * renders directly beside it.
 */
const PANEL_ORDER = 21
/** Reserved hooks-compartment name the renderer binds to `useCatalog`. */
const CATALOG_HOOK = 'catalog'

/** Fetch one fresh catalog from the Host service. */
async function loadCatalog(connection: ConnectionRpcFace, signal: AbortSignal): Promise<ProfileTreeCatalog> {
  const result = await connection.rpc.call(PROFILE_TREE_CHANNEL, PROFILE_TREE_CATALOG, {}, signal)
  if (!result.ok) throw new Error(result.error.message)
  return parseCatalog(result.value)
}

/**
 * Register the locale dictionaries, the sidebar tab type, its body, the
 * left-sidebar panel entry with the main-panel page it opens, and the shared
 * catalog loader. Every registration rides the caller's fiber, so unloading
 * the plugin removes them all with it.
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
  // tab or page is mounted and stops in-flight calls when the plugin unloads.
  const lifecycle = new AbortController()
  ctx.effect(() => () => {
    lifecycle.abort()
  }, 'profile-tree: request lifetime')

  // The tab-agnostic catalog mirror; the tab body and the main page read it
  // through the reserved hooks compartment and never see the apply closure's
  // services.
  const catalog: SnapshotStore<ProfileTreeCatalog | null> = createSnapshotStore<ProfileTreeCatalog | null>(null)

  /**
   * Load one catalog, publish it, and report progress on one view instance.
   * @param view - the mounted body's current store instance, or `undefined`
   *   for the initial load no body observes yet.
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

  /**
   * The baked view store the page registration reuses: one navigation-level
   * instance shared by every mount, like the tab's registration.
   */
  const pageInstance = viewStore.create()
  const pageStore = { ...viewStore, create: () => pageInstance }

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

  // The left-sidebar panel entry: the row beside dsh-context's, opening the
  // visualized trees page in the main column.
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: PANEL_ORDER,
    label: () => t('panel.title'),
    locale: NS,
  }, ProfileTreePanelIcon)), 'profile-tree: sidebar panel entry')

  // The page the sidebar entry opens: one `main` cell keyed by the panel id.
  // A non-`conversation` main key receives no Session binding: the inject
  // factory takes the baked actions alone.
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    store: pageStore,
    inject: (actions): PanelInjected => ({
      // The baked actions carry the same instance the page reads, so a
      // refresh from any mount reports on the view that page shows.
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
  }, Page)), 'profile-tree: main panel page')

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
