"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { authorize, ok, fail, zodError } from "./action-utils";
import type { ClientCard } from "@/lib/ai/quote-review";

const schema=z.object({
  name:z.string().trim().min(2).max(200),
  address:z.string().trim().min(5).max(600),
  phone:z.string().trim().regex(/^([6-9]\d{9})?$/,"Check mobile number"),
  contactPerson:z.string().trim().max(150),
  gstin:z.string().trim().toUpperCase().regex(/^24[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/,"Check Gujarat GSTIN"),
  email:z.string().trim().email().or(z.literal(""))
});
export async function confirmAssistantClient(input:ClientCard){
 const {user,error}=await authorize("billing","create");
 if(!user)return error;
 if(!["ADMIN","OWNER"].includes(user.role))return fail("Access denied.");
 const result=schema.safeParse(input);
 if(!result.success)return zodError(result.error);
 const data=result.data;
 const name={equals:data.name,mode:"insensitive" as const};
 const created=await prisma.$transaction(async tx=>{
   const existing=await tx.client.findFirst({where:{OR:[{gstin:{equals:data.gstin,mode:"insensitive"}},{name},{legalName:name}]},select:{id:true}});
   if(existing)return false;
   const record=await tx.client.create({data:{...data,legalName:data.name,state:"Gujarat",stateCode:"24",email:data.email||null,phone:data.phone||null,contactPerson:data.contactPerson||null}});
   await tx.auditLog.create({data:{action:"CLIENT_CREATED",entityType:"Client",entityId:record.id,userId:user.id}});
   return true;
 },{isolationLevel:"Serializable"});
 if(!created)return fail("Name or GSTIN already exists. Review Clients before continuing.");
 revalidatePath("/clients");
 revalidatePath("/billing");
 return ok(data);
}
