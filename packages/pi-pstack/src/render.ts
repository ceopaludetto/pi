import * as Result from "effect/Result";

/** A file of the upstream tree or of the rendered one. */
export type TreeFile = {
	readonly content: Uint8Array;
	readonly executable: boolean;
};

/** Files by their path from the root of the tree, with `/` as the separator. */
export type Tree = ReadonlyMap<string, TreeFile>;

/** What a rendering needs besides the upstream tree. */
export type RenderOptions = {
	/** The upstream commit, which links to files left out of the tree point at. */
	readonly commit: string;
	/** The text of the Pi adapter, which must hold the key of every Cursor name the skills use. */
	readonly adapter: string;
};

export const ADAPTER_PATH = "docs/harness/pi.md";

export const ADAPTER_LINE = [
	"In Pi, read [the Pi adapter](../../docs/harness/pi.md) once per session before you follow this skill.",
	"It maps the Cursor names in pstack skills to Pi.",
].join(" ");

/** The upstream directories and files the tree copies. The rest of `pstack/` stays out, as in the Claude Code tree. */
export const SOURCE_DIRECTORIES: readonly string[] = ["skills", "agents", "docs/guide"];

export const SOURCE_FILES: readonly string[] = ["README.md", "LICENSE", "plugin.json"];

const GITHUB = "https://github.com/cursor/plugins";

const LINK = /\]\(([^)\s]+)\)/g;

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const ROUTE_KEY = "Run another pstack skill";

/**
 * The Cursor names that upstream's Claude Code generator (`scripts/generate-pstack-harness-trees.mjs`) looks for. A
 * skill that uses one gets the adapter line, and the adapter must hold the key in one of its rows.
 */
