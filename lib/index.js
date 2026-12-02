import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import z from "@deepseek-ai/schemastery";
import { loadProfileDirectory } from "@deepseek-ai/dsh-app-boot";
import { applyEntryPatches } from "@deepseek-ai/cordis-plugin-include";
import { z as z$1 } from "zod";
// src/host/js-expr.ts
function isJsExpr(value) {
	return typeof value === "object" && value !== null && typeof value.__jsExpr === "string";
}
// src/host/live.ts
const MAX_CONFIG_FIELDS = 32;
function wireState(state) {
	return [
		"pending",
		"loading",
		"active",
		"failed",
		"disposed",
		"unloading"
	][state] ?? "unknown";
}
function preview(value) {
	if (typeof value === "string") return value.length > 120 ? `${value.slice(0, 117)}…` : value;
	if (typeof value === "number" || typeof value === "boolean") return String(value);
	if (value === null) return "null";
}
function summarizeConfig(config) {
	if (config === void 0 || config === null) return void 0;
	if (typeof config !== "object" || Array.isArray(config)) {
		const text = preview(config);
		return {
			fields: text === void 0 ? [] : [{
				key: "(value)",
				preview: text,
				dynamic: false
			}],
			omittedKeys: 0
		};
	}
	const keys = Object.keys(config);
	const fields = keys.slice(0, MAX_CONFIG_FIELDS).map((key) => {
		const raw = config[key];
		return {
			key,
			preview: preview(raw),
			dynamic: isJsExpr(raw)
		};
	});
	return {
		fields,
		omittedKeys: Math.max(0, keys.length - fields.length)
	};
}
function injectValue(raw) {
	if (isJsExpr(raw)) return {
		dynamic: true,
		expression: raw.__jsExpr
	};
	return {
		dynamic: false,
		value: raw
	};
}
function dependencyEdges(inject, providers) {
	return Object.keys(inject).map((service) => {
		const provider = providers.get(service);
		return provider === void 0 ? {
			service,
			status: "unsatisfied"
		} : {
			service,
			status: "satisfied",
			provider
		};
	});
}
function provisionsOf(fiber) {
	const names = [];
	const seen = new Set();
	for (const impl of fiber.provisions) {
		if (typeof impl?.name !== "string" || seen.has(impl.name)) continue;
		seen.add(impl.name);
		names.push({ name: impl.name });
	}
	return names;
}
function moduleOf(entry, versionOf) {
	const name = typeof entry.options.name === "string" ? entry.options.name : "unknown";
	return {
		name,
		version: versionOf(name)
	};
}
function projectNode(entry, providers, versionOf, inherited) {
	let ownDisabled = false;
	try {
		ownDisabled = entry.disabled();
	} catch (error) {
		ownDisabled = true;
	}
	const disabled = ownDisabled || inherited;
	const fiber = entry.fiber;
	const state = disabled ? "disabled" : fiber === void 0 ? "no-fiber" : wireState(fiber.state);
	const inject = typeof entry.options.inject === "object" && entry.options.inject !== null && !isJsExpr(entry.options.inject) ? entry.options.inject : {};
	const provides = fiber === void 0 || disabled ? [] : provisionsOf(fiber);
	const group = entry.options.group === true;
	const declaredInject = inject;
	return {
		id: entry.id,
		module: moduleOf(entry, versionOf),
		group,
		disabled,
		disabledSource: ownDisabled ? "own" : inherited ? "inherited" : "none",
		state,
		inject: Object.fromEntries(Object.keys(declaredInject).map((key) => [key, injectValue(declaredInject[key])])),
		provides,
		dependsOn: fiber === void 0 || disabled ? [] : dependencyEdges(inject, providers),
		config: summarizeConfig(entry.options.config),
		...fiber !== void 0 && fiber.state === 3 && fiber.error !== void 0 ? { error: fiber.error instanceof Error ? fiber.error.message : String(fiber.error) } : {},
		children: group && entry.children.length > 0 ? entry.children.map((child) => projectNode(child, providers, versionOf, disabled)) : void 0
	};
}
function collectProviders(tree) {
	const providers = new Map();
	const walk = (entries) => {
		for (const entry of entries) {
			const fiber = entry.fiber;
			if (fiber !== void 0 && fiber.state === 2) {
				for (const impl of fiber.provisions) if (typeof impl?.name === "string" && !providers.has(impl.name)) providers.set(impl.name, entry.id);
			}
			if (entry.children.length > 0) walk(entry.children);
		}
	};
	walk(tree.roots);
	return providers;
}
function projectLiveTree(tree, versionOf = () => void 0) {
	const providers = collectProviders(tree);
	return tree.roots.map((entry) => projectNode(entry, providers, versionOf, false));
}
function countEntries(nodes) {
	return nodes.reduce((total, node) => total + 1 + (node.children === void 0 ? 0 : countEntries(node.children)), 0);
}
function asLiveEntry(entry) {
	const group = entry.options.group === true;
	return {
		options: entry.options,
		get id() {
			return entry.id;
		},
		disabled: () => entry.disabled,
		get fiber() {
			return entry.fiber;
		},
		children: group && entry.subgroup?.tree === entry.parent.tree ? entry.subgroup.data.map((options) => entry.subgroup?.tree.store[options.id]).filter((child) => child !== void 0 && child.parent === entry.subgroup).map(asLiveEntry) : []
	};
}
// src/host/static.ts
var StaticEntry = class StaticEntry {
	children;
	options;
	constructor(options) {
		this.options = options;
		this.children = options.group === true && Array.isArray(options.config) ? options.config.map((child) => new StaticEntry(child)) : [];
	}
	get id() {
		return typeof this.options.id === "string" ? this.options.id : "";
	}
	disabled() {
		return this.options.disabled === true;
	}
	get fiber() {}
};
function listProfileDirectories(profilesDir) {
	if (!existsSync(profilesDir)) return {
		names: [],
		skipped: []
	};
	const names = [];
	const skipped = [];
	for (const item of readdirSync(profilesDir, { withFileTypes: true })) {
		if (!item.isDirectory()) continue;
		if (item.name === "node_modules" || item.name.startsWith(".")) continue;
		if (!existsSync(join(profilesDir, item.name, "package.json"))) {
			skipped.push({
				name: item.name,
				reason: "directory holds no package.json manifest"
			});
			continue;
		}
		names.push(item.name);
	}
	return {
		names: names.sort((left, right) => left.localeCompare(right)),
		skipped
	};
}
function composeStaticEntries(source) {
	const layers = [...source.layers.map((layer) => [...layer.patches]), [...source.patches]];
	return applyEntryPatches([], structuredClone(layers.flat()), () => {}).data;
}
const STATIC_ROOT_ID = "__profile-tree-root__";
function composeStaticProfile(source, current) {
	const bundles = source.manifest?.dsh?.profile?.bundles ?? [];
	const profile = {
		name: source.name,
		kind: "static",
		dir: source.dir,
		current,
		bundles: [...bundles]
	};
	try {
		const entries = composeStaticEntries(source);
		const roots = [...projectNode(new StaticEntry({
			id: STATIC_ROOT_ID,
			name: "cordis:group",
			group: true,
			config: entries
		}), new Map(), () => void 0, false).children ?? []];
		return {
			profile,
			roots,
			entryCount: countEntries(roots)
		};
	} catch (error) {
		return {
			profile: {
				...profile,
				error: error instanceof Error ? error.message : String(error)
			},
			roots: [],
			entryCount: 0
		};
	}
}
// src/shared/protocol.ts
const PROFILE_TREE_CHANNEL = "/profile-tree";
const PROFILE_TREE_CATALOG = "catalog";
const PROFILE_TREE_SNAPSHOT = "snapshot";
const catalogRequestSchema = z$1.object({}).strict();
const snapshotRequestSchema = z$1.object({ profile: z$1.string().min(1).max(128) }).strict();
const profileNameSchema = z$1.string().min(1).max(128).regex(/^[^/\\]+$/u, "profile name must not contain path separators");
const dynamicValueShape = {
	dynamic: z$1.boolean(),
	expression: z$1.string().max(4096).optional()
};
const configSummarySchema = z$1.object({
	fields: z$1.array(z$1.object({
		key: z$1.string().max(256),
		preview: z$1.string().max(256).optional(),
		dynamic: z$1.boolean()
	})).max(64),
	omittedKeys: z$1.number().int().min(0)
});
const nodeSchema = z$1.lazy(() => z$1.object({
	id: z$1.string().max(1024),
	module: z$1.object({
		name: z$1.string().max(1024),
		packageName: z$1.string().max(512).optional(),
		version: z$1.string().max(128).optional()
	}),
	group: z$1.boolean(),
	disabled: z$1.boolean(),
	disabledSource: z$1.enum([
		"own",
		"inherited",
		"none"
	]),
	state: z$1.enum([
		"active",
		"pending",
		"loading",
		"failed",
		"disposed",
		"unloading",
		"disabled",
		"no-fiber",
		"unknown"
	]),
	inject: z$1.record(z$1.string().max(256), z$1.object(dynamicValueShape).strict()),
	provides: z$1.array(z$1.object({ name: z$1.string().max(256) })).max(256),
	dependsOn: z$1.array(z$1.object({
		service: z$1.string().max(256),
		status: z$1.enum([
			"satisfied",
			"unsatisfied",
			"unresolved"
		]),
		provider: z$1.string().max(1024).optional()
	})).max(256),
	config: configSummarySchema.optional(),
	error: z$1.string().max(8192).optional(),
	children: z$1.array(nodeSchema).max(512).optional()
}));
const snapshotSchema = z$1.object({
	schemaVersion: z$1.literal(1),
	profile: z$1.object({
		name: profileNameSchema,
		kind: z$1.enum(["live", "static"]),
		dir: z$1.string().max(1024),
		current: z$1.boolean(),
		bundles: z$1.array(z$1.string().max(512)).max(256),
		error: z$1.string().max(8192).optional()
	}),
	roots: z$1.array(nodeSchema).max(512),
	entryCount: z$1.number().int().min(0),
	buildMs: z$1.number().min(0)
});
z$1.object({
	schemaVersion: z$1.literal(1),
	currentProfile: z$1.string().max(128),
	profiles: z$1.array(snapshotSchema).max(256),
	skipped: z$1.array(z$1.object({
		name: profileNameSchema,
		reason: z$1.string().max(8192)
	})).max(256)
});
function parseCatalogRequest(payload) {
	return catalogRequestSchema.parse(payload);
}
function parseSnapshotRequest(payload) {
	return snapshotRequestSchema.parse(payload);
}
// src/error.ts
var ProfileTreeError = class extends Error {
	code;
	constructor(message, code, options) {
		super(message, options);
		this.code = code;
		this.name = new.target.name;
	}
};
// src/index.ts
const name = "profile-tree";
const inject = [
	"loader",
	"connection",
	"profileContext"
];
const Config = z.object({ maxProfiles: z.number().step(1).min(1).max(256).default(64) }).default({});
const PROFILES_DIR = "profiles";
var ProfileTreeService = class {
	ctx;
	config;
	constructor(ctx, config) {
		this.ctx = ctx;
		this.config = config;
	}
	catalog() {
		const current = this.ctx.profileContext;
		if (current === void 0) throw new ProfileTreeError("profile-tree requires a profile launch; no profile context is available", "PROFILE_TREE_NO_PROFILE_CONTEXT");
		const { names, skipped } = listProfileDirectories(this.profilesDir());
		const snapshots = [];
		const skip = [...skipped];
		for (const profileName of names) {
			if (snapshots.length >= this.config.maxProfiles) {
				skip.push({
					name: profileName,
					reason: "profile exceeds the configured maxProfiles response cap"
				});
				continue;
			}
			snapshots.push(profileName === current.name ? this.liveSnapshot(profileName) : this.staticSnapshot(profileName, false));
		}
		return {
			schemaVersion: 1,
			currentProfile: current.name,
			profiles: snapshots,
			skipped: skip
		};
	}
	snapshot(profileName) {
		const current = this.ctx.profileContext;
		if (current === void 0) throw new ProfileTreeError("profile-tree requires a profile launch; no profile context is available", "PROFILE_TREE_NO_PROFILE_CONTEXT");
		if (profileName === current.name) return this.liveSnapshot(profileName);
		if (!existsSync(join(this.profilesDir(), profileName, "package.json"))) throw new ProfileTreeError(`profile ${JSON.stringify(profileName)} does not exist under the Harness home`, "PROFILE_TREE_NOT_FOUND");
		return this.staticSnapshot(profileName, false);
	}
	profilesDir() {
		const home = this.ctx.profileContext?.home;
		if (home === void 0) throw new ProfileTreeError("profile-tree requires a profile launch; no Harness home is available", "PROFILE_TREE_NO_PROFILE_CONTEXT");
		return join(home, PROFILES_DIR);
	}
	installAnchor() {
		const anchor = this.ctx.profileContext?.installAnchor;
		if (anchor === void 0) throw new ProfileTreeError("profile-tree requires a profile launch; no install anchor is available", "PROFILE_TREE_NO_PROFILE_CONTEXT");
		return anchor;
	}
	liveSnapshot(profileName) {
		const started = Date.now();
		const current = this.ctx.profileContext;
		const roots = projectLiveTree({ roots: [...this.ctx.loader.entries()].map(asLiveEntry) }, (moduleName) => this.versionOf(moduleName));
		return {
			schemaVersion: 1,
			profile: {
				name: profileName,
				kind: "live",
				dir: current?.dir ?? "",
				current: true,
				bundles: [...current?.startedBundles ?? []]
			},
			roots,
			entryCount: countEntries(roots),
			buildMs: Date.now() - started
		};
	}
	staticSnapshot(profileName, current) {
		const started = Date.now();
		const dir = join(this.profilesDir(), profileName);
		const composition = composeStaticProfile(asStaticSource(profileName, loadProfileDirectory("dsh", dir, this.installAnchor())), current);
		return {
			schemaVersion: 1,
			profile: composition.profile,
			roots: composition.roots,
			entryCount: composition.entryCount,
			buildMs: Date.now() - started
		};
	}
	versionOf(moduleName) {
		const base = this.ctx.profileContext?.dir;
		if (base === void 0) return void 0;
		try {
			return this.ctx.get("pluginPackages")?.packageOf(moduleName, base)?.version;
		} catch (error) {
			return;
		}
	}
};
function asStaticSource(name, profile) {
	let manifest;
	try {
		const parsed = JSON.parse(readFileSync(join(profile.dir, "package.json"), "utf8"));
		if (typeof parsed === "object" && parsed !== null && "dsh" in parsed) manifest = parsed;
	} catch (error) {}
	return {
		name,
		dir: profile.dir,
		manifest,
		layers: profile.layers,
		patches: profile.patches
	};
}
async function apply(ctx, input) {
	const service = new ProfileTreeService(ctx, Config(input));
	ctx.reflect.provide("profileTree", service);
	ctx.inject(["connection"], (scope) => {
		scope.connection.rpc.handle(PROFILE_TREE_CHANNEL, async (method, payload, signal) => {
			signal.throwIfAborted();
			try {
				if (method === "catalog") {
					parseCatalogRequest(payload);
					return {
						ok: true,
						value: service.catalog()
					};
				}
				if (method === "snapshot") {
					const request = parseSnapshotRequest(payload);
					return {
						ok: true,
						value: service.snapshot(request.profile)
					};
				}
				return {
					ok: false,
					error: {
						code: "profile-tree/unknown-method",
						message: `unknown method ${JSON.stringify(method)}`,
						details: {}
					}
				};
			} catch (error) {
				if (signal.aborted) throw error;
				return {
					ok: false,
					error: {
						code: "profile-tree/request-failed",
						message: error instanceof Error ? error.message : "profile tree request failed",
						details: {}
					}
				};
			}
		});
	});
}
export { Config, PROFILE_TREE_CATALOG, PROFILE_TREE_CHANNEL, PROFILE_TREE_SNAPSHOT, ProfileTreeService, apply, inject, name };
