FROM node:20-alpine

WORKDIR /app

# Instalar pnpm según la versión definida en package.json
RUN npm install -g pnpm@9.15.0

# Copiar definición de dependencias y lockfile para aprovechar caché
COPY package.json pnpm-lock.yaml ./

# Instalar dependencias
RUN pnpm install --frozen-lockfile

# Copiar el código fuente
COPY . .

EXPOSE 5173

# Arrancar el servidor de desarrollo de Vite
CMD ["pnpm", "dev", "--host"]
