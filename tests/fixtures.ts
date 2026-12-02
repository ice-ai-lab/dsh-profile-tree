/** Shared snapshot fixtures for the profile-tree suites. */

import type { ProfileTreeCatalog, ProfileTreeSnapshot } from '../src/shared/snapshot.ts'

/** One live profile with one active entry, one disabled group, and one failed entry. */
export function catalogOf(): ProfileTreeCatalog {
  return {
    schemaVersion: 1,
    currentProfile: 'desktop',
    skipped: [],
    profiles: [
      {
        schemaVersion: 1,
        profile: { name: 'desktop', kind: 'live', dir: '/home/me/.dsh/profiles/desktop', current: true, bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'] },
        entryCount: 4,
        buildMs: 3,
        roots: [
          {
            id: 'tools',
            module: { name: '@deepseek-ai/dsh-tools' },
            group: false,
            disabled: false,
            disabledSource: 'none',
            state: 'active',
            inject: {},
            provides: [{ name: 'tools' }],
            dependsOn: [],
            config: { fields: [{ key: 'timeoutMs', preview: '30000', dynamic: false }], omittedKeys: 0 },
          },
          {
            id: 'group',
            module: { name: 'cordis:group' },
            group: true,
            disabled: true,
            disabledSource: 'own',
            state: 'disabled',
            inject: {},
            provides: [],
            dependsOn: [],
            children: [
              {
                id: 'group:child',
                module: { name: '@deepseek-ai/dsh-child' },
                group: false,
                disabled: true,
                disabledSource: 'inherited',
                state: 'disabled',
                inject: {},
                provides: [],
                dependsOn: [],
              },
            ],
          },
          {
            id: 'broken',
            module: { name: '@deepseek-ai/dsh-broken' },
            group: false,
            disabled: false,
            disabledSource: 'none',
            state: 'failed',
            inject: { tools: { dynamic: false, value: true } },
            provides: [],
            dependsOn: [{ service: 'tools', status: 'satisfied', provider: 'tools' }],
            error: 'invalid config: missing api key',
          },
        ],
      },
      {
        schemaVersion: 1,
        profile: { name: 'web', kind: 'static', dir: '/home/me/.dsh/profiles/web', current: false, bundles: ['@deepseek-ai/dsh-base'] },
        entryCount: 1,
        buildMs: 1,
        roots: [
          {
            id: 'ui-theme',
            module: { name: '@deepseek-ai/dsh-client-ui-theme' },
            group: false,
            disabled: false,
            disabledSource: 'none',
            state: 'no-fiber',
            inject: {},
            provides: [],
            dependsOn: [],
            config: { fields: [{ key: 'preference', preview: undefined, dynamic: true }], omittedKeys: 0 },
          },
        ],
      },
    ],
  }
}

/** Narrow one catalog entry for tests that only need one profile snapshot. */
export function profileOf(catalog: ProfileTreeCatalog, name: string): ProfileTreeSnapshot | null {
  return catalog.profiles.find(entry => entry.profile.name === name) ?? null
}
