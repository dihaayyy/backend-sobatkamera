import { z } from "zod";

// Schema for changing a user's role (Admin only)
export const updateUserRoleSchema = z.object({
  role: z.enum(["USER", "ADMIN"], {
    error: () => "Role must be 'USER' or 'ADMIN'",
  }),
});

export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
