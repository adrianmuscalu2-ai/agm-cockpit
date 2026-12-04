import { afterDepartureCopy, type AfterDepartureLanguage } from './after-departure.i18n';
import type { AfterDepartureAssessment } from './after-departure.types';

/** Prepare metadata only. The existing user-triggered share handler owns transmission. */
export function afterDepartureShareMetadata(assessment: AfterDepartureAssessment, language: AfterDepartureLanguage) {
  const copy = afterDepartureCopy[language];
  const title = `AGM · ${copy.title}`;
  return {
    title,
    text: `${title}\n${copy.scenario}: ${copy.scenarios[assessment.scenario]}\n${copy.state}: ${copy.states[assessment.state]}\n${copy.priority}: ${assessment.priority}`,
  };
}
