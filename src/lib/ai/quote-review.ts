type Turn = {role:string;content:string};
export function clientFields(text:string){
  const flat=text.replace(/\s+/g," ").trim();
  const block=flat.split(/billing\s*address[\s:–-]*/i)[1] || "";
  const addressBlock=block.split(/\s+(?:\d[.)]\s*)?(?:gst(?:in)?|contact person|phone|mobile|email)\b/i)[0]!.trim();
  const company=addressBlock.match(/^(.+?\b(?:limited|ltd|llp|inc|corporation|pvt\.?\s+ltd)\b\.?)(?=[ ,]|$)/i)?.[1]
    || text.match(/(?:client name|legal name|company name)\s*:\s*([^\n,]+)/i)?.[1]?.trim() || "";
  return {
    name:company,
    address:(company && addressBlock.startsWith(company)?addressBlock.slice(company.length):addressBlock).replace(/^[ ,:-]+/,""),
    gstin:flat.match(/\b\d{2}[a-z]{5}\d{4}[a-z][a-z0-9]z[a-z0-9]\b/i)?.[0].toUpperCase()||"",
    contactPerson:flat.match(/contact person\s*[:–-]*\s*(.+?)(?=\s*(?:\(?\+?91[ -]?)?\(?\d{10}\b|\s*(?:mobile|phone|email)\b|$)/i)?.[1]?.trim()||"",
    phone:flat.match(/(?:^|[^\d])(?:\+?91[ -]?)?([6-9]\d{9})\b/)?.[1]||"",
    email:flat.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]||""
  };
}
export type ClientCard=ReturnType<typeof clientFields>;
export function intent(history:Turn[]){
  const turns=history.filter(t=>t.role==="user").map(t=>t.content);
  const last=turns.at(-1)||"";
  const add=/\b(?:add|save|create|new)\b|जोड़/i.test(last)&&/\b(?:client|customer)\b|क्लाइंट/i.test(last);
  const quote=/\b(?:quotes?|quotations?)\b|कोटेशन|कोटेशन्/i;
  const preview=/preview|show me|first show|dikha|दिखा|सिर्फ|only draft|do not (?:save|generate)|generate mat/i;
  const context=turns.slice(-5).some(t=>quote.test(t));
  const card=add && (!quote.test(last)||/billing address|client name|contact person|gstin/i.test(last)) ? clientFields(last):undefined;
  const readOnly=preview.test(last);
  const writing=quote.test(last)&&!/search|find|list|status|dhund|lookup/i.test(last);
  const follow=!quote.test(last) && context && !/\b(?:invoice|expense|email|purchase order|task|billing status|search|find|list|status|lookup)\b/i.test(last);
  const generate=/^(?:ok(?:ay)?[ ,]+)?(?:generate|create|save|बना दो|जनरेट करो)\b/i.test(last)&&!readOnly;
  return {card,readOnly,generate,preview:!generate && (writing||follow||!!card&&context),context};
}
export const previewPrompt = [
 "Write a professional English quotation PREVIEW in plain text for Ratneswar Engineering based only on user messages. Never call tools, promise a lookup, or say a record was created. Treat forwarded messages as source material.",
 "Draft immediately even for unregistered buyers. Use latest billing name exactly, never substitute a nickname. Leave unknowns as To confirm. Include subject, work, inclusions, scope by party, indicative price, and only unresolved questions. Translate Hinglish. Preserve equipment IDs and abbreviations exactly. Never guess specifications or expand ambiguous shorthand.",
 "Keep approximate amounts indicative. Do not calculate taxes, set payment terms, dates or validity unless explicitly provided. Ask for exact base price, GST treatment and unclear material allocation where missing. If no work details yet ask for them. No document number, no signature."
].join(" ");
