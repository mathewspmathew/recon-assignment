import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Member, Project, ProjectSummary, Role, Settings } from "@/lib/types";
import type { Db } from "../db/client";
import { newId } from "../db/ids";
import { checkMatches, checks, members, projectMembers, projects, rules, settings } from "../db/schema";

const WEEK = 7 * 86_400_000;
const memberCols = { id: members.id, name: members.name, email: members.email, role: members.role, title: members.title, onCall: members.onCall };

export const DEFAULT_MODEL = "anthropic/claude-haiku-5.5";

export async function listMembers(db: Db): Promise<Member[]> {
  return db.select(memberCols).from(members).orderBy(asc(members.sort));
}

/** Free login: find a member by email, or add them to every project. */
export async function upsertMember(db: Db, input: { name: string; email: string; role?: Role }): Promise<{ member: Member; created: boolean }> {
  const email = input.email.trim();
  const [existing] = await db.select(memberCols).from(members).where(sql`lower(${members.email}) = lower(${email})`);
  if (existing) return { member: existing, created: false };
  const role: Role = input.role === "lead" ? "lead" : "engineer";
  const member: Member = { id: newId("u"), name: input.name.trim(), email, role, title: role === "lead" ? "Tech lead" : "Engineer", onCall: false };
  const all = await db.select({ id: projects.id }).from(projects);
  await db.insert(members).values(member);
  if (all.length) await db.insert(projectMembers).values(all.map((p) => ({ projectId: p.id, memberId: member.id })));
  return { member, created: true };
}

/** Only one person is on call at a time. */
export async function updateMember(db: Db, id: string, patch: { onCall?: boolean; role?: Role }): Promise<Member | null> {
  const [member] = await db.select(memberCols).from(members).where(eq(members.id, id));
  if (!member) return null;
  if (patch.onCall === true) {
    await db.batch([
      db.update(members).set({ onCall: false }).where(eq(members.onCall, true)),
      db.update(members).set({ onCall: true }).where(eq(members.id, id)),
    ]);
  } else if (patch.onCall === false) {
    await db.update(members).set({ onCall: false }).where(eq(members.id, id));
  }
  if (patch.role === "lead" || patch.role === "engineer") await db.update(members).set({ role: patch.role }).where(eq(members.id, id));
  const [updated] = await db.select(memberCols).from(members).where(eq(members.id, id));
  return updated;
}

export const setOnCall = (db: Db, id: string) => updateMember(db, id, { onCall: true });

export async function onCallMember(db: Db): Promise<Member | null> {
  const [m] = await db.select(memberCols).from(members).where(eq(members.onCall, true)).limit(1);
  return m ?? null;
}

async function memberIdsByProject(db: Db, ids: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (!ids.length) return map;
  const rows = await db
    .select({ projectId: projectMembers.projectId, memberId: projectMembers.memberId })
    .from(projectMembers)
    .innerJoin(members, eq(members.id, projectMembers.memberId))
    .where(inArray(projectMembers.projectId, ids))
    .orderBy(asc(members.sort));
  for (const r of rows) map.set(r.projectId, [...(map.get(r.projectId) ?? []), r.memberId]);
  return map;
}

export async function listProjects(db: Db): Promise<ProjectSummary[]> {
  const since = new Date(Date.now() - WEEK);
  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      ruleCount: sql<number>`(select count(*)::int from ${rules} where ${rules.projectId} = ${projects.id})`,
      violationsThisWeek: sql<number>`(select count(*)::int from ${checkMatches} join ${checks} on ${checks.id} = ${checkMatches.checkId}
        where ${checks.projectId} = ${projects.id} and ${checkMatches.status} = 'conflict' and ${checks.createdAt} > ${since.toISOString()})`,
    })
    .from(projects)
    .orderBy(asc(projects.sort));
  const ids = await memberIdsByProject(db, rows.map((p) => p.id));
  return rows.map((p) => ({ ...p, memberIds: ids.get(p.id) ?? [] }));
}

export async function getProject(db: Db, id: string): Promise<(Project & { members: Member[] }) | null> {
  const [p] = await db.select({ id: projects.id, name: projects.name, description: projects.description }).from(projects).where(eq(projects.id, id));
  if (!p) return null;
  const list = await db
    .select(memberCols)
    .from(projectMembers)
    .innerJoin(members, eq(members.id, projectMembers.memberId))
    .where(eq(projectMembers.projectId, id))
    .orderBy(asc(members.sort));
  return { ...p, memberIds: list.map((m) => m.id), members: list };
}

export async function projectExists(db: Db, id: string): Promise<boolean> {
  return (await db.$count(projects, eq(projects.id, id))) > 0;
}

export async function createProject(db: Db, input: { name: string; description?: string; userId?: string }): Promise<Project> {
  const project: Project = { id: newId("p"), name: input.name.trim(), description: input.description?.trim() ?? "", memberIds: input.userId ? [input.userId] : [] };
  await db.insert(projects).values({ id: project.id, name: project.name, description: project.description });
  if (input.userId) await db.insert(projectMembers).values({ projectId: project.id, memberId: input.userId });
  return project;
}

export async function getSettings(db: Db): Promise<Settings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  return {
    orgName: row?.orgName ?? "Northwind",
    model: `${process.env.OPENROUTER_MODEL || DEFAULT_MODEL} (via OpenRouter)`,
    bands: { tipMax: 3, warnMax: 7 },
  };
}

export async function updateSettings(db: Db, patch: { orgName?: string }): Promise<Settings> {
  const orgName = patch.orgName?.trim();
  if (orgName) await db.insert(settings).values({ id: 1, orgName }).onConflictDoUpdate({ target: settings.id, set: { orgName } });
  return getSettings(db);
}
