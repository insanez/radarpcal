import { Hono } from "hono"
import type { AppEnv } from "../env"
import { exigirAdmin } from "../middleware/admin"
export const admin = new Hono<AppEnv>()
admin.use("*", exigirAdmin)
admin.get("/eu", (c) => c.json(c.get("admin")))
