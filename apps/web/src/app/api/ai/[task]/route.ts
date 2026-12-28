import { AI_TASKS, isAiTask } from "@lingos/core";
import { AiError, runAi, serviceFor } from "@/server/ai";
import { clientAddress, isAdmin } from "@/server/auth";
import { accessKeyValid, clientMark } from "@/server/auth-core";
import { getDb } from "@/server/db";

// The key travels in a header, not a cookie, so another site cannot borrow it.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type, x-ai-service",
  "access-control-allow-methods": "GET, POST",
  "cache-control": "no-store",
};
const MAX_BODY = 3_200_000;
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: CORS });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const NO_KEY = "برای این بخش، کلید دسترسی را در تنظیمات برنامه وارد کن.";
const allowed = async (req: Request) => accessKeyValid(req.headers.get("authorization")) || (await isAdmin());
function failed(task: string, e: unknown) {
  if (e instanceof AiError) return fail(e.message, e.status);
  console.error("ai task failed:", task, e instanceof Error ? e.name : "unknown");
  return fail("سرویس جواب نداد. دوباره امتحان کن.", 500);
}

/** Which service gets this kind of request. The phone asks this first, so the learner can agree to it by name. */
export async function GET(req: Request, { params }: RouteContext<"/api/ai/[task]">) {
  const { task } = await params;
  if (!isAiTask(task)) return fail("این کار وجود ندارد.", 404);
  if (!(await allowed(req))) return fail(NO_KEY, 401);
  try {
    return Response.json({ service: await serviceFor(await getDb(), task) }, { headers: CORS });
  } catch (e) {
    return failed(task, e);
  }
}

export async function POST(req: Request, { params }: RouteContext<"/api/ai/[task]">) {
  const { task } = await params;
  if (!isAiTask(task)) return fail("این کار وجود ندارد.", 404);
  if (!(await allowed(req))) return fail(NO_KEY, 401);
  // Other sites cannot send this type without asking first, which guards the admin cookie.
  if (!req.headers.get("content-type")?.startsWith("application/json")) return fail("درخواست درست نیست.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail("عکس، صدا یا متن خیلی بزرگ است.", 413);
  const text = await req.text();
  if (text.length > MAX_BODY) return fail("عکس، صدا یا متن خیلی بزرگ است.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("درخواست درست نیست.", 400);
  }
  const input = AI_TASKS[task].request.safeParse(body);
  if (!input.success) return fail(task === "transcribe" ? "این صدا خوانده نشد. کوتاه‌تر بگو یا بنویس." : "متن خالی، ناقص یا خیلی بلند است.", 400);
  try {
    const out = await runAi(await getDb(), task, input.data as never, clientMark(await clientAddress()), req.headers.get("x-ai-service"));
    return Response.json(out, { headers: CORS });
  } catch (e) {
    return failed(task, e);
  }
}
