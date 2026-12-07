// Node's file system without @types/node: the tests run in Node, the type check does not know it.
type Fs = { readFileSync(path: URL, encoding?: string): Uint8Array & { toString(): string } };
const spec: string = "node:fs";
export const nodeFs = (): Promise<Fs> => import(/* @vite-ignore */ spec) as Promise<Fs>;
