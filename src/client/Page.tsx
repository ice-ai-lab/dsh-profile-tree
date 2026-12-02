/**
 * Main-panel page: every local profile rendered as a visualized plugin tree.
 * Each profile is one card; inside, the entry tree draws as an indented node
 * ladder whose parent→child links are SVG bezier connectors, and every node
 * carries its state dot, module name, provides badges, and dependency edges.
 * A detail rail shows the selected entry's config/inject/provides facts.
 * @module dsh-profile-tree/Page
 */

import { useId, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Tag, Button, StateDot, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives'
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime, PropsLocale, InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PropsStore } from '@deepseek-ai/dsh-client-store'
import type { ProfileTreeCatalog, ProfileTreeSnapshot, SnapshotNode } from '../shared/snapshot.ts'
import { snapshotOf, type TreeFilter, type ViewState } from './store.ts'
import { flatten, linksOf, ROW } from './tree-geometry.ts'
import css from './page.module.css'

/** Injected commands and data sources, shared with the sidebar tab body. */
export interface PageInjected {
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

/** Full props of the main-panel page, derived from the framework shares. */
export type PageProps =
  PropsRuntime<'main'> &
  PropsLocale<'profileTree'> &
  PropsStore<ReturnType<typeof import('./store.ts').createViewStore>> &
  InjectFace<PageInjected>

/** Map a wire state to the shared state-dot semantic. */
function dotState(state: SnapshotNode['state']): StateDotState {
  if (state === 'active') return 'done'
  if (state === 'failed') return 'error'
  if (state === 'pending' || state === 'loading' || state === 'unloading') return 'ongoing'
  return 'idle'
}

/** One profile card: header with provenance badges and the visualized tree. */
function TreeCard({ snapshot, t, filter, onSelect, selectedId }: {
  snapshot: ProfileTreeSnapshot
  t: PageProps['t']
  filter: TreeFilter
  onSelect: (node: SnapshotNode) => void
  selectedId: string | null
}): ReactNode {
  const rows = useMemo(() => flatten(snapshot.roots, filter), [snapshot, filter])
  const links = useMemo(() => linksOf(rows), [rows])
  const [open, setOpen] = useState(true)
  const width = Math.max(
    ...rows.map(row => row.depth * ROW.indent + 460 + row.node.module.name.length * 2),
    640,
  )
  const height = Math.max(rows.length * (ROW.height + ROW.gap), ROW.height)
  return (
    <section className={css.card} data-live={snapshot.profile.current || undefined}>
      <header className={css.cardHead}>
        <button type="button" className={css.cardTitleRow} aria-expanded={open}
          onClick={() => { setOpen(value => !value) }}>
          <span className={css.cardChevron}>{open ? '▾' : '▸'}</span>
          <span className={css.cardGlyph} data-kind={snapshot.profile.kind} />
          <h2 className={css.cardTitle}>{snapshot.profile.name}</h2>
        </button>
        <span className={css.cardMeta}>
          {snapshot.profile.current && <Tag tone="info">{t('profile.current')}</Tag>}
          <Tag tone={snapshot.profile.kind === 'live' ? 'success' : 'neutral'}>
            {snapshot.profile.kind === 'live' ? t('profile.live') : t('profile.static')}
          </Tag>
          <span className={css.cardCount}>{t('summary.entries', { count: snapshot.entryCount })}</span>
        </span>
      </header>
      {snapshot.profile.error !== undefined && (
        <p className={css.cardError}>{snapshot.profile.error}</p>
      )}
      {open && (
        <div className={css.cardBody}>
          {snapshot.profile.bundles.length > 0 && (
            <p className={css.cardBundles}>{t('profile.bundles')}: {snapshot.profile.bundles.join(' · ')}</p>
          )}
          {rows.length === 0
            ? <p className={css.empty}>{t('profile.empty')}</p>
            : (
              <div className={css.treeViewport}>
                <svg className={css.linkLayer} width={width} height={height} aria-hidden="true">
                  {links.map(link => (
                    <path key={link.key} className={css.link}
                      d={`M ${link.x1} ${link.y1} C ${link.x1 + 12} ${link.y1}, ${link.x2 - 12} ${link.y2}, ${link.x2} ${link.y2}`} />
                  ))}
                </svg>
                <ol className={css.rows} style={{ minHeight: height }}>
                  {rows.map(({ node, depth }) => (
                    <li key={node.id} style={{ paddingInlineStart: depth * ROW.indent }}>
                      <button type="button" className={css.node} data-state={node.state}
                        data-selected={selectedId === node.id || undefined}
                        onClick={() => { onSelect(node) }}>
                        <StateDot state={dotState(node.state)} size={10} />
                        <span className={css.nodeId}>{node.id}</span>
                        <span className={css.nodeModule}>{node.module.name}</span>
                        {node.module.version !== undefined && (
                          <span className={css.nodeVersion}>{node.module.version}</span>
                        )}
                        {node.disabled && node.disabledSource === 'inherited' && (
                          <Tag tone="neutral">{t('node.disabledInherited')}</Tag>
                        )}
                        {node.disabled && node.disabledSource === 'own' && (
                          <Tag tone="warning">{t('state.disabled')}</Tag>
                        )}
                        {node.state === 'failed' && <Tag tone="danger">{t('state.failed')}</Tag>}
                        {node.provides.map(service => (
                          <Tag key={service.name} tone="success">{service.name}</Tag>
                        ))}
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
                    </li>
                  ))}
                </ol>
              </div>
            )}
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
 * The main-panel page: filter control, refresh, one tree card per profile,
 * and the selected entry's detail rail.
 * @param props - the framework shares; every value arrives through them.
 * @returns the rendered page.
 */
export function Page({ useStore, actions, t, useCatalog, refresh }: PageProps): ReactNode {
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
  const filters = useMemo(() => ([
    { value: 'all', label: t('filter.all') },
    { value: 'active', label: t('filter.active') },
    { value: 'disabled', label: t('filter.disabled') },
    { value: 'failed', label: t('filter.failed') },
  ]), [t])
  return (
    <div className={css.page}>
      <header className={css.header}>
        <div className={css.headerText}>
          <h1 className={css.title}>{t('page.title')}</h1>
          <p className={css.subtitle}>{t('page.subtitle')}</p>
        </div>
        <div className={css.headerControls}>
          <SegmentedControl id={filterId} options={filters} value={state.filter}
            label={t('filter.all')}
            onChange={value => { actions.setFilter(value as TreeFilter) }} />
          <Button variant="outline" size="sm" onClick={refresh} disabled={state.loading}>
            {state.loading ? t('refreshing') : t('refresh')}
          </Button>
        </div>
      </header>
      {state.error !== null && <p className={css.error}>{state.error}</p>}
      {catalog === null && !state.loading && <p className={css.empty}>{t('loadFailed')}</p>}
      {catalog !== null && catalog.profiles.length === 0 && <p className={css.empty}>{t('profile.empty')}</p>}
      {catalog !== null && catalog.skipped.length > 0 && (
        <p className={css.skipped}>{t('profile.skipped', { count: catalog.skipped.length })}</p>
      )}
      <div className={css.grid}>
        {catalog?.profiles.map(snapshot => (
          <TreeCard key={snapshot.profile.name} snapshot={snapshot} t={t} filter={state.filter}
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
