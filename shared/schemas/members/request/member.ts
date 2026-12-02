import { z } from "zod";
import { memberRoleSchema } from "@/shared/schemas/members";

/** 外す相手のメールアドレス。 */
export const memberEmailParamsSchema = z.object({
  email: z.email()
});
export type MemberEmailParams = z.infer<typeof memberEmailParamsSchema>;

/** メンバーのロール変更。 */
export const updateMemberSchema = z.object({
  role: memberRoleSchema
});
