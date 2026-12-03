import type { ProfilerOnRenderCallback } from 'react';
import { WORKER_DONE, WORKER_FIRST_BATCH, type WorkerTiming } from 'streak-filter';

/**
 * Console timings, one line per interaction, from the click or keystroke to the painted result:
 *
 *   ⏱ sort Budget asc  62 ms to paint · worker 4 ms (first batch 3 ms), 10,000 of 10,000 rows
 *     · 2 renders, 11 ms in React · longest task 74 ms
 *
 * - worker: the library's User Timing measures (absent when nothing runs in the Worker).
 * - renders: React's Profiler around the table. Profiling is off in production builds.
 * - longest task: how long the page was frozen at once (Chromium only; under 50 ms isn't one).
 */

interface Interaction {
  label: string;
  start: number;
  renders: number;
  renderMs: number;
  settling: boolean;
}

let current: Interaction | null = null;

const longTasks: PerformanceEntry[] = [];
const hasLongTasks = PerformanceObserver.supportedEntryTypes.includes('longtask');
if (hasLongTasks) {
  new PerformanceObserver((list) => {
    longTasks.push(...list.getEntries());
  }).observe({ type: 'longtask' });
}

/** Call from the event handler, before setting state. A newer interaction replaces this one. */
export function startInteraction(label: string) {
  longTasks.length = 0;
  current = { label, start: performance.now(), renders: 0, renderMs: 0, settling: false };
}

/** For `<Profiler onRender>` around the table. */
export const onTableRender: ProfilerOnRenderCallback = (_id, _phase, actualDuration) => {
  if (!current) return;
  current.renders++;
  current.renderMs += actualDuration;
};

/** Call after a commit whose results are complete; logs once that frame is painted. */
export function settled() {
  const interaction = current;
  if (!interaction || interaction.settling) return;
  interaction.settling = true;
  // The timeout runs after the frame the rAF belongs to is painted.
  requestAnimationFrame(() => {
    setTimeout(() => {
      if (current !== interaction) return; // superseded: a newer one is being timed
      current = null;
      log(interaction, performance.now());
    });
  });
}

function log({ label, start, renders, renderMs }: Interaction, end: number) {
  const parts = [`${ms(end - start)} to paint`];

  const done = measureSince(WORKER_DONE, start);
  const first = measureSince(WORKER_FIRST_BATCH, start);
  if (done && first) {
    const { matched, total } = done.detail as WorkerTiming;
    parts.push(
      `worker ${ms(done.duration)} (first batch ${ms(first.duration)}), ` +
        `${matched.toLocaleString()} of ${total.toLocaleString()} rows`,
    );
  }
  performance.clearMeasures(WORKER_DONE);
  performance.clearMeasures(WORKER_FIRST_BATCH);

  parts.push(`${renders} ${renders === 1 ? 'render' : 'renders'}, ${ms(renderMs)} in React`);

  if (hasLongTasks) {
    // A task that began before the click (the click's own task) still counts if it ran past it.
    const frozen = longTasks
      .filter((task) => task.startTime + task.duration > start)
      .reduce((longest, task) => Math.max(longest, task.duration), 0);
    parts.push(frozen ? `longest task ${ms(frozen)}` : 'no long tasks');
  }

  console.log(`%c⏱ ${label}%c  ${parts.join(' · ')}`, 'font-weight: bold', '');
}

/** The latest measure named `name` that started after `start`. */
function measureSince(name: string, start: number): PerformanceMeasure | undefined {
  return performance
    .getEntriesByName(name, 'measure')
    .filter(
      (entry): entry is PerformanceMeasure =>
        entry instanceof PerformanceMeasure && entry.startTime >= start,
    )
    .at(-1);
}

function ms(duration: number): string {
  return `${Math.round(duration)} ms`;
}
