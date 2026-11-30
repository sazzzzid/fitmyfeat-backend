import { createReadStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { StaffService } from '../staff/staff.service.js';
import {
  exerciseMedia,
  exerciseMediaPath,
  removeExerciseMedia,
  writeExerciseMedia,
  type MediaFile,
} from './exercise-media.js';
import {
  EXERCISE_CATEGORIES,
  EXERCISE_NOT_FOUND,
  MEDIA_INVALID,
  MEDIA_NOT_FOUND,
  TEMPLATE_NOT_FOUND,
  TRAINER_NOT_ASSIGNED,
  WORKOUT_INVALID,
  parseDietItems,
  parseExercise,
  parseFeedback,
  parseProgress,
  parseTemplate,
  parseWeekdays,
  parseWorkoutItems,
} from './workout-rules.js';

const GYM_NOT_ACTIVE = 'Workout management requires an active gym';
const MEMBER_NOT_FOUND = 'Member was not found';
const MEMBER_LEFT = 'Member has left';

@Injectable()
export class WorkoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async listExercises(callerId: string, category?: string) {
    const gymId = await this.activeGym(callerId);
    if (category !== undefined && !(EXERCISE_CATEGORIES as readonly string[]).includes(category)) {
      throw new BadRequestException(WORKOUT_INVALID);
    }
    const exercises = await this.prisma.exercise.findMany({
      where: { gymId, ...(category ? { category } : {}) },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    return { exercises: exercises.map(presentExercise) };
  }

  async createExercise(callerId: string, body: object) {
    const values = parseExercise(body, false);
    const gymId = await this.activeGym(callerId);
    const exercise = await this.prisma.exercise.create({ data: { gymId, name: values.name!, category: values.category!, instructions: values.instructions ?? null } });
    return presentExercise(exercise);
  }

  async updateExercise(callerId: string, id: string, body: object) {
    const values = parseExercise(body, true);
    const gymId = await this.activeGym(callerId);
    const exercise = await this.requireExercise(gymId, id);
    const updated = await this.prisma.exercise.update({ where: { id: exercise.id }, data: values });
    return presentExercise(updated);
  }

  async saveMedia(callerId: string, id: string, file: MediaFile | undefined) {
    const parsed = exerciseMedia(file);
    if (!parsed || !file) {
      throw new BadRequestException(MEDIA_INVALID);
    }
    const gymId = await this.activeGym(callerId);
    const exercise = await this.requireExercise(gymId, id);
    const storedName = await writeExerciseMedia(exercise.id, parsed.extension, file.buffer);
    await removeExerciseMedia(exercise.mediaStoredName === storedName ? null : exercise.mediaStoredName);
    const updated = await this.prisma.exercise.update({
      where: { id: exercise.id },
      data: { mediaStoredName: storedName, mediaContentType: parsed.contentType, mediaFileName: parsed.fileName },
    });
    return presentExercise(updated);
  }

  async openMedia(callerId: string, id: string) {
    const gymId = await this.activeGym(callerId);
    const exercise = await this.requireExercise(gymId, id);
    if (!exercise.mediaStoredName || !exercise.mediaContentType || !exercise.mediaFileName) {
      throw new NotFoundException(MEDIA_NOT_FOUND);
    }
    return new StreamableFile(createReadStream(exerciseMediaPath(exercise.mediaStoredName)), {
      type: exercise.mediaContentType,
      disposition: `inline; filename="${exercise.mediaFileName.replaceAll('"', '')}"`,
    });
  }

  async listWorkouts(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const templates = await this.prisma.workoutTemplate.findMany({
      where: { gymId },
      include: { _count: { select: { exercises: true } } },
      orderBy: { name: 'asc' },
    });
    return { templates: templates.map((template) => ({ id: template.id, name: template.name, notes: template.notes, exerciseCount: template._count.exercises })) };
  }

  async saveWorkout(callerId: string, id: string | undefined, body: object) {
    const template = parseTemplate(body);
    const items = parseWorkoutItems(body);
    const gymId = await this.activeGym(callerId);
    await this.requireExercises(gymId, items.map((item) => item.exerciseId));
    const savedId = id ?? randomUUID();
    if (id) {
      await this.requireWorkout(gymId, id);
    }
    await this.prisma.$transaction(async (tx) => {
      if (id) {
        await tx.workoutTemplate.update({ where: { id }, data: template });
        await tx.workoutExercise.deleteMany({ where: { templateId: id } });
      } else {
        await tx.workoutTemplate.create({ data: { id: savedId, gymId, ...template } });
      }
      await tx.workoutExercise.createMany({
        data: items.map((item, index) => ({ templateId: savedId, exerciseId: item.exerciseId, sortOrder: index, sets: item.sets, reps: item.reps, restSeconds: item.restSeconds })),
      });
    });
    return this.workout(gymId, savedId);
  }

  async getWorkout(callerId: string, id: string) {
    const gymId = await this.activeGym(callerId);
    return this.workout(gymId, id);
  }

  async listDiets(callerId: string) {
    const gymId = await this.activeGym(callerId);
    const templates = await this.prisma.dietTemplate.findMany({
      where: { gymId },
      include: { _count: { select: { items: true } } },
      orderBy: { name: 'asc' },
    });
    return { templates: templates.map((template) => ({ id: template.id, name: template.name, notes: template.notes, itemCount: template._count.items })) };
  }

  async saveDiet(callerId: string, id: string | undefined, body: object) {
    const template = parseTemplate(body);
    const items = parseDietItems(body);
    const gymId = await this.activeGym(callerId);
    const savedId = id ?? randomUUID();
    if (id) {
      await this.requireDiet(gymId, id);
    }
    await this.prisma.$transaction(async (tx) => {
      if (id) {
        await tx.dietTemplate.update({ where: { id }, data: template });
        await tx.dietItem.deleteMany({ where: { templateId: id } });
      } else {
        await tx.dietTemplate.create({ data: { id: savedId, gymId, ...template } });
      }
      await tx.dietItem.createMany({
        data: items.map((item, index) => ({ templateId: savedId, sortOrder: index, ...item })),
      });
    });
    return this.diet(gymId, savedId);
  }

  async getDiet(callerId: string, id: string) {
    const gymId = await this.activeGym(callerId);
    return this.diet(gymId, id);
  }

  async assignWorkout(callerId: string, memberId: string, body: object) {
    const record = body as { templateId?: unknown; weekdays?: unknown };
    if (typeof record.templateId !== 'string') {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    const weekdays = parseWeekdays(record.weekdays);
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    await this.requireWorkout(gymId, record.templateId);
    await this.prisma.memberWorkout.upsert({
      where: { memberId: member.id },
      create: { memberId: member.id, gymId, templateId: record.templateId, weekdays },
      update: { templateId: record.templateId, weekdays },
    });
    return this.memberWorkoutFor(gymId, member.id);
  }

  async memberWorkout(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    return this.memberWorkoutFor(gymId, member.id);
  }

  async clearWorkout(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    await this.prisma.memberWorkout.deleteMany({ where: { memberId: member.id, gymId } });
    return { deleted: true };
  }

  async assignDiet(callerId: string, memberId: string, body: object) {
    const templateId = (body as { templateId?: unknown }).templateId;
    if (typeof templateId !== 'string') {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    await this.requireDiet(gymId, templateId);
    await this.prisma.memberDiet.upsert({
      where: { memberId: member.id },
      create: { memberId: member.id, gymId, templateId },
      update: { templateId },
    });
    return this.memberDietFor(gymId, member.id);
  }

  async memberDiet(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    return this.memberDietFor(gymId, member.id);
  }

  async clearDiet(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    await this.prisma.memberDiet.deleteMany({ where: { memberId: member.id, gymId } });
    return { deleted: true };
  }

  async recordProgress(callerId: string, memberId: string, body: object) {
    const values = parseProgress(body);
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const recordedOn = new Date(`${values.recordedOn}T00:00:00.000Z`);
    const row = await this.prisma.memberProgress.upsert({
      where: { memberId_recordedOn: { memberId: member.id, recordedOn } },
      create: { gymId, memberId: member.id, recordedOn, weightGrams: values.weightGrams, note: values.note },
      update: { weightGrams: values.weightGrams, note: values.note },
    });
    return presentProgress(row);
  }

  async progress(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const rows = await this.prisma.memberProgress.findMany({
      where: { memberId: member.id },
      orderBy: { recordedOn: 'desc' },
      take: 30,
    });
    return { progress: rows.map(presentProgress) };
  }

  async feedback(callerId: string, memberId: string) {
    const gymId = await this.activeGym(callerId);
    const member = await this.requireMember(gymId, memberId);
    const rows = await this.prisma.trainerFeedback.findMany({
      where: { memberId: member.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return { feedback: rows.map(presentFeedback) };
  }

  async addFeedback(callerId: string, memberId: string, body: object) {
    const text = parseFeedback(body);
    const gym = await this.gym(callerId);
    const member = await this.requireMember(gym.id, memberId);
    const author = await this.feedbackAuthor(gym, callerId, member.id);
    const row = await this.prisma.trainerFeedback.create({
      data: { gymId: gym.id, memberId: member.id, staffId: author.staffId, authorName: author.authorName, body: text },
    });
    return presentFeedback(row);
  }

  private async feedbackAuthor(gym: { id: string; ownerId: string }, callerId: string, memberId: string) {
    if (gym.ownerId === callerId) {
      return { staffId: null, authorName: 'Gym owner' };
    }
    const trainer = await this.prisma.staffMember.findUnique({ where: { userId: callerId } });
    const assigned = trainer
      ? await this.prisma.memberTrainer.findFirst({ where: { memberId, staffId: trainer.id } })
      : null;
    if (!trainer || trainer.title !== 'trainer' || trainer.disabledAt || !assigned) {
      throw new ConflictException(TRAINER_NOT_ASSIGNED);
    }
    return { staffId: trainer.id, authorName: trainer.fullName };
  }

  private async workout(gymId: string, id: string) {
    if (!isUUID(id)) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    const template = await this.prisma.workoutTemplate.findFirst({
      where: { id, gymId },
      include: { exercises: { orderBy: { sortOrder: 'asc' }, include: { exercise: true } } },
    });
    if (!template) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    return {
      id: template.id,
      name: template.name,
      notes: template.notes,
      exercises: template.exercises.map((item) => ({
        exerciseId: item.exerciseId,
        name: item.exercise.name,
        category: item.exercise.category,
        sets: item.sets,
        reps: item.reps,
        restSeconds: item.restSeconds,
      })),
    };
  }

  private async diet(gymId: string, id: string) {
    if (!isUUID(id)) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    const template = await this.prisma.dietTemplate.findFirst({
      where: { id, gymId },
      include: { items: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!template) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
    return {
      id: template.id,
      name: template.name,
      notes: template.notes,
      items: template.items.map((item) => ({ meal: item.meal, name: item.name, portion: item.portion })),
    };
  }

  private async memberWorkoutFor(gymId: string, memberId: string) {
    const row = await this.prisma.memberWorkout.findUnique({ where: { memberId } });
    if (!row || row.gymId !== gymId) {
      return { template: null, weekdays: [] as number[] };
    }
    return { weekdays: row.weekdays, template: await this.workout(gymId, row.templateId) };
  }

  private async memberDietFor(gymId: string, memberId: string) {
    const row = await this.prisma.memberDiet.findUnique({ where: { memberId } });
    if (!row || row.gymId !== gymId) {
      return { template: null };
    }
    return { template: await this.diet(gymId, row.templateId) };
  }

  private async requireExercises(gymId: string, ids: string[]) {
    const found = await this.prisma.exercise.count({ where: { gymId, id: { in: ids } } });
    if (found !== new Set(ids).size) {
      throw new NotFoundException(EXERCISE_NOT_FOUND);
    }
  }

  private async requireExercise(gymId: string, id: string) {
    if (!isUUID(id)) {
      throw new NotFoundException(EXERCISE_NOT_FOUND);
    }
    const exercise = await this.prisma.exercise.findFirst({ where: { id, gymId } });
    if (!exercise) {
      throw new NotFoundException(EXERCISE_NOT_FOUND);
    }
    return exercise;
  }

  private async requireWorkout(gymId: string, id: string) {
    if (!isUUID(id) || !(await this.prisma.workoutTemplate.findFirst({ where: { id, gymId } }))) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
  }

  private async requireDiet(gymId: string, id: string) {
    if (!isUUID(id) || !(await this.prisma.dietTemplate.findFirst({ where: { id, gymId } }))) {
      throw new NotFoundException(TEMPLATE_NOT_FOUND);
    }
  }

  private async requireMember(gymId: string, memberId: string) {
    if (!isUUID(memberId)) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    const member = await this.prisma.member.findFirst({ where: { id: memberId, gymId } });
    if (!member) {
      throw new NotFoundException(MEMBER_NOT_FOUND);
    }
    if (member.leftAt) {
      throw new ConflictException(MEMBER_LEFT);
    }
    return member;
  }

  private async gym(callerId: string) {
    const view = await this.staff.gymForCaller(callerId);
    if (view.status !== 'active') {
      throw new ConflictException(GYM_NOT_ACTIVE);
    }
    return this.prisma.gym.findUniqueOrThrow({ where: { id: view.id }, select: { id: true, ownerId: true } });
  }

  private async activeGym(callerId: string): Promise<string> {
    return (await this.gym(callerId)).id;
  }
}

function presentExercise(exercise: {
  id: string;
  name: string;
  category: string;
  instructions: string | null;
  mediaFileName: string | null;
  mediaContentType: string | null;
}) {
  return {
    id: exercise.id,
    name: exercise.name,
    category: exercise.category,
    instructions: exercise.instructions,
    hasMedia: exercise.mediaFileName !== null,
    mediaFileName: exercise.mediaFileName,
    mediaContentType: exercise.mediaContentType,
  };
}

function presentProgress(row: { id: string; recordedOn: Date; weightGrams: number; note: string | null }) {
  return { id: row.id, recordedOn: row.recordedOn.toISOString().slice(0, 10), weightGrams: row.weightGrams, note: row.note };
}

function presentFeedback(row: { id: string; authorName: string; body: string; createdAt: Date }) {
  return { id: row.id, authorName: row.authorName, body: row.body, createdAt: row.createdAt.toISOString() };
}
