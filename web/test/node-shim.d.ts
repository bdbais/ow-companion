// The project has no @types/node; these are the only Node APIs the tests touch (the golden
// test reads its fixtures from the Android module). Vitest runs under Node and provides them.
declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
}

declare module "node:path" {
  const path: {
    resolve(...segments: string[]): string;
    join(...segments: string[]): string;
  };
  export default path;
}

declare const __dirname: string;
