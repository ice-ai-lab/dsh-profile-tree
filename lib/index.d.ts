/**
 * Host half of the profile tree plugin: provide the read-only snapshot
 * service, answer the Client's RPC channel, and re-read profiles on demand.
 * The plugin is strictly read-only: it never writes a profile file and never
 * evaluates a `!!js` expression.
 * @module @deepseek-ai/dsh-profile-tree
 */
import "@deepseek-ai/cordis-plugin-loader";
import { PatchOptions } from "@deepseek-ai/cordis-plugin-include";
import { Context } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import "zod";
/**
 * Wire snapshot of one profile's plugin tree, shared by the Host collector and
 * the Client tree view. Values are JSON-shaped and validated at the RPC
 * boundary; neither face derives live Cordis objects from them.
 * @module @deepseek-ai/dsh-profile-tree/shared/snapshot
 */
/**
 * Lifecycle state of one entry's fiber, following `FiberState` plus the two
 * cases where no fiber exists. `unknown` means the Host could not read the
 * field; the Client renders it as unknown rather than guessing.
 */
type EntryRuntimeState = 'active' | 'pending' | 'loading' | 'failed' | 'disposed' | 'unloading' | 'disabled' | 'no-fiber' | 'unknown';
/**
 * One static or evaluated dynamic value. Static views never execute `!!js`
 * expressions; live views resolve them and flag the evaluation.
 */
interface SnapshotValue<T = unknown> {
  /** The value itself, or `undefined` when unreadable. */
  value?: T;
  /** `true` when the source wrote this slot as a `!!js` expression. */
  readonly dynamic: boolean;
  /** The raw expression text when `dynamic`, as written in the YAML. */
  readonly expression?: string;
}
/** The plugin module an entry asks the Loader to import. */
interface EntryModule {
  /** Configured module specifier, e.g. `@deepseek-ai/dsh-base`. */
  readonly name: string;
  /** Resolved manifest package name when the module resolves to a package. */
  readonly packageName?: string;
  /** Installed manifest version of the owning package when known. */
  readonly version?: string;
}
/**
 * A service one entry provides: the Cordis service name plus its runtime
 * identity. Live snapshots read `fiber.provisions`; static snapshots cannot
 * name provisions and leave the list empty.
 */
interface ProvidedService {
  /** Cordis service name. */
  readonly name: string;
}
/**
 * One dependency edge: which entry waits on which service, and what answered
 * it. Live snapshots resolve the providing fiber; static snapshots mark the
 * edge `unresolved` because composition alone cannot know who provides a
 * service.
 */
interface DependencyEdge {
  /** Required service name, as declared by `inject`. */
  readonly service: string;
  /**
   * How the dependency resolved. `satisfied` names the fiber that provides
   * it; `unsatisfied` means no provider answered; `unresolved` means the
   * snapshot had no runtime to ask.
   */
  readonly status: 'satisfied' | 'unsatisfied' | 'unresolved';
  /** Full entry id of the satisfying fiber when `satisfied`. */
  readonly provider?: string;
}
/** One node of a profile's plugin tree: an entry or a nested group. */
interface SnapshotNode {
  /** Tree-local entry id, `:`-joined for nested entries. */
  readonly id: string;
  /** Configured module; groups carry the `cordis:group` builtin name. */
  readonly module: EntryModule;
  /** True for `cordis:group` rows whose `config` holds the child list. */
  readonly group: boolean;
  /** Effective disabled state; groups are always enabled. */
  readonly disabled: boolean;
  /**
   * How the disabled flag is written. `inherited` means an owning entry is
   * disabled while this row's own flag is not set.
   */
  readonly disabledSource: 'own' | 'inherited' | 'none';
  /** Runtime state of the backing fiber. */
  readonly state: EntryRuntimeState;
  /** The row's `inject` declaration as written, keyed by service name. */
  readonly inject: Readonly<Record<string, SnapshotValue>>;
  /** Services this fiber provides; empty unless the live fiber is readable. */
  readonly provides: readonly ProvidedService[];
  /** Dependency edges this node waits on. */
  readonly dependsOn: readonly DependencyEdge[];
  /** Config summary, redacted and size-capped; `undefined` when absent. */
  readonly config?: SnapshotConfigSummary;
  /** First error message of a failed fiber; absent otherwise. */
  readonly error?: string;
  /** Child entries of a group row, in composed order. */
  readonly children?: readonly SnapshotNode[];
}
/**
 * Bounded config summary. The Host keeps the first `maxKeys` own keys with
 * primitive previews and counts the rest, so a large plugin config cannot
 * flood the RPC payload.
 */
