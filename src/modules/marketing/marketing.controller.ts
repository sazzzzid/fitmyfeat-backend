import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { Allow, IsOptional } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { MarketingService } from './marketing.service.js';

class MarketingDto {
  @IsOptional() @Allow() whatsapp?: unknown;
  @IsOptional() @Allow() sms?: unknown;
  @IsOptional() @Allow() email?: unknown;
  @IsOptional() @Allow() enabled?: unknown;
  @IsOptional() @Allow() rewardPoints?: unknown;
  @IsOptional() @Allow() daysBefore?: unknown;
  @IsOptional() @Allow() channel?: unknown;
  @IsOptional() @Allow() body?: unknown;
  @IsOptional() @Allow() name?: unknown;
  @IsOptional() @Allow() description?: unknown;
  @IsOptional() @Allow() percentOff?: unknown;
  @IsOptional() @Allow() startsOn?: unknown;
  @IsOptional() @Allow() endsOn?: unknown;
  @IsOptional() @Allow() active?: unknown;
  @IsOptional() @Allow() code?: unknown;
  @IsOptional() @Allow() maxUses?: unknown;
  @IsOptional() @Allow() memberId?: unknown;
  @IsOptional() @Allow() referrerId?: unknown;
  @IsOptional() @Allow() referredName?: unknown;
  @IsOptional() @Allow() referredContact?: unknown;
  @IsOptional() @Allow() audience?: unknown;
  @IsOptional() @Allow() month?: unknown;
  @IsOptional() @Allow() day?: unknown;
  @IsOptional() @Allow() points?: unknown;
  @IsOptional() @Allow() goal?: unknown;
  @IsOptional() @Allow() progress?: unknown;
  @IsOptional() @Allow() pointsCost?: unknown;
}

@Controller('marketing')
@RequirePermission('manage_communications')
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}

  @Get()
  settings(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.settings(user.id);
  }

  @Put('channels')
  @HttpCode(200)
  channels(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.saveChannels(user.id, body);
  }

  @Put('referral')
  @HttpCode(200)
  referral(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.saveReferralProgram(user.id, body);
  }

  @Post('referrals')
  @HttpCode(201)
  addReferral(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.addReferral(user.id, body);
  }

  @Post('referrals/:id/convert')
  @HttpCode(200)
  convert(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.marketing.convertReferral(user.id, id);
  }

  @Get('offers')
  offers(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.offers(user.id);
  }

  @Post('offers')
  @HttpCode(201)
  addOffer(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.addOffer(user.id, body);
  }

  @Patch('offers/:id')
  @HttpCode(200)
  updateOffer(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: MarketingDto) {
    return this.marketing.updateOffer(user.id, id, body);
  }

  @Get('coupons')
  coupons(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.coupons(user.id);
  }

  @Post('coupons')
  @HttpCode(201)
  addCoupon(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.addCoupon(user.id, body);
  }

  @Post('coupons/:id/redeem')
  @HttpCode(200)
  redeem(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: MarketingDto) {
    return this.marketing.redeem(user.id, id, body);
  }

  @Put('renewals')
  @HttpCode(200)
  renewals(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.saveRenewals(user.id, body);
  }

  @Post('renewals/run')
  @HttpCode(201)
  runRenewals(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.runRenewals(user.id);
  }

  @Put('birthdays')
  @HttpCode(200)
  birthdays(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.saveBirthdays(user.id, body);
  }

  @Put('birthdays/:memberId')
  @HttpCode(200)
  birthday(@CurrentUser() user: AuthenticatedUser, @Param('memberId') memberId: string, @Body() body: MarketingDto) {
    return this.marketing.saveBirthday(user.id, memberId, body);
  }

  @Post('birthdays/run')
  @HttpCode(201)
  runBirthdays(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.runBirthdays(user.id);
  }

  @Get('campaigns')
  campaigns(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.campaigns(user.id);
  }

  @Post('campaigns/leads')
  @HttpCode(201)
  leads(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.leadCampaign(user.id, body);
  }

  @Post('campaigns/members')
  @HttpCode(201)
  members(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.memberCampaign(user.id, body);
  }

  @Get('loyalty')
  loyalty(@CurrentUser() user: AuthenticatedUser) {
    return this.marketing.loyalty(user.id);
  }

  @Post('loyalty/:memberId')
  @HttpCode(200)
  points(@CurrentUser() user: AuthenticatedUser, @Param('memberId') memberId: string, @Body() body: MarketingDto) {
    return this.marketing.adjustPoints(user.id, memberId, body);
  }

  @Post('challenges')
  @HttpCode(201)
  addChallenge(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.addChallenge(user.id, body);
  }

  @Post('challenges/:id/join')
  @HttpCode(201)
  join(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: MarketingDto) {
    return this.marketing.joinChallenge(user.id, id, body);
  }

  @Patch('challenge-entries/:id')
  @HttpCode(200)
  progress(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: MarketingDto) {
    return this.marketing.saveProgress(user.id, id, body);
  }

  @Post('rewards')
  @HttpCode(201)
  addReward(@CurrentUser() user: AuthenticatedUser, @Body() body: MarketingDto) {
    return this.marketing.addReward(user.id, body);
  }

  @Post('rewards/:id/grant')
  @HttpCode(200)
  grant(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: MarketingDto) {
    return this.marketing.grantReward(user.id, id, body);
  }
}
