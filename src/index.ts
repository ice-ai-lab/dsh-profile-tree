/**
 * Host half of the profile tree plugin: provide the read-only snapshot
 * service, answer the Client's RPC channel, and re-read profiles on demand.
 * The plugin is strictly read-only: it never writes a profile file and never
 * evaluates a `!!js` expression.
 * @module @deepseek-ai/dsh-profile-tree
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-client-connection'
import { loadProfileDirectory } from '@deepseek-ai/dsh-app-boot'
import { asLiveEntry, countEntries, projectLiveTree } from './host/live.ts'
import { composeStaticProfile, listProfileDirectories, type StaticProfileSource } from './host/static.ts'
import type { ProfileTreeCatalog, ProfileTreeSnapshot } from './shared/snapshot.ts'
import { PROFILE_TREE_CATALOG, PROFILE_TREE_CHANNEL, PROFILE_TREE_SNAPSHOT, parseCatalogRequest, parseSnapshotRequest } from './shared/protocol.ts'
import { ProfileTreeError } from './error.ts'

/** Cordis plugin name. */
export const name = 'profile-tree'

/** Services the Host face waits for before answering requests. */
export const inject = ['loader', 'connection', 'profileContext'] as const

/** Plugin configuration. */
export interface Config {
  /**
   * Maximum profile snapshots one `catalog` response carries. A host with
   * more profile directories reports the tail through `skipped`.
   */
  maxProfiles: number
}

/** Runtime validation with defaults; a wrong value fails loud at load. */
export const Config: z<Config> = z.object({
  maxProfiles: z.number().step(1).min(1).max(256).default(64),
}).default({})

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Read-only profile tree snapshots for the Client sidebar. */
    profileTree: ProfileTreeService
  }
}

/** Directory name under the Harness home that holds every profile. */
const PROFILES_DIR = 'profiles'

/**
 * Read-only snapshot service. The service shape is the documented seam:
 * `catalog()` and `snapshot(name)` return validated wire values, and callers
 * never touch the Loader or the profile directories themselves.
 */
export class ProfileTreeService {
  constructor(
    private readonly ctx: Context,
    private readonly config: Config,
  ) {}

  /**
   * Build every readable profile's snapshot: the serving profile from live
   * Loader state, every other profile statically composed from its current
   * on-disk files.
   * @returns the complete catalog.
   */
  catalog(): ProfileTreeCatalog {
    const current = this.ctx.profileContext
    if (current === undefined) {
      throw new ProfileTreeError('profile-tree requires a profile launch; no profile context is available', 'PROFILE_TREE_NO_PROFILE_CONTEXT')
    }
    const { names, skipped } = listProfileDirectories(this.profilesDir())
    const snapshots: ProfileTreeSnapshot[] = []
    const skip = [...skipped]
    for (const profileName of names) {
      if (snapshots.length >= this.config.maxProfiles) {
        skip.push({ name: profileName, reason: 'profile exceeds the configured maxProfiles response cap' })
        continue
      }
      snapshots.push(profileName === current.name ? this.liveSnapshot(profileName) : this.staticSnapshot(profileName, false))
    }
    return {
      schemaVersion: 1,
      currentProfile: current.name,
      profiles: snapshots,
      skipped: skip,
    }
  }

  /**
   * Build one profile's snapshot from its current on-disk files; the serving
   * profile answers from live Loader state instead.
   * @param profileName - profile directory basename.
   * @returns the snapshot.
   * @throws {ProfileTreeError} `PROFILE_TREE_NOT_FOUND` when the profile directory does not exist.
   * @throws {ProfileTreeError} `PROFILE_TREE_NO_PROFILE_CONTEXT` outside a profile launch.
   */
  snapshot(profileName: string): ProfileTreeSnapshot {
    const current = this.ctx.profileContext
    if (current === undefined) {
      throw new ProfileTreeError('profile-tree requires a profile launch; no profile context is available', 'PROFILE_TREE_NO_PROFILE_CONTEXT')
    }
    if (profileName === current.name) return this.liveSnapshot(profileName)
    if (!existsSync(join(this.profilesDir(), profileName, 'package.json'))) {
      throw new ProfileTreeError(`profile ${JSON.stringify(profileName)} does not exist under the Harness home`, 'PROFILE_TREE_NOT_FOUND')
    }
    return this.staticSnapshot(profileName, false)
  }

  /** The Harness home's profiles directory. */
  private profilesDir(): string {
    const home = this.ctx.profileContext?.home
    if (home === undefined) {
      throw new ProfileTreeError('profile-tree requires a profile launch; no Harness home is available', 'PROFILE_TREE_NO_PROFILE_CONTEXT')
    }
    return join(home, PROFILES_DIR)
  }

  /** The install anchor the profile loader resolves bundles against. */
  private installAnchor(): string {
    const anchor = this.ctx.profileContext?.installAnchor
    if (anchor === undefined) {
      throw new ProfileTreeError('profile-tree requires a profile launch; no install anchor is available', 'PROFILE_TREE_NO_PROFILE_CONTEXT')
    }
    return anchor
  }

