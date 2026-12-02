/**
 * Pure layout geometry for the visualized tree page: flattening a snapshot
 * into drawable rows and computing the SVG connector coordinates between
 * parent and child rows. Kept React-free so the geometry is unit-testable.
 * @module dsh-profile-tree/client/tree-geometry
 */

import type { SnapshotNode } from '../shared/snapshot.ts'
import type { TreeFilter } from './store.ts'
import { nodeVisible } from './store.ts'

/** Horizontal geometry of one visualized tree row, in pixels. */
export const ROW = {
  /** Indent per depth level. */
  indent: 22,
  /** Row height, kept stable so connectors compute on fixed metrics. */
  height: 26,
  /** Gap between sibling rows. */
  gap: 2,
  /** Left inset of the node chip from its indent origin. */
  chipInset: 10,
} as const

/**
 * Flattened row of the visualized tree: a node plus its computed vertical
 * position, so the SVG connector layer can link parents to children.
 */
export interface FlatRow {
  node: SnapshotNode
  depth: number
  /** Absolute row index among visible rows, 0-based. */
  index: number
  /** Pixel top of the row center inside the tree viewport. */
  top: number
}

/**
 * Flatten one profile's snapshot into drawable rows, respecting the filter.
 * The filter is the only visibility reducer — the page visualizes whole trees.
 * @param roots - snapshot roots in order.
 * @param filter - active tree filter.
 * @returns the drawable rows with computed positions.
 */
export function flatten(roots: readonly SnapshotNode[], filter: TreeFilter): FlatRow[] {
  const rows: FlatRow[] = []
  const walk = (nodes: readonly SnapshotNode[], depth: number): void => {
    for (const node of nodes) {
      if (!nodeVisible(node, filter)) continue
      rows.push({ node, depth, index: rows.length, top: 0 })
      if (node.children !== undefined && node.children.length > 0) walk(node.children, depth + 1)
    }
  }
  walk(roots, 0)
  for (const row of rows) row.top = row.index * (ROW.height + ROW.gap) + ROW.height / 2
  return rows
}

/** One connector between a parent row and a child row, in viewport pixels. */
export interface Link {
  key: string
  /** Start x: the parent's dot x center. */
  x1: number
  /** Start y: the parent's dot y center. */
  y1: number
  /** End x: the child's chip left edge. */
  x2: number
  /** End y: the child's chip center. */
  y2: number
}

/**
 * Compute the connector geometry between visible rows. A connector leaves the
 * parent node's dot, runs right then bends down into the child's chip.
 * `:`-joined ids carry the parent prefix, so no extra state is needed.
 * @param rows - flattened rows of one tree.
 * @returns connectors with absolute viewport coordinates.
 */
export function linksOf(rows: readonly FlatRow[]): Link[] {
  const links: Link[] = []
  const byId = new Map(rows.map(row => [row.node.id, row] as const))
  const parentId = (id: string): string | undefined => {
    const at = id.lastIndexOf(':')
    return at === -1 ? undefined : id.slice(0, at)
  }
  for (const row of rows) {
    const parent = parentId(row.node.id)
    if (parent === undefined) continue
    const parentRow = byId.get(parent)
    if (parentRow === undefined) continue
    const x1 = parentRow.depth * ROW.indent + ROW.chipInset - 6
    links.push({
      key: `${parent}->${row.node.id}`,
      x1,
      y1: parentRow.top,
      x2: row.depth * ROW.indent + 2,
      y2: row.top,
    })
  }
  return links
}
