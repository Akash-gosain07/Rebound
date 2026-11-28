import {useAuthStore} from './store';
// Production uses the REST API on the same Vercel origin, never a local development server.
export const API_BASE_URL=import.meta.env.DEV?(import.meta.env.VITE_API_BASE_URL||'').replace(/\/+$/,'').replace(/\/api$/,''):'';
export function photoSrc(url){return typeof url==='string'&&/^https:\/\//i.test(url)?url:API_BASE_URL+(url||'');}
export async function apiRequest(path,{method='GET',body,token,signal}={}){
 const actualToken=token??useAuthStore.getState().token;
 const headers={Accept:'application/json'};if(actualToken)headers.Authorization='Bearer '+actualToken;if(body!==undefined)headers['Content-Type']='application/json';
 let res;
 try{res=await fetch(API_BASE_URL+path,{method,headers,signal,cache:'no-store',body:body===undefined?undefined:JSON.stringify(body)});}catch(e){if(e.name==='AbortError')throw e;throw new Error('Cannot reach the Rebound server. Check your connection and try again.');}
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data){const e=new Error(data?.message||(res.status===404?'API route missing from deployment.':res.status>=500?'Rebound server temporarily unavailable.':'Unexpected API response ('+res.status+')'));e.status=res.status;throw e;}return data;
}
