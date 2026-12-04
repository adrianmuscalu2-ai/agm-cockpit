import { panelCatalog } from '../i18n/panel-catalog';
import type { BasicLanguageCode } from '../language-registry';

const keys=['CREATED','SAFETY_GATE','QUALIFYING','ACTIVE_STEP','REVIEW_REQUIRED','ACTION_READY','AWAITING_CONFIRMATION','RESOLVED','FOLLOW_UP_REQUIRED','ESCALATED','BLOCKED','RECOVERY_REQUIRED','READY_CONFIRMED','batchAfter','batchBefore','language'] as const;
export const operationalUiCopy=panelCatalog(keys,{
 ro:'Caz creat|Verificare de siguranță necesară|Clarificarea situației|Pas în desfășurare|Verificare necesară|Acțiune pregătită|În așteptarea confirmării|Rezolvat|Necesită urmărire|Escaladat|Blocat|Recuperare necesară|Pregătirea a fost confirmată|Situații după plecare|Verificări înainte de plecare|Limba interfeței',
 de:'Fall angelegt|Sicherheitsprüfung erforderlich|Situation wird geklärt|Schritt in Bearbeitung|Prüfung erforderlich|Aktion vorbereitet|Warten auf Bestätigung|Erledigt|Nachverfolgung erforderlich|Eskaliert|Gesperrt|Wiederherstellung erforderlich|Bereitschaft bestätigt|Situationen nach der Abfahrt|Prüfungen vor der Abfahrt|Sprache der Benutzeroberfläche',
 en:'Case created|Safety check required|Clarifying the situation|Step in progress|Review required|Action ready|Awaiting confirmation|Resolved|Follow-up required|Escalated|Blocked|Recovery required|Readiness confirmed|Situations after departure|Checks before departure|Interface language',
 fr:'Dossier créé|Contrôle de sécurité requis|Clarification de la situation|Étape en cours|Vérification requise|Action préparée|En attente de confirmation|Résolu|Suivi requis|Transmis au niveau supérieur|Bloqué|Récupération requise|Préparation confirmée|Situations après le départ|Contrôles avant le départ|Langue de l’interface',
 nl:'Dossier aangemaakt|Veiligheidscontrole vereist|Situatie verduidelijken|Stap in uitvoering|Controle vereist|Actie voorbereid|Wacht op bevestiging|Opgelost|Opvolging vereist|Geëscaleerd|Geblokkeerd|Herstel vereist|Gereedheid bevestigd|Situaties na vertrek|Controles voor vertrek|Interfacetaal',
 ru:'Случай создан|Требуется проверка безопасности|Уточнение ситуации|Шаг выполняется|Требуется проверка|Действие подготовлено|Ожидание подтверждения|Решено|Требуется последующий контроль|Передано на вышестоящий уровень|Заблокировано|Требуется восстановление|Готовность подтверждена|Ситуации после отправления|Проверки перед отправлением|Язык интерфейса',
 pl:'Utworzono sprawę|Wymagana kontrola bezpieczeństwa|Wyjaśnianie sytuacji|Krok w toku|Wymagana weryfikacja|Działanie przygotowane|Oczekiwanie na potwierdzenie|Rozwiązano|Wymagane dalsze działania|Przekazano na wyższy szczebel|Zablokowano|Wymagane przywrócenie|Gotowość potwierdzona|Sytuacje po wyjeździe|Kontrole przed wyjazdem|Język interfejsu',
 tr:'Kayıt oluşturuldu|Güvenlik kontrolü gerekiyor|Durum netleştiriliyor|Adım devam ediyor|İnceleme gerekiyor|İşlem hazır|Onay bekleniyor|Çözüldü|Takip gerekiyor|Üst birime iletildi|Engellendi|Kurtarma gerekiyor|Hazır olma durumu onaylandı|Hareket sonrası durumlar|Hareket öncesi kontroller|Arayüz dili',
 sq:'Rasti u krijua|Kërkohet kontroll sigurie|Sqarimi i situatës|Hapi në vazhdim|Kërkohet rishikim|Veprimi është gati|Në pritje të konfirmimit|U zgjidh|Kërkohet ndjekje|U përcoll në nivel më të lartë|I bllokuar|Kërkohet rikuperim|Gatishmëria u konfirmua|Situata pas nisjes|Kontrolle para nisjes|Gjuha e ndërfaqes',
 it:'Caso creato|Controllo di sicurezza necessario|Chiarimento della situazione|Passaggio in corso|Verifica necessaria|Azione preparata|In attesa di conferma|Risolto|Ulteriori verifiche necessarie|Inoltrato al livello superiore|Bloccato|Ripristino necessario|Prontezza confermata|Situazioni dopo la partenza|Controlli prima della partenza|Lingua dell’interfaccia',
 es:'Caso creado|Comprobación de seguridad necesaria|Aclaración de la situación|Paso en curso|Revisión necesaria|Acción preparada|Pendiente de confirmación|Resuelto|Seguimiento necesario|Elevado al nivel superior|Bloqueado|Recuperación necesaria|Preparación confirmada|Situaciones después de la salida|Comprobaciones antes de la salida|Idioma de la interfaz',
 sv:'Ärende skapat|Säkerhetskontroll krävs|Situationen klargörs|Steg pågår|Granskning krävs|Åtgärd förberedd|Väntar på bekräftelse|Löst|Uppföljning krävs|Eskalerat|Blockerat|Återställning krävs|Beredskap bekräftad|Situationer efter avfärd|Kontroller före avfärd|Gränssnittsspråk',
});

/** Presentation only; unknown future codes remain unchanged instead of inventing a state. */
export function operationalStateLabel(state:string,language:BasicLanguageCode) {
  const row=operationalUiCopy[language];
  return Object.prototype.hasOwnProperty.call(row,state)?row[state as typeof keys[number]]:state;
}
