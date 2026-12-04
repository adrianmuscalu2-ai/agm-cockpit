/** Only live-search classification uses this text; original prompts remain unchanged. */
export function liveSearchText(text: string, language?: string) {
  const original = text.normalize('NFC');
  // French readiness is not Romanian pret (price). Preserve original accents until disambiguated.
  const disambiguated = language === 'fr'
    ? original.replace(/(^|[^\p{L}])prêt(?:e|s|es)?(?=$|[^\p{L}])/giu, '$1ready')
    : original;
  return disambiguated.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function explicitFrenchLiveLookup(text: string, language?: string) {
  if (language !== 'fr') return false;
  const value = liveSearchText(text, language);
  return /\b(?:cherche|recherche|verifie|consulte)\b.{0,60}\b(?:en ligne|internet|web|sources publiques)\b/.test(value)
    || /\b(?:quel|quels|quelle|quelles|combien|verifie|cherche|recherche|trouve|consulte)\b.{0,80}\b(?:prix|tarifs?)\b/.test(value)
    || /\b(?:prix|tarifs?)\b.{0,40}\b(?:actuels?|actuelles?|aujourd'hui)\b/.test(value);
}
