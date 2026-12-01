import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { RequestContext } from '../common/request-context';
import { responseEnvelope } from '../common/response';
import { SavePersonalPlanDto } from './dto/personal-plan.dto';
import { PersonalPlanService } from './personal-plan.service';

@Controller('premium-assistant/plans')
@UseGuards(JwtAuthGuard)
export class PersonalPlanController {
  constructor(private readonly plans: PersonalPlanService) {}
  @Get() list(@CurrentUser() user: RequestContext) {
    return this.plans.list(user).then(responseEnvelope);
  }
  @Post() save(@CurrentUser() user: RequestContext, @Body() dto: SavePersonalPlanDto) {
    return this.plans.save(user, dto).then(responseEnvelope);
  }
  @Get(':id') get(@CurrentUser() user: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.get(user, id).then(responseEnvelope);
  }
  @Delete(':id') remove(@CurrentUser() user: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.plans.remove(user, id).then(responseEnvelope);
  }
}
