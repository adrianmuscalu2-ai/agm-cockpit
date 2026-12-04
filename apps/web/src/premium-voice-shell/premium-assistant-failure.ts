import type { BasicLanguageCode } from '../language-registry';
import type { PremiumAssistantClientError } from './premium-assistant.client';

type ClientFailureReason = PremiumAssistantClientError['reason'];

const messages: Record<'ro' | 'de' | 'en', Record<ClientFailureReason, string>> = {
  ro: {
    'authentication-required': 'Sesiunea AGM nu a putut fi reînnoită. Autentifică-te din nou. Datele personale nu au fost consultate.',
    'premium-required': 'Sesiunea curentă nu are acces Premium. Datele personale nu au fost consultate.',
    network: 'Conexiunea cu serviciul AGM nu este disponibilă. Datele personale nu au fost consultate.',
    'provider-unavailable': 'Serviciul AGM nu a ajuns la resolverul autorizat. Încearcă din nou. Nu am folosit un răspuns generic.',
    'invalid-response': 'Serviciul AGM a returnat un răspuns invalid înainte de rezolvarea cererii. Încearcă din nou.',
  },
  de: {
    'authentication-required': 'Die AGM-Sitzung konnte nicht erneuert werden. Melden Sie sich erneut an. Private Daten wurden nicht gelesen.',
    'premium-required': 'Diese Sitzung hat keinen Premium-Zugriff. Private Daten wurden nicht gelesen.',
    network: 'Der AGM-Dienst ist nicht erreichbar. Private Daten wurden nicht gelesen.',
    'provider-unavailable': 'Der AGM-Dienst hat den autorisierten Resolver nicht erreicht. Bitte versuchen Sie es erneut.',
    'invalid-response': 'Der AGM-Dienst hat vor der Auflösung der Anfrage eine ungültige Antwort geliefert. Bitte versuchen Sie es erneut.',
  },
  en: {
    'authentication-required': 'The AGM session could not be renewed. Sign in again. Personal data was not read.',
    'premium-required': 'This session does not have Premium access. Personal data was not read.',
    network: 'The AGM service is unreachable. Personal data was not read.',
    'provider-unavailable': 'The AGM service did not reach the authorized resolver. Try again. No generic answer was used.',
    'invalid-response': 'The AGM service returned an invalid response before resolving the request. Try again.',
  },
};

export function premiumAssistantFailureMessage(reason: ClientFailureReason, language: BasicLanguageCode) {
  if(language==='ro'||language==='de'||language==='en')return messages[language][reason];
  const keys:ClientFailureReason[]=['authentication-required','premium-required','network','provider-unavailable','invalid-response'];
  return additional[language][keys.indexOf(reason)]!;
}

const additional:Record<Exclude<BasicLanguageCode,'ro'|'de'|'en'>,readonly string[]>={
fr:['La session AGM n’a pas pu être renouvelée. Reconnectez-vous.','Cette session ne dispose pas de l’accès Premium.','Le service AGM est inaccessible. Vérifiez la connexion.','Le service autorisé AGM est indisponible. Réessayez. Aucune réponse générique n’a été utilisée.','Le service AGM a renvoyé une réponse invalide. Réessayez.'],
nl:['De AGM-sessie kon niet worden vernieuwd. Meld u opnieuw aan.','Deze sessie heeft geen Premium-toegang.','De AGM-dienst is onbereikbaar. Controleer de verbinding.','De bevoegde AGM-dienst is niet beschikbaar. Probeer opnieuw. Er is geen algemeen antwoord gebruikt.','De AGM-dienst heeft een ongeldig antwoord teruggestuurd. Probeer opnieuw.'],
ru:['Не удалось обновить сеанс AGM. Войдите снова.','У этого сеанса нет доступа Premium.','Сервис AGM недоступен. Проверьте соединение.','Уполномоченный сервис AGM недоступен. Повторите попытку. Общий ответ не использовался.','Сервис AGM вернул недопустимый ответ. Повторите попытку.'],
pl:['Nie udało się odnowić sesji AGM. Zaloguj się ponownie.','Ta sesja nie ma dostępu Premium.','Usługa AGM jest nieosiągalna. Sprawdź połączenie.','Uprawniona usługa AGM jest niedostępna. Spróbuj ponownie. Nie użyto odpowiedzi ogólnej.','Usługa AGM zwróciła nieprawidłową odpowiedź. Spróbuj ponownie.'],
tr:['AGM oturumu yenilenemedi. Yeniden giriş yapın.','Bu oturumun Premium erişimi yok.','AGM hizmetine ulaşılamıyor. Bağlantıyı kontrol edin.','Yetkili AGM hizmeti kullanılamıyor. Yeniden deneyin. Genel bir yanıt kullanılmadı.','AGM hizmeti geçersiz bir yanıt döndürdü. Yeniden deneyin.'],
sq:['Sesioni AGM nuk mund të rinovohej. Hyni përsëri.','Ky sesion nuk ka qasje Premium.','Shërbimi AGM nuk arrihet. Kontrolloni lidhjen.','Shërbimi i autorizuar AGM nuk është i disponueshëm. Provoni përsëri. Nuk u përdor përgjigje e përgjithshme.','Shërbimi AGM ktheu një përgjigje të pavlefshme. Provoni përsëri.'],
it:['Non è stato possibile rinnovare la sessione AGM. Accedi di nuovo.','Questa sessione non dispone dell’accesso Premium.','Il servizio AGM non è raggiungibile. Controlla la connessione.','Il servizio AGM autorizzato non è disponibile. Riprova. Non è stata usata una risposta generica.','Il servizio AGM ha restituito una risposta non valida. Riprova.'],
es:['No se pudo renovar la sesión AGM. Inicia sesión de nuevo.','Esta sesión no tiene acceso Premium.','No se puede acceder al servicio AGM. Comprueba la conexión.','El servicio autorizado AGM no está disponible. Inténtalo de nuevo. No se utilizó una respuesta genérica.','El servicio AGM devolvió una respuesta no válida. Inténtalo de nuevo.'],
sv:['AGM-sessionen kunde inte förnyas. Logga in igen.','Den här sessionen har inte Premium-åtkomst.','AGM-tjänsten kan inte nås. Kontrollera anslutningen.','Den behöriga AGM-tjänsten är inte tillgänglig. Försök igen. Inget generellt svar användes.','AGM-tjänsten returnerade ett ogiltigt svar. Försök igen.'],
};
