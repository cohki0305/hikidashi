import { z } from "zod";
import { memberRoleSchema } from "./members";

/** GET /api/me の応答。ログイン中のメールアドレスと、メンバーかどうか。 */
export const meResponseSchema = z.object({
  email: z.email(),
  isMember: z.boolean(),
  role: memberRoleSchema.nullable().default(null)
});
export type MeResponse = z.infer<typeof meResponseSchema>;
