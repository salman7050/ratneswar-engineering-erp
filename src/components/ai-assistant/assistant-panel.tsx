"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText, Loader2, Mail, Receipt, Search, Send, ShoppingCart, Sparkles, WalletCards, CheckSquare2 } from "lucide-react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendAssistantMessage, type ChatMessage, type AssistantAction } from "@/lib/actions/ai-assistant-actions";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

import { ClientReview } from "./client-review";
import type {ClientCard} from "@/lib/ai/quote-review";

const QUICK_ACTIONS = [
  { icon: Receipt, label: "Billing status", prompt: "Billing status" },
  { icon: WalletCards, label: "Expense analysis · 6 months", prompt: "Expense analysis" },
  { icon: ShoppingCart, label: "Create purchase order", prompt: "Mujhe PO banana hai. Jo details missing ho sirf wahi puchho, existing vendor/site master pehle check karna." },
  { icon: FileText, label: "Prepare quotation", prompt: "Mujhe quotation banana hai. Main Hindi/Hinglish me rough detail dunga; professional English me draft karke missing financial details puchhna." },
  { icon: Receipt, label: "Create invoice", prompt: "Mujhe invoice banana hai. Site/client billing profile check karke jo details missing ho wahi puchho." },
  { icon: Mail, label: "Draft professional email", prompt: "Mujhe ek professional English email draft karna hai. Main Hindi/Hinglish me purpose bataunga." },
  { icon: WalletCards, label: "Record expense / payment", prompt: "Mujhe ek expense/payment record karna hai. Amount, payee, business unit/site aur payment type missing ho to puchhna." },
  { icon: CheckSquare2, label: "Add today's work", prompt: "Aaj ke work me ek task add karna hai. Task detail puchho." },
  { icon: Search, label: "Find ERP record", prompt: "ERP me ye record/document dhundo: " },
];

export function AssistantPanel({ open, onOpenChange, initialPrompt = "" }: { open: boolean; onOpenChange: (v: boolean) => void; initialPrompt?: string }) {
  const [card,setCard]=React.useState<ClientCard>();
  const router = useRouter();
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [actions, setActions] = React.useState<AssistantAction[]>([]);
  const [provider, setProvider] = React.useState("Reports & writing assistant");
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages.length, loading]);
  React.useEffect(() => { if (open && initialPrompt) setInput(initialPrompt); }, [open, initialPrompt]);

  async function send(text: string) {
    if (!text.trim() || loading) return;
    const next = [...messages, { role: "user" as const, content: text.trim() }];
    setMessages(next); setInput(""); setLoading(true);
    try {
      const result = await sendAssistantMessage(next);
      if (!result.ok) { setMessages(messages); setInput(text); toast.error("Ratneswar AI", result.error); return; }
      setCard(result.data.card);
      setProvider(result.data.provider);
      setMessages(result.data.messages);
      if (result.data.actionsTaken.length) { setActions((old) => [...old, ...result.data.actionsTaken]); router.refresh(); }
    } catch {
      setMessages(messages);
      setInput(text);
      toast.error("Ratneswar AI", "Connection interrupted. Check recent records before retrying.");
    } finally {
      setLoading(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent side="right" className="flex w-full flex-col gap-0 border-l border-slate-200 bg-white p-0 sm:max-w-lg">
    <div className="border-b bg-slate-50 px-5 py-4 text-slate-900"><div className="flex items-center gap-3"><div className="rounded-md bg-emerald-100 p-2.5"><Sparkles className="h-5 w-5 text-emerald-800" /></div><div><p className="font-semibold">Ratneswar AI</p><p className="text-xs text-slate-500">{provider.startsWith("Cloudflare") ? "Cloudflare AI" : provider}</p></div></div></div>
    {messages.length > 0 && <div className="flex gap-3 border-b px-4 py-2 text-xs font-medium text-slate-600">
      <button disabled={loading} onClick={() => void send("Billing status")}>Billing status</button>
      <button disabled={loading} onClick={() => void send("Expense analysis")}>Expense analysis</button>
      <button disabled={loading} className="ml-auto text-blue-700" onClick={() => { setCard(undefined); setMessages([]); setActions([]); setInput(""); setProvider("Reports & writing assistant"); }}>New chat</button>
    </div>}
    {actions.length > 0 && <div className="flex flex-wrap gap-2 border-b bg-slate-50 px-4 py-3">{actions.slice(-8).map((action, i) => <a key={`${action.tool}-${i}`} href={action.url} className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50">{action.label}<ExternalLink className="h-3 w-3" /></a>)}</div>}
    <div ref={scrollRef} className="flex-1 overflow-y-auto"><div className="space-y-4 p-4">{messages.length === 0 && <div><p className="mb-3 text-sm leading-6 text-slate-600">Select a report or ask in Hindi, Hinglish or English.</p><div className="grid gap-2 sm:grid-cols-2">{QUICK_ACTIONS.map(({ icon: Icon, label, prompt }) => <button key={label} onClick={() => ["Billing status", "Expense analysis"].includes(prompt) ? void send(prompt) : setInput(prompt)} className="flex items-center gap-3 rounded-md border border-slate-200 bg-white p-2.5 text-left text-sm font-medium text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50/60"><span className="rounded-lg bg-blue-50 p-2 text-blue-700"><Icon className="h-4 w-4" /></span>{label}</button>)}</div></div>}
      {messages.map((message, index) => <div key={index} className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}><div className={cn("min-w-0 max-w-[95%] break-words whitespace-pre-wrap rounded-lg px-4 py-3 text-sm leading-6", message.role === "user" ? "rounded-br-md bg-slate-800 text-white" : "rounded-bl-md border border-slate-200 bg-slate-50 text-slate-800")}>{message.content}{message.role === "assistant" && <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(message.content); toast.success("Copied"); }
        catch { toast.error("Copy unavailable", "Select the text to copy it."); }
      }} className="mt-2 block rounded-md border bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100">Copy text</button>}</div></div>)}
      {card && <ClientReview key={JSON.stringify(card)} busy={loading} lock={setLoading} card={card} onSave={data=>{
        setCard(undefined);
        setMessages(old=>[...old,{role:"user",content:"Confirmed billing details: "+JSON.stringify(data)},{role:"assistant",content:"Client saved: "+data.name+". No quotation generated. Ask for a quotation preview to continue."}]);
        setActions(old=>[...old,{tool:"client",url:"/clients",label:"View clients"}]);
        router.refresh();
      }}/>}
      {loading && <div className="rounded-md border border-blue-100 bg-blue-50 px-3 py-2.5 text-sm text-blue-800"><div className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Preparing your response…</div></div>}
    </div></div>
    <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="border-t bg-white p-3"><div className="flex items-center gap-2"><Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask Ratneswar AI…" disabled={loading} className="h-11" /><Button type="submit" aria-label="Send message" size="icon" className="h-11 w-11 bg-emerald-700 hover:bg-emerald-800" disabled={loading || !input.trim()}><Send className="h-4 w-4" /></Button></div><p className="mt-2 text-center text-[10px] text-slate-400">Billing status and Expense analysis work without AI quota.</p></form>
  </SheetContent></Sheet>;
}
