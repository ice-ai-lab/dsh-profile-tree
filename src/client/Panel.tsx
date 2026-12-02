/** Right-sidebar tab body: profile list, per-profile trees, filters, and details. */

import { useId, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Tag, Button, StateDot, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime, PropsLocale, InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PropsStore } from '@deepseek-ai/dsh-client-store'
import type { ProfileTreeCatalog, ProfileTreeSnapshot, SnapshotNode } from '../shared/snapshot.ts'
import { nodeVisible, snapshotOf, type TreeFilter } from './store.ts'
import css from './panel.module.css'

/** Injected commands and data sources. */
export interface PanelInjected {
  /** Latest catalog, updated by the plugin's apply closure. */
  hooks: {
    catalog: {
      getSnapshot(): ProfileTreeCatalog | null
      subscribe(listener: () => void): () => void
    }
  }
  /** Request a fresh catalog from the Host. */
  refresh: () => void
}

/** Full props of the sidebar tab body, derived from the five framework shares. */
export type PanelProps =
  PropsRuntime<'sidebar.right.pane.tab'> &
  PropsLocale<'profileTree'> &
  PropsStore<ReturnType<typeof import('./store.ts').createViewStore>> &
  InjectFace<PanelInjected>

/** Map a wire state to the shared state-dot semantic. */
function dotState(state: SnapshotNode['state']): StateDotState {
  if (state === 'active') return 'done'
  if (state === 'failed') return 'error'
  if (state === 'pending' || state === 'loading' || state === 'unloading') return 'ongoing'
  return 'idle'
}

/** One tree row: chevron, state dot, id and module, and dependency badges. */
function TreeRow({ node, depth, t, filter, onSelect, selectedId }: {
  node: SnapshotNode
  depth: number
  t: PanelProps['t']
  filter: TreeFilter
  onSelect: (node: SnapshotNode) => void
  selectedId: string | null
}): ReactNode {
  const [open, setOpen] = useState(depth === 0)
  const childNodes = node.children ?? []
  const visibleChildren = childNodes.filter(child => nodeVisible(child, filter))
  const expandable = visibleChildren.length > 0
  return (
    <div className={css.row} style={{ paddingInlineStart: depth * 14 }}>
      <div className={css.rowLine} data-state={node.state} data-selected={selectedId === node.id || undefined}>
        <button type="button" className={css.expand} aria-expanded={open}
          disabled={!expandable}
          onClick={() => { setOpen(value => !value) }}>
          {expandable ? (open ? '−' : '+') : '·'}
        </button>
        <StateDot state={dotState(node.state)} size={10} />
        <button type="button" className={css.rowMain} onClick={() => { onSelect(node) }}>
          <span className={css.rowId}>{node.id}</span>
          <span className={css.rowModule}>{node.module.name}</span>
          {node.module.version !== undefined && <span className={css.rowVersion}>{node.module.version}</span>}
          {node.disabled && node.disabledSource === 'inherited' && <Tag tone="neutral">{t('node.disabledInherited')}</Tag>}
          {node.disabled && node.disabledSource === 'own' && <Tag tone="warning">{t('state.disabled')}</Tag>}
          {node.state === 'failed' && <Tag tone="danger">{t('state.failed')}</Tag>}
          {node.provides.map(service => <Tag key={service.name} tone="success">{service.name}</Tag>)}
          {node.dependsOn.map(edge => (
            <span key={edge.service} className={css.depEdge}
              title={edge.status === 'satisfied' && edge.provider !== undefined
                ? t('node.satisfiedBy', { provider: edge.provider })
                : edge.status === 'unsatisfied' ? t('node.unsatisfied') : t('node.unresolved')}>
              <Tag tone={edge.status === 'satisfied' ? 'outline' : 'warning'}>
                {t('node.waitsFor', { service: edge.service })}
              </Tag>
            </span>
          ))}
        </button>
      </div>
      {open && expandable && (
        <div className={css.children}>
          {visibleChildren.map(child => (
            <TreeRow key={child.id} node={child} depth={depth + 1} t={t} filter={filter} onSelect={onSelect} selectedId={selectedId} />
          ))}
        </div>
      )}
    </div>
  )
}

/** One profile's collapsible tree block. */
function ProfileBlock({ snapshot, t, filter, onSelect, selectedId, defaultOpen }: {
  snapshot: ProfileTreeSnapshot
  t: PanelProps['t']
  filter: TreeFilter
  onSelect: (node: SnapshotNode) => void
  selectedId: string | null
  defaultOpen: boolean
}): ReactNode {
  const [open, setOpen] = useState(defaultOpen)
  const visibleRoots = snapshot.roots.filter(root => nodeVisible(root, filter))
  return (
    <section className={css.profile}>
      <div className={css.profileHead}>
        <button type="button" className={css.profileHeadRow} aria-expanded={open}
          onClick={() => { setOpen(value => !value) }}>
          <span className={css.profileChevron}>{open ? '▾' : '▸'}</span>
          <span className={css.profileGlyph} data-kind={snapshot.profile.kind} />
          <span className={css.profileName}>{snapshot.profile.name}</span>
        </button>
        <span className={css.profileMeta}>
          {snapshot.profile.current && <Tag tone="info">{t('profile.current')}</Tag>}
          <Tag tone={snapshot.profile.kind === 'live' ? 'success' : 'neutral'}>
            {snapshot.profile.kind === 'live' ? t('profile.live') : t('profile.static')}
          </Tag>
          <span className={css.profileCount}>{t('summary.entries', { count: snapshot.entryCount })}</span>
        </span>
      </div>
      {open && (
        <div className={css.profileBody}>
          {snapshot.profile.error !== undefined && <p className={css.profileError}>{snapshot.profile.error}</p>}
          {snapshot.profile.bundles.length > 0 && (
            <p className={css.profileBundles}>{t('profile.bundles')}: {snapshot.profile.bundles.join(', ')}</p>
          )}
          {visibleRoots.length === 0
            ? <p className={css.empty}>{t('profile.empty')}</p>
            : visibleRoots.map(root => (
              <TreeRow key={root.id} node={root} depth={0} t={t} filter={filter} onSelect={onSelect} selectedId={selectedId} />
            ))}
        </div>
      )}
    </section>
  )
}

