import { MOST_RECEIPT_BYTES } from "@/lib/defaults";
import { errorResponse, formOf, refusal, withGoogle } from "@/server/context";
import { uploadReceipt } from "@/server/sheets";

const ALLOWED = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/;

/** A receipt kept in the user's Drive; answers with the link to it */
export async function POST(request: Request) {
  const refused = await refusal(request);
  if (refused) return refused;
  try {
    const form = await formOf(request, MOST_RECEIPT_BYTES);
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
    if (file.size > MOST_RECEIPT_BYTES) return Response.json({ error: "File too large" }, { status: 413 });
    if (!ALLOWED.test(file.type)) return Response.json({ error: "Unsupported file type" }, { status: 415 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = String(form.get("name") || file.name || "receipt").slice(0, 120);
    const result = await withGoogle("en", ({ accessToken }) => uploadReceipt(accessToken, { name, type: file.type, bytes }));
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
