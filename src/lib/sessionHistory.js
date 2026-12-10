export function getSessionSortTime(session) {
  const dateTime = Date.parse(session?.date);

  if (!Number.isNaN(dateTime)) {
    return dateTime;
  }

  return (
    Number(
      session?.finishedAt ??
        session?.startedAt ??
        session?.id ??
        0
    ) || 0
  );
}

export function sortSessions(sessions = []) {
  return [...sessions].sort((a, b) => {
    const diff =
      getSessionSortTime(b) -
      getSessionSortTime(a);

    if (diff !== 0) return diff;

    return Number(b.id || 0) - Number(a.id || 0);
  });
}

function mergeSessionPair(remote, local) {
  if (!remote) return local;
  if (!local) return remote;

  const remoteUpdated = Number(
    remote.updatedAt ||
      remote.finishedAt ||
      remote.startedAt ||
      remote.id ||
      0
  );

  const localUpdated = Number(
    local.updatedAt ||
      local.finishedAt ||
      local.startedAt ||
      local.id ||
      0
  );

  return remoteUpdated >= localUpdated ? remote : local;
}

export function mergeSessions(remote = [], local = []) {
  const remoteById = new Map(
    remote.map((session) => [
      String(session.id),
      session,
    ])
  );

  const localById = new Map(
    local.map((session) => [
      String(session.id),
      session,
    ])
  );

  const ids = new Set([
    ...remoteById.keys(),
    ...localById.keys(),
  ]);

  return sortSessions(
    [...ids].map((id) =>
      mergeSessionPair(
        remoteById.get(id),
        localById.get(id)
      )
    )
  );
}
