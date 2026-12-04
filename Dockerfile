# 1. Сборка фронтенд-модулей (Node.js)
FROM node:24-alpine AS frontend-build
WORKDIR /app

# Конфиги линтера и форматтера: модули ссылаются на них как на ../.oxlintrc.json и ../.oxfmtrc.json
COPY .oxlintrc.json .oxfmtrc.json ./

# Копируем package.json всех модулей для кеширования слоев
COPY shared-frontend/package*.json ./shared-frontend/
COPY chess-frontend/package*.json ./chess-frontend/
COPY checkers-frontend/package*.json ./checkers-frontend/
COPY xo-frontend/package*.json ./xo-frontend/
COPY xo-backend/package*.json ./xo-backend/
COPY main-frontend/package*.json ./main-frontend/

# Сборка общего UI-каркаса
WORKDIR /app/shared-frontend
COPY shared-frontend/ ./
RUN npm install && npm run build

# Сборка шахмат
WORKDIR /app/chess-frontend
COPY chess-frontend/ ./
RUN npm install && npm run build

# Сборка шашек
WORKDIR /app/checkers-frontend
COPY checkers-frontend/ ./
RUN npm install && npm run build

# Сборка крестиков-ноликов
WORKDIR /app/xo-frontend
COPY xo-frontend/ ./
RUN npm install && npm run build

# Сборка Node.js-бэкенда крестиков-ноликов (в образе остаются только prod-зависимости)
WORKDIR /app/xo-backend
COPY xo-backend/ ./
RUN npm install && npm run build && npm prune --omit=dev

# Сборка главного UI
WORKDIR /app/main-frontend
COPY main-frontend/ ./
RUN npm install && npm run build

# 2. Сборка Spring Boot (Java 21)
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app

COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle ./gradle
COPY src ./src
COPY chess-backend ./chess-backend
COPY checkers-backend ./checkers-backend

# Копируем собранные ассеты в статику перед сборкой JAR
COPY --from=frontend-build /app/main-frontend/dist ./src/main/resources/static
COPY --from=frontend-build /app/chess-frontend/dist ./src/main/resources/static/chess
COPY --from=frontend-build /app/checkers-frontend/dist ./src/main/resources/static/checkers
COPY --from=frontend-build /app/xo-frontend/dist ./src/main/resources/static/xo

RUN chmod +x ./gradlew

# Исключаем вызов npm-тасок Gradle, так как ассеты уже собраны на этапе frontend-build
RUN ./gradlew bootJar -x syncFrontendStatic -x npmSharedBuild -x npmMainBuild -x npmChessBuild -x npmCheckersBuild -x npmXoBuild -x npmXoBackendBuild --no-daemon

# 3. Минимальный образ для запуска
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# Node.js нужен для бэкенда крестиков-ноликов: Spring запускает его как дочерний процесс
RUN apk add --no-cache nodejs && addgroup -S app && adduser -S app -G app
COPY --from=build /app/build/libs/*.jar app.jar
COPY --from=frontend-build /app/xo-backend/package.json ./xo-backend/package.json
COPY --from=frontend-build /app/xo-backend/dist ./xo-backend/dist
COPY --from=frontend-build /app/xo-backend/node_modules ./xo-backend/node_modules

USER app

EXPOSE 10000
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "app.jar"]