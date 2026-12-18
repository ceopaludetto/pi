import type { AGENT_STATES, REX_ACTIONS, REX_PLACEMENTS } from "~/configuration/settings";

export type Action = (typeof REX_ACTIONS)[number];

export type Placement = (typeof REX_PLACEMENTS)[number];

export type AgentState = (typeof AGENT_STATES)[number];

export type NonEmpty<Item> = readonly [Item, ...Item[]];

/** The actions that name a pane, as errors about the pane name them. */
export type Targeted = "open" | "move" | "read" | "send" | "wait" | "status" | "rename" | "focus" | "close" | "reply";

/** What ends a `wait`. */
export type Condition
	= | { readonly kind: "Exit" }
		| { readonly kind: "Output"; readonly pattern: RegExp }
		| { readonly kind: "State"; readonly states: NonEmpty<AgentState> }
		| { readonly kind: "Port"; readonly port: number | "any" }
		/** What a watch waits for: the agent reaching one of `states`, or the program in the pane ending. */
		| { readonly kind: "StateOrExit"; readonly states: NonEmpty<AgentState> };

/** `send` with `wait`: settle once the agent has started and reached one of `states`. */
export type Settle = {
	readonly states: NonEmpty<AgentState>;
	readonly timeoutMilliseconds: number;
};

/** What the new terminal runs. */
export type Program
	= | { readonly kind: "Shell" }
		| { readonly kind: "Command"; readonly command: string };

/** One `rex send` (text) or `rex send-key` (keys) call. */
export type Input
	= | { readonly kind: "Text"; readonly text: string }
		| { readonly kind: "Keys"; readonly keys: NonEmpty<string> };

export type OpenRequest = {
	readonly kind: "Open";
	readonly program: Program;
	readonly cwd: string;
	readonly label: string;
	readonly placement: Placement;
	readonly focus: boolean;
	/** The name of the new tab, with placement `tab`. */
	readonly tab?: string;
	/** The pane to split, with placement `right` or `below`; absent splits Pi's own pane. */
	readonly anchor?: string;
	/** For an agent: the text to type once it is idle. */
	readonly prompt?: string;
	/** With `prompt`: how long to wait for the agent to be idle. */
	readonly startTimeoutMilliseconds?: number;
	/** Watch the new pane right after it opens, as the `watch` action does. */
	readonly watch?: WatchOptions;
};

/** What a watch reports and for how long it runs. */
export type WatchOptions = {
	/** The screen lines the report will keep; the watch reads at least this many. */
	readonly lines: number;
	/** The total time to watch, from the first call, before the pane is reported as still running. */
	readonly timeoutMilliseconds: number;
};

/** A request that runs against Rex and answers at once or after a bounded wait. */
export type TerminalRequest
	= | OpenRequest
		| { readonly kind: "Read"; readonly target: string; readonly lines: number }
		| {
			readonly kind: "Send";
			readonly target: string;
			readonly inputs: NonEmpty<Input>;
			readonly settle: Settle | undefined;
		}
		| {
			readonly kind: "Wait";
			readonly target: string;
			readonly condition: Condition;
			readonly timeoutMilliseconds: number;
		}
		| { readonly kind: "Status"; readonly target: string }
		| { readonly kind: "Reply"; readonly target: string }
		| { readonly kind: "List" }
		| {
			readonly kind: "Rename";
			readonly target: string;
			/** The new name of the pane; absent leaves it. */
			readonly label?: string;
			/** The new name of the tab that holds the pane; absent leaves it. */
			readonly tab?: string;
		}
		| { readonly kind: "Focus"; readonly target: string }
		| {
			readonly kind: "Close";
			readonly target: string;
			/** Close the tab that holds the pane instead of the pane. */
			readonly tab?: true;
			/** With `tab`: also when the tab holds other panes. */
			readonly force?: true;
		}
		| {
			readonly kind: "Move";
			readonly target: string;
			readonly anchor: string;
			readonly placement: "right" | "below";
		};

/** `watch`: report the agent in each of `targets` later, when it settles or `timeoutMilliseconds` run out. */
export type WatchRequest = {
	readonly kind: "Watch";
	readonly targets: NonEmpty<string>;
	readonly lines: number;
	readonly timeoutMilliseconds: number;
};

/** `sleep`: wake this agent with a message after `milliseconds`, without holding the turn. */
export type SleepRequest = {
	readonly kind: "Sleep";
	/** The name of the timer; undefined lets the watcher number it. */
	readonly label: string | undefined;
	readonly milliseconds: number;
	/** What the agent meant to do when it wakes, repeated in the message. */
	readonly note: string | undefined;
};

export type Request = TerminalRequest | WatchRequest | SleepRequest;

/** Where Pi keeps its sessions: the agent directory, and the session directory when one was set. */
export type SessionStorage = {
	readonly agentDirectory: string;
	readonly sessionDirectory: string | undefined;
};