/** Find one selected node by id inside one profile's snapshot. */
function findNode(nodes: readonly SnapshotNode[], id: string): SnapshotNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const child = node.children === undefined ? null : findNode(node.children, id)
    if (child !== null) return child
  }
  return null
}

/**
 * The tab body: filter control, refresh button, profile blocks, and the
 * selected entry's detail panel.
 * @param props - the five framework shares; every value arrives through them.
 * @returns the rendered panel.
 */
export function Panel({ useStore, actions, t, useCatalog, refresh }: PanelProps): ReactNode {
  const filterId = useId()
  const state = useStore(value => value)
  const catalog = useCatalog(value => value)
  const selected = state.selected
  const selectedSnapshot = useMemo(
    () => snapshotOf(catalog, selected?.profile ?? null),
    [catalog, selected],
  )
  const selectedNode = selected !== null && selectedSnapshot !== null
    ? findNode(selectedSnapshot.roots, selected.id)
    : null
  // Default-open follows the profile the loader expanded first; the collapse
  // toggles in ProfileBlock stay component-local.
  const expandedName = useMemo(() => catalog?.profiles.find(profile => profile.profile.current)?.profile.name
    ?? catalog?.profiles[0]?.profile.name
    ?? null, [catalog])
  const filters = useMemo(() => ([
    { value: 'all', label: t('filter.all') },
    { value: 'active', label: t('filter.active') },
    { value: 'disabled', label: t('filter.disabled') },
    { value: 'failed', label: t('filter.failed') },
  ]), [t])
  return (
    <div className={css.panel}>
      <header className={css.header}>
        <SegmentedControl id={filterId} options={filters} value={state.filter}
          label={t('filter.all')}
          onChange={value => { actions.setFilter(value as TreeFilter) }} />
        <Button variant="outline" size="sm" onClick={refresh} disabled={state.loading}>
          {state.loading ? t('refreshing') : t('refresh')}
        </Button>
      </header>
      {state.error !== null && <p className={css.error}>{state.error}</p>}
      {catalog === null && !state.loading && <p className={css.empty}>{t('loadFailed')}</p>}
      {catalog !== null && catalog.profiles.length === 0 && <p className={css.empty}>{t('profile.empty')}</p>}
      {catalog !== null && catalog.skipped.length > 0 && (
        <p className={css.skipped}>{t('profile.skipped', { count: catalog.skipped.length })}</p>
      )}
      <div className={css.profiles}>
        {catalog?.profiles.map(snapshot => (
          <ProfileBlock key={snapshot.profile.name} snapshot={snapshot} t={t} filter={state.filter}
            defaultOpen={snapshot.profile.name === expandedName}
            onSelect={node => { actions.select({ profile: snapshot.profile.name, id: node.id }) }}
            selectedId={selected?.profile === snapshot.profile.name ? selected.id : null} />
        ))}
      </div>
      {selectedNode !== null && (
        <aside className={css.detail}>
          <header className={css.detailHeader}>
            <h3 className={css.detailTitle}>{t('detail.title')}: {selectedNode.id}</h3>
            <Button variant="ghost" size="sm" aria-label={t('detail.close')}
              onClick={() => { actions.select(null) }}>×</Button>
          </header>
          <dl className={css.detailBody}>
            <dt>{t('node.config')}</dt>
            <dd>
              {selectedNode.config === undefined
                ? t('unknown')
                : selectedNode.config.fields.map(field => (
                  <div key={field.key} className={css.configField}>
                    <code>{field.key}</code>
                    {field.dynamic && <Tag tone="warning">{t('node.configDynamic')}</Tag>}
                    {field.preview !== undefined && <span className={css.configPreview}>{field.preview}</span>}
                  </div>
                ))}
              {selectedNode.config !== undefined && selectedNode.config.omittedKeys > 0 && (
                <div className={css.configOmitted}>{t('node.configOmitted', { count: selectedNode.config.omittedKeys })}</div>
              )}
            </dd>
            <dt>{t('node.inject')}</dt>
            <dd>
              {Object.keys(selectedNode.inject).length === 0
                ? t('unknown')
                : Object.entries(selectedNode.inject).map(([service, value]) => (
                  <div key={service} className={css.configField}>
                    <code>{service}</code>
                    {value.dynamic && <Tag tone="warning">{t('node.configDynamic')}</Tag>}
                  </div>
                ))}
            </dd>
            <dt>{t('node.provides')}</dt>
            <dd>{selectedNode.provides.length === 0 ? t('unknown') : selectedNode.provides.map(p => p.name).join(', ')}</dd>
            {selectedNode.error !== undefined && (
              <>
                <dt>{t('node.error')}</dt>
                <dd><code className={css.errorText}>{selectedNode.error}</code></dd>
              </>
            )}
          </dl>
        </aside>
      )}
    </div>
  )
}
