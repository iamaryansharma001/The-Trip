import {
  renderHeader,
  requireAuthIfLive,
  showBanner,
  hideBanner,
  getQueryParam,
  escapeHtml,
  formatCurrency,
  getActiveMember,
  saveActiveMember,
} from './common.js';
import { isSupabaseConfigured } from './config.js';
import {
  getTripById,
  getTripMembers,
  getExpensesWithSplits,
  addExpense,
  deleteExpense,
} from './supabase.js';

const tripId = getQueryParam('id');

const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const errorMessage = document.getElementById('error-message');
const expensesContent = document.getElementById('expenses-content');

let members = [];
let expenses = [];
let activeMember = null;

async function init() {
  await renderHeader({ active: 'expenses', tripId });

  if (!tripId) {
    showError('No trip ID was provided. Open a trip first to track expenses.');
    return;
  }

  let authInfo = null;
  if (isSupabaseConfigured()) {
    authInfo = await requireAuthIfLive();
    if (!authInfo) return;
  }

  try {
    const [trip, memberRows, expenseRows] = await Promise.all([
      getTripById(tripId),
      getTripMembers(tripId),
      getExpensesWithSplits(tripId),
    ]);

    members = memberRows;
    expenses = expenseRows;
    activeMember = authInfo?.user
      ? members.find((m) => m.user_id === authInfo.user.id) || null
      : getActiveMember(tripId);
    if (activeMember) {
      saveActiveMember(tripId, activeMember);
    }

    document.title = `${trip.name} Expenses — TripTab`;
    document.getElementById('trip-name').textContent = trip.name;
    document.getElementById('back-to-trip-link').href = `trip.html?id=${encodeURIComponent(trip.id)}`;

    renderMemberControls();
    renderExpenses();
    renderBalances();
    updateSplitPreview();

    loadingState.classList.add('hidden');
    expensesContent.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
  }
}

function showError(msg) {
  loadingState.classList.add('hidden');
  errorMessage.textContent = msg;
  errorState.classList.remove('hidden');
}

function getMemberName(memberId) {
  return members.find((m) => m.id === memberId)?.display_name || 'Unknown';
}

function renderMemberControls() {
  const payerSelect = document.getElementById('expense-payer');
  const splitContainer = document.getElementById('split-members-container');
  const active = getActiveMember(tripId);

  payerSelect.innerHTML = members
    .map(
      (m) =>
        `<option value="${escapeHtml(m.id)}" ${
          active && active.id === m.id ? 'selected' : ''
        }>${escapeHtml(m.display_name)}</option>`
    )
    .join('');

  splitContainer.innerHTML = members
    .map(
      (m) => `
      <label class="checkbox-item">
        <input type="checkbox" name="splitMember" value="${escapeHtml(m.id)}" checked />
        <span>${escapeHtml(m.display_name)}</span>
      </label>
    `
    )
    .join('');

  splitContainer.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', updateSplitPreview);
  });
}

function getSelectedMemberIds() {
  return Array.from(document.querySelectorAll('input[name="splitMember"]:checked')).map(
    (cb) => cb.value
  );
}

function updateSplitPreview() {
  const amount = Number(document.getElementById('expense-amount').value);
  const currency = document.getElementById('expense-currency').value;
  const selected = getSelectedMemberIds();
  const preview = document.getElementById('split-preview');

  if (!amount || amount <= 0 || selected.length === 0) {
    preview.textContent = 'Select members and enter an amount to preview each share.';
    return;
  }

  const each = amount / selected.length;
  preview.textContent = `Each person (${selected.length}) pays ${formatCurrency(each, currency)}.`;
}

document.getElementById('expense-amount').addEventListener('input', updateSplitPreview);
document.getElementById('expense-currency').addEventListener('change', updateSplitPreview);

document.getElementById('select-all-btn').addEventListener('click', () => {
  document.querySelectorAll('input[name="splitMember"]').forEach((cb) => {
    cb.checked = true;
  });
  updateSplitPreview();
});

