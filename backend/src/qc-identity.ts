export function redactObjectionForViewer<T extends Record<string, unknown>>(
  row: T,
  seeQc: boolean,
): T {
  if (seeQc) {
    return { ...row };
  }
  return {
    ...row,
    evaluator_id: null,
    evaluator_name: null,
    reviewer_name: null,
    reviewed_by: null,
  };
}

export function redactHistoryEntryForViewer<
  T extends { changed_by: string | null; changed_by_name: string | null },
>(entry: T, seeQc: boolean, actorIsQc: boolean): T {
  if (seeQc || !actorIsQc) {
    return { ...entry };
  }
  return {
    ...entry,
    changed_by: null,
    changed_by_name: null,
  };
}

export function redactEvaluationForViewer<
  T extends { evaluator_id?: string | null; evaluator_name?: string | null },
>(row: T, seeQc: boolean): T {
  if (seeQc) {
    return { ...row };
  }
  return {
    ...row,
    evaluator_id: null,
    evaluator_name: null,
  };
}
