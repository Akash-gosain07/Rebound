import {useEffect,useState,useRef} from 'react';
import {MessageCircle,Send,Minus,Plus} from 'lucide-react';
import {apiRequest} from '../apiClient';
import {useAuthStore} from '../store';
export default function MatchChat({matchId,status}){
 const user=useAuthStore(s=>s.user);
 const [open,setOpen]=useState(false),[messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const bottom=useRef(null);
 useEffect(()=>{if(!open||!matchId||status==='closed')return;let live=true;async function load(){try{const data=await apiRequest('/api/chat/'+encodeURIComponent(matchId));if(live){setMessages(data.messages);setError('');}}catch(e){if(live)setError(e.message);}}load();const timer=setInterval(load,5000);return()=>{live=false;clearInterval(timer);};},[open,matchId,status]);
 useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest'});},[messages.length]);
 async function send(e){e.preventDefault();const text=draft.trim();if(!text||busy)return;setBusy(true);try{const data=await apiRequest('/api/chat/'+encodeURIComponent(matchId),{method:'POST',body:{text}});setMessages(old=>old.some(m=>m._id===data.message._id)?old:[...old,data.message]);setDraft('');setError('');}catch(e){setError(e.message);}finally{setBusy(false);}}
 if(!matchId||status==='closed')return null;
 return <aside className="fixed bottom-4 right-4 z-50 w-[min(360px,calc(100vw-32px))] bg-surface border border-border rounded-xl shadow-card overflow-hidden">
 <button className="w-full flex items-center gap-2 px-4 py-3 text-white bg-primary-dark text-sm font-semibold" onClick={()=>setOpen(!open)} aria-expanded={open}><MessageCircle size={18}/> Private claim chat <span className="ml-auto">{open?<Minus size={18}/>:<Plus size={18}/>}</span></button>
 {open&&<><div className="p-3 text-xs text-text-secondary border-b border-border">Arrange a public meetup. Do not share banking information.</div><div className="h-56 overflow-y-auto p-3 space-y-2" aria-live="polite">{messages.length===0&&<p className="text-sm text-text-secondary">No messages yet.</p>}{messages.map(m=><div key={m._id} className={'flex '+(m.sender?.userId===user?.userId?'justify-end':'justify-start')}><div className={'max-w-[85%] break-words rounded-lg p-2 text-sm '+(m.sender?.userId===user?.userId?'bg-primary-dark text-white':'bg-secondary text-text-primary')}>{m.text}</div></div>)}<div ref={bottom}/></div>{error&&<p role="alert" className="text-xs text-red-700 p-2">{error}</p>}<form onSubmit={send} className="flex gap-2 p-3 border-t border-border"><input aria-label="Message" maxLength={1000} value={draft} onChange={e=>setDraft(e.target.value)} className="min-w-0 flex-1 input-modern" placeholder="Write a message"/><button disabled={busy||!draft.trim()} aria-label="Send message" className="bg-primary-dark text-white p-3 rounded-lg disabled:opacity-50"><Send size={18}/></button></form></>}
 </aside>;
}
