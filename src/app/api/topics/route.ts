import { connection } from "next/server";
import { db, newId } from "@/lib/server/db";
import { bad, body, ok } from "@/lib/server/http";

export async function GET() {
  await connection();
  return ok(db().topics);
}

export async function POST(req: Request) {
  const { name } = await body<{ name?: string }>(req);
  if (!name?.trim()) return bad("Give the topic a name.");
  const d = db();
  if (d.topics.some((t) => t.name.toLowerCase() === name.trim().toLowerCase())) return bad("That topic already exists.");
  const topic = { id: newId("t"), name: name.trim() };
  d.topics.push(topic);
  return ok(topic, 201);
}
