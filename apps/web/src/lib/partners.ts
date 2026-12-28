import { CUSTOM_PARTNER_ID, partnerSchema, type PartnerContent, type Published } from "@lingos/core";
import { useLiveQuery } from "dexie-react-hooks";
import { useContent } from "./content";
import { db } from "./db";

/** The admin's partners plus the learner's own one, which stays on this device. */
export function usePartners() {
  const { partner } = useContent();
  const own = useLiveQuery(async () => {
    const p = partnerSchema.safeParse((await db.meta.get("customPartner"))?.value);
    return { value: p.success ? p.data : null };
  }, []);
  const custom: Published<"partner"> | null = own?.value ? { id: CUSTOM_PARTNER_ID, ...own.value } : null;
  return { ready: own !== undefined && partner.length + (custom ? 1 : 0) > 0, partners: partner, custom };
}

export const saveCustomPartner = (p: PartnerContent) => db.meta.put({ key: "customPartner", value: p });
