// Batas maksimal item per halaman, agar client tidak bisa meminta ?limit=100000
export const MAX_PAGE_LIMIT = 50;

const toPositiveInt = (value: unknown) => {
  const parsed = Math.floor(Number(value));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

// Ubah page/limit dari query string menjadi angka yang aman untuk Prisma.
// Nilai tidak valid jatuh ke default; limit dibatasi MAX_PAGE_LIMIT.
export const getPagination = (
  page: unknown,
  limit: unknown,
  defaultLimit = 10
) => {
  const currentPage = toPositiveInt(page) ?? 1;
  const take = Math.min(toPositiveInt(limit) ?? defaultLimit, MAX_PAGE_LIMIT);

  return { currentPage, take, skip: (currentPage - 1) * take };
};

// Objek `meta` di respons list, pasangan dari getPagination
export const pageMeta = (total: number, currentPage: number, take: number) => ({
  total,
  page: currentPage,
  limit: take,
  totalPages: Math.ceil(total / take),
});
