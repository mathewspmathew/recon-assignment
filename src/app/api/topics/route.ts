import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { bad, body, ok } from "@/lib/server/http";
import { createTopic, listTopics } from "@/lib/server/repo/rules";

export async function GET() {
  await connection();
  return ok(await listTopics(getDb()));
}

export async function POST(req: Request) {
  const { name } = await body<{ name?: string }>(req);
  if (!name?.trim()) return bad("Give the topic a name.");
  const topic = await createTopic(getDb(), name);
  if (!topic) return bad("That topic already exists.");
  return ok(topic, 201);
}
