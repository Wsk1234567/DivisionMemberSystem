(function (root) {
  'use strict';
  // Annual Income & Expense statement (Treasurer, Owner 2026-12-20): PDF + Excel.
  // Same layout as the approved Excel: St John logo + division header, bordered
  // Description / Amount (RM) / Total (RM) table, surplus row, notes, division assets list
  // (notes and assets only when there are any),
  // Prepared by Treasurer / Verified by Chairman. Long lists flow onto more pages;
  // the letterhead (and the table header) repeat on each page.
  const HEADER_LINES = ['St. John Ambulans Malaysia Negeri Pahang', 'Kawasan Pahang Tengah', 'SMJK Triang Combined Cadet Division'];
  const LOGO_JPEG_BASE64 = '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';
  const STYLES_XML = '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="165" formatCode="#,##0.00_);(#,##0.00)"/><numFmt numFmtId="164" formatCode="#,##0.00_);(#,##0.00);&quot;-&quot;_)"/></numFmts><fonts count="6"><font><name val="Calibri"/><family val="2"/><color rgb="FF000000"/><sz val="11"/></font><font><name val="Arial"/><b val="1"/><sz val="11"/></font><font><name val="Arial"/><b val="1"/><sz val="12"/></font><font><name val="Arial"/><b val="1"/><sz val="10"/></font><font><name val="Arial"/><sz val="10"/></font><font><name val="Arial"/><sz val="9"/></font></fonts><fills count="4"><fill><patternFill/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="00D9D9D9"/><bgColor rgb="00D9D9D9"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="00F2F2F2"/><bgColor rgb="00F2F2F2"/></patternFill></fill></fills><borders count="17"><border><left/><right/><top/><bottom/><diagonal/></border><border><bottom style="medium"><color rgb="00000000"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><top style="thin"><color rgb="00000000"/></top><bottom style="thin"><color rgb="00000000"/></bottom></border><border><top style="thin"><color rgb="00000000"/></top><bottom style="thin"><color rgb="00000000"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><right style="thin"><color rgb="00000000"/></right><top style="thin"><color rgb="00000000"/></top><bottom style="thin"><color rgb="00000000"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><top style="thin"><color rgb="00000000"/></top><bottom style="thin"><color rgb="00BFBFBF"/></bottom></border><border><top style="thin"><color rgb="00000000"/></top><bottom style="thin"><color rgb="00BFBFBF"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><right style="thin"><color rgb="00000000"/></right><top style="thin"><color rgb="00000000"/></top><bottom style="thin"><color rgb="00BFBFBF"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><top style="thin"><color rgb="00BFBFBF"/></top><bottom style="thin"><color rgb="00BFBFBF"/></bottom></border><border><top style="thin"><color rgb="00BFBFBF"/></top><bottom style="thin"><color rgb="00BFBFBF"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><right style="thin"><color rgb="00000000"/></right><top style="thin"><color rgb="00BFBFBF"/></top><bottom style="thin"><color rgb="00BFBFBF"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><top style="thin"><color rgb="00000000"/></top><bottom style="double"><color rgb="00000000"/></bottom></border><border><top style="thin"><color rgb="00000000"/></top><bottom style="double"><color rgb="00000000"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><right style="thin"><color rgb="00000000"/></right><top style="thin"><color rgb="00000000"/></top><bottom style="double"><color rgb="00000000"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><top style="thin"><color rgb="00BFBFBF"/></top><bottom style="thin"><color rgb="00000000"/></bottom></border><border><top style="thin"><color rgb="00BFBFBF"/></top><bottom style="thin"><color rgb="00000000"/></bottom></border><border><left style="thin"><color rgb="00000000"/></left><right style="thin"><color rgb="00000000"/></right><top style="thin"><color rgb="00BFBFBF"/></top><bottom style="thin"><color rgb="00000000"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="40"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" applyAlignment="1" xfId="0"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyAlignment="1" xfId="0"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="2" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" indent="1"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="3" xfId="0"/><xf numFmtId="0" fontId="3" fillId="2" borderId="2" applyAlignment="1" xfId="0"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="4" applyAlignment="1" xfId="0"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="5" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" indent="1"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="6" xfId="0"/><xf numFmtId="0" fontId="3" fillId="3" borderId="5" xfId="0"/><xf numFmtId="0" fontId="3" fillId="3" borderId="7" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="8" xfId="0"/><xf numFmtId="0" fontId="4" fillId="0" borderId="9" applyAlignment="1" xfId="0"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="164" fontId="4" fillId="0" borderId="8" xfId="0"/><xf numFmtId="0" fontId="4" fillId="0" borderId="10" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0"/><xf numFmtId="0" fontId="3" fillId="0" borderId="3" applyAlignment="1" xfId="0"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="2" xfId="0"/><xf numFmtId="164" fontId="3" fillId="0" borderId="4" xfId="0"/><xf numFmtId="0" fontId="3" fillId="2" borderId="11" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" indent="1"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="12" xfId="0"/><xf numFmtId="0" fontId="3" fillId="2" borderId="11" xfId="0"/><xf numFmtId="164" fontId="3" fillId="2" borderId="13" applyAlignment="1" xfId="0"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="3" fillId="2" borderId="3" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" indent="1"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="8" applyAlignment="1" xfId="0"><alignment horizontal="center"/></xf><xf numFmtId="1" fontId="4" fillId="0" borderId="10" applyAlignment="1" xfId="0"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="14" applyAlignment="1" xfId="0"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="15" applyAlignment="1" xfId="0"><alignment horizontal="left" indent="1"/></xf><xf numFmtId="1" fontId="4" fillId="0" borderId="16" applyAlignment="1" xfId="0"><alignment horizontal="center"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="4" fillId="0" borderId="10" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" wrapText="1" indent="1"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="10" applyAlignment="1" xfId="0"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="4" fillId="0" borderId="10" applyAlignment="1" xfId="0"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="4" fillId="0" borderId="10" applyAlignment="1" xfId="0"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="4" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" indent="1"/></xf><xf numFmtId="165" fontId="3" fillId="0" borderId="4" applyAlignment="1" xfId="0"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="4" fillId="0" borderId="9" applyAlignment="1" xfId="0"><alignment horizontal="left" vertical="center" wrapText="1" indent="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0" hidden="0"/></cellStyles><tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleLight16"/></styleSheet>';

  const xmlEscape = value => String(value == null ? '' : value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const enc = text => new TextEncoder().encode(text);
  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  // A note's balance prints 0.00 (not '-'): zero is the point, all money accounted for.
  const balanceText = value => (Math.round((Number(value) || 0) * 100) ? moneyText(value) : '0.00');
  const dateText = value => String(value || '').split('-').reverse().join('/');
  const moneyText = value => {
    const number = Math.round((Number(value) || 0) * 100) / 100;
    if (!number) return '-';
    const text = Math.abs(number).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return number < 0 ? '(' + text + ')' : text;
  };
  const title = year => 'ANNUAL INCOME AND EXPENSE ' + year;
  const fileName = (year, ext) => 'TCCD Income and Expenditure ' + year + '.' + ext;

  // ---------- Excel ----------
  function cell(ref, style, value, kind) {
    if (value == null || value === '') return '<c r="' + ref + '" s="' + style + '"/>';
    if (kind === 'f') return '<c r="' + ref + '" s="' + style + '"><f>' + xmlEscape(value) + '</f></c>';
    if (typeof value === 'number') return '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>';
    return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscape(value) + '</t></is></c>';
  }
  // Row height for wrapped text: about `chars` Arial 10 characters fit on one line.
  const wrapHeight = (text, chars) => 16 + 13 * (Math.max(1, Math.ceil(String(text || '').length / chars)) - 1);
  const PAGE_XML = '<printOptions horizontalCentered="1"/><pageMargins left="0.6" right="0.6" top="0.5" bottom="0.5" header="0.5" footer="0.25"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;C&amp;"Arial"&amp;8 Page &amp;P of &amp;N</oddFooter></headerFooter><drawing r:id="rId1"/></worksheet>';
  function sheetXml(statement) {
    const rows = [];
    const merges = ['C1:E1', 'C2:E2', 'C3:E3', 'B6:E6'];
    let r = 0;
    const row = (cells, height) => { r += 1; rows.push('<row r="' + r + '"' + (height ? ' ht="' + height + '" customHeight="1"' : '') + '>' + cells.join('') + '</row>'); return r; };
    const skip = count => { r += count; };
    HEADER_LINES.forEach(line => row([cell('C' + (r + 1), 1, line)], 19));
    row(['B', 'C', 'D', 'E'].map(col => cell(col + (r + 1), 2)), 8);
    skip(1);
    row([cell('B' + (r + 1), 3, title(statement.year))]);
    skip(1);
    row([cell('B' + (r + 1), 4, 'Description'), cell('C' + (r + 1), 5), cell('D' + (r + 1), 6, 'Amount (RM)'), cell('E' + (r + 1), 7, 'Total (RM)')], 16);
    merges.push('B' + r + ':C' + r);
    const section = (label, lines, totalLabel) => {
      const head = row([cell('B' + (r + 1), 8, label), cell('C' + (r + 1), 9), cell('D' + (r + 1), 10), cell('E' + (r + 1), 11)], 16);
      merges.push('B' + head + ':C' + head);
      const list = lines.length ? lines : [{ label: '', amount: null }];
      const first = r + 1;
      list.forEach(line => row([cell('B' + (r + 1), 12), cell('C' + (r + 1), wrapHeight(line.label, 50) > 16 ? 39 : 13, line.label), cell('D' + (r + 1), 14, line.amount == null ? null : Number(line.amount)), cell('E' + (r + 1), 15)], wrapHeight(line.label, 50)));
      const last = r;
      return row([cell('B' + (r + 1), 16), cell('C' + (r + 1), 17, totalLabel), cell('D' + (r + 1), 18), cell('E' + (r + 1), 19, 'SUM(D' + first + ':D' + last + ')', 'f')], 16);
    };
    const incomeTotal = section('INCOME', statement.incomeLines, 'TOTAL INCOME');
    const expenseTotal = section('EXPENDITURE', statement.expenseLines, 'TOTAL EXPENDITURE');
    const surplus = row([cell('B' + (r + 1), 20, 'SURPLUS / (DEFICIT) FOR THE YEAR'), cell('C' + (r + 1), 21), cell('D' + (r + 1), 22), cell('E' + (r + 1), 23, 'E' + incomeTotal + '-E' + expenseTotal, 'f')], 20);
    merges.push('B' + surplus + ':C' + surplus);
    skip(2);
    if (statement.assets.length) {
      const assetsTitle = row([cell('B' + (r + 1), 24, 'LIST OF DIVISION ASSETS')]);
      merges.push('B' + assetsTitle + ':E' + assetsTitle);
      row([cell('B' + (r + 1), 6, 'No.'), cell('C' + (r + 1), 25, 'Item'), cell('D' + (r + 1), 6, 'Quantity'), cell('E' + (r + 1), 7, 'Year acquired')], 16);
      const assets = statement.assets;
      assets.forEach((asset, index) => {
        const lastRow = index === assets.length - 1;
        const n = r + 1;
        row([cell('B' + n, lastRow ? 28 : 26, index + 1), cell('C' + n, lastRow ? 29 : 13, asset.item), cell('D' + n, lastRow ? 28 : 26, asset.quantity == null ? null : Number(asset.quantity)), cell('E' + n, lastRow ? 30 : 27, asset.yearAcquired == null || asset.yearAcquired === '' ? null : Number(asset.yearAcquired))], 16);
      });
      skip(2);
    }
    const signStart = r + 1;
    row([cell('C' + (r + 1), 24, 'Prepared by:'), cell('D' + (r + 1), 24, 'Verified by:')]);
    skip(1);
    row([cell('C' + (r + 1), 31, '_______________________________'), cell('D' + (r + 1), 31, '_______________________________')]);
    row([cell('C' + (r + 1), 32, 'Name:'), cell('D' + (r + 1), 32, 'Name:')]);
    row([cell('C' + (r + 1), 32, 'Designation: Treasurer'), cell('D' + (r + 1), 32, 'Designation: Chairman')]);
    row([cell('C' + (r + 1), 32, 'Date:'), cell('D' + (r + 1), 32, 'Date:')]);
    const lastRow = r + 1;
    return {
      lastRow, signStart,
      xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="B1:E' + lastRow + '"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="2" customWidth="1"/><col min="2" max="2" width="5" customWidth="1"/><col min="3" max="3" width="50" customWidth="1"/><col min="4" max="5" width="15" customWidth="1"/><col min="6" max="6" width="2" customWidth="1"/></cols><sheetData>' + rows.join('') + '</sheetData><mergeCells count="' + merges.length + '">' + merges.map(ref => '<mergeCell ref="' + ref + '"/>').join('') + '</mergeCells>' + PAGE_XML
    };
  }
  // Notes sit on a second sheet: their six columns do not fit the account's column widths.
  function notesSheetXml(statement) {
    const rows = [];
    const merges = ['C1:G1', 'C2:G2', 'C3:G3', 'B6:G6'];
    let r = 0;
    const row = (cells, height) => { r += 1; rows.push('<row r="' + r + '"' + (height ? ' ht="' + height + '" customHeight="1"' : '') + '>' + cells.map(([col, style, value, kind]) => cell(col + r, style, value, kind)).join('') + '</row>'); return r; };
    HEADER_LINES.forEach(line => row([['C', 1, line]], 19));
    row(['B', 'C', 'D', 'E', 'F', 'G'].map(col => [col, 2]), 8);
    r += 1;
    row([['B', 3, 'NOTES TO ANNUAL INCOME AND EXPENSE ' + statement.year]]);
    statement.notes.forEach(note => {
      r += 1;
      const head = row([['B', 24, 'Note ' + note.no + ': ' + note.title]]);
      merges.push('B' + head + ':G' + head);
      row([['B', 7, 'Date'], ['C', 7, 'Description'], ['D', 7, 'Ref'], ['E', 7, 'In (RM)'], ['F', 7, 'Out (RM)'], ['G', 7, 'Balance (RM)']], 16);
      const first = r + 1;
      note.rows.forEach(item => {
        const n = r + 1;
        row([['B', 34, dateText(item.date)], ['C', 33, item.description], ['D', 34, item.ref], ['E', 35, item.kind === 'In' ? Number(item.amount) : null], ['F', 35, item.kind === 'Out' ? Number(item.amount) : null],
          ['G', 36, (n === first ? '' : 'G' + (n - 1) + '+') + 'E' + n + '-F' + n, 'f']], Math.max(wrapHeight(item.description, 36), wrapHeight(item.ref, 13)));
      });
      const last = r;
      const sum = col => (last < first ? '0' : 'SUM(' + col + first + ':' + col + last + ')');
      const total = r + 1;
      row([['B', 37], ['C', 37, 'TOTAL'], ['D', 37], ['E', 38, sum('E'), 'f'], ['F', 38, sum('F'), 'f'], ['G', 38, 'E' + total + '-F' + total, 'f']], 16);
    });
    return {
      lastRow: r,
      xml: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="B1:G' + r + '"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="2" customWidth="1"/><col min="2" max="2" width="12" customWidth="1"/><col min="3" max="3" width="38" customWidth="1"/><col min="4" max="4" width="15" customWidth="1"/><col min="5" max="7" width="14" customWidth="1"/><col min="8" max="8" width="2" customWidth="1"/></cols><sheetData>' + rows.join('') + '</sheetData><mergeCells count="' + merges.length + '">' + merges.map(ref => '<mergeCell ref="' + ref + '"/>').join('') + '</mergeCells>' + PAGE_XML
    };
  }
  async function createExcel(statement) {
    const Zip = root.KPTFinanceWorkbook;
    if (!Zip || !Zip.writeZip) throw new Error('Excel tools are not loaded. Reload the page.');
    const sheet = sheetXml(statement);
    const sheetName = 'Income &amp; Expenditure';
    const files = new Map();
    files.set('[Content_Types].xml', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
    files.set('_rels/.rels', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'));
    files.set('xl/workbook.xml', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="' + sheetName + '" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">\'' + sheetName + '\'!$A$1:$F$' + sheet.lastRow + '</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">\'' + sheetName + '\'!$1:$6</definedName></definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'));
    files.set('xl/_rels/workbook.xml.rels', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'));
    files.set('xl/styles.xml', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + STYLES_XML));
    files.set('xl/worksheets/sheet1.xml', enc(sheet.xml));
    files.set('xl/worksheets/_rels/sheet1.xml.rels', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'));
    files.set('xl/drawings/drawing1.xml', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>2</xdr:col><xdr:colOff>361950</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>19050</xdr:rowOff></xdr:from><xdr:to><xdr:col>2</xdr:col><xdr:colOff>1066800</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="St John logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>'));
    files.set('xl/drawings/_rels/drawing1.xml.rels', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.jpeg"/></Relationships>'));
    if (statement.notes && statement.notes.length) {
      const notes = notesSheetXml(statement);
      const edit = (name, from, to) => files.set(name, enc(new TextDecoder().decode(files.get(name)).replace(from, () => to)));
      edit('[Content_Types].xml', '</Types>', '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>');
      edit('xl/workbook.xml', '</sheets>', '<sheet name="Notes" sheetId="2" r:id="rId3"/></sheets>');
      edit('xl/workbook.xml', '</definedNames>', '<definedName name="_xlnm.Print_Area" localSheetId="1">Notes!$A$1:$H$' + notes.lastRow + '</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">Notes!$1:$6</definedName></definedNames>');
      edit('xl/_rels/workbook.xml.rels', '</Relationships>', '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>');
      files.set('xl/worksheets/sheet2.xml', enc(notes.xml));
      files.set('xl/worksheets/_rels/sheet2.xml.rels', files.get('xl/worksheets/_rels/sheet1.xml.rels'));
      edit('xl/worksheets/_rels/sheet2.xml.rels', 'drawing1.xml', 'drawing2.xml');
      files.set('xl/drawings/drawing2.xml', files.get('xl/drawings/drawing1.xml'));
      edit('xl/drawings/drawing2.xml', '<xdr:colOff>361950</xdr:colOff>', '<xdr:colOff>819150</xdr:colOff>');
      edit('xl/drawings/drawing2.xml', '<xdr:colOff>1066800</xdr:colOff>', '<xdr:colOff>1524000</xdr:colOff>');
      files.set('xl/drawings/_rels/drawing2.xml.rels', files.get('xl/drawings/_rels/drawing1.xml.rels'));
    }
    files.set('xl/media/logo.jpeg', base64ToBytes(LOGO_JPEG_BASE64));
    return Zip.writeZip(files);
  }

  // ---------- PDF (A4) ----------
  // Helvetica cannot draw Chinese; such characters print as '?'. The page asks for English / Malay.
  const pdfText = value => String(value == null ? '' : value).replace(/[^\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/g, '?');
  async function createPdf(statement) {
    const PDFLib = root.PDFLib;
    if (!PDFLib) throw new Error('PDF tools are not loaded. Reload the page.');
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    doc.setTitle(title(statement.year));
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const logo = await doc.embedJpg(base64ToBytes(LOGO_JPEG_BASE64));
    const W = 595.28, H = 841.89, M = 43, BOTTOM = 52;
    const black = rgb(0, 0, 0), soft = rgb(0.75, 0.75, 0.75), grey = rgb(0.851, 0.851, 0.851), light = rgb(0.949, 0.949, 0.949);
    // Column x positions (same proportions as the Excel columns B 5 / C 50 / D 15 / E 15).
    const tableW = W - 2 * M;
    const unit = tableW / 85;
    const xB = M, xC = M + 5 * unit, xD = M + 55 * unit, xE = M + 70 * unit, xEnd = M + 85 * unit;
    const ROW = 17;
    let page, y;
    const fit = (text, f, size, width) => {
      let value = pdfText(text);
      if (f.widthOfTextAtSize(value, size) <= width) return value;
      while (value.length > 1 && f.widthOfTextAtSize(value + '\u2026', size) > width) value = value.slice(0, -1);
      return value + '\u2026';
    };
    const wrap = (text, f, size, width) => {
      const lines = [''];
      pdfText(text).split(' ').forEach(word => {
        const joined = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + word : word;
        if (f.widthOfTextAtSize(joined, size) <= width) { lines[lines.length - 1] = joined; return; }
        if (lines[lines.length - 1]) lines.push('');
        // A single word longer than the column (e.g. a long reference) breaks anywhere.
        for (const char of word) {
          if (f.widthOfTextAtSize(lines[lines.length - 1] + char, size) > width) lines.push('');
          lines[lines.length - 1] += char;
        }
      });
      return lines;
    };
    const textAt = (text, x, yy, f, size, opts) => {
      opts = opts || {};
      const value = pdfText(text);
      const width = f.widthOfTextAtSize(value, size);
      const left = opts.align === 'right' ? x - width : opts.align === 'center' ? x - width / 2 : x;
      page.drawText(value, { x: left, y: yy, size, font: f, color: black });
    };
    const line = (x1, y1, x2, y2, color, thickness) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: thickness || 0.6, color: color || black });
    function newPage() {
      page = doc.addPage([W, H]);
      y = H - 36;
      // Letterhead: logo left of the three centred lines, medium rule, title (every page).
      const centre = (xC + xEnd) / 2;
      const lineH = 15;
      HEADER_LINES.forEach((text, index) => textAt(text, centre, y - 12 - index * lineH, bold, 11, { align: 'center' }));
      const widest = Math.max(...HEADER_LINES.map(text => bold.widthOfTextAtSize(text, 11)));
      const logoSize = 46;
      page.drawImage(logo, { x: centre - widest / 2 - logoSize - 8, y: y - 47, width: logoSize, height: logoSize });
      y -= 54;
      line(xB, y, xEnd, y, black, 1.4);
      y -= 24;
      textAt(title(statement.year), (xB + xEnd) / 2, y, bold, 12, { align: 'center' });
      y -= 18;
    }
    const ensure = (height, onBreak) => { if (y - height < BOTTOM) { newPage(); if (onBreak) onBreak(); } };
    // One table row; cells = [{x0,x1,text,font,align,fill}], borders drawn per row.
    function tableRow(cells, opts) {
      opts = opts || {};
      const h = opts.height || ROW;
      const top = y, base = y - h;
      cells.forEach(c => { if (c.fill) page.drawRectangle({ x: c.x0, y: base, width: c.x1 - c.x0, height: h, color: c.fill }); });
      cells.forEach(c => {
        if (c.text == null || c.text === '') return;
        const size = c.size || 9.5;
        const f = c.font || font;
        const ty = base + (h - size) / 2 + 2;
        if (c.lines && c.lines.length > 1) {
          const step = size + 2;
          const x = c.align === 'center' ? (c.x0 + c.x1) / 2 : c.x0 + 6;
          c.lines.forEach((text, index) => textAt(text, x, ty + ((c.lines.length - 1) / 2 - index) * step, f, size, { align: c.align }));
          return;
        }
        if (c.align === 'right') textAt(c.text, c.x1 - 5, ty, f, size, { align: 'right' });
        else if (c.align === 'center') textAt(c.text, (c.x0 + c.x1) / 2, ty, f, size, { align: 'center' });
        else page.drawText(fit(c.text, f, size, c.x1 - c.x0 - 10), { x: c.x0 + 6, y: ty, size, font: f, color: black });
      });
      // vertical borders
      const xs = opts.verticals || [];
      xs.forEach(x => line(x, top, x, base, black, 0.6));
      line(xB, top, xEnd, top, opts.topColor || black, 0.6);
      line(xB, base, xEnd, base, opts.bottomColor || black, 0.6);
      if (opts.double) line(xB, base - 2, xEnd, base - 2, black, 0.6);
      y = base;
    }
    const moneyHeader = () => tableRow([
      { x0: xB, x1: xD, text: 'Description', font: bold, fill: grey },
      { x0: xD, x1: xE, text: 'Amount (RM)', font: bold, align: 'center', fill: grey },
      { x0: xE, x1: xEnd, text: 'Total (RM)', font: bold, align: 'center', fill: grey }
    ], { verticals: [xB, xD, xE, xEnd] });
    newPage();
    moneyHeader();
    const section = (label, lines, totalLabel, total) => {
      ensure(ROW * 3, moneyHeader);
      tableRow([{ x0: xB, x1: xD, text: label, font: bold, fill: light }, { x0: xD, x1: xE, fill: light }, { x0: xE, x1: xEnd, fill: light }], { verticals: [xB, xD, xE, xEnd], bottomColor: soft });
      const list = lines.length ? lines : [{ label: '', amount: null }];
      list.forEach(item => {
        const labelLines = wrap(item.label, font, 9.5, xD - xC - 10);
        const height = ROW + 11.5 * (labelLines.length - 1);
        ensure(height, moneyHeader);
        tableRow([{ x0: xC, x1: xD, text: item.label, lines: labelLines }, { x0: xD, x1: xE, text: item.amount == null ? '' : moneyText(item.amount), align: 'right' }, { x0: xE, x1: xEnd }], { height, verticals: [xB, xD, xE, xEnd], topColor: soft, bottomColor: soft });
      });
      ensure(ROW, moneyHeader);
      tableRow([{ x0: xC, x1: xD, text: totalLabel, font: bold }, { x0: xD, x1: xE }, { x0: xE, x1: xEnd, text: moneyText(total), font: bold, align: 'right' }], { verticals: [xB, xD, xE, xEnd] });
    };
    section('INCOME', statement.incomeLines, 'TOTAL INCOME', statement.totalIncome);
    section('EXPENDITURE', statement.expenseLines, 'TOTAL EXPENDITURE', statement.totalExpense);
    ensure(22, moneyHeader);
    tableRow([{ x0: xB, x1: xE, text: 'SURPLUS / (DEFICIT) FOR THE YEAR', font: bold, fill: grey }, { x0: xE, x1: xEnd, text: moneyText(statement.surplus), font: bold, align: 'right', fill: grey }], { height: 21, verticals: [xB, xE, xEnd], double: true });
    // Notes: transactions behind a line, with a running balance (only when there are any).
    const nx = [xB, xB + 58, xEnd - 232, xEnd - 168, xEnd - 112, xEnd - 56, xEnd];
    const noteRow = (texts, opts) => {
      opts = opts || {};
      const f = opts.font || font;
      const wrapped = texts.map((text, index) => (index === 1 || index === 2 ? wrap(text, f, 9, nx[index + 1] - nx[index] - 10) : null));
      const height = ROW + 11 * (Math.max(1, ...wrapped.map(lines => (lines ? lines.length : 1))) - 1);
      ensure(height + (opts.keep || 0), opts.onBreak);
      tableRow(texts.map((text, index) => ({ x0: nx[index], x1: nx[index + 1], text, lines: wrapped[index], size: 9, font: f, fill: opts.fill, align: opts.fill && index !== 1 ? 'center' : index > 2 ? 'right' : index === 1 ? 'left' : 'center' })), Object.assign({ height, verticals: nx }, opts.borders));
    };
    (statement.notes || []).forEach(note => {
      const noteHeader = () => noteRow(['Date', 'Description', 'Ref', 'In (RM)', 'Out (RM)', 'Balance'], { font: bold, fill: grey });
      const heading = wrap('Note ' + note.no + ': ' + note.title, bold, 10, tableW);
      y -= 26;
      ensure(6 + 13 * heading.length + ROW * 3);
      heading.forEach((text, index) => textAt(text, xB, y - 12 - index * 13, bold, 10));
      y -= 5 + 13 * heading.length;
      noteHeader();
      note.rows.forEach((row, index) => noteRow([dateText(row.date), row.description, row.ref, row.kind === 'In' ? moneyText(row.amount) : '', row.kind === 'Out' ? moneyText(row.amount) : '', balanceText(row.balance)], { onBreak: noteHeader, keep: index === note.rows.length - 1 ? ROW : 0, borders: { topColor: index ? soft : black, bottomColor: soft } }));
      noteRow(['', 'TOTAL', '', balanceText(note.totalIn), balanceText(note.totalOut), balanceText(note.balance)], { font: bold, onBreak: noteHeader });
    });
    // Assets list (only when there are any)
    if (statement.assets.length) {
      y -= 26;
      const assetHeader = () => tableRow([
        { x0: xB, x1: xC, text: 'No.', font: bold, align: 'center', fill: grey },
        { x0: xC, x1: xD, text: 'Item', font: bold, fill: grey },
        { x0: xD, x1: xE, text: 'Quantity', font: bold, align: 'center', fill: grey },
        { x0: xE, x1: xEnd, text: 'Year acquired', font: bold, align: 'center', fill: grey }
      ], { verticals: [xB, xC, xD, xE, xEnd] });
      ensure(18 + ROW * 2);
      textAt('LIST OF DIVISION ASSETS', xB, y - 12, bold, 10);
      y -= 18;
      assetHeader();
      const assets = statement.assets;
      assets.forEach((asset, index) => {
        ensure(ROW, assetHeader);
        const last = index === assets.length - 1;
        tableRow([
          { x0: xB, x1: xC, text: String(index + 1), align: 'center' },
          { x0: xC, x1: xD, text: asset.item },
          { x0: xD, x1: xE, text: asset.quantity == null ? '' : String(asset.quantity), align: 'center' },
          { x0: xE, x1: xEnd, text: asset.yearAcquired == null ? '' : String(asset.yearAcquired), align: 'center' }
        ], { verticals: [xB, xC, xD, xE, xEnd], topColor: soft, bottomColor: last ? black : soft });
      });
    }
    // Signature block stays together.
    const signH = 120;
    y -= 30;
    ensure(signH);
    const sx1 = xC, sx2 = xD - 40;
    textAt('Prepared by:', sx1, y - 10, bold, 10);
    textAt('Verified by:', sx2, y - 10, bold, 10);
    y -= 52;
    line(sx1, y, sx1 + 170, y, black, 0.6);
    line(sx2, y, sx2 + 170, y, black, 0.6);
    [['Name:', 'Name:'], ['Designation: Treasurer', 'Designation: Chairman'], ['Date:', 'Date:']].forEach(([left, right]) => {
      y -= 15;
      textAt(left, sx1, y, font, 9);
      textAt(right, sx2, y, font, 9);
    });
    const pages = doc.getPages();
    pages.forEach((p, index) => {
      const label = 'Page ' + (index + 1) + ' of ' + pages.length;
      p.drawText(label, { x: W / 2 - font.widthOfTextAtSize(label, 8) / 2, y: 24, size: 8, font, color: black });
    });
    return doc.save();
  }

  function downloadBytes(bytes, name, mime) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const link = document.createElement('a');
    link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function downloadPdf(statement) { downloadBytes(await createPdf(statement), fileName(statement.year, 'pdf'), 'application/pdf'); }
  async function downloadExcel(statement) { downloadBytes(await createExcel(statement), fileName(statement.year, 'xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }

  root.KPTAnnualFinanceDoc = { HEADER_LINES, createPdf, createExcel, downloadPdf, downloadExcel, moneyText, balanceText, dateText, title, fileName, logoDataUrl: () => 'data:image/jpeg;base64,' + LOGO_JPEG_BASE64 };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTAnnualFinanceDoc;
})(typeof globalThis !== 'undefined' ? globalThis : this);
