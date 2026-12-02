/**
 * Static composer: rebuild another profile's entry tree from its manifest and
 * patch files without executing anything. `!!js` nodes stay marked as
 * dynamically evaluated; no expression ever runs.
 * @module @deepseek-ai/dsh-profile-tree/host/static
 */

import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import { applyEntryPatches, type PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import type { SnapshotNode, SnapshotProfile } from '../shared/snapshot.ts'
import { countEntries, projectNode, type LiveEntry, type LiveFiber } from './live.ts'

/** One resolved bundle layer of a profile (structural view of `app-boot`'s `ProfileLayer`). */
export interface ProfileLayer {
  /** The bundle's package name, as listed in `dsh.profile.bundles`. */
  readonly packageName: string
  /** Absolute directory of the resolved bundle package. */
  readonly packageDir: string
  /** Absolute paths of the bundle's patch files, in application order. */
  readonly patchPaths: readonly string[]
  /** The parsed patch lists of every file, concatenated in application order. */
  readonly patches: readonly PatchOptions[]
}

/** A read-only view of one profile's on-disk composition facts. */
export interface StaticProfileSource {
  /** Profile directory basename. */
  readonly name: string
  /** Absolute profile directory. */
  readonly dir: string
  /**
   * Parsed profile manifest as plain JSON data, or `undefined` when the
   * directory holds none. The caller reads the file; the composer never
   * executes its content.
   */
  readonly manifest?: { readonly dsh?: { readonly profile?: { readonly bundles?: readonly string[] } } }
  /** Bundle layers of this profile in application order, already parsed. */
  readonly layers: readonly ProfileLayer[]
  /** The profile's own patch list, already parsed. */
  readonly patches: readonly PatchOptions[]
}

/** The composition result for one statically examined profile. */
export interface StaticComposition {
  /** Profile facts for the wire snapshot. */
  readonly profile: SnapshotProfile
  /** Composed top-level entries in application order. */
  readonly roots: SnapshotNode[]
  /** Entry count across the whole tree. */
  readonly entryCount: number
}

/** A static entry: options only, no fiber, no runtime. */
class StaticEntry implements LiveEntry {
  readonly children: readonly LiveEntry[]
  readonly options: EntryOptions

  constructor(options: EntryOptions) {
    this.options = options
    this.children = options.group === true && Array.isArray(options.config)
      ? (options.config as EntryOptions[]).map(child => new StaticEntry(child))
      : []
  }

  get id(): string {
    return typeof this.options.id === 'string' ? this.options.id : ''
  }

  disabled(): boolean {
    // The static view never evaluates `!!js`: only the literal boolean counts.
    return this.options.disabled === true
  }

  get fiber(): LiveFiber | undefined {
    return undefined
  }
}

/** List readable profile directories under the Harness home. */
export function listProfileDirectories(profilesDir: string): { names: string[]; skipped: { name: string; reason: string }[] } {
  if (!existsSync(profilesDir)) return { names: [], skipped: [] }
  const names: string[] = []
  const skipped: { name: string; reason: string }[] = []
  for (const item of readdirSync(profilesDir, { withFileTypes: true })) {
    if (!item.isDirectory()) continue
    if (item.name === 'node_modules' || item.name.startsWith('.')) continue
    if (!existsSync(join(profilesDir, item.name, 'package.json'))) {
      skipped.push({ name: item.name, reason: 'directory holds no package.json manifest' })
      continue
    }
    names.push(item.name)
  }
  return { names: names.sort((left, right) => left.localeCompare(right)), skipped }
}

/**
 * Compose one profile's patch layers into its effective entry list, the same
 * single `applyEntryPatches` call the boot include makes. The caller supplies
 * already-parsed patches; the composer never reads or evaluates a YAML file
 * itself beyond what the caller handed over.
 * @param source - the profile's manifest and loaded layers.
 * @returns the composed top-level entry options.
 */
export function composeStaticEntries(source: StaticProfileSource): EntryOptions[] {
  const layers: PatchOptions[][] = [
    ...source.layers.map(layer => [...layer.patches]),
    [...source.patches],
  ]
  return applyEntryPatches([], structuredClone(layers.flat()), () => {}).data
}

/** Synthetic root id that scopes the top-level walk without colliding with row ids. */
const STATIC_ROOT_ID = '__profile-tree-root__'

/**
 * Project one statically composed profile into its wire snapshot. Groups
 * nest as subtrees; `!!js` values stay flagged as dynamically evaluated;
 * every runtime field reads `no-fiber` because nothing runs.
 * @param source - the profile's manifest and loaded layers.
 * @param current - whether this profile is the one serving the request.
 * @returns the composition, with the failure recorded on `profile.error` when
 *   composition throws.
 */
export function composeStaticProfile(source: StaticProfileSource, current: boolean): StaticComposition {
  const bundles = source.manifest?.dsh?.profile?.bundles ?? []
  const profile: SnapshotProfile = {
    name: source.name,
    kind: 'static',
    dir: source.dir,
    current,
    bundles: [...bundles],
  }
  try {
    const entries = composeStaticEntries(source)
    // A synthetic group root scopes the walk and its children become the
    // wire roots; static views have no runtime, so the provider map stays
    // empty and every inject edge reads `unresolved`.
    const root = projectNode(
      new StaticEntry({ id: STATIC_ROOT_ID, name: 'cordis:group', group: true, config: entries }),
      new Map(),
      () => undefined,
      false,
    )
    const roots: SnapshotNode[] = [...(root.children ?? [])]
    return { profile, roots, entryCount: countEntries(roots) }
  } catch (error) {
    return {
      profile: { ...profile, error: error instanceof Error ? error.message : String(error) },
      roots: [],
      entryCount: 0,
    }
  }
}
