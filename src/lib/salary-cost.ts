// Monthly cost uses the same gross basis for both groups, independent of settlements.
export function salaryCost(rows: readonly { type: string; grossAmount: unknown }[]) {
  let employee = 0, labour = 0;
  for (const row of rows) {
    const paise = Math.round(Number(row.grossAmount) * 100);
    if (row.type === "CASH_LABOUR") labour += paise;
    else employee += paise;
  }
  return { employeeGross: employee / 100, cashLabour: labour / 100, totalManpowerCost: (employee + labour) / 100 };
}
