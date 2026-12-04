import {situationUiLanguageEvent,isSituationLanguageStorageEvent,renderSituationLanguageMarkup} from '../premium-situation-router/situation-ui-language';
import { assessAfterDepartureSituation } from './after-departure.evaluator';
import { afterDepartureShareMetadata } from './after-departure.share';
import { normalizeAfterDepartureLanguage } from './after-departure.i18n';
import {readPageUiLanguage,savePageUiLanguage} from '../i18n/page-language-preference';
import {languagePreferenceNotice} from '../i18n/language-context';
import type { AfterDepartureScenario } from './after-departure.types';
import {
  renderAfterDepartureView,
  type AfterDepartureViewState,
} from './after-departure.view';
import { transitionAssessment } from './after-departure.presenter';
import type { AfterDepartureState } from './after-departure.types';
import {
  createAfterDepartureJourneyAdapter,
  type AfterDepartureJourneyAdapter,
} from './after-departure.journey-adapter';

const PREMIUM_LANGUAGE_KEY = 'agm.premium.language';

const initialState = (): AfterDepartureViewState => ({
  language: readPageUiLanguage(window.sessionStorage.getItem(PREMIUM_LANGUAGE_KEY) ?? window.sessionStorage.getItem('agm.poc02.language')),
  scenario: 'road-control',
  safeToInteract: false,
  immediateDanger: false,
  externalActionRequested: false,
  facts: {},
  online: navigator.onLine,
});

export function mountAfterDepartureApp(
  root: HTMLElement,
  journeyAdapter: AfterDepartureJourneyAdapter = createAfterDepartureJourneyAdapter(),
) {
  let state = initialState();

  const readFormState = (trimFacts=true) => {
    const facts = Object.fromEntries(
      [...root.querySelectorAll<HTMLInputElement>('[data-after-departure-fact]')]
        .map((input) => [input.dataset.afterDepartureFact ?? '', trimFacts?input.value.trim():input.value])
        .filter(([key]) => key),
    );
    const selected = (name: string) =>
      root.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value === 'true';

    state = {
      ...state,
      safeToInteract: selected('safeToInteract'),
      immediateDanger: selected('immediateDanger'),
      externalActionRequested:
        root.querySelector<HTMLInputElement>('#afterDepartureExternalAction')?.checked ?? false,
      facts,
    };
  };

  const render = (languageOnly=false) => {
    document.documentElement.lang=state.language;
    const notice=languagePreferenceNotice(state.language);
    const markup=(notice?`<p role="status" data-language-persistence-notice>${notice}</p>`:'')+renderAfterDepartureView(state);
    if(languageOnly)renderSituationLanguageMarkup(root,markup);else root.innerHTML=markup;

    root.querySelector<HTMLSelectElement>('#afterDepartureLanguage')?.addEventListener('change', (event) => {
      readFormState(false);
      state.language = normalizeAfterDepartureLanguage((event.target as HTMLSelectElement).value);
      savePageUiLanguage(state.language);
      window.sessionStorage.setItem('agm.poc02.language', state.language);
      window.sessionStorage.setItem(PREMIUM_LANGUAGE_KEY, state.language);
      window.dispatchEvent(new Event(situationUiLanguageEvent));
    });

    root.querySelector<HTMLSelectElement>('#afterDepartureScenario')?.addEventListener('change', (event) => {
      state = {
        ...state,
        scenario: (event.target as HTMLSelectElement).value as AfterDepartureScenario,
        facts: {},
        assessment: undefined,
      };
      render();
    });

    root.querySelector<HTMLButtonElement>('#assessAfterDeparture')?.addEventListener('click', () => {
      readFormState();
      state.assessment = assessAfterDepartureSituation({
        scenario: state.scenario,
        safeToInteract: state.safeToInteract,
        immediateDanger: state.immediateDanger,
        externalActionRequested: state.externalActionRequested,
        facts: state.facts,
      });
      void journeyAdapter.record(window.sessionStorage, state.assessment, state.online).catch((error) => {
        console.error('After-departure Journey recording failed.', error);
      });
      render();
    });

    root.querySelector<HTMLButtonElement>('#resetAfterDeparture')?.addEventListener('click', () => {
      state = { ...initialState(), language: state.language, online: navigator.onLine };
      render();
    });

    root.querySelector<HTMLButtonElement>('#shareAfterDepartureWhatsapp')?.addEventListener('click', async () => {
      if (!state.assessment || !navigator.share) return;
      await navigator.share(afterDepartureShareMetadata(state.assessment, state.language));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-after-departure-transition]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!state.assessment) return;
        state.assessment = transitionAssessment(
          state.assessment,
          button.dataset.afterDepartureTransition as AfterDepartureState,
        );
        void journeyAdapter.record(window.sessionStorage, state.assessment, state.online).catch((error) => {
          console.error('After-departure Journey transition recording failed.', error);
        });
        render();
      });
    });
  };

  const updateUiLanguage = () => {
    readFormState(false);
    state.language=readPageUiLanguage(state.language);
    render(true);
  };
  window.addEventListener(situationUiLanguageEvent,updateUiLanguage);
  window.addEventListener('storage',(event)=>{if(isSituationLanguageStorageEvent(event))updateUiLanguage();});

  const updateConnectivity = () => {
    state.online = navigator.onLine;
    render();
  };
  window.addEventListener('online', updateConnectivity);
  window.addEventListener('offline', updateConnectivity);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !state.safeToInteract) {
      state = { ...state, assessment: undefined };
      render();
    }
  });

  render();
}
