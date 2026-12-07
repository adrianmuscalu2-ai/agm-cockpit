import type { BasicLanguageCode } from '../language-registry';
import type { EffectiveApplicationStatus } from './application-access.effective';
const keys:EffectiveApplicationStatus[]=['AUTHORIZED_FUNCTIONAL','AUTHORIZED_UNAVAILABLE','UNAUTHORIZED','REVOKED','AUTHORIZED_UNVERIFIED'];
const rows:Record<BasicLanguageCode,string[]>={
 ro:['Autorizat și funcțional','Autorizat, dar indisponibil tehnic','Neautorizat','Revocat','Autorizat; verificare pe telefon în așteptare'],
 en:['Authorized and functional','Authorized but technically unavailable','Not authorized','Revoked','Authorized; awaiting device verification'],
 de:['Autorisiert und funktionsfähig','Autorisiert, aber technisch nicht verfügbar','Nicht autorisiert','Widerrufen','Autorisiert; Geräteprüfung ausstehend'],
 fr:['Autorisé et fonctionnel','Autorisé mais techniquement indisponible','Non autorisé','Révoqué','Autorisé ; vérification sur téléphone en attente'],
 nl:['Toegestaan en werkend','Toegestaan maar technisch niet beschikbaar','Niet toegestaan','Ingetrokken','Toegestaan; controle op telefoon in afwachting'],
 ru:['Разрешено и работает','Разрешено, но технически недоступно','Не разрешено','Отозвано','Разрешено; ожидается проверка на телефоне'],
 pl:['Autoryzowane i działające','Autoryzowane, ale technicznie niedostępne','Nieautoryzowane','Cofnięte','Autoryzowane; oczekuje na sprawdzenie w telefonie'],
 tr:['Yetkili ve çalışıyor','Yetkili ancak teknik olarak kullanılamıyor','Yetkisiz','İptal edildi','Yetkili; telefonda doğrulama bekleniyor'],
 sq:['Autorizuar dhe funksional','Autorizuar, por teknikisht i padisponueshëm','Pa autorizim','Revokuar','Autorizuar; në pritje të verifikimit në telefon'],
 it:['Autorizzato e funzionante','Autorizzato ma tecnicamente non disponibile','Non autorizzato','Revocato','Autorizzato; verifica sul telefono in attesa'],
 es:['Autorizado y funcional','Autorizado pero técnicamente no disponible','No autorizado','Revocado','Autorizado; pendiente de verificación en el teléfono'],
 sv:['Godkänd och fungerande','Godkänd men tekniskt otillgänglig','Inte godkänd','Återkallad','Godkänd; väntar på verifiering i telefonen'],
};
export function applicationAccessStatusText(language:BasicLanguageCode,status:EffectiveApplicationStatus){return rows[language][keys.indexOf(status)]!;}
