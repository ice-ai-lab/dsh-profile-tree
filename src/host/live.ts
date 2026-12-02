/**
 * Live collector: project the running Loader's entry tree and fiber states
 * into a {@link ProfileTreeSnapshot}. The collector reads only; it never
 * evaluates `!!js` expressions itself and never disposes anything.
 * @module dsh-profile-tree/host/live
 */

import type { Entry } from '@deepseek-ai/cordis-plugin-loader'
import { isJsExpr } from './js-expr.ts'
import type {
  DependencyEdge,
  EntryModule,
  EntryRuntimeState,
  ProvidedService,
  SnapshotConfigSummary,
  SnapshotNode,
  SnapshotProfile,
  SnapshotValue,
} from '../shared/snapshot.ts'

/** Upper bound on top-level config keys one node summarizes. */
const MAX_CONFIG_FIELDS = 32

/** A read-only view of the runtime facts one live entry exposes. */
export interface LiveEntry {
  /** `Entry` semantics the collector needs; a real `Entry` satisfies this. */
  readonly options: {
    readonly id?: unknown
    readonly name?: unknown
    readonly group?: unknown
    readonly disabled?: unknown
    readonly inject?: unknown
    readonly config?: unknown
  }
  /** Full entry id with parent prefixes, as `Entry.id` spells it. */
  readonly id: string
  /** Effective disabled state, including inheritance; may throw on `!!js`. */
  readonly disabled: () => boolean
  /** Backing fiber, or `undefined` before the first import. */
  readonly fiber: LiveFiber | undefined
  /** Child entries of a group row in configured order. */
  readonly children: readonly LiveEntry[]
}

/** The fiber facts the collector reads; real `Fiber` satisfies this. */
export interface LiveFiber {
  /** `FiberState` numeric value at snapshot time. */
  readonly state: number
  /** First error of a failed fiber. */
  readonly error?: unknown
  /** Injected dependency map: service name → intercept config. */
  readonly inject: Readonly<Record<string, unknown>>
  /** Service implementations this fiber provides. */
  readonly provisions: Iterable<{ readonly name: string }>
}

/** Which fiber the state of one entry came from, for the collector's tests. */
export type StateSource = 'fiber' | 'disabled' | 'no-fiber' | 'unknown'

/**
 * Map a numeric Cordis `FiberState` to its wire name. The numbers follow the
 * vendored enum order; an out-of-range value reads as `unknown`.
 * @param state - numeric fiber state.
 * @returns the wire state name.
 */
export function wireState(state: number): EntryRuntimeState {
  const names: readonly EntryRuntimeState[] = ['pending', 'loading', 'active', 'failed', 'disposed', 'unloading']
  return names[state] ?? 'unknown'
}

/** Summarize one config value into a bounded primitive preview. */
function preview(value: unknown): string | undefined {
  if (typeof value === 'string') return value.length > 120 ? `${value.slice(0, 117)}…` : value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value === null) return 'null'
  return undefined
}

/**
 * Summarize one config mapping without copying nested values. A `!!js`
 * expression node is flagged, never evaluated.
 * @param config - raw config value as written.
 * @returns the bounded summary, or `undefined` for a missing config.
 */
export function summarizeConfig(config: unknown): SnapshotConfigSummary | undefined {
  if (config === undefined || config === null) return undefined
  if (typeof config !== 'object' || Array.isArray(config)) {
    const text = preview(config)
    return { fields: text === undefined ? [] : [{ key: '(value)', preview: text, dynamic: false }], omittedKeys: 0 }
  }
  const keys = Object.keys(config as Record<string, unknown>)
  const fields = keys.slice(0, MAX_CONFIG_FIELDS).map((key) => {
    const raw: unknown = (config as Record<string, unknown>)[key]
    return { key, preview: preview(raw), dynamic: isJsExpr(raw) }
  })
  return { fields, omittedKeys: Math.max(0, keys.length - fields.length) }
}

/** Wrap one `inject` declaration value into its wire form without evaluation. */
function injectValue(raw: unknown): SnapshotValue {
  if (isJsExpr(raw)) return { dynamic: true, expression: raw.__jsExpr }
  return { dynamic: false, value: raw }
}

/** Build the dependency edges one fiber's inject map declares. */
function dependencyEdges(inject: Readonly<Record<string, unknown>>, providers: Map<string, string>): DependencyEdge[] {
  return Object.keys(inject).map((service) => {
    const provider = providers.get(service)
    return provider === undefined
      ? { service, status: 'unsatisfied' as const }
      : { service, status: 'satisfied' as const, provider }
  })
}

/** Read the provision names one live fiber exposes. */
function provisionsOf(fiber: LiveFiber): ProvidedService[] {
  const names: ProvidedService[] = []
  const seen = new Set<string>()
  for (const impl of fiber.provisions) {
    if (typeof impl?.name !== 'string' || seen.has(impl.name)) continue
    seen.add(impl.name)
    names.push({ name: impl.name })
  }
  return names
}

/** Compose the module identity of one entry, reading package facts when given. */
function moduleOf(entry: LiveEntry, versionOf: (name: string) => string | undefined): EntryModule {
  const name = typeof entry.options.name === 'string' ? entry.options.name : 'unknown'
  return { name, version: versionOf(name) }
}

