import { assistantLanguageCodes, type AssistantLanguageContext, type AssistantLanguage } from '../language-context';
import { TrafficLiveDto } from '../../live-adapters/live-adapter.dto';
import { ArrayMaxSize, IsArray, IsIn, IsISO8601, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class LanguageContextDto implements AssistantLanguageContext {
 @IsIn([1]) version!: 1;
 @IsIn(assistantLanguageCodes) uiLanguage!: AssistantLanguage;
 @IsIn(assistantLanguageCodes) conversationLanguage!: AssistantLanguage;
 @IsIn([...assistantLanguageCodes, 'und']) documentLanguage!: AssistantLanguage | 'und';
 @IsOptional() @IsIn(assistantLanguageCodes) documentTargetLanguage?: AssistantLanguage;
 @IsIn([...assistantLanguageCodes, 'und']) interlocutorLanguage!: AssistantLanguage | 'und';
 @IsIn(['ro']) operationalLanguage!: 'ro';
}

class ConversationTurnDto {
  @IsOptional() @IsIn(assistantLanguageCodes) language?: AssistantLanguage;
  @IsIn(['user', 'assistant']) role!: 'user' | 'assistant';
  @IsString() @IsNotEmpty() @MaxLength(12_000) text!: string;
  @IsOptional() @IsISO8601() occurredAt?: string;
}

export class PremiumAssistantRequestDto {
  @IsOptional() @ValidateNested() @Type(() => LanguageContextDto) languageContext?: LanguageContextDto;
  @IsOptional() @ValidateNested() @Type(() => TrafficLiveDto) selectedTrafficRoute?: TrafficLiveDto;
  @IsOptional() @IsIn(['agma.profile.v1']) profileProtocol?: 'agma.profile.v1';
  @IsOptional() @IsIn(['agma.actions.v1']) actionProtocol?: 'agma.actions.v1';
  @IsOptional() @IsISO8601() deviceNow?: string;
  @IsOptional() @IsString() @MaxLength(80) deviceTimeZone?: string;
  @IsOptional() @IsUUID() savedPlanId?: string;
  @IsOptional() @IsString() @MaxLength(12_000) ownProfileContext?: string;
  @IsOptional() @IsIn(['DRAFT_REPLY', 'TRANSPORT_ANALYSIS']) task?: 'DRAFT_REPLY' | 'TRANSPORT_ANALYSIS';
  @IsOptional() @IsString() @MaxLength(12_000) transportSources?: string;
  @IsOptional() @IsString() @MaxLength(16_000) transportPlanContext?: string;
  @IsIn(['agm-cockpit']) productId!: 'agm-cockpit';
  @IsString() @IsNotEmpty() @MaxLength(80) moduleId!: string;
  @IsIn(['ro', 'de', 'en', 'fr', 'nl', 'ru', 'pl', 'tr', 'sq', 'it', 'es', 'sv']) language!: string;
  @IsString() @IsNotEmpty() @MaxLength(2_000) confirmedText!: string;
  @IsOptional() @IsIn(['ANDROID', 'BROWSER']) surface?: 'ANDROID' | 'BROWSER';
  @IsOptional() @IsString() @MaxLength(120) tripId?: string;
  @IsOptional() @IsString() @MaxLength(120) operationalCaseId?: string;
  @IsOptional() @IsString() @MaxLength(120) situationId?: string;
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ConversationTurnDto)
  history!: ConversationTurnDto[];
}