document.getElementById('add-expense-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideBanner();

  const description = document.getElementById('expense-description').value.trim();
  const amount = Number(document.getElementById('expense-amount').value);
  const currency = document.getElementById('expense-currency').value;
  const paidBy = document.getElementById('expense-payer').value;
  const memberIds = getSelectedMemberIds();

  if (!description) {
    showBanner('Please enter an expense description.', 'error');
    return;
  }
  if (!amount || amount <= 0) {
    showBanner('Please enter an amount greater than 0.', 'error');
    return;
  }
  if (memberIds.length === 0) {
    showBanner('Select at least one member to split the expense.', 'error');
    return;
  }

  const btn = document.getElementById('add-expense-btn');
  btn.disabled = true;
  btn.textContent = 'Adding...';

  try {
    const created = await addExpense({
      tripId,
      description,
      amount,
      currency,
      paidBy,
      createdBy: activeMember?.id || paidBy,
      memberIds,
    });
    expenses.unshift(created);
    renderExpenses();
    renderBalances();
    event.target.reset();
    renderMemberControls();
    updateSplitPreview();
    showBanner(`Added "${description}".`, 'success');
  } catch (err) {
    showBanner(`Could not add expense: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Add expense';
  }
});

function renderExpenses() {
  const list = document.getElementById('expenses-list');
  const empty = document.getElementById('expenses-empty');
  document.getElementById('expense-count').textContent = String(expenses.length);

  // Total spent (grouped by primary currency for display)
  const currency = expenses[0]?.currency || 'INR';
  const total = expenses
    .filter((e) => e.currency === currency)
    .reduce((sum, e) => sum + Number(e.amount), 0);
  document.getElementById('total-spent').textContent = formatCurrency(total, currency);

  if (expenses.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = expenses
    .map((e) => {
      const splits = e.expense_splits || [];
      const perPerson = splits.length > 0 ? splits[0].share_amount : e.amount;
      const splitNames = splits.map((s) => getMemberName(s.member_id)).join(', ');

      return `
        <div class="expense-card">
          <div>
            <h3>${escapeHtml(e.description)}</h3>
            <p class="small muted">
              Paid by <strong>${escapeHtml(getMemberName(e.paid_by))}</strong>
              • Split among ${escapeHtml(splitNames || '—')}
              (${formatCurrency(perPerson, e.currency)} each)
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:0.65rem;">
            <span class="expense-amount">${formatCurrency(e.amount, e.currency)}</span>
            <button type="button" class="btn btn-danger btn-sm delete-expense-btn" data-id="${escapeHtml(e.id)}">
              Delete
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.delete-expense-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      btn.disabled = true;
      try {
        await deleteExpense(id);
        expenses = expenses.filter((e) => e.id !== id);
        renderExpenses();
        renderBalances();
        showBanner('Expense deleted.', 'success');
      } catch (err) {
        showBanner(`Could not delete expense: ${err.message}`, 'error');
        btn.disabled = false;
      }
    });
  });
}

function renderBalances() {
  const list = document.getElementById('balances-list');
  const empty = document.getElementById('balances-empty');

  // Group net balances by currency so mixed currencies stay accurate
  const byCurrency = {};
  expenses.forEach((e) => {
    const cur = e.currency || 'INR';
    if (!byCurrency[cur]) byCurrency[cur] = {};
    byCurrency[cur][e.paid_by] = (byCurrency[cur][e.paid_by] || 0) + Number(e.amount);
    (e.expense_splits || []).forEach((s) => {
      byCurrency[cur][s.member_id] = (byCurrency[cur][s.member_id] || 0) - Number(s.share_amount);
    });
  });

  const settlements = [];

  Object.entries(byCurrency).forEach(([currency, netMap]) => {
    const debtors = [];
    const creditors = [];

    Object.entries(netMap).forEach(([memberId, net]) => {
      const rounded = Math.round(net * 100) / 100;
      if (rounded < -0.01) debtors.push({ memberId, amount: -rounded });
      if (rounded > 0.01) creditors.push({ memberId, amount: rounded });
    });

    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    let i = 0;
    let j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(debtors[i].amount, creditors[j].amount);
      if (pay > 0.01) {
        settlements.push({
          from: getMemberName(debtors[i].memberId),
          to: getMemberName(creditors[j].memberId),
          amount: pay,
          currency,
        });
      }
      debtors[i].amount -= pay;
      creditors[j].amount -= pay;
      if (debtors[i].amount <= 0.01) i += 1;
      if (creditors[j].amount <= 0.01) j += 1;
    }
  });

  if (settlements.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = settlements
    .map(
      (s) => `
      <div class="balance-row">
        <span><strong>${escapeHtml(s.from)}</strong> owes <strong>${escapeHtml(s.to)}</strong></span>
        <strong>${formatCurrency(s.amount, s.currency)}</strong>
      </div>
    `
    )
    .join('');
}

init();