/**
 * Project one live entry and its subtree into a wire node. A disabled flag
 * that throws (a `!!js` expression over an unavailable service) reads as
 * disabled with an unknown evaluation rather than failing the snapshot.
 * @param entry - live entry to project.
 * @param providers - service name → owning entry id, resolved before walking.
 * @param versionOf - package-version lookup for module names.
 * @param inherited - whether an owning entry is already disabled.
 * @returns the wire node with its children.
 */
export function projectNode(
  entry: LiveEntry,
  providers: Map<string, string>,
  versionOf: (name: string) => string | undefined,
  inherited: boolean,
): SnapshotNode {
  let ownDisabled = false
  try {
    ownDisabled = entry.disabled()
  } catch (error) {
    // The live view never evaluates `!!js`; a throwing disabled flag shows as
    // disabled-own instead of failing the whole snapshot.
    void error
    ownDisabled = true
  }
  const disabled = ownDisabled || inherited
  const fiber = entry.fiber
  const state: EntryRuntimeState = disabled
    ? 'disabled'
    : fiber === undefined
      ? 'no-fiber'
      : wireState(fiber.state)
  // Cordis `Inject` is either a service-name array or a name → intercept-config
  // record; normalize the array form so edges never read a numeric index.
  const rawInject = entry.options.inject
  const inject: Readonly<Record<string, unknown>> =
    rawInject === null || rawInject === undefined || isJsExpr(rawInject)
      ? {}
      : Array.isArray(rawInject)
        ? Object.fromEntries(rawInject.filter(key => typeof key === 'string').map(key => [key, true]))
        : typeof rawInject === 'object'
          ? rawInject as Readonly<Record<string, unknown>>
          : {}
  const provides = fiber === undefined || disabled ? [] : provisionsOf(fiber)
  const group = entry.options.group === true
  const declaredInject: Readonly<Record<string, unknown>> = inject
  return {
    id: entry.id,
    module: moduleOf(entry, versionOf),
    group,
    disabled,
    disabledSource: ownDisabled ? 'own' : inherited ? 'inherited' : 'none',
    state,
    inject: Object.fromEntries(Object.keys(declaredInject).map(key => [key, injectValue(declaredInject[key])])),
    provides,
    dependsOn: fiber === undefined || disabled ? [] : dependencyEdges(inject, providers),
    config: summarizeConfig(entry.options.config),
    // FiberState.FAILED is 3 in the vendored enum order.
    ...(fiber !== undefined && fiber.state === 3 && fiber.error !== undefined
      ? { error: fiber.error instanceof Error ? fiber.error.message : String(fiber.error) }
      : {}),
    children: group && entry.children.length > 0
      ? entry.children.map(child => projectNode(child, providers, versionOf, disabled))
      : undefined,
  }
}

/** A read-only view of the running Loader tree. */
export interface LiveTree {
  /** Root entries in configured order. */
  readonly roots: readonly LiveEntry[]
}

/**
 * Collect the service → providing-entry map one walk pass ahead of the tree
 * projection, so dependency edges can name their provider.
 * @param tree - live tree to scan.
 * @returns service name → full entry id of the active fiber providing it.
 */
export function collectProviders(tree: LiveTree): Map<string, string> {
  const providers = new Map<string, string>()
  const walk = (entries: readonly LiveEntry[]): void => {
    for (const entry of entries) {
      const fiber = entry.fiber
      // FiberState.ACTIVE is 2 in the vendored enum order.
      if (fiber !== undefined && fiber.state === 2) {
        for (const impl of fiber.provisions) {
          if (typeof impl?.name === 'string' && !providers.has(impl.name)) providers.set(impl.name, entry.id)
        }
      }
      if (entry.children.length > 0) walk(entry.children)
    }
  }
  walk(tree.roots)
  return providers
}

/**
 * Project one live tree into wire nodes.
 * @param tree - live tree to project.
 * @param versionOf - package-version lookup for module names.
 * @returns the wire roots in configured order.
 */
export function projectLiveTree(tree: LiveTree, versionOf: (name: string) => string | undefined = () => undefined): SnapshotNode[] {
  const providers = collectProviders(tree)
  return tree.roots.map(entry => projectNode(entry, providers, versionOf, false))
}

/** Count the entries of a wire tree, groups included. */
export function countEntries(nodes: readonly SnapshotNode[]): number {
  return nodes.reduce((total, node) => total + 1 + (node.children === undefined ? 0 : countEntries(node.children)), 0)
}

/** Adapt a real Loader `Entry` to the collector's read-only view. */
export function asLiveEntry(entry: Entry): LiveEntry {
  const group = entry.options.group === true
  const self: LiveEntry = {
    options: entry.options,
    get id() { return entry.id },
    disabled: () => entry.disabled,
    get fiber() { return entry.fiber },
    children: group && entry.subgroup?.tree === entry.parent.tree
      ? entry.subgroup.data
        .map(options => entry.subgroup?.tree.store[options.id])
        .filter((child): child is Entry => child !== undefined && child.parent === entry.subgroup)
        .map(asLiveEntry)
      : [],
  }
  return self
}
