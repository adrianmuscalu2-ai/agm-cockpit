import {writeFileSync} from 'node:fs';
import {basicLanguageCodes,basicLanguageRegistry} from '../src/language-registry';
import {appI18nDictionary} from '../src/i18n/app-i18n.dictionary';
import {premiumAssistantUiMessages} from '../src/premium-voice-shell/premium-assistant-ui.i18n';
import {withAgmaAssistantName} from '../src/premium-voice-shell/assistant-identity';
import {deviceAssistantCopy} from '../src/premium-capabilities/device-assistant-handoff.i18n';
writeFileSync(process.argv[2],JSON.stringify({languages:basicLanguageCodes,registry:basicLanguageRegistry,home:appI18nDictionary,assistant:Object.fromEntries(basicLanguageCodes.map(l=>[l,withAgmaAssistantName(premiumAssistantUiMessages[l])])),device:deviceAssistantCopy},null,2));
