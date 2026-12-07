/** Parse an explicit opening request, then match the complete installed name.
 * Never use fuzzy/substring matching to choose a different application. */
export function normalizeApplicationName(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function applicationOpeningName(text: string): string | undefined {
  const command = normalizeApplicationName(text)
    .replace(/^(?:te rog|va rog|please|bitte)[, ]+/, '')
    .replace(/[, ]+(?:te rog|va rog|please|bitte)[.!?]*$/, '');
  return /^(?:deschide|porneste|open|launch|start|offne|starte|ouvre|lance|apri|avvia|abre|abrir|otworz|uruchom|oppna|starta)\s+(?:(?:aplicatia|the app|app|die app|l['’]application|l['’]app|l['’]applicazione|la aplicacion|aplikacje|appen)\s+)?(.+?)[.!?]*$/.exec(command)?.[1];
}
