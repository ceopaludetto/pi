const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const FRAME_INTERVAL_MILLISECONDS = 80;

export type WorkingState = {
	frame: string;
	elapsedMilliseconds: number;
};

export type WorkingTracker = {
	start: () => void;
	stop: () => void;
	/** The spinner frame and elapsed time of the current run, or undefined while the agent is idle. */
	state: () => WorkingState | undefined;
};

/** Tracks whether the agent is running and calls `onTick` on every spinner frame while it is. */
export function createWorkingTracker(onTick: () => void, now: () => number = Date.now): WorkingTracker {
	let startedAt: number | undefined;
	let ticker: ReturnType<typeof setInterval> | undefined;

	const stop = () => {
		clearInterval(ticker);
		ticker = undefined;
		startedAt = undefined;
		onTick();
	};

	return {
		start: () => {
			if (startedAt !== undefined)
				return;

			startedAt = now();
			ticker = setInterval(onTick, FRAME_INTERVAL_MILLISECONDS);
			onTick();
		},
		stop,
		state: () => {
			if (startedAt === undefined)
				return undefined;

			const elapsedMilliseconds = now() - startedAt;
			const frameIndex = Math.floor(elapsedMilliseconds / FRAME_INTERVAL_MILLISECONDS) % SPINNER_FRAMES.length;
			const frame = SPINNER_FRAMES[frameIndex]!;

			return { frame, elapsedMilliseconds };
		},
	};
}
