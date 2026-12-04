import type { BasicLanguageCode } from '../language-registry';
import { deviceAssistantLocales } from './device-assistant-locales';

export type DeviceAssistantCopy = {
  title: string; description: string; open: string; sendContext: string; settings: string;
  action: string; value: string; time: string; execute: string;
  navigation: string; dial: string; app: string; reminder: string; alarm: string; calendar: string; share: string; emailDraft: string; driverMode: string;
  opened: string; unavailable: string; unsupported: string; invalid: string; valueRequired: string;
  assistantChooser: string; textChooser: string;
};

const en: DeviceAssistantCopy = {
  assistantChooser: 'Choose an assistant in Android. AGM has not run the request in that app.',
  textChooser: 'Choose an app to receive the text. Review it there; its answer is not returned automatically to AGM.',
  title: 'DEVICE ASSISTANT / ANDROID HANDOFF',
  description: 'Hand off phone, Maps, apps, reminders and alarms to Android. AGM keeps transport, Gmail, translation and professional context.',
  open: 'Open Android assistant', sendContext: 'Hand off current request', settings: 'Assistant settings',
  action: 'Native phone action', value: 'Address, phone number, app or reminder', time: 'Time', execute: 'Continue in Android',
  navigation: 'Navigate to address', dial: 'Open phone dialer', app: 'Open an app', reminder: 'Create reminder', alarm: 'Set alarm',
  calendar: 'Prepare calendar event', share: 'Share through Android', emailDraft: 'Prepare email draft', driverMode: 'DRIVER VOICE MODE: short commands use the active Gmail context.',
  opened: 'Android opened the selected function.', unavailable: 'No compatible Android handler is configured. Choose one in Android settings or use the function manually.',
  unsupported: 'This action is not supported on this device.', invalid: 'Check the value and try again.', valueRequired: 'Enter the address, number, app or reminder first.',
};
const ro: DeviceAssistantCopy = {
  assistantChooser: 'Alege un asistent în Android. AGM nu a executat cererea în acea aplicație.',
  textChooser: 'Alege aplicația care primește textul. Verifică-l acolo; răspunsul ei nu revine automat în AGM.',
  title: 'ASISTENTUL DISPOZITIVULUI / TRANSFER CĂTRE ANDROID',
  description: 'Transferă acțiunile telefonului, Maps, aplicațiile, mementourile și alarmele către Android. AGM păstrează transportul, Gmail, traducerea și contextul profesional.',
  open: 'Deschide asistentul Android', sendContext: 'Transferă cererea curentă', settings: 'Setări asistent',
  action: 'Acțiune nativă pe telefon', value: 'Adresă, număr, aplicație sau memento', time: 'Ora', execute: 'Continuă în Android',
  navigation: 'Navighează către adresă', dial: 'Deschide tastatura de apelare', app: 'Deschide o aplicație', reminder: 'Creează memento', alarm: 'Setează alarma',
  calendar: 'Pregătește eveniment în calendar', share: 'Distribuie prin Android', emailDraft: 'Pregătește ciornă e-mail', driverMode: 'MOD VOCAL PENTRU ȘOFER: comenzile scurte folosesc contextul Gmail activ.',
  opened: 'Android a deschis funcția selectată.', unavailable: 'Nu este configurată o aplicație Android compatibilă. Alege una din setările Android sau folosește funcția manual.',
  unsupported: 'Această acțiune nu este acceptată pe dispozitiv.', invalid: 'Verifică valoarea și încearcă din nou.', valueRequired: 'Introdu mai întâi adresa, numărul, aplicația sau mementoul.',
};
const de: DeviceAssistantCopy = {
  assistantChooser: 'Wählen Sie einen Assistenten in Android. AGM hat die Anfrage dort nicht ausgeführt.',
  textChooser: 'Wählen Sie eine App für den Text. Prüfen Sie ihn dort; die Antwort wird nicht automatisch an AGM zurückgegeben.',
  title: 'GERÄTEASSISTENT / ÜBERGABE AN ANDROID',
  description: 'Übergibt Telefonaktionen, Maps, Apps, Erinnerungen und Wecker an Android. AGM behält Transport, Gmail, Übersetzung und beruflichen Kontext.',
  open: 'Android-Assistent öffnen', sendContext: 'Aktuelle Anfrage übergeben', settings: 'Assistent-Einstellungen',
  action: 'Native Telefonaktion', value: 'Adresse, Rufnummer, App oder Erinnerung', time: 'Uhrzeit', execute: 'In Android fortfahren',
  navigation: 'Zu einer Adresse navigieren', dial: 'Telefonwahl öffnen', app: 'App öffnen', reminder: 'Erinnerung erstellen', alarm: 'Wecker stellen',
  calendar: 'Kalendereintrag vorbereiten', share: 'Über Android teilen', emailDraft: 'E-Mail-Entwurf vorbereiten', driverMode: 'SPRACHMODUS FÜR FAHRER: Kurze Befehle verwenden den aktiven Gmail-Kontext.',
  opened: 'Android hat die ausgewählte Funktion geöffnet.', unavailable: 'Keine kompatible Android-App ist eingerichtet. Wählen Sie eine in den Android-Einstellungen oder verwenden Sie die Funktion manuell.',
  unsupported: 'Diese Aktion wird auf dem Gerät nicht unterstützt.', invalid: 'Prüfen Sie die Eingabe und versuchen Sie es erneut.', valueRequired: 'Geben Sie zuerst Adresse, Nummer, App oder Erinnerung ein.',
};

export const deviceAssistantCopy: Record<BasicLanguageCode, DeviceAssistantCopy> = {
  ro, de, en, ...deviceAssistantLocales,
};
