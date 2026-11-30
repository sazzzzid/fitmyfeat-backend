import { describe, expect, it } from 'vitest';
import { EXERCISE_CATEGORIES, parseWeekdays, parseWorkoutItems } from './workout-rules.js';

describe('workout rules', () => {
  it('keeps the exercise categories and a scheduled weekday', () => {
    expect(EXERCISE_CATEGORIES).toContain('chest');
    expect(parseWeekdays([1, 3, 5])).toEqual([1, 3, 5]);
  });

  it('rejects a repeated weekday and a set count of zero', () => {
    expect(() => parseWeekdays([1, 1])).toThrow('Workout values are not valid');
    expect(() => parseWorkoutItems({
      items: [{ exerciseId: '11111111-1111-4111-8111-111111111111', sets: 0, reps: 8 }],
    })).toThrow('Workout values are not valid');
  });
});
