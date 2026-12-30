# --- Base --- (foundation from all of the stages)
FROM node:24-bookworm-slim AS base
## Prisma engines do need OpenSSL
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# --- Build --- (all the dependencies & compilers from TS)
FROM base AS build
## Copy dependencies files to cache npm ci layers.
COPY package.json package-lock.json ./
## Schema needed for postinstall -prisma generate-
COPY prisma ./prisma
RUN npm ci
# Copy the rest of the code, compile to dist/
COPY . .
RUN npm run build

# --- Runner --- (last image)
FROM base AS runner
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
# Clear devDependencies - (typescript, tsx, @types/*, prisma, CLI)
RUN npm prune --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
# DO NOT run this as a root for safety reasons.
USER node
EXPOSE 5000

# Run the API.
CMD ["node", "dist/server.js"]