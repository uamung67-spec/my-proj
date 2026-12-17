import { closeConfigRequest } from "@/lib/config-close-api";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  return closeConfigRequest(req, (await context.params).id, "expire_settle");
}
