/**
 * Last row of the edit-distance matrix: entry j is the distance between `a` and
 * the first j characters of `b`. Swapping two adjacent letters counts as one edit.
 */
function lastRow(a: string, b: string): number[] {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(
        previous[j]! + 1,
        row[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        cost = Math.min(cost, beforePrevious[j - 2]! + 1);
      row.push(cost);
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous;
}

export const editDistance = (a: string, b: string) => lastRow(a, b)[b.length]!;

/** Distance from `a` to the closest beginning of `b`, for words still being typed. */
export const prefixEditDistance = (a: string, b: string) =>
  Math.min(...lastRow(a, b));
