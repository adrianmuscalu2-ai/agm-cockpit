import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { RequestContext } from '../common/request-context';
import { responseEnvelope } from '../common/response';
import { CalendarLibrarianService } from './calendar-librarian.service';
import { CalendarRangeDto, CreateCalendarEventDto, DeleteCalendarEventDto, UpdateCalendarEventDto } from './personal-calendar.dto';

@Controller('personal-calendar')
@UseGuards(JwtAuthGuard)
export class PersonalCalendarController {
  constructor(private readonly librarian: CalendarLibrarianService) {}
  @Get() list(@CurrentUser() ctx: RequestContext, @Query() query: CalendarRangeDto) { return this.librarian.list(ctx, query).then(responseEnvelope); }
  @Post() create(@CurrentUser() ctx: RequestContext, @Body() input: CreateCalendarEventDto) { return this.librarian.create(ctx, input).then(responseEnvelope); }
  @Patch(':id') update(@CurrentUser() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdateCalendarEventDto) {
    return this.librarian.update(ctx, id, input).then(responseEnvelope);
  }
  @Delete(':id') remove(@CurrentUser() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string, @Body() input: DeleteCalendarEventDto) {
    return this.librarian.remove(ctx, id, input).then(responseEnvelope);
  }
}
