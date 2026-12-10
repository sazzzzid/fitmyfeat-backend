import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Allow, IsOptional } from 'class-validator';
import { CurrentUser } from '../../../shared/http/decorators/current-user.decorator.js';
import { RequireMemberAccess } from '../../../app/decorators/require-member-access.decorator.js';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import { AssignMembershipDto, ListMembersQueryDto, MemberDto, RecordPaymentDto } from '../dto/index.js';
import type { DocumentFile } from './member-documents.js';
import type { MemberImageFile } from './member-image.js';
import { MemberRecordsService } from './member-records.service.js';
import { MembersService } from '../members.service.js';

class MemberRecordDto {
  @IsOptional() @Allow() status?: unknown;
  @IsOptional() @Allow() body?: unknown;
  @IsOptional() @Allow() branchId?: unknown;
  @IsOptional() @Allow() members?: unknown;
  @IsOptional() @Allow() allowDuplicateContact?: unknown;
}

@Controller('members')
export class MembersController {
  constructor(
    private readonly membersService: MembersService,
    private readonly records: MemberRecordsService,
  ) {}

  @Get()
  @RequireMemberAccess('view')
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMembersQueryDto) {
    return this.membersService.listMembers(user.id, query.status, query);
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="members.csv"')
  @RequireMemberAccess('view')
  exportMembers(@CurrentUser() user: AuthenticatedUser, @Query() query: ListMembersQueryDto) {
    return this.records.exportMembers(user.id, query.accountStatus);
  }

  @Get('summary')
  @RequireMemberAccess('view')
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.membersService.memberSummary(user.id);
  }

  @Post()
  @HttpCode(201)
  @RequireMemberAccess('create')
  @UseInterceptors(FileInterceptor('image'))
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MemberDto,
    @UploadedFile() file: MemberImageFile | undefined,
  ) {
    return this.membersService.createMember(user.id, dto, file);
  }

  @Post('import')
  @HttpCode(201)
  @RequireMemberAccess('create')
  importMembers(@CurrentUser() user: AuthenticatedUser, @Body() body: MemberRecordDto) {
    return this.records.importMembers(user.id, body);
  }

  @Get(':id')
  @RequireMemberAccess('view')
  profile(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.profile(user.id, id);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  activate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.setStatus(user.id, id, 'active');
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.setStatus(user.id, id, 'inactive');
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  suspend(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.setStatus(user.id, id, 'suspended');
  }

  @Post(':id/notes')
  @HttpCode(201)
  @RequireMemberAccess('manage')
  addNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: MemberRecordDto,
  ) {
    return this.records.addNote(user.id, id, body);
  }

  @Post(':id/documents')
  @HttpCode(201)
  @RequireMemberAccess('manage')
  @UseInterceptors(FileInterceptor('document'))
  addDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: DocumentFile | undefined,
  ) {
    return this.records.addDocument(user.id, id, file);
  }

  @Get(':id/documents/:documentId')
  @RequireMemberAccess('view')
  openDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
  ) {
    return this.records.openDocument(user.id, id, documentId);
  }

  @Delete(':id/documents/:documentId')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  deleteDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
  ) {
    return this.records.deleteDocument(user.id, id, documentId);
  }

  @Post(':id/transfer')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  transfer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: MemberRecordDto,
  ) {
    return this.records.transfer(user.id, id, body);
  }

  @Get(':id/history')
  @RequireMemberAccess('view')
  history(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.records.history(user.id, id);
  }

  @Patch(':id')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  @UseInterceptors(FileInterceptor('image'))
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: MemberDto,
    @UploadedFile() file: MemberImageFile | undefined,
  ) {
    return this.membersService.updateMember(user.id, id, dto, file);
  }

  @Post(':id/leave')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  leave(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.membersService.leave(user.id, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  restore(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.membersService.restore(user.id, id);
  }

  @Post(':id/membership')
  @HttpCode(201)
  @RequireMemberAccess('create')
  assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AssignMembershipDto,
  ) {
    return this.membersService.assign(user.id, id, dto);
  }

  @Post(':id/membership/renew')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  renew(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.membersService.renew(user.id, id, dto);
  }

  @Post(':id/membership/switch')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  switchProduct(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AssignMembershipDto,
  ) {
    return this.membersService.switchProduct(user.id, id, dto);
  }

  @Post(':id/membership/freeze')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  freeze(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.membersService.freeze(user.id, id);
  }

  @Post(':id/membership/unfreeze')
  @HttpCode(200)
  @RequireMemberAccess('manage')
  unfreeze(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.membersService.unfreeze(user.id, id);
  }
}
