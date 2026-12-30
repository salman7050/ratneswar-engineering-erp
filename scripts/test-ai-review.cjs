const ts = require("typescript"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
function load(file, deps = {}) {
  const out = {};
  new Function(
    "require",
    "exports",
    ts.transpile(fs.readFileSync("src/" + file + ".ts", "utf8"), {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    }),
  )((k) => deps[k] || require(k), out);
  return out;
}
const {intent}=load("lib/ai/quote-review");
const turns=(...texts)=>texts.map(content=>({role:'user',content}));
const quote="Mujhe quotation banana hai. Unit 9 service quote bana he sample buyer ko dena he 3 lakh ke ass pas AVI SRF MJHE YHAA DIKHAO FIR OK BOLUNGAA TO GENERATE KRDENAA";
const add="TO ADD KRDO CLIENT ME , USKE DETAILS DERHAA HU Billing Address: - SAMPLE INFRA LTD 71, Example Society, Gujarat 1. GST no: 24AAAAA1234A1Z0 2. Contact person: Mr. Test Singh (PM) (9000000000)";
assert(intent(turns(quote)).preview);
const follow=intent(turns(quote,add));
assert(follow.preview);
assert.deepEqual(follow.card,{name:"SAMPLE INFRA LTD",address:"71, Example Society, Gujarat",gstin:"24AAAAA1234A1Z0",contactPerson:"Mr. Test Singh (PM)",phone:"9000000000",email:""});
assert(!intent(turns(add)).preview);
assert(!intent(turns(quote,"Generate quotation now")).preview);
assert(!intent(turns(quote,"Create invoice")).preview);
assert(intent(turns("show me quotation before saving")).readOnly);
console.log("Quote intent and billing extraction passed");
const db=async()=>{
 let created=0,audited=0,allowed=true;
 const tx={client:{findFirst:async()=>created?{id:"1"}:null,create:async({data})=>{assert.equal(data.name,follow.card.name);created++;return {id:"1"}}},auditLog:{create:async()=>{audited++}}};
 const {confirmAssistantClient:save}=load('lib/actions/assistant-client',{
   'next/cache':{revalidatePath:()=>{}},
   '@/lib/prisma':{prisma:{$transaction:cb=>cb(tx)}},
   './action-utils':{authorize:async()=>({user:{role:allowed?'ADMIN':'ENGINEER'}}),ok:data=>({ok:true,data}),fail:error=>({ok:false,error}),zodError:()=>({ok:false})}
 });
 allowed=false;assert.equal((await save(follow.card)).ok,false);allowed=true;
 assert.equal((await save({...follow.card,gstin:""})).ok,false);
 assert.equal((await save(follow.card)).ok,true);
 assert.equal((await save(follow.card)).ok,false);
 assert.equal(created,1);assert.equal(audited,1);
 console.log("Client permission, duplicate and audit checks passed");
};
db().catch(e=>{console.error(e);process.exitCode=1});
async function simulate(){
 let calls=0;
 const {sendAssistantMessage}=load("lib/actions/ai-assistant-actions",{
  "@/lib/auth":{getCurrentUser:async()=>({role:"ADMIN",id:"test"})},
  "@/lib/rbac":{can:()=>true},
  "@/lib/rate-limit":{rateLimit:()=>({ok:true})},
  "@/lib/actions/action-utils":{ok:data=>({ok:true,data}),fail:error=>({ok:false,error})},
  "@/lib/ai/tool-handlers":{runAiTool:async()=>{calls++;throw Error("Unexpected tool call")}},
  "@/lib/ai/tools":{AI_TOOLS:[]},
  "@/lib/ai/quote-review":load("lib/ai/quote-review"),
  "@/lib/ai/cloudflare":{callCloudflareAI:async messages=>{if(messages.length>2)assert.match(messages.at(-1).content,/SAMPLE INFRA LTD/);return "Service charges for Unit 2"}}
 });
 const first=await sendAssistantMessage(turns(quote));
 assert.match(first.data.messages.at(-1).content,/QUOTATION PREVIEW/);
 const next=await sendAssistantMessage([...first.data.messages,...turns(add)]);
 assert.equal(next.data.card.name,"SAMPLE INFRA LTD");
 assert.match(next.data.messages.at(-1).content,/Service charges/);
 assert.equal(calls,0);
 console.log("Preview conversation passed without ERP writes or master lookup");
}
simulate().catch(e=>{console.error(e);process.exitCode=1});
