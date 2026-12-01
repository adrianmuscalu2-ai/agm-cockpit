import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** Explicitly reviewed user data, never a mandate or an execution receipt. */
export class SavePersonalPlanDto {
  @IsOptional() @IsUUID('4') saveRequestId?: string;
  @IsString() @IsNotEmpty() @MaxLength(180) title!: string;
  @IsString() @IsNotEmpty() @MaxLength(2_000) goal!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(500, { each: true }) steps!: string[];
  @IsString() @IsNotEmpty() @MaxLength(80) moduleId!: string;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) tripId?: string;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) operationalCaseId?: string;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) situationId?: string;
  @IsOptional() @IsUUID() previousPlanId?: string;
  @IsISO8601() userApprovedAt!: string;
  @IsString() @IsNotEmpty() @MaxLength(240) approvalEvidence!: string;
  @IsIn(['ANDROID', 'BROWSER']) surface!: 'ANDROID' | 'BROWSER';
}
