/** The most screen lines one `read` returns. */
export const MAXIMUM_SCREEN_LINES = 2000;

/** The default number of screen lines `read` returns. */
export const DEFAULT_SCREEN_LINES = 200;

/** The longest one `wait` (or `send` with `wait`) blocks: 4 h, the longest agent run worth waiting on. */
export const MAXIMUM_WAIT_SECONDS = 14_400;

export const DEFAULT_WAIT_TIMEOUT_MILLISECONDS = 600_000;

/** The states a program reports to Rex (OSC 7501). Pi reports all of them. */
export const AGENT_STATES = ["idle", "working", "done", "blocked", "error"] as const;

/** The states that end a turn: everything but working. */
export const SETTLED_STATES = ["idle", "done", "blocked", "error"] as const;

export const REX_ACTIONS = [
	"open",
	"read",
	"send",
	"wait",
	"status",
	"list",
	"rename",
	"focus",
	"close",
	"watch",
	"move",
] as const;

export const REX_PLACEMENTS = ["tab", "right", "below", "float"] as const;

/** The rex CLI's exit code for a target that does not exist. */
export const NOT_FOUND_EXIT_CODE = 3;

/** Each rex call; the CLI's own per-request limit is 10 s. */
export const COMMAND_TIMEOUT_MILLISECONDS = 15_000;

/** Between two polls of a waited-on terminal, and how long `send` with `wait` gives the agent to report the turn. */
export const DEFAULT_TIMING = { pollMilliseconds: 1000, stallMilliseconds: 10_000 } as const;

/** Lines of screen a wait's reply ends with, so the model rarely needs a read after it. */
export const TAIL_LINES = 40;

/** Longer than any id ending: "block:" and a UUID. */
export const FULL_IDENTIFIER_MINIMUM_LENGTH = 40;

/** The shortest id ending that names a pane, so "1" or "a" cannot pick a pane by accident. */
export const MINIMUM_SUFFIX_LENGTH = 4;

/** The most panes `list` asks for a status, one rex call each, eight at a time. */
export const MAXIMUM_LISTED_PANES = 32;

export const LIST_CONCURRENCY = 8;

/**
 * The variables `open` passes on: Pi's configuration directory, so an agent opened in a pane uses the same Pi
 * configuration as its parent. Rex starts each terminal from the login environment, which drops it otherwise.
 */
export const INHERITED_ENVIRONMENT_NAMES = ["PI_CODING_AGENT_DIR"] as const;

/** How long `open` with `prompt` waits for the new agent to report idle, so it can take the prompt. */
export const DEFAULT_START_TIMEOUT_MILLISECONDS = 120_000;

/** The longest `startTimeout` of `open`: 10 min, a pi that installs packages on its first start. */
export const MAXIMUM_START_TIMEOUT_SECONDS = 600;

/** The terminal flavor `rex run` starts; a float names it in its layout. */
export const SHELL_FLAVOR = "com.superlogical.terminal.shell";

/** A float's [x, y, w, h] as fractions of its window, the size of the ctrl+- scratch terminal. */
export const FLOAT_BOUNDS = [0.1, 0.1, 0.8, 0.8] as const;

/** The key the footer status is published under; pi-starship shows it as `status:rex`. */
export const STATUS_KEY = "rex";

export const STATUS_REFRESH_MILLISECONDS = 1000;

/** The custom message type of a watch report. */
export const MESSAGE_TYPE = "rex-watch";

export const DEFAULT_REPORT_LINES = 18;

/** The total time `watch` gives a pane before reporting it as still running: five rounds of ten minutes. */
export const DEFAULT_WATCH_TIMEOUT_MILLISECONDS = 3_000_000;

/** How long a watch waits for the agent to start working before it waits for the agent to settle. */
export const WATCH_START_TIMEOUT_MILLISECONDS = 60_000;

/** One round of waiting for the agent to settle; a screen unchanged across a whole round is a stall. */
export const WATCH_ROUND_TIMEOUT_MILLISECONDS = 600_000;

/** The least screen lines a watch reads, so blank lines and rules do not use up the report. */
export const WATCH_SCREEN_LINES = 60;
