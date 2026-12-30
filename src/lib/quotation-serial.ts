import type { Prisma } from "@prisma/client";
import { financialYear, generateDocumentNumber } from "./document-number";

export async function quoteNumber(tx: Prisma.TransactionClient, date: Date, serial?: number, id?: string) {
  const company = await tx.companySettings.findUnique({ where: {id:"singleton"}, select:{quotationRefPrefix:true} });
  const prefix = company?.quotationRefPrefix.trim().replace(/^\/+|\/+$/g, "") || "RE/QTN";
  if (serial === undefined) return generateDocumentNumber("QUOTATION", date, tx, prefix);
  const fy = financialYear(date);
  const number = [prefix, fy, String(serial).padStart(3, "0")].join("/");
  const key = {kind:"QUOTATION" as const, financialYear:fy};
  await tx.documentSequence.upsert({
    where:{kind_financialYear:key}, create:{...key, nextValue:serial+1},
    update:{nextValue:{increment:0}},
  });
  const conflict = await tx.quotation.findFirst({
    where:{id:id ? {not:id} : undefined, OR:[{quoteNo:number},{referenceNo:number}]},select:{id:true}
  });
  if (conflict) throw new Error("DUPLICATE_QUOTE");
  await tx.documentSequence.updateMany({
    where:{...key, nextValue:{lte:serial}}, data:{nextValue:serial+1},
  });
  return number;
}
