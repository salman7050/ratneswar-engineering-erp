const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const zod = require("zod");
const token = "a".repeat(64);
const member = { id: "member1", allSites: false, siteIds: ["PS2"] };
let active = true, writes = 0, stored;
const prisma = {
  expenseMember: { findFirst: async () => active ? member : null },
  site: { findMany: async ({where}) => where.id.in.filter(id => id === "PS2").map(id=>({id,name:"PS-2"})) },
  expenseSubmission: { create: async data => { writes++; stored=data; return {id:"claim1"}; } },
  $transaction: async fn => fn(prisma)
};
const context = { exports:{}, Date, File, Request, console, crypto: require("node:crypto").webcrypto, require: name => {
  if (name === "zod") return zod;
  if (name === "next/server") return { NextResponse: { json:(body, opts)=>({body,status:opts?.status??200}) } };
  if (name === "@/lib/prisma") return {prisma};
  if (name === "@/lib/supabase/server") return {createAdminClient(){throw Error("No storage for receipt-free claims");}};
  throw Error(name);
}};
const source = fs.readFileSync("src/app/api/expense-link/[token]/submit/route.ts","utf8");
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
const item={date:"2026-12-01",category:"FOOD",siteId:"PS2",siteName:"wrong label",description:"Lunch",amount:100.25,paymentMode:"Cash",reference:null,reimbursementRequested:true};
async function submit(items, t=token) {
  const form=new FormData();form.append("payload",JSON.stringify({note:null,items}));
  return context.exports.POST(new Request("https://example.test/submit",{method:"POST",body:form}),{params:Promise.resolve({token:t})});
}
(async()=>{
  assert.equal((await submit([item],"bad")).status,404);
  assert.equal((await submit([{...item,date:"2026-02-30"}])).status,400);
  assert.equal((await submit([{...item,amount:1.001}])).status,400);
  assert.equal((await submit([{...item,siteId:"wrong"}])).status,403);
  assert.equal((await submit([{...item,siteId:null,siteName:"PS2"}])).status,403);
  member.allSites = true;
  assert.equal((await submit([{...item,siteId:"wrong"}])).status,400);
  member.allSites = false;
  assert.equal(writes,0);
  assert.equal((await submit([item,{...item, amount:320}])).status,200);
  assert.equal(writes,1);
  assert.equal(stored.data.items.create.length,2);
  assert.equal(stored.data.items.create[0].siteName,"PS-2");
  assert.equal(stored.data.memberId,"member1");
  active=false;
  assert.equal((await submit([item])).status,404);
  assert.equal(writes,1);
  console.log("PASS: invalid/revoked token, date and amount validation, site validation, atomic batch and server-derived identity");
})().catch(e=>{console.error(e);process.exitCode=1});
