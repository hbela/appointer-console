import type { Prisma } from "@prisma/client";
import { CHECKLIST_TEMPLATE } from "@appointer/shared";
import { prisma } from "./prisma.js";

/** Default a health URL from a domain when one wasn't supplied. */
export function defaultHealthUrl(
  domain: string | null | undefined,
  healthUrl: string | null | undefined,
): string | null {
  if (healthUrl) return healthUrl;
  if (domain && domain.trim() !== "") {
    return `https://${domain.trim()}/api/health`;
  }
  return null;
}

/** The checklist rows to seed for a freshly created clinic (PRD §5.6). */
export function checklistSeedData(
  clinicId: string,
): Prisma.ChecklistItemCreateManyInput[] {
  return CHECKLIST_TEMPLATE.map((item) => ({
    clinicId,
    key: item.key,
    phase: item.phase,
    label: item.label,
    order: item.order,
    blocksGoLive: item.blocksGoLive,
  }));
}

/** Include the subscription mirror so list/detail is one query. */
export const clinicInclude = {
  subscription: true,
} satisfies Prisma.ClinicInclude;

/** Non-deleted clinics only, unless explicitly asked otherwise. */
export const notDeleted: Prisma.ClinicWhereInput = { deletedAt: null };
