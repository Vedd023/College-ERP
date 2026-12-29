/**
 * College ERP — Storage Engine (Firestore)
 * Async CRUD operations over Cloud Firestore.
 *
 * Reads now throw on failure so every page can show a real error state
 * instead of silently rendering an empty list.
 */
const Store = (() => {
  const ts = () => firebase.firestore.FieldValue.serverTimestamp();

  function _docs(snapshot) {
    return snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) }));
  }

  function _checkId(id) {
    const value = String(id == null ? '' : id).trim();
    if (!value) throw new Error('Missing document ID');
    if (value.includes('/')) throw new Error('Document ID cannot contain "/"');
    return value;
  }

  /** Deterministic, URL-safe document ID built from key parts. */
  function docId(...parts) {
    const cleaned = parts.map(part => String(part == null ? '' : part)
      .trim()
      .replace(/[\/\\#\?\*\[\]]/g, '_')
      .replace(/\s+/g, '_'))
      .filter(Boolean);
    const id = cleaned.join('__') || generateId();
    return id.slice(0, 400);
  }

  async function getItems(collection) {
    const snapshot = await db.collection(collection).get();
    return _docs(snapshot);
  }

  async function getItemById(collection, id) {
    if (!id) return null;
    const doc = await db.collection(collection).doc(_checkId(id)).get();
    return doc.exists ? { id: doc.id, ...(doc.data() || {}) } : null;
  }

  async function createItem(collection, data) {
    const itemData = { ...data, createdAt: ts() };
    if (data && data.id) {
      const docIdValue = _checkId(data.id);
      delete itemData.id;
      await db.collection(collection).doc(docIdValue).set(itemData);
      return { id: docIdValue, ...itemData };
    }
    const ref = await db.collection(collection).add(itemData);
    return { id: ref.id, ...itemData };
  }

  /** Create or overwrite a document with a caller-provided ID. */
  async function setItem(collection, id, data, options = {}) {
    const docIdValue = _checkId(id);
    const payload = { ...data };
    delete payload.id;
    await db.collection(collection).doc(docIdValue).set(payload, { merge: !!options.merge });
    return { id: docIdValue, ...payload };
  }

  async function updateItem(collection, id, data) {
    const d = { ...data, updatedAt: ts() };
    delete d.id;
    await db.collection(collection).doc(_checkId(id)).update(d);
    return { id, ...d };
  }

  async function deleteItem(collection, id) {
    await db.collection(collection).doc(_checkId(id)).delete();
    return true;
  }

  async function query(collection, filterFn) {
    return (await getItems(collection)).filter(filterFn);
  }

  async function queryWhere(collection, field, op, value) {
    const snapshot = await db.collection(collection).where(field, op, value).get();
    return _docs(snapshot);
  }

  /** Multiple equality/range filters, e.g. [['course', '==', x], ['semester', '==', y]]. */
  async function queryWheres(collection, filters = []) {
    let ref = db.collection(collection);
    filters.forEach(([field, op, value]) => { ref = ref.where(field, op, value); });
    const snapshot = await ref.get();
    return _docs(snapshot);
  }

  /**
   * Commit batched writes with deterministic IDs.
   * Each op: { type: 'set'|'update'|'delete', collection, id, data?, merge? }
   */
  async function batchWrite(operations = []) {
    if (!operations.length) return 0;
    const chunks = [];
    for (let i = 0; i < operations.length; i += 450) chunks.push(operations.slice(i, i + 450));
    let count = 0;
    for (const chunk of chunks) {
      const batch = db.batch();
      chunk.forEach(op => {
        const ref = db.collection(op.collection).doc(_checkId(op.id));
        if (op.type === 'delete') {
          batch.delete(ref);
        } else if (op.type === 'update') {
          const payload = { ...(op.data || {}) };
          delete payload.id;
          batch.update(ref, payload);
        } else {
          const payload = { ...(op.data || {}) };
          delete payload.id;
          batch.set(ref, payload, op.merge ? { merge: true } : undefined);
        }
        count++;
      });
      await batch.commit();
    }
    return count;
  }

  async function isSeeded() {
    const d = await db.collection('_meta').doc('seeded').get();
    return d.exists;
  }

  async function markSeeded() {
    await db.collection('_meta').doc('seeded').set({ done: true, seededAt: ts() });
  }

  async function seed(collection, items) {
    const existing = await getItems(collection);
    if (existing.length > 0) return false;
    const ops = items.map(item => {
      const docIdValue = item.id || db.collection(collection).doc().id;
      const data = { ...item };
      delete data.id;
      return { type: 'set', collection, id: docIdValue, data };
    });
    await batchWrite(ops);
    return true;
  }

  function generateId() { return db.collection('_').doc().id; }

  return {
    getItems, getItemById, createItem, setItem, updateItem, deleteItem,
    query, queryWhere, queryWheres, batchWrite, docId, generateId,
    isSeeded, markSeeded, seed, timestamp: ts
  };
})();
