import { transportScope } from '../application-access/transport-analysis';

/** An expired session must not abort voice bindings before the existing client
 * can renew it. Private panels stay unbound until their real scope is valid. */
export function bindAuthenticatedAssistantFeature(factory:()=>{dispose():void}, scope=transportScope) {
  let bound:{dispose():void}|undefined;
  let disposed=false;
  function refresh(){
    if(disposed||bound)return Boolean(bound);
    try { scope(); } catch { return false; }
    bound=factory();
    return true;
  }
  refresh();
  return {refresh,dispose(){disposed=true;bound?.dispose();bound=undefined;}};
}
