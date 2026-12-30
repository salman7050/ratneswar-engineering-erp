"use client";
import {useState} from "react";
import type {ClientCard} from "@/lib/ai/quote-review";
import {confirmAssistantClient} from "@/lib/actions/assistant-client";
import {Button} from "@/components/ui/button";
import {toast} from "@/lib/toast";
const labels={name:"Legal billing name",address:"Billing address",gstin:"Gujarat GSTIN",contactPerson:"Contact person",phone:"Mobile",email:"Email"};
export function ClientReview({card,onSave,busy,lock}:{card:ClientCard;onSave:(data:ClientCard)=>void;busy:boolean;lock:(v:boolean)=>void}){
 const [error,setError]=useState("");
 return <form className="rounded-lg border p-4 space-y-3 text-sm" onSubmit={async e=>{
  e.preventDefault();
  if(busy)return;
  const fields=new FormData(e.currentTarget);
  lock(true);setError("");
  try{
   const result=await confirmAssistantClient(Object.fromEntries(fields) as ClientCard);
   if(!result.ok){setError(result.error);return;}
   onSave(result.data);toast.success("Client saved");
  }catch{setError("Could not confirm save. Check Clients before retrying.");}
  finally{lock(false);}
 }}>
 <strong>New client · Gujarat</strong>
 <p className="text-xs text-slate-600">Check the legal name against the GST certificate. Saving this client does not create a quotation.</p>
 {(Object.keys(labels) as (keyof ClientCard)[]).map(k=><label key={k} className="block text-xs">{labels[k]}<input className="mt-1 block w-full rounded-md border p-2 text-sm" name={k} required={["name","address","gstin"].includes(k)} defaultValue={card[k]} disabled={busy}/></label>)}
 {error&&<p role="alert" className="text-red-700">{error}</p>}
 <div className="flex items-center gap-4"><Button type="submit" disabled={busy}>Confirm & save client</Button><a className="text-blue-700" href="/clients">View clients</a></div>
 </form>
}
