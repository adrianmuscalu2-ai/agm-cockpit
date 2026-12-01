export const ASSISTANT_ACTION_PROTOCOL = 'agma.actions.v1' as const;
export const assistantActionKinds = ['NAVIGATION', 'CALENDAR', 'ALARM', 'DIAL', 'EMAIL_DRAFT', 'SHARE', 'ASSISTANT'] as const;
export type AssistantActionArguments = {
  action: typeof assistantActionKinds[number];
  value: string | null;
  contextText: string | null;
  contactName: string | null;
  subject: string | null;
  startIso: string | null;
  hour: number | null;
  minute: number | null;
};
export type AssistantActionProposal = {
  protocol: typeof ASSISTANT_ACTION_PROTOCOL;
  id: string;
  expiresAtEpochMs: number;
  arguments: AssistantActionArguments;
};
const keys = ['action', 'value', 'contextText', 'contactName', 'subject', 'startIso', 'hour', 'minute'];

/** Same strict validation at the server boundary and before client confirmation. */
export function validateAssistantAction(value: unknown, now = Date.now()): AssistantActionArguments | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (Object.keys(v).length !== keys.length || Object.keys(v).some(k => !keys.includes(k))) return null;
  if (!assistantActionKinds.includes(v.action as AssistantActionArguments['action'])) return null;
  for (const [key, max] of [['value', 500], ['contextText', 2000], ['contactName', 120], ['subject', 180], ['startIso', 40]] as const) {
    if (v[key] !== null && (typeof v[key] !== 'string' || !v[key].trim() || v[key].length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v[key]))) return null;
  }
  if (v.hour !== null && (!Number.isInteger(v.hour) || Number(v.hour) < 0 || Number(v.hour) > 23)) return null;
  if (v.minute !== null && (!Number.isInteger(v.minute) || Number(v.minute) < 0 || Number(v.minute) > 59)) return null;
  const allowed: Record<AssistantActionArguments['action'], string[]> = {
    NAVIGATION: ['value'], CALENDAR: ['value', 'contextText', 'startIso'], ALARM: ['value', 'hour', 'minute'],
    DIAL: ['contactName'], EMAIL_DRAFT: ['value', 'contextText', 'subject'], SHARE: ['contextText'], ASSISTANT: ['contextText'],
  };
  const action = v.action as AssistantActionArguments['action'];
  if (keys.some(k => k !== 'action' && !allowed[action].includes(k) && v[k] !== null)) return null;
  if (['NAVIGATION', 'CALENDAR', 'EMAIL_DRAFT'].includes(action) && !v.value) return null;
  if (action === 'DIAL' && !v.contactName) return null;
  if (['SHARE', 'EMAIL_DRAFT'].includes(action) && !v.contextText) return null;
  if (action === 'EMAIL_DRAFT' && !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(String(v.value))) return null;
  if (action === 'ALARM' && (v.hour === null || v.minute === null)) return null;
  if (action === 'CALENDAR') {
    if (typeof v.startIso !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v.startIso)) return null;
    const epoch = Date.parse(v.startIso);
    if (!Number.isFinite(epoch) || epoch <= now || epoch > now + 366 * 86400000) return null;
    if (new Date(Date.parse(v.startIso.slice(0, 19) + 'Z')).toISOString().slice(0, 19) !== v.startIso.slice(0, 19)) return null;
  }
  return { ...v } as AssistantActionArguments;
}

export function validateAssistantProposal(value: unknown, now = Date.now()): AssistantActionProposal | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as AssistantActionProposal;
  if (v.protocol !== ASSISTANT_ACTION_PROTOCOL || typeof v.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(v.id)) return null;
  if (!Number.isFinite(v.expiresAtEpochMs) || v.expiresAtEpochMs <= now || v.expiresAtEpochMs > now + 310000) return null;
  const args = validateAssistantAction(v.arguments, now);
  return args ? { protocol: v.protocol, id: v.id, expiresAtEpochMs: v.expiresAtEpochMs, arguments: args } : null;
}

export function assistantActionReview(args: AssistantActionArguments, language: string): string {
  const ro = language === 'ro';
  const labels = ro
    ? { NAVIGATION: 'Deschid navigația către', CALENDAR: 'Pregătesc în calendar', ALARM: 'Pregătesc alarma', DIAL: 'Caut în contactele telefonului', EMAIL_DRAFT: 'Pregătesc un e-mail către', SHARE: 'Deschid partajarea pentru', ASSISTANT: 'Transfer către asistentul telefonului' }
    : { NAVIGATION: 'Open navigation to', CALENDAR: 'Prepare calendar event', ALARM: 'Prepare alarm', DIAL: 'Look up phone contact', EMAIL_DRAFT: 'Prepare email to', SHARE: 'Open sharing for', ASSISTANT: 'Hand off to the phone assistant' };
  const details = [args.value, args.contactName, args.subject, args.contextText,
    args.startIso ? args.startIso.replace('T', ' ').replace(/:00(?=Z|[+-])/, '') : null,
    args.hour !== null ? `${String(args.hour).padStart(2, '0')}:${String(args.minute).padStart(2, '0')}` : null,
  ].filter(Boolean).join('\n');
  return `${labels[args.action]}:\n${details}\n${ro ? 'Este o propunere; nimic nu a fost executat. Confirmi sau vrei să modificăm detaliile?' : 'This is a proposal; nothing has been executed. Confirm, or tell me what to change.'}`;
}
