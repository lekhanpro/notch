import { describe, expect, it } from 'vitest';
import { POSITION_GAP, positionAt } from './task.shared';

describe('positionAt', () => {
  it('appends with a gap', () => {
    expect(positionAt([], 0)).toBe(POSITION_GAP);
    expect(positionAt([1000, 2000], 2)).toBe(3000);
    expect(positionAt([1000, 2000], 99)).toBe(3000);
  });

  it('lands strictly between the neighbours', () => {
    expect(positionAt([1000, 2000], 0)).toBe(500);
    expect(positionAt([1000, 2000], 1)).toBe(1500);
  });

  it('reports when there is no room', () => {
    expect(positionAt([1, 2], 0)).toBeNull();
    expect(positionAt([1, 2], 1)).toBeNull();
    expect(positionAt([5, 5], 1)).toBeNull();
  });
});
