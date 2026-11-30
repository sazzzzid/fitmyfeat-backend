import { BadRequestException } from '@nestjs/common';

export const WORKOUT_INVALID = 'Workout values are not valid';
export const EXERCISE_NOT_FOUND = 'Exercise was not found';
export const TEMPLATE_NOT_FOUND = 'Template was not found';
export const MEDIA_INVALID = 'Exercise media must be an image or video';
export const MEDIA_NOT_FOUND = 'Exercise media was not found';
export const TRAINER_NOT_ASSIGNED = 'Trainer is not assigned';

export const EXERCISE_CATEGORIES = [
  'chest',
  'back',
  'legs',
  'shoulders',
  'arms',
  'core',
  'cardio',
  'full_body',
] as const;

export const DIET_MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseExercise(body: object, partial: boolean) {
  const record = body as Record<string, unknown>;
  const values: { name?: string; category?: string; instructions?: string | null } = {};
  if (record.name !== undefined) {
    values.name = label(record.name, 80);
  }
  if (record.category !== undefined) {
    if (typeof record.category !== 'string' || !(EXERCISE_CATEGORIES as readonly string[]).includes(record.category)) {
      throw invalid();
    }
    values.category = record.category;
  }
  if (record.instructions !== undefined) {
    values.instructions = record.instructions === null ? null : label(record.instructions, 2000);
  }
  if (!partial && (values.name === undefined || values.category === undefined)) {
    throw invalid();
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

export function parseTemplate(body: object) {
  const record = body as Record<string, unknown>;
  const name = label(record.name, 80);
  const notes = record.notes === undefined || record.notes === null ? null : label(record.notes, 500);
  return { name, notes };
}

export interface WorkoutItemInput {
  exerciseId: string;
  sets: number;
  reps: number;
  restSeconds: number;
}

export function parseWorkoutItems(body: object): WorkoutItemInput[] {
  return items(body).map((row) => ({
    exerciseId: uuid(row.exerciseId),
    sets: count(row.sets, 1, 20),
    reps: count(row.reps, 1, 100),
    restSeconds: row.restSeconds === undefined ? 0 : count(row.restSeconds, 0, 600),
  }));
}

export interface DietItemInput {
  meal: (typeof DIET_MEALS)[number];
  name: string;
  portion: string;
}

export function parseDietItems(body: object): DietItemInput[] {
  return items(body).map((row) => {
    if (typeof row.meal !== 'string' || !(DIET_MEALS as readonly string[]).includes(row.meal)) {
      throw invalid();
    }
    return { meal: row.meal as DietItemInput['meal'], name: label(row.name, 80), portion: label(row.portion, 40) };
  });
}

export function parseWeekdays(value: unknown): number[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 7) {
    throw invalid();
  }
  const days = value.map((day) => {
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) {
      throw invalid();
    }
    return day;
  });
  if (new Set(days).size !== days.length) {
    throw invalid();
  }
  return days;
}

export function parseProgress(body: object) {
  const record = body as Record<string, unknown>;
  const recordedOn = day(record.recordedOn);
  const weightGrams = count(record.weightGrams, 20000, 300000);
  const note = record.note === undefined || record.note === null ? null : label(record.note, 200);
  return { recordedOn, weightGrams, note };
}

export function parseFeedback(body: object): string {
  return label((body as { body?: unknown }).body, 1000);
}

function items(body: object): Record<string, unknown>[] {
  const value = (body as { items?: unknown }).items;
  if (!Array.isArray(value) || value.length < 1 || value.length > 40) {
    throw invalid();
  }
  return value.map((item) => {
    if (typeof item !== 'object' || item === null) {
      throw invalid();
    }
    return item as Record<string, unknown>;
  });
}

function label(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function count(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw invalid();
  }
  return value;
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw invalid();
  }
  return value;
}

function day(value: unknown): string {
  if (typeof value !== 'string' || !DAY.test(value)) {
    throw invalid();
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw invalid();
  }
  return value;
}

function invalid(): BadRequestException {
  return new BadRequestException(WORKOUT_INVALID);
}
