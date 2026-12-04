import type { AfterDepartureLanguage } from './after-departure.i18n';
export const afterDepartureAncillary = {
  "ro": {
    "languageLabel": "Limbă",
    "navigation": "Navigare AGM",
    "camera": "Cameră OCR",
    "email": "E-mail",
    "microphone": "Microfon",
    "share": "Distribuie",
    "unsafeProhibition": "Nu interacționa cu aplicația în timpul conducerii."
  },
  "de": {
    "languageLabel": "Sprache",
    "navigation": "AGM-Navigation",
    "camera": "OCR-Kamera",
    "email": "E-Mail",
    "microphone": "Mikrofon",
    "share": "Teilen",
    "unsafeProhibition": "Interagieren Sie während der Fahrt nicht mit der Anwendung."
  },
  "en": {
    "languageLabel": "Language",
    "navigation": "AGM navigation",
    "camera": "OCR camera",
    "email": "Email",
    "microphone": "Microphone",
    "share": "Share",
    "unsafeProhibition": "Do not interact with the application while driving."
  },
  "fr": {
    "languageLabel": "Langue",
    "navigation": "Navigation AGM",
    "camera": "Caméra OCR",
    "email": "E-mail",
    "microphone": "Microphone",
    "share": "Partager",
    "unsafeProhibition": "N’interagissez pas avec l’application pendant la conduite."
  },
  "nl": {
    "languageLabel": "Taal",
    "navigation": "AGM-navigatie",
    "camera": "OCR-camera",
    "email": "E-mail",
    "microphone": "Microfoon",
    "share": "Delen",
    "unsafeProhibition": "Bedien de toepassing niet tijdens het rijden."
  },
  "ru": {
    "languageLabel": "Язык",
    "navigation": "Навигация AGM",
    "camera": "Камера OCR",
    "email": "Эл. почта",
    "microphone": "Микрофон",
    "share": "Поделиться",
    "unsafeProhibition": "Не взаимодействуйте с приложением во время вождения."
  },
  "pl": {
    "languageLabel": "Język",
    "navigation": "Nawigacja AGM",
    "camera": "Aparat OCR",
    "email": "E-mail",
    "microphone": "Mikrofon",
    "share": "Udostępnij",
    "unsafeProhibition": "Nie obsługuj aplikacji podczas jazdy."
  },
  "tr": {
    "languageLabel": "Dil",
    "navigation": "AGM gezinmesi",
    "camera": "OCR kamerası",
    "email": "E-posta",
    "microphone": "Mikrofon",
    "share": "Paylaş",
    "unsafeProhibition": "Sürüş sırasında uygulamayla etkileşim kurmayın."
  },
  "sq": {
    "languageLabel": "Gjuha",
    "navigation": "Navigimi AGM",
    "camera": "Kamera OCR",
    "email": "Posta elektronike",
    "microphone": "Mikrofoni",
    "share": "Ndaj",
    "unsafeProhibition": "Mos ndërveproni me aplikacionin gjatë drejtimit."
  },
  "it": {
    "languageLabel": "Lingua",
    "navigation": "Navigazione AGM",
    "camera": "Fotocamera OCR",
    "email": "E-mail",
    "microphone": "Microfono",
    "share": "Condividi",
    "unsafeProhibition": "Non interagire con l’applicazione durante la guida."
  },
  "es": {
    "languageLabel": "Idioma",
    "navigation": "Navegación AGM",
    "camera": "Cámara OCR",
    "email": "Correo electrónico",
    "microphone": "Micrófono",
    "share": "Compartir",
    "unsafeProhibition": "No interactúe con la aplicación mientras conduce."
  },
  "sv": {
    "languageLabel": "Språk",
    "navigation": "AGM-navigering",
    "camera": "OCR-kamera",
    "email": "E-post",
    "microphone": "Mikrofon",
    "share": "Dela",
    "unsafeProhibition": "Interagera inte med appen under körning."
  }
} satisfies Record<AfterDepartureLanguage,Record<'languageLabel'|'navigation'|'camera'|'email'|'microphone'|'share'|'unsafeProhibition',string>>;

/** Source-aligned wording. Romanian evaluator output remains unchanged. */
export const afterDepartureSemanticCorrections = {
  "ro": {
    "cargoResponsible": "responsabil-marfă",
    "userReview": "Nu transmite textul fără verificarea utilizatorului."
  },
  "de": {
    "cargoResponsible": "für die Ladung verantwortliche Person",
    "userReview": "Übermitteln Sie den Text nicht ohne Prüfung durch den Nutzer."
  },
  "en": {
    "cargoResponsible": "person responsible for the cargo",
    "userReview": "Do not transmit the text without user review."
  },
  "fr": {
    "cargoResponsible": "personne responsable du chargement",
    "userReview": "Ne transmettez pas le texte sans vérification par l’utilisateur."
  },
  "nl": {
    "cargoResponsible": "persoon die verantwoordelijk is voor de lading",
    "userReview": "Verzend de tekst niet zonder controle door de gebruiker."
  },
  "ru": {
    "cargoResponsible": "лицо, ответственное за груз",
    "userReview": "Не передавайте текст без проверки пользователем."
  },
  "pl": {
    "cargoResponsible": "osoba odpowiedzialna za ładunek",
    "userReview": "Nie wysyłaj tekstu bez sprawdzenia przez użytkownika."
  },
  "tr": {
    "cargoResponsible": "yükten sorumlu kişi",
    "userReview": "Metni kullanıcı incelemesi olmadan göndermeyin."
  },
  "sq": {
    "cargoResponsible": "personi përgjegjës për ngarkesën",
    "userReview": "Mos e transmetoni tekstin pa kontroll nga përdoruesi."
  },
  "it": {
    "cargoResponsible": "persona responsabile del carico",
    "userReview": "Non trasmettere il testo senza verifica da parte dell’utente."
  },
  "es": {
    "cargoResponsible": "persona responsable de la carga",
    "userReview": "No transmita el texto sin revisión por parte del usuario."
  },
  "sv": {
    "cargoResponsible": "person som ansvarar för lasten",
    "userReview": "Överför inte texten utan användarens granskning."
  }
} satisfies Record<AfterDepartureLanguage,Record<'cargoResponsible'|'userReview',string>>;
