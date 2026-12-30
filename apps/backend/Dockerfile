FROM node:22-alpine AS build
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages/protocol ./packages/protocol
COPY apps/backend ./apps/backend
RUN node -e "const fs=require('fs'),p=JSON.parse(fs.readFileSync('package.json','utf8'));p.workspaces=['packages/protocol','apps/backend'];fs.writeFileSync('package.json',JSON.stringify(p,null,2));"
RUN npm install --workspaces --include-workspace-root=false
RUN npm --workspace=@sam/protocol run build && npm --workspace=@sam/backend run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/protocol ./packages/protocol
COPY --from=build /app/apps/backend ./apps/backend
EXPOSE 8443
CMD ["node", "apps/backend/dist/index.js"]
