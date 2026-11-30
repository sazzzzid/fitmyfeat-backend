import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Allow, IsOptional, IsString } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../common/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { WORKOUT_INVALID } from './workout-rules.js';
import type { MediaFile } from './exercise-media.js';
import { WorkoutService } from './workout.service.js';

class WorkoutDto {
  @IsOptional() @Allow() name?: unknown;
  @IsOptional() @Allow() category?: unknown;
  @IsOptional() @Allow() instructions?: unknown;
  @IsOptional() @Allow() notes?: unknown;
  @IsOptional() @Allow() items?: unknown;
  @IsOptional() @Allow() templateId?: unknown;
  @IsOptional() @Allow() weekdays?: unknown;
  @IsOptional() @Allow() recordedOn?: unknown;
  @IsOptional() @Allow() weightGrams?: unknown;
  @IsOptional() @Allow() note?: unknown;
  @IsOptional() @Allow() body?: unknown;
}

class CategoryQueryDto {
  @IsOptional()
  @IsString({ message: WORKOUT_INVALID })
  category?: string;
}

@Controller()
export class WorkoutController {
  constructor(private readonly workouts: WorkoutService) {}

  @Get('exercises')
  @RequireMemberAccess('view')
  exercises(@CurrentUser() user: AuthenticatedUser, @Query() query: CategoryQueryDto) {
    return this.workouts.listExercises(user.id, query.category);
  }

  @Post('exercises')
  @HttpCode(201)
  @RequireMemberAccess('manage')
  createExercise(@CurrentUser() user: AuthenticatedUser, @Body() body: WorkoutDto) {
    return this.workouts.createExercise(user.id, body);
  }

  @Patch('exercises/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  updateExercise(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.updateExercise(user.id, id, body);
  }

  @Post('exercises/:id/media')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  @UseInterceptors(FileInterceptor('media'))
  media(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @UploadedFile() file: MediaFile | undefined) {
    return this.workouts.saveMedia(user.id, id, file);
  }

  @Get('exercises/:id/media')
  @RequireMemberAccess('view')
  openMedia(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.openMedia(user.id, id);
  }

  @Get('workout-templates')
  @RequireMemberAccess('view')
  workoutsList(@CurrentUser() user: AuthenticatedUser) {
    return this.workouts.listWorkouts(user.id);
  }

  @Post('workout-templates')
  @HttpCode(201)
  @RequireMemberAccess('manage')
  createWorkout(@CurrentUser() user: AuthenticatedUser, @Body() body: WorkoutDto) {
    return this.workouts.saveWorkout(user.id, undefined, body);
  }

  @Get('workout-templates/:id')
  @RequireMemberAccess('view')
  workout(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.getWorkout(user.id, id);
  }

  @Put('workout-templates/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  updateWorkout(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.saveWorkout(user.id, id, body);
  }

  @Get('diet-templates')
  @RequireMemberAccess('view')
  diets(@CurrentUser() user: AuthenticatedUser) {
    return this.workouts.listDiets(user.id);
  }

  @Post('diet-templates')
  @HttpCode(201)
  @RequireMemberAccess('manage')
  createDiet(@CurrentUser() user: AuthenticatedUser, @Body() body: WorkoutDto) {
    return this.workouts.saveDiet(user.id, undefined, body);
  }

  @Get('diet-templates/:id')
  @RequireMemberAccess('view')
  diet(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.getDiet(user.id, id);
  }

  @Put('diet-templates/:id')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  updateDiet(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.saveDiet(user.id, id, body);
  }

  @Put('members/:id/workout')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  assignWorkout(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.assignWorkout(user.id, id, body);
  }

  @Get('members/:id/workout')
  @RequireMemberAccess('view')
  memberWorkout(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.memberWorkout(user.id, id);
  }

  @Delete('members/:id/workout')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  clearWorkout(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.clearWorkout(user.id, id);
  }

  @Put('members/:id/diet')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  assignDiet(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.assignDiet(user.id, id, body);
  }

  @Get('members/:id/diet')
  @RequireMemberAccess('view')
  memberDiet(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.memberDiet(user.id, id);
  }

  @Delete('members/:id/diet')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  clearDiet(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.clearDiet(user.id, id);
  }

  @Get('members/:id/progress')
  @RequireMemberAccess('view')
  progress(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.progress(user.id, id);
  }

  @Post('members/:id/progress')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  recordProgress(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.recordProgress(user.id, id, body);
  }

  @Get('members/:id/feedback')
  @RequireMemberAccess('view')
  feedback(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workouts.feedback(user.id, id);
  }

  @Post('members/:id/feedback')
  @HttpCode(201)
  @RequireMemberAccess('manage')
  addFeedback(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: WorkoutDto) {
    return this.workouts.addFeedback(user.id, id, body);
  }
}
