import type { afterDepartureOperationalEnglish } from './after-departure.operational-i18n';

/** Contextual translations of existing operational policy display; no new policy or certification. */
export const afterDepartureOperationalLocales = {
  "fr": {
    "scenarios": {
      "road-control": {
        "actions": [
          "Confirmez que le véhicule est arrêté en sécurité.",
          "Clarifiez le document ou l’information demandés.",
          "Présentez uniquement les informations disponibles et confirmées."
        ],
        "prohibited": [
          "N’entravez pas le contrôle.",
          "Ne signez pas un texte que vous ne comprenez pas."
        ]
      },
      "incident": {
        "actions": [
          "Interrompez le déroulement normal et protégez les personnes lorsque cela peut se faire en sécurité.",
          "Contactez le service d’urgence approprié.",
          "Communiquez le lieu et la nature du danger."
        ],
        "prohibited": [
          "Ne retardez pas un appel d’urgence pour remplir le formulaire.",
          "Ne manipulez pas de substances ou d’objets dont le risque est inconnu."
        ]
      },
      "breakdown": {
        "actions": [
          "Arrêtez-vous en sécurité lorsqu’il existe un risque.",
          "Décrivez le symptôme observé sans supposer de diagnostic.",
          "Signalez la situation à l’exploitant ou à l’assistance routière."
        ],
        "prohibited": [
          "Ne poursuivez pas la route si la sécurité ne peut pas être établie.",
          "N’effectuez pas de réparations dangereuses sur la chaussée."
        ]
      },
      "fatigue": {
        "actions": [
          "Évitez les interactions complexes pendant la conduite.",
          "Arrêtez-vous à la première occasion sûre.",
          "Informez l’exploitant que le plan doit être revu."
        ],
        "prohibited": [
          "Ne confirmez pas la poursuite du trajet uniquement sous la pression du temps.",
          "N’utilisez pas l’application pendant la conduite."
        ]
      },
      "cargo": {
        "actions": [
          "Ne manipulez pas le chargement lorsque le risque est inconnu.",
          "Arrêtez-vous dans un lieu approprié lorsque cela peut se faire en sécurité.",
          "Contactez l’exploitant et décrivez le signe observé."
        ],
        "prohibited": [
          "Ne retirez pas les scellés et ne réorganisez pas le chargement sans autorisation.",
          "Ne prenez pas de photos depuis une position dangereuse."
        ]
      },
      "route": {
        "actions": [
          "Respectez la signalisation et ne vous engagez pas sur un itinéraire incertain.",
          "Signalez la restriction et le lieu à l’exploitant.",
          "Attendez la confirmation d’un itinéraire compatible."
        ],
        "prohibited": [
          "N’ignorez pas la signalisation locale.",
          "Ne considérez pas une carte générale comme une autorisation d’itinéraire."
        ]
      },
      "weather": {
        "actions": [
          "Réduisez l’exposition et réévaluez les conditions.",
          "Arrêtez-vous en sécurité si la poursuite du trajet est incertaine.",
          "Informez l’exploitant du retard."
        ],
        "prohibited": [
          "N’utilisez pas une vitesse universelle recommandée par l’application.",
          "N’agissez pas à l’encontre des avertissements ou restrictions officiels."
        ]
      },
      "language": {
        "actions": [
          "Gardez le message court et factuel.",
          "Vérifiez les noms, les adresses et les nombres.",
          "Affichez le texte source avec la traduction."
        ],
        "prohibited": [
          "Ne présentez pas la traduction comme certifiée.",
          "Ne transmettez pas le texte sans vérification par l’utilisateur."
        ]
      }
    },
    "limitations": [
      "AGM fournit une assistance opérationnelle, pas des conseils juridiques, médicaux ou techniques.",
      "Les instructions des autorités et des services d’urgence sont prioritaires.",
      "Chaque message, appel ou transmission externe nécessite la confirmation de l’utilisateur."
    ],
    "escalationLabels": {
      "autoritate": "autorité",
      "operator": "exploitant",
      "serviciu-urgență": "service d’urgence",
      "asistență-tehnică": "assistance routière",
      "responsabil-operațional": "responsable des opérations",
      "responsabil-marfă": "personne responsable du chargement",
      "planificator-rută": "planificateur d’itinéraire",
      "serviciu-rutier": "service routier",
      "interlocutor": "interlocuteur",
      "operator-sau-interpret": "exploitant ou interprète"
    },
    "factLabels": {
      "authorityRequest": "demande de l’autorité",
      "approximateLocation": "localisation approximative",
      "injuriesKnown": "état des blessures",
      "observedSymptom": "symptôme observé",
      "observedSymptoms": "signes observés",
      "safeStopAvailable": "possibilité de s’arrêter en sécurité",
      "observedCargoIssue": "problème de chargement observé",
      "leakKnown": "état de la fuite",
      "observedRestriction": "restriction observée",
      "observedCondition": "condition observée",
      "sourceText": "texte source",
      "targetLanguage": "langue cible"
    },
    "emergencyActions": [
      "Interrompez le déroulement normal et donnez la priorité à la sécurité des personnes.",
      "Contactez le service d’urgence approprié.",
      "Suivez les instructions des autorités et des services d’urgence."
    ],
    "unsafeActions": [
      "N’utilisez pas le parcours détaillé pendant la conduite.",
      "Arrêtez-vous à la première occasion sûre."
    ]
  },
  "nl": {
    "scenarios": {
      "road-control": {
        "actions": [
          "Bevestig dat het voertuig veilig stilstaat.",
          "Verduidelijk welk document of welke informatie wordt gevraagd.",
          "Toon alleen beschikbare en bevestigde informatie."
        ],
        "prohibited": [
          "Belemmer de controle niet.",
          "Onderteken geen tekst die u niet begrijpt."
        ]
      },
      "incident": {
        "actions": [
          "Onderbreek het normale verloop en bescherm mensen als dat veilig kan.",
          "Neem contact op met de bevoegde hulpdienst.",
          "Geef de locatie en de aard van het gevaar door."
        ],
        "prohibited": [
          "Stel een noodoproep niet uit om het formulier in te vullen.",
          "Raak geen stoffen of voorwerpen aan waarvan het risico onbekend is."
        ]
      },
      "breakdown": {
        "actions": [
          "Stop veilig wanneer er een risico is.",
          "Beschrijf het waargenomen symptoom zonder een diagnose te veronderstellen.",
          "Meld de situatie aan de vervoersonderneming of pechhulp."
        ],
        "prohibited": [
          "Rijd niet verder als de veiligheid niet kan worden vastgesteld.",
          "Voer geen gevaarlijke reparaties op de rijbaan uit."
        ]
      },
      "fatigue": {
        "actions": [
          "Vermijd ingewikkelde interactie tijdens het rijden.",
          "Stop bij de eerste veilige gelegenheid.",
          "Vertel de vervoersonderneming dat het plan moet worden aangepast."
        ],
        "prohibited": [
          "Bevestig het verder rijden niet uitsluitend vanwege tijdsdruk.",
          "Gebruik de toepassing niet tijdens het rijden."
        ]
      },
      "cargo": {
        "actions": [
          "Raak de lading niet aan wanneer het risico onbekend is.",
          "Stop op een geschikte plaats als dat veilig kan.",
          "Neem contact op met de vervoersonderneming en beschrijf wat u hebt waargenomen."
        ],
        "prohibited": [
          "Verbreek geen verzegeling en verplaats de lading niet zonder toestemming.",
          "Maak geen foto's vanuit een onveilige positie."
        ]
      },
      "route": {
        "actions": [
          "Volg de borden en rijd de onzekere route niet op.",
          "Meld de beperking en de locatie aan de vervoersonderneming.",
          "Wacht op bevestiging van een passende route."
        ],
        "prohibited": [
          "Negeer de plaatselijke borden niet.",
          "Beschouw een algemene kaart niet als toestemming voor de route."
        ]
      },
      "weather": {
        "actions": [
          "Beperk de blootstelling en beoordeel de omstandigheden opnieuw.",
          "Stop veilig als verder rijden onzeker is.",
          "Informeer de vervoersonderneming over de vertraging."
        ],
        "prohibited": [
          "Gebruik geen universele snelheid die de toepassing aanbeveelt.",
          "Handel niet in strijd met officiële waarschuwingen of beperkingen."
        ]
      },
      "language": {
        "actions": [
          "Houd het bericht kort en feitelijk.",
          "Controleer namen, adressen en getallen.",
          "Toon de brontekst samen met de vertaling."
        ],
        "prohibited": [
          "Presenteer de vertaling niet als gecertificeerd.",
          "Verzend de tekst niet zonder controle door de gebruiker."
        ]
      }
    },
    "limitations": [
      "AGM biedt operationele ondersteuning, geen juridisch, medisch of technisch advies.",
      "Instructies van autoriteiten en hulpdiensten hebben voorrang.",
      "Elk extern bericht, gesprek of elke overdracht vereist bevestiging van de gebruiker."
    ],
    "escalationLabels": {
      "autoritate": "bevoegde instantie",
      "operator": "vervoersonderneming",
      "serviciu-urgență": "hulpdienst",
      "asistență-tehnică": "pechhulp",
      "responsabil-operațional": "operationeel verantwoordelijke",
      "responsabil-marfă": "persoon die verantwoordelijk is voor de lading",
      "planificator-rută": "routeplanner",
      "serviciu-rutier": "wegendienst",
      "interlocutor": "gesprekspartner",
      "operator-sau-interpret": "vervoersonderneming of tolk"
    },
    "factLabels": {
      "authorityRequest": "verzoek van de bevoegde instantie",
      "approximateLocation": "geschatte locatie",
      "injuriesKnown": "status van verwondingen",
      "observedSymptom": "waargenomen symptoom",
      "observedSymptoms": "waargenomen tekenen",
      "safeStopAvailable": "mogelijkheid om veilig te stoppen",
      "observedCargoIssue": "waargenomen ladingsprobleem",
      "leakKnown": "status van lekkage",
      "observedRestriction": "waargenomen beperking",
      "observedCondition": "waargenomen omstandigheid",
      "sourceText": "brontekst",
      "targetLanguage": "doeltaal"
    },
    "emergencyActions": [
      "Onderbreek het normale verloop en geef voorrang aan de veiligheid van mensen.",
      "Neem contact op met de bevoegde hulpdienst.",
      "Volg de instructies van autoriteiten en hulpdiensten."
    ],
    "unsafeActions": [
      "Gebruik het uitgebreide stappenplan niet tijdens het rijden.",
      "Stop bij de eerste veilige gelegenheid."
    ]
  },
  "ru": {
    "scenarios": {
      "road-control": {
        "actions": [
          "Убедитесь, что автомобиль остановлен в безопасном месте.",
          "Уточните, какой документ или информация запрашиваются.",
          "Предоставляйте только имеющуюся и подтверждённую информацию."
        ],
        "prohibited": [
          "Не препятствуйте проверке.",
          "Не подписывайте текст, который вы не понимаете."
        ]
      },
      "incident": {
        "actions": [
          "Прервите обычный порядок действий и защитите людей, если это безопасно.",
          "Свяжитесь с соответствующей экстренной службой.",
          "Сообщите местоположение и характер опасности."
        ],
        "prohibited": [
          "Не откладывайте экстренный вызов ради заполнения формы.",
          "Не трогайте вещества или предметы с неизвестным риском."
        ]
      },
      "breakdown": {
        "actions": [
          "При наличии риска остановитесь безопасным образом.",
          "Опишите наблюдаемый симптом, не предполагая диагноз.",
          "Сообщите о ситуации оператору или службе дорожной помощи."
        ],
        "prohibited": [
          "Не продолжайте движение, если безопасность не подтверждена.",
          "Не выполняйте опасный ремонт на проезжей части."
        ]
      },
      "fatigue": {
        "actions": [
          "Избегайте сложного взаимодействия во время вождения.",
          "Остановитесь при первой безопасной возможности.",
          "Сообщите оператору, что план необходимо пересмотреть."
        ],
        "prohibited": [
          "Не подтверждайте продолжение движения только из-за нехватки времени.",
          "Не пользуйтесь приложением во время вождения."
        ]
      },
      "cargo": {
        "actions": [
          "Не трогайте груз, если риск неизвестен.",
          "Остановитесь в подходящем месте, если это безопасно.",
          "Свяжитесь с оператором и опишите наблюдаемый признак."
        ],
        "prohibited": [
          "Не вскрывайте пломбы и не перемещайте груз без разрешения.",
          "Не фотографируйте из небезопасного положения."
        ]
      },
      "route": {
        "actions": [
          "Следуйте дорожным знакам и не выезжайте на маршрут, в котором есть неопределённость.",
          "Сообщите оператору об ограничении и местоположении.",
          "Дождитесь подтверждения подходящего маршрута."
        ],
        "prohibited": [
          "Не игнорируйте местные дорожные знаки.",
          "Не считайте обычную карту разрешением на маршрут."
        ]
      },
      "weather": {
        "actions": [
          "Снизьте воздействие опасных условий и повторно оцените обстановку.",
          "Остановитесь безопасным образом, если возможность продолжения неясна.",
          "Сообщите оператору о задержке."
        ],
        "prohibited": [
          "Не используйте универсальную скорость, рекомендованную приложением.",
          "Не действуйте вопреки официальным предупреждениям или ограничениям."
        ]
      },
      "language": {
        "actions": [
          "Пишите кратко и по существу.",
          "Проверьте имена, адреса и числа.",
          "Покажите исходный текст вместе с переводом."
        ],
        "prohibited": [
          "Не представляйте перевод как заверенный.",
          "Не передавайте текст без проверки пользователем."
        ]
      }
    },
    "limitations": [
      "AGM предоставляет оперативную поддержку, а не юридические, медицинские или технические консультации.",
      "Указания органов власти и экстренных служб имеют приоритет.",
      "Каждое внешнее сообщение, звонок или передача требуют подтверждения пользователя."
    ],
    "escalationLabels": {
      "autoritate": "орган власти",
      "operator": "оператор",
      "serviciu-urgență": "экстренная служба",
      "asistență-tehnică": "дорожная помощь",
      "responsabil-operațional": "руководитель операций",
      "responsabil-marfă": "лицо, ответственное за груз",
      "planificator-rută": "планировщик маршрута",
      "serviciu-rutier": "дорожная служба",
      "interlocutor": "собеседник",
      "operator-sau-interpret": "оператор или переводчик"
    },
    "factLabels": {
      "authorityRequest": "запрос органа власти",
      "approximateLocation": "приблизительное местоположение",
      "injuriesKnown": "сведения о пострадавших",
      "observedSymptom": "наблюдаемый симптом",
      "observedSymptoms": "наблюдаемые признаки",
      "safeStopAvailable": "возможность безопасной остановки",
      "observedCargoIssue": "наблюдаемая проблема с грузом",
      "leakKnown": "сведения об утечке",
      "observedRestriction": "наблюдаемое ограничение",
      "observedCondition": "наблюдаемое условие",
      "sourceText": "исходный текст",
      "targetLanguage": "целевой язык"
    },
    "emergencyActions": [
      "Прервите обычный порядок действий и отдайте приоритет безопасности людей.",
      "Свяжитесь с соответствующей экстренной службой.",
      "Следуйте указаниям органов власти и экстренных служб."
    ],
    "unsafeActions": [
      "Не используйте подробный порядок действий во время вождения.",
      "Остановитесь при первой безопасной возможности."
    ]
  },
  "pl": {
    "scenarios": {
      "road-control": {
        "actions": [
          "Potwierdź, że pojazd stoi w bezpiecznym miejscu.",
          "Wyjaśnij, jaki dokument lub informacja są wymagane.",
          "Przedstawiaj wyłącznie dostępne i potwierdzone informacje."
        ],
        "prohibited": [
          "Nie utrudniaj kontroli.",
          "Nie podpisuj tekstu, którego nie rozumiesz."
        ]
      },
      "incident": {
        "actions": [
          "Przerwij zwykły tok działań i chroń ludzi, jeśli można to zrobić bezpiecznie.",
          "Skontaktuj się z odpowiednimi służbami ratunkowymi.",
          "Podaj lokalizację i rodzaj zagrożenia."
        ],
        "prohibited": [
          "Nie opóźniaj wezwania pomocy w celu wypełnienia formularza.",
          "Nie dotykaj substancji ani przedmiotów o nieznanym ryzyku."
        ]
      },
      "breakdown": {
        "actions": [
          "Zatrzymaj się bezpiecznie, gdy występuje ryzyko.",
          "Opisz zaobserwowany objaw bez zakładania diagnozy.",
          "Zgłoś sytuację operatorowi lub pomocy drogowej."
        ],
        "prohibited": [
          "Nie kontynuuj jazdy, jeśli nie można stwierdzić, że jest bezpiecznie.",
          "Nie wykonuj niebezpiecznych napraw na jezdni."
        ]
      },
      "fatigue": {
        "actions": [
          "Unikaj złożonych interakcji podczas jazdy.",
          "Zatrzymaj się przy pierwszej bezpiecznej okazji.",
          "Poinformuj operatora, że plan wymaga zmiany."
        ],
        "prohibited": [
          "Nie potwierdzaj kontynuowania jazdy wyłącznie z powodu presji czasu.",
          "Nie korzystaj z aplikacji podczas jazdy."
        ]
      },
      "cargo": {
        "actions": [
          "Nie manipuluj ładunkiem, gdy ryzyko jest nieznane.",
          "Zatrzymaj się w odpowiednim miejscu, jeśli jest to bezpieczne.",
          "Skontaktuj się z operatorem i opisz zaobserwowany objaw."
        ],
        "prohibited": [
          "Nie naruszaj plomb ani nie przestawiaj ładunku bez upoważnienia.",
          "Nie rób zdjęć z niebezpiecznej pozycji."
        ]
      },
      "route": {
        "actions": [
          "Stosuj się do znaków i nie wjeżdżaj na niepewną trasę.",
          "Zgłoś operatorowi ograniczenie i lokalizację.",
          "Poczekaj na potwierdzenie zgodnej trasy."
        ],
        "prohibited": [
          "Nie ignoruj lokalnych znaków.",
          "Nie traktuj ogólnej mapy jako zezwolenia na trasę."
        ]
      },
      "weather": {
        "actions": [
          "Ogranicz narażenie i ponownie oceń warunki.",
          "Zatrzymaj się bezpiecznie, jeśli dalsza jazda jest niepewna.",
          "Poinformuj operatora o opóźnieniu."
        ],
        "prohibited": [
          "Nie stosuj uniwersalnej prędkości zalecanej przez aplikację.",
          "Nie postępuj wbrew oficjalnym ostrzeżeniom lub ograniczeniom."
        ]
      },
      "language": {
        "actions": [
          "Zachowaj zwięzłość i rzeczowość wiadomości.",
          "Sprawdź nazwiska, adresy i liczby.",
          "Pokaż tekst źródłowy razem z tłumaczeniem."
        ],
        "prohibited": [
          "Nie przedstawiaj tłumaczenia jako poświadczonego.",
          "Nie wysyłaj tekstu bez sprawdzenia przez użytkownika."
        ]
      }
    },
    "limitations": [
      "AGM zapewnia wsparcie operacyjne, a nie porady prawne, medyczne ani techniczne.",
      "Polecenia władz i służb ratunkowych mają pierwszeństwo.",
      "Każda zewnętrzna wiadomość, rozmowa lub transmisja wymaga potwierdzenia użytkownika."
    ],
    "escalationLabels": {
      "autoritate": "organ władzy",
      "operator": "operator",
      "serviciu-urgență": "służby ratunkowe",
      "asistență-tehnică": "pomoc drogowa",
      "responsabil-operațional": "kierownik operacyjny",
      "responsabil-marfă": "osoba odpowiedzialna za ładunek",
      "planificator-rută": "planista trasy",
      "serviciu-rutier": "służba drogowa",
      "interlocutor": "rozmówca",
      "operator-sau-interpret": "operator lub tłumacz"
    },
    "factLabels": {
      "authorityRequest": "żądanie organu władzy",
      "approximateLocation": "przybliżona lokalizacja",
      "injuriesKnown": "informacje o obrażeniach",
      "observedSymptom": "zaobserwowany objaw",
      "observedSymptoms": "zaobserwowane oznaki",
      "safeStopAvailable": "możliwość bezpiecznego zatrzymania",
      "observedCargoIssue": "zaobserwowany problem z ładunkiem",
      "leakKnown": "informacje o wycieku",
      "observedRestriction": "zaobserwowane ograniczenie",
      "observedCondition": "zaobserwowany warunek",
      "sourceText": "tekst źródłowy",
      "targetLanguage": "język docelowy"
    },
    "emergencyActions": [
      "Przerwij zwykły tok działań i nadaj priorytet bezpieczeństwu ludzi.",
      "Skontaktuj się z odpowiednimi służbami ratunkowymi.",
      "Stosuj się do poleceń władz i służb ratunkowych."
    ],
    "unsafeActions": [
      "Nie korzystaj ze szczegółowego toku działań podczas jazdy.",
      "Zatrzymaj się przy pierwszej bezpiecznej okazji."
    ]
  },
  "tr": {
    "scenarios": {
      "road-control": {
        "actions": [
          "Aracın güvenli şekilde durduğunu doğrulayın.",
          "İstenen belgeyi veya bilgiyi netleştirin.",
          "Yalnızca mevcut ve doğrulanmış bilgileri sunun."
        ],
        "prohibited": [
          "Kontrolü engellemeyin.",
          "Anlamadığınız bir metni imzalamayın."
        ]
      },
      "incident": {
        "actions": [
          "Normal işleyişi durdurun ve güvenli olduğunda insanları koruyun.",
          "Uygun acil yardım birimiyle iletişime geçin.",
          "Konumu ve tehlikenin niteliğini bildirin."
        ],
        "prohibited": [
          "Formu doldurmak için acil yardım çağrısını geciktirmeyin.",
          "Riski bilinmeyen maddelere veya nesnelere dokunmayın."
        ]
      },
      "breakdown": {
        "actions": [
          "Risk varsa güvenli şekilde durun.",
          "Tanı varsaymadan gözlenen belirtiyi açıklayın.",
          "Durumu işletmeciye veya yol yardımına bildirin."
        ],
        "prohibited": [
          "Güvenlik belirlenemiyorsa yola devam etmeyin.",
          "Yol üzerinde tehlikeli onarımlar yapmayın."
        ]
      },
      "fatigue": {
        "actions": [
          "Sürüş sırasında karmaşık etkileşimlerden kaçının.",
          "İlk güvenli fırsatta durun.",
          "İşletmeciye planın gözden geçirilmesi gerektiğini bildirin."
        ],
        "prohibited": [
          "Yalnızca zaman baskısı nedeniyle devam etmeyi onaylamayın.",
          "Sürüş sırasında uygulamayı kullanmayın."
        ]
      },
      "cargo": {
        "actions": [
          "Risk bilinmiyorsa yüke müdahale etmeyin.",
          "Güvenli olduğunda uygun bir yerde durun.",
          "İşletmeciyle iletişime geçin ve gözlenen işareti açıklayın."
        ],
        "prohibited": [
          "İzin olmadan mührü açmayın veya yükü yeniden düzenlemeyin.",
          "Güvensiz bir konumdan fotoğraf çekmeyin."
        ]
      },
      "route": {
        "actions": [
          "İşaretlere uyun ve uygunluğu belirsiz güzergâha girmeyin.",
          "Kısıtlamayı ve konumu işletmeciye bildirin.",
          "Uygun bir güzergâhın onaylanmasını bekleyin."
        ],
        "prohibited": [
          "Yerel işaretleri göz ardı etmeyin.",
          "Genel bir haritayı güzergâh izni olarak değerlendirmeyin."
        ]
      },
      "weather": {
        "actions": [
          "Maruziyeti azaltın ve koşulları yeniden değerlendirin.",
          "Devam etmek belirsizse güvenli şekilde durun.",
          "Gecikmeyi işletmeciye bildirin."
        ],
        "prohibited": [
          "Uygulamanın önerdiği evrensel bir hız değerini kullanmayın.",
          "Resmî uyarılara veya kısıtlamalara aykırı davranmayın."
        ]
      },
      "language": {
        "actions": [
          "Mesajı kısa ve olgulara dayalı tutun.",
          "Adları, adresleri ve sayıları kontrol edin.",
          "Kaynak metni çeviriyle birlikte gösterin."
        ],
        "prohibited": [
          "Çeviriyi onaylı çeviri olarak sunmayın.",
          "Metni kullanıcı incelemesi olmadan göndermeyin."
        ]
      }
    },
    "limitations": [
      "AGM operasyonel destek sağlar; hukuki, tıbbi veya teknik danışmanlık sunmaz.",
      "Yetkili makamların ve acil yardım birimlerinin talimatları önceliklidir.",
      "Her harici mesaj, arama veya aktarım kullanıcı onayı gerektirir."
    ],
    "escalationLabels": {
      "autoritate": "yetkili makam",
      "operator": "işletmeci",
      "serviciu-urgență": "acil yardım birimi",
      "asistență-tehnică": "yol yardımı",
      "responsabil-operațional": "operasyon sorumlusu",
      "responsabil-marfă": "yükten sorumlu kişi",
      "planificator-rută": "güzergâh planlayıcısı",
      "serviciu-rutier": "yol hizmetleri",
      "interlocutor": "muhatap",
      "operator-sau-interpret": "işletmeci veya tercüman"
    },
    "factLabels": {
      "authorityRequest": "yetkili makamın talebi",
      "approximateLocation": "yaklaşık konum",
      "injuriesKnown": "yaralanma durumu",
      "observedSymptom": "gözlenen belirti",
      "observedSymptoms": "gözlenen işaretler",
      "safeStopAvailable": "güvenli durma imkânı",
      "observedCargoIssue": "gözlenen yük sorunu",
      "leakKnown": "sızıntı durumu",
      "observedRestriction": "gözlenen kısıtlama",
      "observedCondition": "gözlenen koşul",
      "sourceText": "kaynak metin",
      "targetLanguage": "hedef dil"
    },
    "emergencyActions": [
      "Normal işleyişi durdurun ve insanların güvenliğine öncelik verin.",
      "Uygun acil yardım birimiyle iletişime geçin.",
      "Yetkili makamların ve acil yardım birimlerinin talimatlarına uyun."
    ],
    "unsafeActions": [
      "Sürüş sırasında ayrıntılı akışı kullanmayın.",
      "İlk güvenli fırsatta durun."
    ]
  },
  "sq": {
    "scenarios": {
      "road-control": {
        "actions": [
          "Konfirmoni që automjeti është ndalur në mënyrë të sigurt.",
          "Sqaroni dokumentin ose informacionin e kërkuar.",
          "Paraqitni vetëm informacionin e disponueshëm dhe të konfirmuar."
        ],
        "prohibited": [
          "Mos pengoni kontrollin.",
          "Mos nënshkruani tekst që nuk e kuptoni."
        ]
      },
      "incident": {
        "actions": [
          "Ndërprisni rrjedhën normale dhe mbroni njerëzit kur kjo mund të bëhet në mënyrë të sigurt.",
          "Kontaktoni shërbimin përkatës të urgjencës.",
          "Njoftoni vendndodhjen dhe natyrën e rrezikut."
        ],
        "prohibited": [
          "Mos e vononi thirrjen e urgjencës për të plotësuar formularin.",
          "Mos prekni substanca ose objekte me rrezik të panjohur."
        ]
      },
      "breakdown": {
        "actions": [
          "Ndaloni në mënyrë të sigurt kur ka rrezik.",
          "Përshkruani simptomën e vërejtur pa supozuar një diagnozë.",
          "Njoftoni situatën te operatori ose asistenca rrugore."
        ],
        "prohibited": [
          "Mos vazhdoni udhëtimin nëse siguria nuk mund të përcaktohet.",
          "Mos kryeni riparime të rrezikshme në karrexhatë."
        ]
      },
      "fatigue": {
        "actions": [
          "Shmangni ndërveprimet e ndërlikuara gjatë drejtimit.",
          "Ndaloni në mundësinë e parë të sigurt.",
          "Njoftoni operatorin që plani duhet rishikuar."
        ],
        "prohibited": [
          "Mos konfirmoni vazhdimin vetëm për shkak të presionit të kohës.",
          "Mos e përdorni aplikacionin gjatë drejtimit."
        ]
      },
      "cargo": {
        "actions": [
          "Mos ndërhyni te ngarkesa kur rreziku është i panjohur.",
          "Ndaloni në një vend të përshtatshëm kur kjo është e sigurt.",
          "Kontaktoni operatorin dhe përshkruani shenjën e vërejtur."
        ],
        "prohibited": [
          "Mos hiqni vulat dhe mos e riorganizoni ngarkesën pa autorizim.",
          "Mos fotografoni nga një pozicion i pasigurt."
        ]
      },
      "route": {
        "actions": [
          "Ndiqni sinjalistikën dhe mos hyni në itinerarin e pasigurt.",
          "Njoftoni operatorin për kufizimin dhe vendndodhjen.",
          "Prisni konfirmimin e një itinerari të përshtatshëm."
        ],
        "prohibited": [
          "Mos shpërfillni sinjalistikën lokale.",
          "Mos e trajtoni një hartë të përgjithshme si autorizim të itinerarit."
        ]
      },
      "weather": {
        "actions": [
          "Ulni ekspozimin dhe rivlerësoni kushtet.",
          "Ndaloni në mënyrë të sigurt kur vazhdimi është i pasigurt.",
          "Njoftoni operatorin për vonesën."
        ],
        "prohibited": [
          "Mos përdorni një shpejtësi universale të rekomanduar nga aplikacioni.",
          "Mos veproni në kundërshtim me paralajmërimet ose kufizimet zyrtare."
        ]
      },
      "language": {
        "actions": [
          "Mbajeni mesazhin të shkurtër dhe faktik.",
          "Kontrolloni emrat, adresat dhe numrat.",
          "Shfaqni tekstin burimor së bashku me përkthimin."
        ],
        "prohibited": [
          "Mos e paraqitni përkthimin si të certifikuar.",
          "Mos e transmetoni tekstin pa kontroll nga përdoruesi."
        ]
      }
    },
    "limitations": [
      "AGM ofron asistencë operacionale, jo këshilla juridike, mjekësore ose teknike.",
      "Udhëzimet e autoriteteve dhe shërbimeve të urgjencës kanë përparësi.",
      "Çdo mesazh, telefonatë ose transmetim i jashtëm kërkon konfirmimin e përdoruesit."
    ],
    "escalationLabels": {
      "autoritate": "autoriteti",
      "operator": "operatori",
      "serviciu-urgență": "shërbimi i urgjencës",
      "asistență-tehnică": "asistenca rrugore",
      "responsabil-operațional": "përgjegjësi operacional",
      "responsabil-marfă": "personi përgjegjës për ngarkesën",
      "planificator-rută": "planifikuesi i itinerarit",
      "serviciu-rutier": "shërbimi rrugor",
      "interlocutor": "bashkëbiseduesi",
      "operator-sau-interpret": "operatori ose përkthyesi"
    },
    "factLabels": {
      "authorityRequest": "kërkesa e autoritetit",
      "approximateLocation": "vendndodhja e përafërt",
      "injuriesKnown": "gjendja e lëndimeve",
      "observedSymptom": "simptoma e vërejtur",
      "observedSymptoms": "shenjat e vërejtura",
      "safeStopAvailable": "mundësia për ndalim të sigurt",
      "observedCargoIssue": "problemi i vërejtur me ngarkesën",
      "leakKnown": "gjendja e rrjedhjes",
      "observedRestriction": "kufizimi i vërejtur",
      "observedCondition": "kushti i vërejtur",
      "sourceText": "teksti burimor",
      "targetLanguage": "gjuha e synuar"
    },
    "emergencyActions": [
      "Ndërprisni rrjedhën normale dhe jepini përparësi sigurisë së njerëzve.",
      "Kontaktoni shërbimin përkatës të urgjencës.",
      "Ndiqni udhëzimet e autoriteteve dhe shërbimeve të urgjencës."
    ],
    "unsafeActions": [
      "Mos e përdorni rrjedhën e detajuar gjatë drejtimit.",
      "Ndaloni në mundësinë e parë të sigurt."
    ]
  }
} satisfies Record<'fr'|'nl'|'ru'|'pl'|'tr'|'sq',typeof afterDepartureOperationalEnglish>;