interface SnapshotConfigSummary {
  /** Own top-level keys with a short primitive preview when the value is scalar. */
  readonly fields: readonly {
    readonly key: string;
    readonly preview?: string;
    readonly dynamic: boolean;
  }[];
  /** Number of own keys omitted after the cap. */
  readonly omittedKeys: number;
}
/** Where one tree's data came from. */
type SnapshotKind = 'live' | 'static';
/** Which profile owns the tree, and how it was produced. */
interface SnapshotProfile {
  /** Profile directory basename, e.g. `desktop`. */
  readonly name: string;
  /** How the tree was produced. */
  readonly kind: SnapshotKind;
  /** Absolute profile directory; the live profile repeats `profileContext.dir`. */
  readonly dir: string;
  /** True when this profile is the one serving the request. */
  readonly current: boolean;
  /** Ordered bundle names from `dsh.profile.bundles`; empty when unreadable. */
  readonly bundles: readonly string[];
  /** Why a static tree could not be composed; absent when it could. */
  readonly error?: string;
}
/** One profile's complete tree snapshot as the Client receives it. */
interface ProfileTreeSnapshot {
  /** Snapshot wire version; the Client rejects mismatches. */
  readonly schemaVersion: 1;
  /** Owning profile and provenance. */
  readonly profile: SnapshotProfile;
  /** Composed top-level entries in application order. */
  readonly roots: readonly SnapshotNode[];
  /** Entry count across the whole tree, used by the Client summary line. */
  readonly entryCount: number;
  /** Milliseconds the Host spent building this snapshot. */
  readonly buildMs: number;
}
/** The complete RPC response: every readable profile plus the reader state. */
interface ProfileTreeCatalog {
  /** Snapshot wire version; the Client rejects mismatches. */
  readonly schemaVersion: 1;
  /** Serving profile name from `profileContext`, or `unknown` outside a profile launch. */
  readonly currentProfile: string;
  /** One snapshot per readable profile directory, sorted by name; the current profile comes from live data. */
  readonly profiles: readonly ProfileTreeSnapshot[];
  /** Profile directories the Host skipped, with the reason. */
  readonly skipped: readonly {
    readonly name: string;
    readonly reason: string;
  }[];
}
/** One resolved bundle layer of a profile (structural view of `app-boot`'s `ProfileLayer`). */
interface ProfileLayer {
  /** The bundle's package name, as listed in `dsh.profile.bundles`. */
  readonly packageName: string;
  /** Absolute directory of the resolved bundle package. */
  readonly packageDir: string;
  /** Absolute paths of the bundle's patch files, in application order. */
  readonly patchPaths: readonly string[];
  /** The parsed patch lists of every file, concatenated in application order. */
  readonly patches: readonly PatchOptions[];
}
/** Authenticated RPC channel; a static one-word path keeps the route stable. */
export declare const PROFILE_TREE_CHANNEL = "/profile-tree";
/** Method that returns the complete catalog of profile snapshots. */
export declare const PROFILE_TREE_CATALOG = "catalog";
/** Method that returns one profile's snapshot, recomposed from current files. */
export declare const PROFILE_TREE_SNAPSHOT = "snapshot";
/** Cordis plugin name. */
export declare const name = "profile-tree";
/** Services the Host face waits for before answering requests. */
export declare const inject: readonly ["loader", "connection", "profileContext"];
/** Plugin configuration. */
export interface Config {
  /**
   * Maximum profile snapshots one `catalog` response carries. A host with
   * more profile directories reports the tail through `skipped`.
   */
  maxProfiles: number;
}
/** Runtime validation with defaults; a wrong value fails loud at load. */
export declare const Config: z<Config>;
declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Read-only profile tree snapshots for the Client sidebar. */
    profileTree: ProfileTreeService;
  }
}
/**
 * Read-only snapshot service. The service shape is the documented seam:
 * `catalog()` and `snapshot(name)` return validated wire values, and callers
 * never touch the Loader or the profile directories themselves.
 */
export declare class ProfileTreeService {
  private readonly ctx;
  private readonly config;
  constructor(ctx: Context, config: Config);
  /**
   * Build every readable profile's snapshot: the serving profile from live
   * Loader state, every other profile statically composed from its current
   * on-disk files.
   * @returns the complete catalog.
   */
  catalog(): ProfileTreeCatalog;
  /**
   * Build one profile's snapshot from its current on-disk files; the serving
   * profile answers from live Loader state instead.
   * @param profileName - profile directory basename.
   * @returns the snapshot.
   * @throws {ProfileTreeError} `PROFILE_TREE_NOT_FOUND` when the profile directory does not exist.
   * @throws {ProfileTreeError} `PROFILE_TREE_NO_PROFILE_CONTEXT` outside a profile launch.
   */
  snapshot(profileName: string): ProfileTreeSnapshot;
  /** The Harness home's profiles directory. */
  private profilesDir;
  /** The install anchor the profile loader resolves bundles against. */
  private installAnchor;
  /** Project the running Loader tree of the serving profile. */
  private liveSnapshot;
  /** Re-read one other profile's files and compose its static snapshot. */
  private staticSnapshot;
  /** Manifest version of one module's package, or `undefined` when unreadable. */
  private versionOf;
}
/**
 * A loaded profile, as `@deepseek-ai/dsh-app-boot`'s `loadProfileDirectory`
 * returns it. Declared structurally so this package compiles against any
 * compatible dsh release without a workspace dependency.
 */
export interface LoadedProfile {
  /** The profile name (its directory basename). */
  readonly name: string;
  /** Absolute profile directory. */
  readonly dir: string;
  /** Bundle layers in `dsh.profile.bundles` order. */
  readonly layers: readonly ProfileLayer[];
  /** Absolute path of the profile's own patch file. */
  readonly patchPath: string;
  /** The profile's own patches; empty when the file is absent. */
  readonly patches: readonly ProfileLayer['patches'][number][];
}
/**
 * Install the Host face: the service and the RPC channel. Registrations ride
 * the plugin's fiber, so unloading removes the channel with it.
 * @param ctx - plugin context carrying Loader, Connection, and profile facts.
 * @param input - validated plugin configuration.
 */
export declare function apply(ctx: Context, input: Config): Promise<void>;
export {};