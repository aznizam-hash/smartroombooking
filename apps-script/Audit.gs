/**
 * Audit Log (Seksyen 17). Tiada fungsi padam melalui dashboard.
 */

function audit_(actor, actionType, entityType, entityId, description) {
  try {
    insert_('AUDIT_LOG', {
      AuditID: newId_('AU'),
      ActorUserID: actor ? actor.UserID : 'SYSTEM',
      ActorName: actor ? actor.FullName : 'SYSTEM',
      ActionType: actionType,
      EntityType: entityType || '',
      EntityID: entityId || '',
      Description: String(description || '').slice(0, 1000),
      CreatedAt: nowStr_()
    });
  } catch (e) {
    console.error('Audit gagal (' + actionType + '): ' + e);
  }
}

function auditList_(p) {
  const q = cleanText_(p.q).toLowerCase();
  const type = cleanText_(p.actionType);
  const pageSize = 50;
  const page = Math.max(1, Math.floor(Number(p.page) || 1));
  let rows = readAll_('AUDIT_LOG').slice().reverse();
  if (type) rows = rows.filter(function (r) { return r.ActionType === type; });
  if (q) {
    rows = rows.filter(function (r) {
      return (r.ActorName + ' ' + r.ActionType + ' ' + r.EntityType + ' ' + r.EntityID + ' ' + r.Description).toLowerCase().indexOf(q) >= 0;
    });
  }
  const types = {};
  readAll_('AUDIT_LOG').forEach(function (r) { types[r.ActionType] = true; });
  return {
    total: rows.length,
    page: page,
    pages: Math.max(1, Math.ceil(rows.length / pageSize)),
    actionTypes: Object.keys(types).sort(),
    items: rows.slice((page - 1) * pageSize, page * pageSize).map(function (r) {
      return {
        id: r.AuditID, at: r.CreatedAt, actorName: r.ActorName, actorId: r.ActorUserID,
        actionType: r.ActionType, entityType: r.EntityType, entityId: r.EntityID, description: r.Description
      };
    })
  };
}
