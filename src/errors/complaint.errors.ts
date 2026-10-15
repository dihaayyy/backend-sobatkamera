// Pesan error dari complaint.service beserta status HTTP-nya
export const COMPLAINT_ERROR_STATUS: Record<string, number> = {
  "Complaint not found": 404,
  "Transaction not found": 404,
  "Unauthorized to view this complaint": 403,
  "Unauthorized to update this complaint": 403,
  "You can only complain about your own transactions": 403,
  "Only confirmed or completed transactions can be complained about": 400,
  "An open complaint already exists for this transaction": 400,
};
