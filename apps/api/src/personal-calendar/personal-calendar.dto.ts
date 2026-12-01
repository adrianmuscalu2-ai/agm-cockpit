import { IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class CalendarEventFieldsDto {
  @IsString() @MaxLength(180) title!: string;
  @IsOptional() @IsString() @MaxLength(4000) description?: string;
  @IsISO8601({ strict: true }) startAt!: string;
  @IsISO8601({ strict: true }) endAt!: string;
  @IsString() @MaxLength(80) timeZone!: string;
  @IsISO8601({ strict: true }) userApprovedAt!: string;
  @IsString() @MaxLength(240) approvalEvidence!: string;
  @IsIn(['ANDROID', 'BROWSER']) surface!: 'ANDROID' | 'BROWSER';
}

export class CreateCalendarEventDto extends CalendarEventFieldsDto {
  @IsUUID('4') requestId!: string;
}

export class UpdateCalendarEventDto extends CalendarEventFieldsDto {
  @IsInt() @Min(1) @Max(2147483646) expectedRevision!: number;
}

export class DeleteCalendarEventDto {
  @IsInt() @Min(1) @Max(2147483646) expectedRevision!: number;
}

export class CalendarRangeDto {
  @IsISO8601({ strict: true }) from!: string;
  @IsISO8601({ strict: true }) to!: string;
}
