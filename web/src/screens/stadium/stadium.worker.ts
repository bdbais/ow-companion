// The Armory's worker: see compute.ts.
import { compute, type ComputeRequest } from "./compute";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ComputeRequest>) => void) | null;
  postMessage(message: unknown): void;
};

scope.onmessage = (event) => {
  scope.postMessage(compute(event.data));
};
