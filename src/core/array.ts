/** JSON arrays contain an own value at every index. JavaScript arrays may not. */
export function firstMissingIndex(value: readonly unknown[]): number | undefined {
  for (let index = 0; index < value.length; index++) {
    if (!Object.hasOwn(value, index)) return index;
  }
  return undefined;
}
