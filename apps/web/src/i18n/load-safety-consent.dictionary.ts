import type { BasicLanguageCode } from '../language-registry';

/** Localized existing opt-in; purpose, selected photos and transmission rights are unchanged.
 * Advisory copy does not allocate exclusive liability or certify a load. Source review:
 * StVO §§22/23 and HGB §412, public official text checked 2026-12-03.
 * Controlled local candidate; not a legal or professional certification. */
const copy: Record<BasicLanguageCode, readonly [string, string]> = {
 ro: [
  'Sunt de acord ca fotografiile selectate să fie transmise furnizorului AI extern exclusiv pentru analiza solicitată. Confirm că am dreptul să le transmit.',
  'Analiza este orientativă și nu înlocuiește verificările necesare pentru asigurarea încărcăturii. Respectați reglementările aplicabile și instrucțiunile transportatorului. Obligațiile legale și contractuale ale șoferului, transportatorului și celorlalte părți responsabile rămân neschimbate.',
 ],
 de: [
  'Ich stimme zu, dass die ausgewählten Fotos ausschließlich für die angeforderte Analyse an den externen KI-Anbieter übermittelt werden. Ich bestätige, dass ich zur Übermittlung berechtigt bin.',
  'Die Analyse dient der Orientierung und ersetzt nicht die erforderlichen Prüfungen zur Ladungssicherung. Beachten Sie die geltenden Vorschriften und die Anweisungen des Frachtführers. Die gesetzlichen und vertraglichen Pflichten des Fahrers, des Frachtführers und der weiteren verantwortlichen Beteiligten bleiben unberührt.',
 ],
 en: [
  'I agree to the selected photos being sent to the external AI provider solely for the requested analysis. I confirm that I have the right to transmit them.',
  'The analysis is advisory and does not replace the required cargo-securing checks. Follow applicable regulations and the carrier’s instructions. The legal and contractual obligations of the driver, carrier and other responsible parties remain unchanged.',
 ],
 fr: [
  'J’accepte que les photos sélectionnées soient transmises au fournisseur externe d’IA uniquement pour l’analyse demandée. Je confirme avoir le droit de les transmettre.',
  'L’analyse est indicative et ne remplace pas les vérifications nécessaires de l’arrimage du chargement. Respectez la réglementation applicable et les instructions du transporteur. Les obligations légales et contractuelles du conducteur, du transporteur et des autres parties responsables restent inchangées.',
 ],
 nl: [
  'Ik ga ermee akkoord dat de geselecteerde foto’s uitsluitend voor de gevraagde analyse naar de externe AI-aanbieder worden verzonden. Ik bevestig dat ik het recht heb om ze te verzenden.',
  'De analyse is adviserend en vervangt niet de vereiste controles van de ladingzekering. Volg de toepasselijke voorschriften en de instructies van de vervoerder. De wettelijke en contractuele verplichtingen van de chauffeur, de vervoerder en andere verantwoordelijke partijen blijven ongewijzigd.',
 ],
 ru: [
  'Я согласен на передачу выбранных фотографий внешнему поставщику ИИ исключительно для запрошенного анализа. Подтверждаю, что имею право передавать эти фотографии.',
  'Анализ носит рекомендательный характер и не заменяет необходимых проверок крепления груза. Соблюдайте применимые правила и инструкции перевозчика. Предусмотренные законом и договором обязанности водителя, перевозчика и других ответственных сторон остаются неизменными.',
 ],
 pl: [
  'Wyrażam zgodę na przekazanie wybranych zdjęć zewnętrznemu dostawcy AI wyłącznie w celu przeprowadzenia żądanej analizy. Potwierdzam, że mam prawo je przekazać.',
  'Analiza ma charakter doradczy i nie zastępuje wymaganych kontroli zabezpieczenia ładunku. Należy przestrzegać obowiązujących przepisów i instrukcji przewoźnika. Obowiązki prawne i umowne kierowcy, przewoźnika oraz pozostałych odpowiedzialnych stron pozostają bez zmian.',
 ],
 tr: [
  'Seçilen fotoğrafların yalnızca talep edilen analiz için harici yapay zekâ sağlayıcısına gönderilmesini kabul ediyorum. Bu fotoğrafları iletme hakkına sahip olduğumu onaylıyorum.',
  'Analiz tavsiye niteliğindedir ve yük emniyeti için gerekli kontrollerin yerini almaz. Geçerli mevzuata ve taşıyıcının talimatlarına uyun. Sürücünün, taşıyıcının ve diğer sorumlu tarafların yasal ve sözleşmesel yükümlülükleri değişmeden kalır.',
 ],
 sq: [
  'Pranoj që fotografitë e përzgjedhura t’i dërgohen ofruesit të jashtëm të inteligjencës artificiale vetëm për analizën e kërkuar. Konfirmoj se kam të drejtë t’i dërgoj ato.',
  'Analiza është këshilluese dhe nuk zëvendëson kontrollet e nevojshme për sigurimin e ngarkesës. Respektoni rregullat e zbatueshme dhe udhëzimet e transportuesit. Detyrimet ligjore dhe kontraktuale të shoferit, transportuesit dhe palëve të tjera përgjegjëse mbeten të pandryshuara.',
 ],
 it: [
  'Acconsento all’invio delle foto selezionate al fornitore esterno di IA esclusivamente per l’analisi richiesta. Confermo di avere il diritto di trasmetterle.',
  'L’analisi è indicativa e non sostituisce le verifiche necessarie sul fissaggio del carico. Rispettare le norme applicabili e le istruzioni del vettore. Gli obblighi legali e contrattuali del conducente, del vettore e delle altre parti responsabili restano invariati.',
 ],
 es: [
  'Acepto que las fotos seleccionadas se envíen al proveedor externo de IA exclusivamente para el análisis solicitado. Confirmo que tengo derecho a transmitirlas.',
  'El análisis es orientativo y no sustituye las comprobaciones necesarias de la sujeción de la carga. Respete la normativa aplicable y las instrucciones del transportista. Las obligaciones legales y contractuales del conductor, del transportista y de las demás partes responsables permanecen inalteradas.',
 ],
 sv: [
  'Jag samtycker till att de valda bilderna skickas till den externa AI-leverantören enbart för den begärda analysen. Jag bekräftar att jag har rätt att överföra dem.',
  'Analysen är vägledande och ersätter inte de kontroller som krävs för lastsäkringen. Följ tillämpliga regler och transportörens instruktioner. Förarens, transportörens och övriga ansvariga parters lagstadgade och avtalsenliga skyldigheter förblir oförändrade.',
 ],
};

export const loadSafetyConsentDictionary = Object.fromEntries(Object.entries(copy).map(([language, [consent, disclaimer]]) => [language, {
 'premium.loadSafety.externalProcessingConsent': consent,
 'premium.loadSafety.disclaimer': disclaimer,
}])) as unknown as Record<BasicLanguageCode, Record<string, string>>;
