import { z } from "zod";

// Schema for changing a user's role (Admin only)
export const updateUserRoleSchema = z.object({
  role: z.enum(["USER", "ADMIN"], {
    error: () => "Role must be 'USER' or 'ADMIN'",
  }),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(3, "Name must be at least 3 characters").max(50).optional(),
    fullname: z.string().trim().max(100, "Full name must be at most 100 characters").nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.fullname !== undefined, {
    message: "Nothing to update",
  });

export const changePasswordSchema = z.object({
  current_password: z.string().min(1, "Current password is required"),
  new_password: z.string().min(6, "Password must be at least 6 characters"),
});

export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
