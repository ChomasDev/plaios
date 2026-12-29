/**
 * Start owner-authorized media work while its turn is active. Only this
 * component's collection and publications remain usable after the turn.
 * Await all of the work in the callback. Its grant ends when it settles.
 */
export interface AssetJobs {
  run(work: (signal: AbortSignal) => Promise<void>): Promise<void>;
}
