export const PQR_STATUSES = ['abierta','en_atencion','espera_cliente','espera_repartidor','resuelta','cerrada'] as const;
export const PQR_ADMIN_ACTIONS = ['take','note','reply','ask_customer','ask_rider','resolve','close'] as const;
type Transition = Record<string, Partial<Record<string,string>>>;
const transitions: Transition = {
  abierta: {take:'en_atencion',note:'abierta'},
  en_atencion: {take:'en_atencion',note:'en_atencion',reply:'en_atencion',ask_customer:'espera_cliente',ask_rider:'espera_repartidor',resolve:'resuelta'},
  espera_cliente: {note:'espera_cliente',reply:'en_atencion',ask_customer:'espera_cliente',ask_rider:'espera_repartidor',resolve:'resuelta',customer_reply:'en_atencion'},
  espera_repartidor: {note:'espera_repartidor',reply:'en_atencion',ask_customer:'espera_cliente',ask_rider:'espera_repartidor',resolve:'resuelta',rider_reply:'en_atencion'},
  resuelta: {note:'resuelta',close:'cerrada'},
  cerrada: {},
};
export function pqrTransition(status:string, action:string, rider:boolean, text:boolean) {
  const fail=(error='pqr_action_failed')=>({ok:false,next:'',error});
  if(!Object.hasOwn(transitions,status)||status==='cerrada')return fail();
  if(!['take','note','reply','ask_customer','ask_rider','resolve','close','customer_reply','rider_reply'].includes(action))return fail();
  if(action!=='take'&&action!=='close'&&!text)return fail('pqr_body_required');
  if(action==='ask_rider'&&!rider)return fail('pqr_no_rider');
  const next=transitions[status]?.[action];
  return next?{ok:true,next,error:''}:fail();
}
