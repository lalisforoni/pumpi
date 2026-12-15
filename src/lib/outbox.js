// Each collection is ordered independently so an unavailable plans endpoint
// cannot hold up workout history. An unconfirmed operation stays in the outbox.
export async function flushOutbox(store, send, collections, canSend) {
  const { outbox } = await store.read();
  let failed = false;
  for (const collection of collections) {
    for (const operation of outbox.filter((item) => item.collection === collection)) {
      if (!canSend()) return false;
      try {
        if (await send(operation) !== true) throw new Error("Operação sem confirmação");
        await store.acknowledge(operation.key);
      } catch {
        failed = true;
        break;
      }
    }
  }
  return !failed;
}

export async function fetchAllPages(fetchPage, pageSize = 100) {
  const rows = [];
  let cursor;
  while (true) {
    const page = await fetchPage(cursor, pageSize);
    rows.push(...page);
    if (page.length === 0) return rows;
    const next = page.at(-1).id;
    if (next === cursor) throw new Error("Cursor de sincronização repetido");
    cursor = next;
  }
}
