const languages=['ro','de','en','fr','nl','ru','pl','tr','sq','it','es','sv'] as const;
type Language=typeof languages[number];
const keys=['NAVIGATION','CALENDAR','ALARM','DIAL','EMAIL_DRAFT','SHARE','ASSISTANT','proposal'] as const;
type Row=readonly [string,string,string,string,string,string,string,string];
const rows:Record<Language,Row>={
 ro:['Deschid navigația către','Pregătesc în calendar','Pregătesc alarma','Caut în contactele telefonului','Pregătesc un e-mail către','Deschid partajarea pentru','Transfer către asistentul telefonului','Este o propunere; nimic nu a fost executat. Confirmi sau vrei să modificăm detaliile?'],
 de:['Navigation vorbereiten nach','Kalendereintrag vorbereiten','Wecker vorbereiten','Telefonkontakt suchen','E-Mail vorbereiten an','Teilen vorbereiten für','Übergabe an den Telefonassistenten vorbereiten','Dies ist ein Vorschlag; es wurde nichts ausgeführt. Bestätigen Sie oder nennen Sie die gewünschten Änderungen.'],
 en:['Open navigation to','Prepare calendar event','Prepare alarm','Look up phone contact','Prepare email to','Open sharing for','Hand off to the phone assistant','This is a proposal; nothing has been executed. Confirm, or tell me what to change.'],
 fr:['Préparer la navigation vers','Préparer un événement dans le calendrier','Préparer l’alarme','Rechercher un contact du téléphone','Préparer un e-mail à','Préparer le partage de','Préparer le transfert à l’assistant du téléphone','Il s’agit d’une proposition ; rien n’a été exécuté. Confirmez ou indiquez les détails à modifier.'],
 nl:['Navigatie voorbereiden naar','Agenda-afspraak voorbereiden','Wekker voorbereiden','Telefooncontact zoeken','E-mail voorbereiden aan','Delen voorbereiden voor','Overdracht aan de telefoonassistent voorbereiden','Dit is een voorstel; er is niets uitgevoerd. Bevestig of geef aan wat u wilt wijzigen.'],
 ru:['Подготовить навигацию к','Подготовить событие в календаре','Подготовить будильник','Найти контакт в телефоне','Подготовить письмо получателю','Подготовить отправку через меню общего доступа','Подготовить передачу помощнику телефона','Это предложение; никаких действий не выполнено. Подтвердите или укажите, какие детали изменить.'],
 pl:['Przygotuj nawigację do','Przygotuj wydarzenie w kalendarzu','Przygotuj alarm','Wyszukaj kontakt w telefonie','Przygotuj e-mail do','Przygotuj udostępnienie','Przygotuj przekazanie do asystenta telefonu','To propozycja; nie wykonano żadnego działania. Potwierdź lub wskaż szczegóły do zmiany.'],
 tr:['Şuraya navigasyon hazırla','Takvim etkinliği hazırla','Alarm hazırla','Telefon rehberinde kişiyi bul','Şu alıcıya e-posta hazırla','Paylaşımı hazırla','Telefon asistanına aktarımı hazırla','Bu bir öneridir; hiçbir işlem yapılmadı. Onaylayın veya değiştirmek istediğiniz ayrıntıları belirtin.'],
 sq:['Përgatit navigimin drejt','Përgatit ngjarjen në kalendar','Përgatit alarmin','Kërko kontaktin në telefon','Përgatit emailin për','Përgatit ndarjen e','Përgatit kalimin te asistenti i telefonit','Ky është një propozim; nuk është kryer asnjë veprim. Konfirmoni ose tregoni cilat hollësi të ndryshohen.'],
 it:['Prepara la navigazione verso','Prepara un evento nel calendario','Prepara la sveglia','Cerca un contatto del telefono','Prepara un’e-mail a','Prepara la condivisione di','Prepara il passaggio all’assistente del telefono','È una proposta; non è stata eseguita alcuna azione. Conferma o indica quali dettagli modificare.'],
 es:['Preparar la navegación hacia','Preparar un evento en el calendario','Preparar la alarma','Buscar un contacto del teléfono','Preparar un correo para','Preparar el uso compartido de','Preparar la transferencia al asistente del teléfono','Es una propuesta; no se ha ejecutado ninguna acción. Confirma o indica qué detalles deseas cambiar.'],
 sv:['Förbered navigering till','Förbered kalenderhändelse','Förbered alarm','Sök efter telefonkontakt','Förbered e-post till','Förbered delning av','Förbered överlämning till telefonassistenten','Detta är ett förslag; ingenting har utförts. Bekräfta eller ange vilka uppgifter du vill ändra.'],
};
export function assistantActionReviewMessage(language:string,key:typeof keys[number]) {
 if(!languages.includes(language as Language))throw new Error('UNSUPPORTED_ASSISTANT_LANGUAGE');
 return rows[language as Language][keys.indexOf(key)]!;
}
