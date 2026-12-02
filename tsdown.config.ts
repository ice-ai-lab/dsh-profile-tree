/** Build the dsh-profile-tree Host and browser entry points, self-contained. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { transform } from 'lightningcss'
import { defineConfig, type UserConfig } from 'tsdown'

const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
  name: string
  version: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  dsh?: { client?: { external?: unknown } }
}

// The frozen browser module table the shell seeds before any plugin bundle loads.
// The bundle must leave these specifiers to the injected `require`.
const PLATFORM_MODULES = [
  'react', 'react/jsx-runtime', 'react-dom',
  '@deepseek-ai/cordis',
  'zod',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
]

const productionExternals = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
  ...Object.keys(pkg.optionalDependencies ?? {}),
])
const escapeSpecifier = (name: string): string => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const isProductionDependency = (specifier: string): boolean =>
  [...productionExternals].some(name => new RegExp(`^${escapeSpecifier(name)}(/|$)`).test(specifier))

const requested = new Set([...PLATFORM_MODULES, ...(pkg.dsh?.client?.external as readonly string[] ?? [])])
const isRequested = (specifier: string): boolean => requested.has(specifier)
const NODE_ENV = process.env.NODE_ENV ?? 'production'
const WATCH = process.env.DSH_PROFILE_TREE_WATCH === '1'

const OUTPUT_COMMENTS = { legal: true, annotation: false, jsdoc: false } as const

/** CSS modules compile into a style-injection module; the tag id keys on the package name. */
const cssModulesChannel = {
  name: 'dsh-profile-tree-css-modules',
  resolveId(source: string, importer: string | undefined): string | null {
    if (!source.endsWith('.module.css')) return null
    return `\0dsh-profile-tree-css:${importer === undefined ? source : new URL(source, `file://${importer}`).pathname}.mjs`
  },
  async load(this: { addWatchFile(file: string): void }, virtualId: string): Promise<string | null> {
    if (!virtualId.startsWith('\0dsh-profile-tree-css:')) return null
    const fileId = virtualId.slice('\0dsh-profile-tree-css:'.length, -'.mjs'.length)
    this.addWatchFile(fileId)
    const source = await import('node:fs/promises').then(mod => mod.readFile(fileId))
    const { code, exports } = transform({ filename: fileId, code: source, cssModules: { pattern: '[hash]_[local]' }, minify: true })
    const classMap: Record<string, string> = {}
    for (const [local, exp] of Object.entries(exports ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      classMap[local] = exp.name
    }
    const lines = [
      `const css = ${JSON.stringify(code.toString())};`,
      `const tagId = ${JSON.stringify(`${pkg.name}/${fileId.split('/').pop()}`)};`,
      'if (typeof document !== \'undefined\' && document.querySelector(\'style[data-plugin-css=\' + JSON.stringify(tagId) + \']\') === null) {',
      '  const tag = document.createElement(\'style\');',
      `  tag.dataset.plugin = ${JSON.stringify(pkg.name)};`,
      '  tag.dataset.pluginCss = tagId;',
      '  tag.textContent = css;',
      '  document.head.appendChild(tag);',
      '}',
      classMap === undefined || Object.keys(classMap).length === 0 ? 'export {};' : `export default ${JSON.stringify(classMap)};`,
    ]
    return lines.join('\n')
  },
}

export default defineConfig([
  {
    name: pkg.name,
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: ['esm'],
    platform: 'node',
    target: 'es2024',
    fixedExtension: false,
    dts: !WATCH,
    sourcemap: false,
    clean: false,
    deps: {
      neverBundle: isProductionDependency,
      alwaysBundle: (specifier: string) => !specifier.startsWith('node:') && !isProductionDependency(specifier),
    },
    outputOptions: { comments: OUTPUT_COMMENTS },
  },
  {
    name: `${pkg.name}/client`,
    entry: { client: 'src/client/index.ts' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    target: 'es2024',
    dts: false,
    sourcemap: false,
    clean: false,
    minify: !WATCH ? { compress: false, mangle: false } : false,
    deps: {
      neverBundle: isRequested,
      alwaysBundle: (specifier: string) => !isRequested(specifier),
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify(NODE_ENV),
      'import.meta.env.MODE': JSON.stringify(NODE_ENV),
      'import.meta.env': JSON.stringify({ MODE: NODE_ENV }),
    },
    plugins: [cssModulesChannel],
    outputOptions: {
      comments: OUTPUT_COMMENTS,
      entryFileNames: 'client.js',
      // The closure-factory handoff every `dsh.client` package's ./client export must use.
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => {`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: 'return module.exports; } });',
    },
  },
] satisfies UserConfig[])
