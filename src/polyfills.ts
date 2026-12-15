import { Buffer } from 'buffer';

const scope = globalThis as typeof globalThis & {
  Buffer?: typeof Buffer;
  global?: typeof globalThis;
};

if (!scope.Buffer) scope.Buffer = Buffer;
if (!scope.global) scope.global = globalThis;

export {};
