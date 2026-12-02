/**
 * Worker entry: binds the core filter host (src/core/engine/host.ts) to this thread.
 * Spawned by `useFilteredRows`; filtering happens here, off the main thread.
 */
import { createFilterHost, type ToFilterWorker } from '../core/index.js';

// Yields to the event loop between chunks so a newer request can come in.
// A MessageChannel round trip rather than `setTimeout(0)`, which is clamped to 4 ms.
const channel = new MessageChannel();
function pause(): Promise<void> {
  return new Promise((resolve) => {
    channel.port1.onmessage = () => {
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

const host = createFilterHost((batch) => {
  // Transfer, don't copy: the indices' buffer moves to the main thread.
  postMessage(batch, [batch.indices.buffer]);
}, pause);

addEventListener('message', (event: MessageEvent<ToFilterWorker>) => {
  void host(event.data);
});