export const CURSOR_NAMES: readonly { readonly key: string; readonly pattern: RegExp }[] = [
	{ key: "`Task`", pattern: /`Task`|\bTask (?:tool|subagent|call)/ },
	{ key: "`AskQuestion`", pattern: /AskQuestion/ },
	{ key: "todolist", pattern: /\btodo ?list\b/i },
	{ key: "generalPurpose", pattern: /generalPurpose/ },
	{ key: "poteto-agent", pattern: /poteto-agent/ },
	{ key: "comment-sicko", pattern: /comment-sicko/ },
	{ key: "`readonly: true`", pattern: /readonly: (?:true|false)|readonly\/Ask/ },
	{ key: "`environment: \"cloud\"`", pattern: /environment: "(?:cloud|local)"/ },
	{ key: "cloud_base_branch", pattern: /cloud_base_branch/ },
	{ key: "`run_in_background: true`", pattern: /run_in_background/ },
	{ key: "`resume`", pattern: /`resume`/ },
	{ key: "`file_attachments`", pattern: /file_attachments/ },
	{ key: "claude-", pattern: /\bclaude-[a-z]+-\d/ },
	{ key: "grok-", pattern: /\bgrok-\d/ },
	{ key: "gpt-", pattern: /\bgpt-\d/ },
	{ key: "inherit-parent", pattern: /inherit-parent/ },
	{ key: "pstack-models.mdc", pattern: /pstack-models\.mdc/ },
	{ key: ".cursor/skills/", pattern: /\.cursor\/skills/ },
	{ key: "~/.cursor/plugins/", pattern: /\.cursor\/plugins|\.cursor-plugin/ },
	{ key: ".cursor/rules/", pattern: /\.cursor\/rules|always-applied rule/ },
	{ key: "agent-transcripts", pattern: /agent-transcripts|\.cursor\/projects/ },
	{
		key: "Cursor-only features",
		pattern: /Bugbot|Cursor [Aa]utomation|cursor\.(?:sh|com)\/automations|[Cc]loud [Aa]gent|built-in PR tool/,
	},
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function textOf(file: TreeFile | undefined): string {
	return file === undefined ? "" : decoder.decode(file.content);
}

function isSource(path: string): boolean {
	return SOURCE_FILES.includes(path) || SOURCE_DIRECTORIES.some((directory) => path.startsWith(`${directory}/`));
}

/** Whether `path` is one of `paths` or a directory that holds one of them. */
function holds(paths: ReadonlySet<string>, path: string): boolean {
	return paths.has(path) || [...paths].some((candidate) => candidate.startsWith(`${path}/`));
}

function directoryOf(path: string): string {
	const index = path.lastIndexOf("/");

	return index === -1 ? "" : path.slice(0, index);
}

/** The tree path that the relative link `href` in the file at `from` points at, if it is a relative link. */
function resolveLink(from: string, href: string): string | undefined {
	const target = href.replace(/[#?].*/, "");

	if (target === "" || /^[a-z][a-z0-9+.-]*:/i.test(target))
		return undefined;

	const resolved: string[] = [];

	for (const segment of `${directoryOf(from)}/${target}`.split("/")) {
		const parent = resolved.at(-1);

		if (segment === "" || segment === ".")
			continue;

		if (segment === ".." && parent !== undefined && parent !== "..") {
			resolved.pop();
			continue;
		}

		resolved.push(segment);
	}

	return resolved.join("/");
}

/** The skills of the tree: the directories under `skills/` that hold a `SKILL.md`. */
export function skillNamesOf(tree: Tree): readonly string[] {
	return [...tree.keys()]
		.flatMap((path) => /^skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1] ?? [])
		.sort();
}

/** The keys of `CURSOR_NAMES` that the Markdown files of `skill` use, and `ROUTE_KEY` when they name a sibling. */
export function cursorNamesOf(tree: Tree, skill: string, skills: readonly string[]): ReadonlySet<string> {
	const others = skills.filter((name) => name !== skill).join("|");
	const route = new RegExp(`the \\*\\*(?<bold>${others})\\*\\* skill|\`/(?<command>${others})\``, "g");
	const names = new Set<string>();

	const namesBareSkill = (line: string) =>
		[...line.matchAll(route)].some(({ groups }) => !line.includes(`(../${groups?.bold ?? groups?.command}/`));

	for (const [path, file] of tree) {
		if (!path.startsWith(`skills/${skill}/`) || !path.endsWith(".md"))
			continue;

		const text = textOf(file);

		for (const { key } of CURSOR_NAMES.filter(({ pattern }) => pattern.test(text))) {
			names.add(key);
		}

		if (others !== "" && text.split("\n").some(namesBareSkill))
			names.add(ROUTE_KEY);
	}

	return names;
}

function frontmatterNameOf(text: string): string | undefined {
	const frontmatter = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";

	return /^name:(.*)$/m.exec(frontmatter)?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2");
}

/** Puts the adapter line under the first H1 heading, with one blank line on each side. */
export function insertAdapterLine(text: string): string {
	return text.replace(/^(# .*)\n+/m, `$1\n\n${ADAPTER_LINE}\n\n`);
}

function problemsOf(skill: string, names: ReadonlySet<string>, text: string): readonly string[] {
	const path = `skills/${skill}/SKILL.md`;
	const name = frontmatterNameOf(text);

	return [
		...(names.size > 0 && !/^# /m.test(text) ? [`${path} uses Cursor names but has no H1`] : []),
		...(name === skill ? [] : [`${path} has name ${JSON.stringify(name ?? "")}, not its directory name ${skill}`]),
		...(SKILL_NAME.test(skill) && skill.length <= 64
			? []
			: [`skills/${skill} is not lowercase words joined by hyphens, at most 64 characters`]),
	];
}

/**
 * The Pi tree for an upstream `pstack/` tree: its skills, agents, guide, README, license and manifest. Files stay as
 * upstream wrote them, except for two changes the Claude Code tree makes too: each skill that uses Cursor names gets
 * the adapter line under its H1, and a relative link to an upstream file the tree leaves out points at that file on
 * GitHub at `options.commit`.
 *
 * Fails with every problem found: a skill that uses Cursor names without an H1, a skill whose `name` is not its
 * directory, or a Cursor name the adapter has no row for.
 */
export function render(upstream: Tree, options: RenderOptions): Result.Result<Tree, readonly string[]> {
	const skills = skillNamesOf(upstream);
	const namesBySkill = new Map(skills.map((skill) => [skill, cursorNamesOf(upstream, skill, skills)]));

	const users = new Map<string, readonly string[]>();

	for (const [skill, names] of namesBySkill) {
		for (const key of names) {
			users.set(key, [...(users.get(key) ?? []), skill]);
		}
	}

	const problems = [
		...skills.flatMap((skill) =>
			problemsOf(skill, namesBySkill.get(skill) ?? new Set(), textOf(upstream.get(`skills/${skill}/SKILL.md`)))),
		...[...users]
			.filter(([key]) => !options.adapter.includes(key))
			.map(([key, using]) => `the Pi adapter has no row for ${key}, used by ${using.join(", ")}`),
	];

	if (problems.length > 0)
		return Result.fail(problems);

	const wrapped = new Set(skills
		.filter((skill) => (namesBySkill.get(skill)?.size ?? 0) > 0)
		.map((skill) => `skills/${skill}/SKILL.md`));

	const upstreamPaths = new Set(upstream.keys());
	const sources = [...upstream].filter(([path]) => isSource(path));
	const kept = new Set([...sources.map(([path]) => path), ADAPTER_PATH]);

	const relink = (path: string, text: string) => text.replace(LINK, (link, href: string) => {
		const target = resolveLink(path, href);

		if (target === undefined || target.startsWith("..") || holds(kept, target) || !holds(upstreamPaths, target))
			return link;

		const kind = upstreamPaths.has(target) ? "blob" : "tree";

		return `](${GITHUB}/${kind}/${options.commit}/pstack/${target}${href.slice(href.search(/[#?]|$/))})`;
	});

	return Result.succeed(new Map(sources.map(([path, file]) => {
		if (!path.endsWith(".md"))
			return [path, file];

		const original = textOf(file);
		const text = relink(path, wrapped.has(path) ? insertAdapterLine(original) : original);

		return [path, text === original ? file : { content: encoder.encode(text), executable: file.executable }];
	})));
}