  /** Project the running Loader tree of the serving profile. */
  private liveSnapshot(profileName: string): ProfileTreeSnapshot {
    const started = Date.now()
    const current = this.ctx.profileContext
    const roots = projectLiveTree(
      { roots: [...this.ctx.loader.entries()].map(asLiveEntry) },
      moduleName => this.versionOf(moduleName),
    )
    return {
      schemaVersion: 1,
      profile: {
        name: profileName,
        kind: 'live',
        dir: current?.dir ?? '',
        current: true,
        bundles: [...(current?.startedBundles ?? [])],
      },
      roots,
      entryCount: countEntries(roots),
      buildMs: Date.now() - started,
    }
  }

  /** Re-read one other profile's files and compose its static snapshot. */
  private staticSnapshot(profileName: string, current: boolean): ProfileTreeSnapshot {
    const started = Date.now()
    const dir = join(this.profilesDir(), profileName)
    const profile = loadProfileDirectory('dsh', dir, this.installAnchor())
    const composition = composeStaticProfile(asStaticSource(profileName, profile), current)
    return {
      schemaVersion: 1,
      profile: composition.profile,
      roots: composition.roots,
      entryCount: composition.entryCount,
      buildMs: Date.now() - started,
    }
  }

  /** Manifest version of one module's package, or `undefined` when unreadable. */
  private versionOf(moduleName: string): string | undefined {
    const base = this.ctx.profileContext?.dir
    if (base === undefined) return undefined
    try {
      return this.ctx.get('pluginPackages')?.packageOf(moduleName, base)?.version
    } catch (error) {
      // A missing or damaged manifest must not fail the snapshot; the version
      // renders as unknown in the Client.
      void error
      return undefined
    }
  }
}

/**
 * A loaded profile, as `@deepseek-ai/dsh-app-boot`'s `loadProfileDirectory`
 * returns it. Declared structurally so this package compiles against any
 * compatible dsh release without a workspace dependency.
 */
export interface LoadedProfile {
  /** The profile name (its directory basename). */
  readonly name: string
  /** Absolute profile directory. */
  readonly dir: string
  /** Bundle layers in `dsh.profile.bundles` order. */
  readonly layers: readonly import('./host/static.ts').ProfileLayer[]
  /** Absolute path of the profile's own patch file. */
  readonly patchPath: string
  /** The profile's own patches; empty when the file is absent. */
  readonly patches: readonly import('./host/static.ts').ProfileLayer['patches'][number][]
}

/** Adapt an already-loaded profile to the composer's source view. */
function asStaticSource(name: string, profile: LoadedProfile): StaticProfileSource {
  let manifest: StaticProfileSource['manifest']
  try {
    // The manifest was already parsed by the profile loader; read it back as
    // plain JSON data without executing any of its content.
    const parsed: unknown = JSON.parse(readFileSync(join(profile.dir, 'package.json'), 'utf8'))
    if (typeof parsed === 'object' && parsed !== null && 'dsh' in parsed) {
      manifest = parsed as StaticProfileSource['manifest']
    }
  } catch (error) {
    // A manifest the profile loader already accepted stays optional here; a
    // missing or unreadable file only clears the bundle list. The loader's
    // diagnostics already own the failure report.
    void error
  }
  return { name, dir: profile.dir, manifest, layers: profile.layers, patches: profile.patches }
}

/**
 * Install the Host face: the service and the RPC channel. Registrations ride
 * the plugin's fiber, so unloading removes the channel with it.
 * @param ctx - plugin context carrying Loader, Connection, and profile facts.
 * @param input - validated plugin configuration.
 */
export async function apply(ctx: Context, input: Config): Promise<void> {
  const config = Config(input)
  const service = new ProfileTreeService(ctx, config)
  ctx.reflect.provide('profileTree', service)
  ctx.inject(['connection'], (scope) => {
    scope.connection.rpc.handle(PROFILE_TREE_CHANNEL, async (method, payload, signal) => {
      signal.throwIfAborted()
      try {
        if (method === PROFILE_TREE_CATALOG) {
          parseCatalogRequest(payload)
          return { ok: true as const, value: service.catalog() }
        }
        if (method === PROFILE_TREE_SNAPSHOT) {
          const request = parseSnapshotRequest(payload)
          return { ok: true as const, value: service.snapshot(request.profile) }
        }
        return {
          ok: false as const,
          error: { code: 'profile-tree/unknown-method', message: `unknown method ${JSON.stringify(method)}`, details: {} },
        }
      } catch (error: unknown) {
        if (signal.aborted) throw error
        return {
          ok: false as const,
          error: {
            code: 'profile-tree/request-failed',
            message: error instanceof Error ? error.message : 'profile tree request failed',
            details: {},
          },
        }
      }
    })
  })
}

export { PROFILE_TREE_CHANNEL, PROFILE_TREE_CATALOG, PROFILE_TREE_SNAPSHOT }
