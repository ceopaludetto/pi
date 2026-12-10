import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import { createWorkingTracker } from "../../src/utilities/working";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("createWorkingTracker", () => {
	test("has no state while idle", () => {
		expect(createWorkingTracker(() => {}).state()).toBeUndefined();
	});

	test("advances the spinner and the elapsed time while running", () => {
		let now = 1000;
		const onTick = vi.fn();
		const tracker = createWorkingTracker(onTick, () => now);

		tracker.start();
		now += 160;
		vi.advanceTimersByTime(160);

		expect(tracker.state()).toEqual({ frame: "⠹", elapsedMilliseconds: 160 });
		expect(onTick).toHaveBeenCalledTimes(3);
	});

	test("keeps the first start time when started twice", () => {
		let now = 0;
		const tracker = createWorkingTracker(() => {}, () => now);

		tracker.start();
		now = 5000;
		tracker.start();

		expect(tracker.state()?.elapsedMilliseconds).toBe(5000);
	});

	test("stops ticking and clears the state when stopped", () => {
		const onTick = vi.fn();
		const tracker = createWorkingTracker(onTick);

		tracker.start();
		tracker.stop();
		onTick.mockClear();
		vi.advanceTimersByTime(1000);

		expect(tracker.state()).toBeUndefined();
		expect(onTick).not.toHaveBeenCalled();
	});
});