/** Where Pi runs, from the REX_BLOCK (and REX_SESSION, if set) its Rex terminal sets. */
export type Here = {
	/** A session id, or Pi's block id, which the CLI resolves to the session holding it. */
	readonly session: string;
	readonly block: string;
};

/** A terminal this session opened, keyed by its block id in the registry. */
export type Opened = {
	readonly block: string;
	readonly label: string;
};

/** Opened terminals by block id, in the order they were opened. */
export type Registry = ReadonlyMap<string, Opened>;

/** Variables an opened terminal takes from Pi's environment, by name. */
export type Inherited = Readonly<Record<string, string>>;

/** The environment a terminal is opened from, read once at the boundary. */
export type TerminalEnvironment = {
	/** Undefined outside a Rex terminal: then `open` fails, and read takes block ids only. */
	readonly here: Here | undefined;
	/** The shell a command runs in, so its syntax and PATH are the user's. */
	readonly shell: string;
	/** Variables `open` passes on to new terminals (see INHERITED_ENVIRONMENT_NAMES). */
	readonly inherited: Inherited;
	/** Where `reply` looks for the session files of the agents in the panes. */
	readonly sessions: SessionStorage;
};

/** The status a program last reported to Rex. */
export type AgentStatus = {
	readonly state: AgentState;
	/** Epoch ms of the report, by the server's clock. */
	readonly updatedAt: number;
	readonly app: string | undefined;
	readonly message: string | undefined;
	/** What a blocked program waits for: permission, question, auth. */
	readonly waitingFor: string | undefined;
};

/** A terminal's program: what runs in front, and how it exited (undefined while running). */
export type ProcessInformation = {
	readonly foreground: string | undefined;
	readonly exit: { readonly code: number; readonly error: string | undefined } | undefined;
};

/** One TCP port a program in the terminal listens on. */
export type Listener = {
	readonly port: number;
	readonly address: string;
	readonly processIdentifier: number;
};

/** A terminal's listening ports; `isPartial` when Rex could not see every process, so a missing port may be open. */
export type Ports = {
	readonly listeners: readonly Listener[];
	readonly isPartial: boolean;
};

/** A pane in `rex block ls`. */
export type Pane = {
	readonly block: string;
	readonly label: string;
	readonly window: string | undefined;
	readonly isTerminal: boolean;
};

/** A command a program reported to Rex for starting itself again (OSC 7577), as `program_resume_records` lists it. */
export type ResumeRecord = {
	/** The last element of the command's program, such as "pi". */
	readonly program: string;
	readonly command: readonly string[];
	readonly chosen: boolean;
	readonly workingDirectory: string | undefined;
};

/** What Pi's resume command names: the session, and where Pi keeps its sessions when that is not the default. */
export type ResumeCommand = {
	/** A session id, or the absolute path of a session file outside the session directory. */
	readonly session: string;
	readonly agentDirectory: string | undefined;
	readonly sessionDirectory: string | undefined;
};

/** The last reply of the agent in a pane, as `reply` and the watch report give it. */
export type PaneReply = {
	readonly label: string;
	readonly block: string;
	readonly status: AgentStatus | undefined;
	readonly session: string;
	readonly file: string;
	readonly timestamp: string | undefined;
	readonly stopReason: string | undefined;
	/** The reply with the notes that go with it, cut to the output limit with the session file named. */
	readonly body: string;
};

/**
 * The last thing an agent said, read from its session file: its text, or the failure that ended its last message
 * when that has no text.
 */
export type LastReply
	= | {
		readonly kind: "Text";
		readonly text: string;
		readonly timestamp: string | undefined;
		readonly stopReason: string | undefined;
		/** A prompt came after this reply and has none of its own yet. */
		readonly promptPending: boolean;
	}
	| {
		readonly kind: "Failed";
		readonly stopReason: string;
		readonly errorMessage: string | undefined;
		readonly timestamp: string | undefined;
	};

/**
 * The step of `send` with `wait`, as a state machine over polled statuses.
 * Sent, then (any status outside `states`) Started, then (a status in `states`) Settled.
 * A turn too fast to see as Started still settles from Sent when the status was reported after the input went in.
 * With no new report by the stall deadline, the input may not have reached an agent: Stalled.
 */
export type Turn
	= | { readonly kind: "Sent" }
		| { readonly kind: "Started" }
		| { readonly kind: "Settled"; readonly status: AgentStatus }
		| { readonly kind: "Stalled" };

/** The end of a screen as a reply shows it; `cutFrom` is the screen's size when the byte limit cut it. */
export type Shown = {
	readonly text: string;
	readonly omitted: number;
	readonly cutFrom: number | undefined;
};

/** What a target names among a session's panes. */
export type PaneMatch
	= | { readonly kind: "Found"; readonly pane: Pane }
		| { readonly kind: "None" }
		| { readonly kind: "Ambiguous"; readonly panes: readonly [Pane, Pane, ...Pane[]] };
