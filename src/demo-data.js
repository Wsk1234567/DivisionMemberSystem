(function (root) {
  'use strict';
  function fixture(size, startYear, endYear) {
    let setupCounter = 0;
    const state = root.KPT.applyRecommendedSetup(root.KPT.empty(), { actor: 'preview-owner@example.test', now: startYear + '-01-01T00:00:00.000Z', revision: 0, uuid: () => 'setup-' + ++setupCounter });
    const sampleAward = state.Catalog.find(row => row.code === 'PROBADGE_01');
    for (let index = 1; index <= size; index++) {
      const id = 'STU-' + String(index).padStart(6, '0');
      const member = { id, version: 1, name: 'Sample Member ' + String(index).padStart(3, '0'), ic: '000000-00-' + String(index).padStart(4, '0'), sjamId: index % 9 === 0 ? '' : '0' + (10000 + index), race: root.KPT.races[index % root.KPT.races.length], form: 'Form ' + (1 + index % 5), joined: startYear + '-01-15', status: index % 10 === 0 ? 'Graduated' : index % 17 === 0 ? 'Withdrawn' : 'Active' };
      state.Members.push(member);
      for (let year = startYear; year <= endYear; year++) {
        state.Enrolments.push({ id: 'ENR-' + index + '-' + year, version: 1, memberId: id, year, form: 'Form ' + (1 + (index + year - startYear) % 5), status: year === endYear ? member.status : 'Active' });
        state.Duty.push({ id: 'DUT-' + index + '-' + year, version: 1, memberId: id, year, hours: index % 7 === 0 ? null : index % 3 === 0 ? 59.5 : 60 + index % 20 });
        if (year === startYear && (index % 4 === 0 || index === 1)) state.Awards.push({ id: 'AWA-' + index + '-' + year, version: 1, memberId: id, catalogId: sampleAward.id, category: sampleAward.category, name: sampleAward.name, date: year + '-11-01', level: sampleAward.level, certificate: 'SAMPLE-' + year + '-' + index, notes: 'Fictional preview only', archived: false });
      }
    }
    for (let year = startYear; year <= endYear; year++) {
      for (let meeting = 1; meeting <= 12; meeting++) {
        const activity = { id: 'ACT-' + year + '-' + meeting, version: 1, name: meeting === 12 ? 'Annual Inspection & DIM' : 'Divisional Instructional Meeting ' + meeting, date: year + '-' + String(meeting).padStart(2, '0') + '-10', tags: meeting === 12 ? ['DIM', 'Inspection'] : ['DIM'], examType: '', archived: false };
        state.Activities.push(activity);
        state.Members.forEach((member, index) => state.Attendance.push({ id: 'ATT-' + year + '-' + meeting + '-' + index, version: 1, activityId: activity.id, memberId: member.id, present: index % 5 !== 4 || meeting < 11 }));
      }
      const activity = { id: 'ACT-' + year + '-EXAM', version: 1, name: 'BFA Examination', date: year + '-09-20', tags: ['Exam'], examType: 'BFA (New)', archived: false };
      state.Activities.push(activity);
      state.Members.forEach((member, index) => {
        const attended = index % 11 !== 10;
        state.Attendance.push({ id: 'ATT-EX-' + year + '-' + index, version: 1, activityId: activity.id, memberId: member.id, present: attended });
        state.Exams.push({ id: 'EXA-' + year + '-' + index, version: 1, memberId: member.id, activityId: activity.id, type: 'BFA (New)', date: activity.date, result: attended ? index % 13 === 0 ? 'Fail' : 'Pass' : 'Absent', attended, certificate: attended ? 'SAMPLE-CERT-' + year + '-' + index : '', archived: false });
      });
    }
    state.sequence = size;
    state.revision = 1;
    state.updatedAt = endYear + '-10-01T02:00:00.000Z';
    state.audit = [{ at: state.updatedAt, actor: 'preview-owner@example.test', action: 'Fictional preview dataset', revision: 1 }];
    state.FinBooks.push({ id: 'FIN-DEMO-1', version: 1, activityName: 'Badminton Competition ' + endYear });
    state.FinIncomes.push(
      { id: 'FIN-INC-1', version: 1, bookId: 'FIN-DEMO-1', date: endYear + '-08-23', description: 'Registration Fee', amount: 1075 },
      { id: 'FIN-INC-2', version: 1, bookId: 'FIN-DEMO-1', date: endYear + '-08-24', description: 'Kedai Runcit Huat Hing', amount: 100 }
    );
    state.FinExpenses.push(
      { id: 'FIN-EXP-1', version: 1, bookId: 'FIN-DEMO-1', date: endYear + '-01-12', item: 'Shuttlecock', description: 'Sea Lion', quantity: '4', unitCost: '58/tubes', amount: 232 },
      { id: 'FIN-EXP-2', version: 1, bookId: 'FIN-DEMO-1', date: endYear + '-05-10', item: 'Food', description: 'Nasi Lemak Ayam', quantity: '29', unitCost: '6/packet', amount: 174 }
    );
    state.FinReimbursements.push({ id: 'FIN-RFM-1', version: 1, bookId: 'FIN-DEMO-1', formSeq: 1, treasurerName: 'Preview Treasurer', formDate: endYear + '-08-25', purpose: 'Badminton Competition ' + endYear, chequeNo: '', amount: 643.2 });
    state.FinReimburseLines.push(
      { id: 'FIN-RFL-1', version: 1, reimbursementId: 'FIN-RFM-1', lineNo: 1, date: endYear + '-08-20', invoiceNo: '00043194', particular: 'Printing Fee', total: 18.2 },
      { id: 'FIN-RFL-2', version: 1, reimbursementId: 'FIN-RFM-1', lineNo: 2, date: endYear + '-08-21', invoiceNo: '665407', particular: 'Lunch', total: 525 },
      { id: 'FIN-RFL-3', version: 1, reimbursementId: 'FIN-RFM-1', lineNo: 3, date: endYear + '-08-21', invoiceNo: '06108', particular: 'Karipap', total: 100 }
    );
    // Annual Finance preview: one approved and one submitted activity account, a line the
    // Treasurer added herself and two division assets (all fictional).
    state.FinBooks.push(
      { id: 'FIN-DEMO-2', version: 4, activityName: 'Orientation Day ' + endYear, status: 'Approved', reviewedBy: 'preview-treasurer@example.test', reviewedAt: endYear + '-03-20T02:00:00.000Z' },
      { id: 'FIN-DEMO-3', version: 3, activityName: 'Sales Day ' + endYear, status: 'Submitted', forwardedBy: 'preview-oc@example.test', forwardedAt: endYear + '-11-02T02:00:00.000Z' }
    );
    state.FinIncomes.push(
      { id: 'FIN-INC-3', version: 1, bookId: 'FIN-DEMO-2', date: endYear + '-03-14', description: 'Participant fee', amount: 450 },
      { id: 'FIN-INC-4', version: 1, bookId: 'FIN-DEMO-3', date: endYear + '-10-30', description: 'Food stall sales', amount: 897 }
    );
    state.FinExpenses.push(
      { id: 'FIN-EXP-3', version: 1, bookId: 'FIN-DEMO-2', date: endYear + '-03-14', item: 'Food', description: 'Lunch', quantity: '40', unitCost: '7', amount: 280 },
      { id: 'FIN-EXP-4', version: 1, bookId: 'FIN-DEMO-3', date: endYear + '-10-29', item: 'Ingredients', description: '', quantity: '', unitCost: '', amount: 418.97 }
    );
    state.annualFinance = [{ id: 'AFL-DEMO-1', version: 1, year: endYear, kind: 'Income', description: 'Membership fees', amount: 2664, date: endYear + '-02-15', bookId: '', createdBy: 'preview-treasurer@example.test', createdAt: endYear + '-02-15T02:00:00.000Z', updatedBy: 'preview-treasurer@example.test', updatedAt: endYear + '-02-15T02:00:00.000Z' }];
    state.divisionAssets = [
      { id: 'AST-DEMO-1', version: 1, item: 'Canvas stretcher', quantity: 2, yearAcquired: endYear - 2, createdBy: 'preview-treasurer@example.test', createdAt: endYear + '-01-05T02:00:00.000Z' },
      { id: 'AST-DEMO-2', version: 1, item: 'Camping tent (4-person)', quantity: 3, yearAcquired: endYear - 1, createdBy: 'preview-treasurer@example.test', createdAt: endYear + '-01-05T02:00:00.000Z' }
    ];
    // Homepage announcements (fictional).
    const announcement = (no, date, tag, title, body, pinned) => ({ id: 'ANN-DEMO-' + no, version: 1, title, body, date, tag, link: '', pinned: !!pinned, createdBy: 'preview-admin@example.test', createdAt: date + 'T02:00:00.000Z', updatedBy: 'preview-admin@example.test', updatedAt: date + 'T02:00:00.000Z' });
    state.announcements = [
      announcement(1, endYear + '-12-20', 'Notice', 'NCO Promotion interviews: book your slot', 'Online interviews run every Saturday in January.\nApply with the NCO Promotion card above, then choose an Interview session in the form.', true),
      announcement(2, endYear + '-12-14', 'Activity', 'Year-end first aid duty roster is out', 'Check the duty list with your Cadet Leader.\nPlease reply to your OC by 28 December.'),
      announcement(3, endYear + '-12-08', 'Award', 'Service Stripe & Star results for ' + endYear, 'Congratulations to all members who received a Service Stripe, Service Star or SSS this year. Search your name above to see your award.'),
      announcement(4, endYear + '-11-30', 'Notice', 'Uniform inspection on 10 January', 'Full uniform, name tag and SJAM ID card.')
    ];
    return state;
  }
  root.KPTDemo = { fixture };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTDemo;
})(typeof globalThis !== 'undefined' ? globalThis : this);
