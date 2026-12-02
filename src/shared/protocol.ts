/**
 * Wire protocol of the profile-tree RPC channel: the channel name, method
 * names, and the Zod schemas that validate both sides of the boundary. The
 * Host parses every request payload and shapes every response through these
 * schemas; the Client validates the response the same way.
 * @module @deepseek-ai/dsh-profile-tree/shared/protocol
 */

import { z } from 'zod'
import type { ProfileTreeCatalog, ProfileTreeSnapshot, SnapshotConfigSummary, SnapshotNode } from './snapshot.ts'

/** Authenticated RPC channel; a static one-word path keeps the route stable. */
export const PROFILE_TREE_CHANNEL = '/profile-tree'

/** Method that returns the complete catalog of profile snapshots. */
export const PROFILE_TREE_CATALOG = 'catalog'

/** Method that returns one profile's snapshot, recomposed from current files. */
export const PROFILE_TREE_SNAPSHOT = 'snapshot'

/** Strict schema for the `catalog` request; the method takes no arguments. */
export const catalogRequestSchema = z.object({}).strict()

/** Strict schema for the `snapshot` request: one profile directory name. */
export const snapshotRequestSchema = z.object({
  profile: z.string().min(1).max(128),
}).strict()

/** Profile name accepted by both sides: a directory basename, never a path. */
export const profileNameSchema = z.string().min(1).max(128).regex(/^[^/\\]+$/u, 'profile name must not contain path separators')

const dynamicValueShape = { dynamic: z.boolean(), expression: z.string().max(4_096).optional() } as const

const configSummarySchema = z.object({
  fields: z.array(z.object({ key: z.string().max(256), preview: z.string().max(256).optional(), dynamic: z.boolean() })).max(64),
  omittedKeys: z.number().int().min(0),
}) satisfies z.ZodType<SnapshotConfigSummary>

const nodeSchema: z.ZodType<SnapshotNode> = z.lazy(() => z.object({
  id: z.string().max(1_024),
  module: z.object({
    name: z.string().max(1_024),
    packageName: z.string().max(512).optional(),
    version: z.string().max(128).optional(),
  }),
  group: z.boolean(),
  disabled: z.boolean(),
  disabledSource: z.enum(['own', 'inherited', 'none']),
  state: z.enum(['active', 'pending', 'loading', 'failed', 'disposed', 'unloading', 'disabled', 'no-fiber', 'unknown']),
  inject: z.record(z.string().max(256), z.object(dynamicValueShape).strict()),
  provides: z.array(z.object({ name: z.string().max(256) })).max(256),
  dependsOn: z.array(z.object({
    service: z.string().max(256),
    status: z.enum(['satisfied', 'unsatisfied', 'unresolved']),
    provider: z.string().max(1_024).optional(),
  })).max(256),
  config: configSummarySchema.optional(),
  error: z.string().max(8_192).optional(),
  children: z.array(nodeSchema).max(512).optional(),
}))

const snapshotSchema = z.object({
  schemaVersion: z.literal(1),
  profile: z.object({
    name: profileNameSchema,
    kind: z.enum(['live', 'static']),
    dir: z.string().max(1_024),
    current: z.boolean(),
    bundles: z.array(z.string().max(512)).max(256),
    error: z.string().max(8_192).optional(),
  }),
  roots: z.array(nodeSchema).max(512),
  entryCount: z.number().int().min(0),
  buildMs: z.number().min(0),
}) satisfies z.ZodType<ProfileTreeSnapshot>

/** Validated Host response for both methods. */
export const catalogSchema = z.object({
  schemaVersion: z.literal(1),
  currentProfile: z.string().max(128),
  profiles: z.array(snapshotSchema).max(256),
  skipped: z.array(z.object({ name: profileNameSchema, reason: z.string().max(8_192) })).max(256),
}) satisfies z.ZodType<ProfileTreeCatalog>

/** Validate one `catalog` request payload. */
export function parseCatalogRequest(payload: unknown): z.infer<typeof catalogRequestSchema> {
  return catalogRequestSchema.parse(payload)
}

/** Validate one `snapshot` request payload. */
export function parseSnapshotRequest(payload: unknown): z.infer<typeof snapshotRequestSchema> {
  return snapshotRequestSchema.parse(payload)
}

/** Validate the Host's response before the Client renders it. */
export function parseCatalog(payload: unknown): ProfileTreeCatalog {
  return catalogSchema.parse(payload)
}
