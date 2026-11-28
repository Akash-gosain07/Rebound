import {useAuthStore} from './store';
export const API_BASE_URL=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/+$/,'').replace(/\/api$/,'');
export function photoSrc(url){return typeof url==='string'&&/^https:\/\//i.test(url)?url:API_BASE_URL+(url||'');}
export async function apiRequest(path,{method='GET',body,token,signal}={}){
 const actualToken=token??useAuthStore.getState().token;
 const headers={Accept:'application/json'};if(actualToken)headers.Authorization='Bearer '+actualToken;if(body!==undefined)headers['Content-Type']='application/json';
 const res=await fetch(API_BASE_URL+path,{method,headers,signal,body:body===undefined?undefined:JSON.stringify(body)});
 const data=await res.json().catch(()=>null);
 if(!res.ok||!data){const e=new Error(data?.message||'Unexpected API response ('+res.status+')');e.status=res.status;throw e;}return data;
}
