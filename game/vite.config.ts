import { defineConfig } from "vite";

// Данные карты лежат в ../data, вне корня Vite, поэтому разрешаем чтение уровнем выше.
export default defineConfig({
  server: { fs: { allow: [".."] } },
});
