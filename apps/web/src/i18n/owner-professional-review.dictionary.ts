// OWNER continuation 2026-12-03: 36 contextual corrections and 12 source-language notices.
// Review evidence: owner-continuation/linguistic. No operational rules or calculations change.
import type { BasicLanguageCode } from '../language-registry';

export const ownerProfessionalReviewDictionary: Record<BasicLanguageCode, Record<string, string>> = {
  "ro": {
    "premium.loadSafety.recommendation.processing": "Se pregătește recomandarea…",
    "premium.loadSafety.field.status.request": "Datele evaluării vizuale nu au putut fi procesate.",
    "ocr.status.sourceLanguageRequired": "Selectează limba documentului sursă înainte de a porni OCR."
  },
  "de": {
    "premium.loadSafety.field.status.request": "Die Daten der visuellen Beurteilung konnten nicht verarbeitet werden.",
    "ocr.status.sourceLanguageRequired": "Wählen Sie die Sprache des Quelldokuments aus, bevor Sie OCR starten."
  },
  "en": {
    "premium.loadSafety.field.status.request": "Visual assessment data could not be processed.",
    "ocr.status.sourceLanguageRequired": "Select the source-document language before starting OCR."
  },
  "fr": {
    "premium.loadSafety.field.status.request": "Les données de l’évaluation visuelle n’ont pas pu être traitées.",
    "ocr.status.sourceLanguageRequired": "Sélectionnez la langue du document source avant de lancer l’OCR."
  },
  "nl": {
    "premium.loadSafety.field.status.request": "De gegevens van de visuele beoordeling konden niet worden verwerkt.",
    "ocr.status.sourceLanguageRequired": "Selecteer de taal van het brondocument voordat u OCR start."
  },
  "ru": {
    "premium.loadSafety.field.status.request": "Не удалось обработать данные визуальной оценки.",
    "ocr.status.sourceLanguageRequired": "Выберите язык исходного документа перед запуском OCR."
  },
  "pl": {
    "premium.loadSafety.field.status.request": "Nie udało się przetworzyć danych oceny wizualnej.",
    "ocr.status.sourceLanguageRequired": "Wybierz język dokumentu źródłowego przed uruchomieniem OCR."
  },
  "tr": {
    "premium.loadSafety.field.status.request": "Görsel değerlendirme verileri işlenemedi.",
    "ocr.status.sourceLanguageRequired": "OCR işlemini başlatmadan önce kaynak belgenin dilini seçin."
  },
  "sq": {
    "premium.loadSafety.certainty.probable": "Me gjasë",
    "premium.loadSafety.field.status.request": "Të dhënat e vlerësimit vizual nuk mund të përpunoheshin.",
    "ocr.status.sourceLanguageRequired": "Zgjidhni gjuhën e dokumentit burimor përpara se të nisni OCR."
  },
  "it": {
    "premium.loadSafety.choice.no": "No",
    "premium.loadSafety.description": "Carica o scatta una foto del carico per un’analisi visiva indicativa con l’intelligenza artificiale.",
    "premium.loadSafety.field.photo.right": "Destra",
    "premium.loadSafety.field.ocr.confirm": "Confermo di aver controllato o corretto LC/STF rispetto all’etichetta della cinghia di ancoraggio.",
    "premium.loadSafety.field.photo.strap-label": "Etichetta della cinghia di ancoraggio",
    "premium.loadSafety.recommendation.availableStraps": "Numero di cinghie di ancoraggio disponibili",
    "premium.loadSafety.field.source.confirmed-ocr": "valore OCR confermato",
    "premium.loadSafety.recommendation.recommendedCount": "Numero consigliato a titolo indicativo",
    "premium.loadSafety.recommendation.title": "Raccomandazione per il fissaggio del carico",
    "premium.loadSafety.field.status.request": "Impossibile elaborare i dati della valutazione visiva.",
    "ocr.status.sourceLanguageRequired": "Seleziona la lingua del documento sorgente prima di avviare l’OCR."
  },
  "es": {
    "premium.loadSafety.field.framingHint": "Mantenga la carga y los bordes de la plataforma dentro de la guía.",
    "premium.loadSafety.recommendation.recommendedCount": "Cantidad recomendada a título orientativo",
    "premium.loadSafety.recommendation.status.complete": "La recomendación orientativa y las explicaciones están listas.",
    "premium.loadSafety.recommendation.title": "Recomendación de sujeción de la carga",
    "premium.loadSafety.field.status.request": "No se pudieron procesar los datos de la evaluación visual.",
    "ocr.status.sourceLanguageRequired": "Seleccione el idioma del documento de origen antes de iniciar el OCR."
  },
  "sv": {
    "premium.loadSafety.field.photo.right": "Höger",
    "premium.loadSafety.field.ocr.confidence": "Konfidensnivå för OCR",
    "premium.loadSafety.field.report.missing": "Saknad eller obekräftad information",
    "premium.loadSafety.field.requiredPhotos": "Obligatoriska bildvyer",
    "premium.loadSafety.recommendation.title": "Rekommendation för lastsäkring",
    "premium.loadSafety.recommendation.visibleCount": "Uppskattat antal synliga spännband",
    "premium.loadSafety.field.photo.strap-label": "Etikett på spännband",
    "premium.loadSafety.recommendation.availableStraps": "Antal tillgängliga spännband",
    "premium.loadSafety.recommendation.section.visible": "Synliga spännband, fördelning och placering",
    "premium.loadSafety.field.status.request": "Uppgifterna från den visuella bedömningen kunde inte bearbetas.",
    "ocr.status.sourceLanguageRequired": "Välj källdokumentets språk innan du startar OCR."
  }
};
