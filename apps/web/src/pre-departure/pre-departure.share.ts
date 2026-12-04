import { preDepartureCopy, type PreDepartureLanguage } from './pre-departure.i18n';
import type { PreDepartureSession } from './pre-departure.types';

export const preDepartureShareFeedback: Record<PreDepartureLanguage, {unavailable:string; opened:string}> = {
  ro:{unavailable:'Partajarea nu este disponibilă pe acest dispozitiv.',opened:'Panoul de partajare a fost deschis. Selectează WhatsApp și confirmă personal trimiterea.'},
  de:{unavailable:'Teilen ist auf diesem Gerät nicht verfügbar.',opened:'Das Teilen-Menü wurde geöffnet. Wählen Sie WhatsApp und bestätigen Sie den Versand selbst.'},
  en:{unavailable:'Sharing is unavailable on this device.',opened:'The share panel opened. Select WhatsApp and personally confirm sending.'},
  fr:{unavailable:'Le partage est indisponible sur cet appareil.',opened:'Le panneau de partage est ouvert. Sélectionnez WhatsApp et confirmez vous-même l’envoi.'},
  nl:{unavailable:'Delen is niet beschikbaar op dit apparaat.',opened:'Het deelvenster is geopend. Selecteer WhatsApp en bevestig zelf de verzending.'},
  ru:{unavailable:'На этом устройстве функция отправки недоступна.',opened:'Открыта панель отправки. Выберите WhatsApp и лично подтвердите отправку.'},
  pl:{unavailable:'Udostępnianie jest niedostępne na tym urządzeniu.',opened:'Otwarto panel udostępniania. Wybierz WhatsApp i osobiście potwierdź wysłanie.'},
  tr:{unavailable:'Bu cihazda paylaşım kullanılamıyor.',opened:'Paylaşım paneli açıldı. WhatsApp’ı seçin ve göndermeyi kendiniz onaylayın.'},
  sq:{unavailable:'Ndarja nuk është e disponueshme në këtë pajisje.',opened:'Paneli i ndarjes u hap. Zgjidhni WhatsApp dhe konfirmoni personalisht dërgimin.'},
  it:{unavailable:'La condivisione non è disponibile su questo dispositivo.',opened:'Il pannello di condivisione è aperto. Seleziona WhatsApp e conferma personalmente l’invio.'},
  es:{unavailable:'La función de compartir no está disponible en este dispositivo.',opened:'Se abrió el panel para compartir. Selecciona WhatsApp y confirma personalmente el envío.'},
  sv:{unavailable:'Delning är inte tillgänglig på den här enheten.',opened:'Delningspanelen har öppnats. Välj WhatsApp och bekräfta själv att meddelandet ska skickas.'},
};

/** Prepare metadata only. External transmission still requires the user's action. */
export function preDepartureShareData(session:PreDepartureSession, language:PreDepartureLanguage) {
  const copy=preDepartureCopy[language];
  const title=`AGM · ${copy.title}`;
  return {title,text:`${title}\n${copy.stateLabel}: ${copy.states[session.state]}\n${copy.contextsLabel}: ${session.contexts.map(context=>copy.contexts[context]).join(', ')}\n${copy.confirmedLabel}: ${session.confirmation?.confirmedAt ?? '-'}`};
}
