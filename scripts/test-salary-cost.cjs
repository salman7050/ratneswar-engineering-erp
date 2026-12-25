const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const XLSX = require("xlsx");
function load(name) {
  const source = fs.readFileSync("src/lib/" + name + ".ts", "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const out = {};
  new Function("exports", "require", js)(out, id => id === "./salary-cost" ? load("salary-cost") : require(id));
  return out;
}
const { parseSalaryWorkbook } = load("salary-parser");
const { salaryCost } = load("salary-cost");
(async () => {
  for (const name of ["Ratilal", "Rattilal", "Rati Lal"]) {
    const book = XLSX.utils.book_new();
    const row = (gross, other) => Object.assign(["SITE TOTAL"], {10: gross, 19: other});
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["1. Gokul"], row(1307889,79000), ["2. " + name + " Labour"], row(180000,0)
    ]), "SALARY NOV-2026");
    const parsed = await parseSalaryWorkbook({arrayBuffer: async () => XLSX.write(book,{type:"array",bookType:"xlsx"})});
    assert.equal(parsed.employeeGross,1307889);
    assert.equal(parsed.cashLabour,180000);
    assert.equal(parsed.totalManpowerCost,1487889);
  }
  assert.deepEqual(salaryCost([{type:"OTHER",grossAmount:"10.01"},{type:"EMPLOYEE_SALARY",grossAmount:0.02}]),
    {employeeGross:10.03,cashLabour:0,totalManpowerCost:10.03});
  console.log("Salary cost tests passed");
})().catch(error=>{ console.error(error); process.exitCode=1; });
