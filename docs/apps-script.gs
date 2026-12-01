/**
 * Quick QC Pop-up Tracker — Google Apps Script Backend
 *
 * DEPLOY STEPS:
 * 1. Open script.google.com → New Project → paste this code → save as "Quick QC Tracker API"
 * 2. Click Deploy → New deployment → Type: Web app → Execute as: Me → Who has access: Anyone with link
 * 3. Copy the deployed Web App URL → paste into the tracker's Settings modal (API URL field)
 *
 * Required script properties (set via Project Settings → Script properties):
 * - SHEET_ID: The Google Sheet ID where data is stored
 * - API_KEY: Shared secret key (must match tracker's Settings → API Key)
 *
 * Sheet structure (header row 1, data from row 2):
 * A=id, B=date, C=type, D=item, E=qty, F=amount, G=payment, H=customer, I=note,
 * J=created, K=staff, L=voided, M=updatedAt
 *
 * Backward compatibility: rows missing K/L/M (staff/voided/updatedAt) are treated as blank/false/created.
 */

function doGet(e) {
  const action = e?.parameter?.action || 'list';
  const key = e?.parameter?.key;

  if (!verifyKey(key)) {
    return json({ error: 'Invalid or missing API key' }, 401);
  }

  try {
    switch (action) {
      case 'list':
        return handleList();
      default:
        return json({ error: `Unknown action: ${action}` }, 400);
    }
  } catch (err) {
    return json({ error: err.message }, 500);
  }
}

function doPost(e) {
  const key = e?.parameter?.key;

  if (!verifyKey(key)) {
    return json({ error: 'Invalid or missing API key' }, 401);
  }

  let data;
  try {
    data = JSON.parse(e.postData?.contents || '{}');
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const action = data?.action;
  if (!action) {
    return json({ error: 'Missing action' }, 400);
  }

  try {
    switch (action) {
      case 'add':
        return handleAdd(data);
      case 'edit':
        return handleEdit(data);
      case 'void':
        return handleVoid(data);
      default:
        return json({ error: `Unknown action: ${action}` }, 400);
    }
  } catch (err) {
    return json({ error: err.message }, 500);
  }
}

function verifyKey(key) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_KEY');
  return expected && key === expected;
}

function getSheet() {
  const sheetId = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!sheetId) {
    throw new Error('SHEET_ID not configured in script properties');
  }
  const ss = SpreadsheetApp.openById(sheetId);
  let sheet = ss.getSheetByName('Data');
  if (!sheet) {
    sheet = ss.insertSheet('Data');
    setupHeaders(sheet);
  }
  return sheet;
}

function setupHeaders(sheet) {
  const headers = ['id', 'date', 'type', 'item', 'qty', 'amount', 'payment', 'customer', 'note', 'created', 'staff', 'voided', 'updatedAt'];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.setFrozenRows(1);
}

function handleList() {
  const sheet = getSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return json({ rows: [], replace: false });
  }

  const range = sheet.getRange(2, 1, lastRow - 1, 13);
  const values = range.getValues();

  const rows = values.map(row => ({
    id: row[0],
    date: row[1],
    type: row[2],
    item: row[3],
    qty: Number(row[4]) || 0,
    amount: Number(row[5]) || 0,
    payment: row[6],
    customer: row[7],
    note: row[8],
    created: row[9],
    staff: row[10] || '',
    voided: row[11] === true || row[11] === 'true',
    updatedAt: row[12] || row[9]
  })).filter(r => r.id);

  return json({ rows, replace: false });
}

function handleAdd(data) {
  const sheet = getSheet();
  const now = new Date().toISOString();
  const id = data.id || Utilities.getUuid();

  const row = [
    id,
    data.date || '',
    data.type || '',
    data.item || '',
    Number(data.qty) || 0,
    Number(data.amount) || 0,
    data.payment || '',
    data.customer || '',
    data.note || '',
    now,
    data.staff || '',
    false,
    now
  ];

  sheet.appendRow(row);
  return json({ ok: true, id, updatedAt: now });
}

function handleEdit(data) {
  const sheet = getSheet();
  const id = data.id;
  if (!id) {
    return json({ error: 'Missing id for edit' }, 400);
  }

  const patch = data.patch || {};
  const rowNum = findRowById(sheet, id);
  if (!rowNum) {
    return json({ error: 'Row not found' }, 404);
  }

  const now = new Date().toISOString();
  const range = sheet.getRange(rowNum, 1, 1, 13);
  const current = range.getValues()[0];

  const updated = [
    current[0], // id
    patch.date !== undefined ? patch.date : current[1],
    patch.type !== undefined ? patch.type : current[2],
    patch.item !== undefined ? patch.item : current[3],
    patch.qty !== undefined ? Number(patch.qty) : current[4],
    patch.amount !== undefined ? Number(patch.amount) : current[5],
    patch.payment !== undefined ? patch.payment : current[6],
    patch.customer !== undefined ? patch.customer : current[7],
    patch.note !== undefined ? patch.note : current[8],
    current[9], // created (immutable)
    patch.staff !== undefined ? patch.staff : (current[10] || ''),
    current[11], // voided (not editable via edit)
    now // updatedAt
  ];

  range.setValues([updated]);
  return json({ ok: true, id, updatedAt: now });
}

function handleVoid(data) {
  const sheet = getSheet();
  const id = data.id;
  if (!id) {
    return json({ error: 'Missing id for void' }, 400);
  }

  const rowNum = findRowById(sheet, id);
  if (!rowNum) {
    return json({ error: 'Row not found' }, 404);
  }

  const now = new Date().toISOString();
  const range = sheet.getRange(rowNum, 1, 1, 13);
  const current = range.getValues()[0];

  const updated = [
    current[0],
    current[1],
    current[2],
    current[3],
    current[4],
    current[5],
    current[6],
    current[7],
    current[8],
    current[9],
    current[10] || '',
    true, // voided = true
    now // updatedAt
  ];

  range.setValues([updated]);
  return json({ ok: true, id, updatedAt: now });
}

function findRowById(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) {
      return i + 2; // 1-indexed + header row
    }
  }
  return null;
}

function json(obj, status = 200) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
