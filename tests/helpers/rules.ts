import type { Rule } from "@/lib/types";

/** A minimal Rule for pure-function tests. */
export function rule(over: Partial<Rule> & Pick<Rule, "id">): Rule {
  return {
    number: 1,
    scope: "org",
    projectId: null,
    topicId: "t-releases",
    title: `Title of ${over.id}`,
    text: "First sentence of the rule. Second sentence with   more words.",
    appliesWhen: "Someone is about to merge.",
    priority: 5,
    active: true,
    source: "ai",
    version: 1,
    versions: [],
    createdBy: "Arjun Rao",
    updatedAt: new Date(0).toISOString(),
    ...over,
  };
}
