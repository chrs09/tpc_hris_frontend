// src/api/financeExpenses/index.js
import api from "../services/api";

const multipartConfig = {
  headers: {
    "Content-Type": "multipart/form-data",
  },
};

// =========================================================
// GET EXPENSES
// =========================================================

export const getFinanceExpenses = (params = {}) =>
  api.get("/finance/expenses", {
    params,
  });

// =========================================================
// GET EXPENSE DETAIL
// =========================================================

export const getFinanceExpenseDetail = (expenseId) =>
  api.get(`/finance/expenses/${expenseId}`);

// =========================================================
// CREATE EXPENSE
// =========================================================

export const createFinanceExpense = (formData) =>
  api.post("/finance/expenses", formData, multipartConfig);

// =========================================================
// UPDATE EXPENSE
// =========================================================

export const updateFinanceExpense = (expenseId, formData) =>
  api.patch(`/finance/expenses/${expenseId}`, formData, multipartConfig);

// =========================================================
// OCR / RECEIPT EXTRACTION
// =========================================================

export const extractFinanceExpenseReceipt = (file) => {
  const formData = new FormData();

  formData.append("receipt_image", file);

  return api.post(
    "/finance/expenses/ocr",
    formData,
    multipartConfig,
  );
};

// =========================================================
// STEPS: Create -> Receive -> Pay (app/services/expense_steps.py)
// =========================================================

// { create, receive, pay, superadmin } for the logged-in user.
export const getExpenseStepPermissions = () =>
  api.get("/finance/expenses/steps/permissions");

export const receiveExpense = (expenseId) =>
  api.post(`/finance/expenses/${expenseId}/receive`);

export const returnExpense = (expenseId, reason) =>
  api.post(`/finance/expenses/${expenseId}/return`, { reason });

export const resubmitExpense = (expenseId) =>
  api.post(`/finance/expenses/${expenseId}/resubmit`);

export const payExpense = (expenseId) =>
  api.post(`/finance/expenses/${expenseId}/pay`);

// =========================================================
// DELETE EXPENSE
// =========================================================

export const deleteFinanceExpense = (expenseId) =>
  api.delete(`/finance/expenses/${expenseId}`);

