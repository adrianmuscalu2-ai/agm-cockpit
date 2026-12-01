import { LiveAdapterModule } from '../live-adapters/live-adapter.module';
import { CalendarLibrarianService } from '../personal-calendar/calendar-librarian.service';
import { PersonalCalendarController } from '../personal-calendar/personal-calendar.controller';
import { Module } from '@nestjs/common';
import { PremiumAssistantController } from './premium-assistant.controller';
import { PremiumAssistantService } from './premium-assistant.service';
import { CanonicalAuthorityModule } from '../canonical-authority/canonical-authority.module';
import { PremiumAssistantKnowledgeService } from './premium-assistant-knowledge.service';
import { CommunicationModule } from '../communications/communication.module';
import { PremiumAssistantGmailService } from './premium-assistant-gmail.service';
import { PermissionGuardianModule } from '../permission-guardian/permission-guardian.module';
import { TranslationModule } from '../translation/translation.module';
import { SharedArchiveModule } from '../shared-archive/shared-archive.module';
import { PersonalPlanService } from './personal-plan.service';
import { PersonalPlanController } from './personal-plan.controller';

@Module({ imports: [LiveAdapterModule, CanonicalAuthorityModule, CommunicationModule, PermissionGuardianModule, TranslationModule, SharedArchiveModule], controllers: [PersonalCalendarController, PremiumAssistantController, PersonalPlanController], providers: [CalendarLibrarianService, PremiumAssistantService, PremiumAssistantKnowledgeService, PremiumAssistantGmailService, PersonalPlanService] })
export class PremiumAssistantModule {}

