import { store } from "@/server/store";

export async function GET() {
  try {
    await store.isEmpty();
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
