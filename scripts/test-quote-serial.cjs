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
const {quoteNumber}=load("lib/quotation-serial",{"./document-number":load("lib/document-number",{"server-only":{},"@/lib/prisma":{},"@/lib/invoice-sequence":{}})});
async function test(){
 let next=3;
 const date=new Date("2026-12-30");
 const tx={
   companySettings:{findUnique:async()=>({quotationRefPrefix:"RE/QTN"})},
   documentSequence:{
     upsert:async({update})=>({nextValue:next+=update.nextValue.increment}),
     updateMany:async({data,where})=>{if(next<=where.nextValue.lte)next=data.nextValue}
   },
   quotation:{findFirst:async({where})=>where.OR[0].quoteNo.endsWith("/001"),findUnique:async()=>null}
 };
 assert.equal(await quoteNumber(tx,date,27,"test"),"RE/QTN/26-27/027");
 assert.equal(next,28);
 assert.equal(await quoteNumber(tx,date),"RE/QTN/26-27/028");
 assert.equal(await quoteNumber(tx,date,9),"RE/QTN/26-27/009");
 assert.equal(next,29);
 await assert.rejects(quoteNumber(tx,date,1),/DUPLICATE_QUOTE/);
 console.log("Manual, auto, backfill and duplicate checks passed");
}
test().catch(e=>{console.error(e);process.exitCode=1});
