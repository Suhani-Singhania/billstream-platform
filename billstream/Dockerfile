# --- Build stage -------------------------------------------------------------
FROM eclipse-temurin:21-jdk-jammy AS build
WORKDIR /app

# Copy wrapper + pom first so dependency resolution is cached in its own layer,
# independent of source changes.
COPY mvnw .
COPY .mvn .mvn
COPY pom.xml .
RUN chmod +x mvnw && ./mvnw -B dependency:go-offline

COPY src src
RUN ./mvnw -B clean package -DskipTests

# --- Runtime stage -------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# Run as a non-root user rather than the container default root.
RUN addgroup -S billstream && adduser -S billstream -G billstream
USER billstream

COPY --from=build /app/target/*.jar app.jar

EXPOSE 8080

# Alpine's busybox wget is used here so the runtime image doesn't need curl installed separately.
# 127.0.0.1, not localhost: avoids depending on IPv4/IPv6 resolution order inside the container (see
# the same note in frontend/Dockerfile, where relying on "localhost" actually broke the healthcheck).
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health | grep -q '"status":"UP"' || exit 1

ENTRYPOINT ["java", "-jar", "app.jar"]
