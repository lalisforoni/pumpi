// The adapter contract is read(key) and atomic update(key, synchronousMutator).
// A native adapter can implement update with a SQLite transaction.
export function createIndexedDatabase(indexedDB) {
  let opening;
  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open("pumpi-local", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("records");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          database.onversionchange = () => {
            database.close();
            opening = undefined;
          };
          resolve(database);
        };
      }).catch((error) => {
        opening = undefined;
        throw error;
      });
    }
    return opening;
  }

  async function transact(key, change) {
    const database = await open();
    return new Promise((resolve, reject) => {
      const transaction = change
        ? database.transaction("records", "readwrite", { durability: "strict" })
        : database.transaction("records", "readonly");
      const records = transaction.objectStore("records");
      const request = records.get(key);
      let result;
      let mutationError;
      request.onsuccess = () => {
        try {
          result = change ? change(request.result) : request.result;
          if (change) records.put(result, key);
        } catch (error) {
          mutationError = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(mutationError || transaction.error || new Error("Transação cancelada"));
    });
  }

  return {
    read: (key) => transact(key),
    update: (key, change) => transact(key, change),
  };
}
