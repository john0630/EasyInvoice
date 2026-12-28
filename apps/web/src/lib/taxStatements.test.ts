import { describe, expect, it } from "vitest";
import type { TaxAsset, UsageProfile } from "@yisuan/tax";
import { emptyTaxProfile, emptyTaxYear } from "./taxProfileDefaults";
import {
  buildStatementsPage,
  formatStatementAmount,
} from "./taxStatements";
import type { TaxBooks, TaxLedgerLine, TaxState } from "./taxStorage";

function emptyState(overrides: Partial<TaxState> = {}): TaxState {
  return {
    profile: null,
    years: [],
    ledger: [],
    vault: [],
    books: [],
    assets: [],
    usageProfiles: [],
    ...overrides,
  };
}

function line(
  kind: TaxLedgerLine["kind"],
  amount: number,
  description: string,
  id: string,
): TaxLedgerLine {
  return {
    id,
    ya: 2026,
    date: "2026-06-01",
    description,
    amount,
    kind,
    tax_treatment: kind === "personal" ? "non_claimable" : "taxable",
    source: "manual",
  };
}

const task4Books: TaxBooks = {
  ya: 2026,
  opening_cash: 1000,
  opening_receivables: 0,
  opening_payables: 0,
  opening_assets: 0,
  opening_capital: 1000,
  closing_receivables: 0,
  closing_payables: 0,
};

describe("buildStatementsPage", () => {
  it("marks Form BE files as statements not applying", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.ea_gross = 60000;

    const model = buildStatementsPage(
      emptyState({ profile, years: [year] }),
    );

    expect(model.form).toBe("BE");
    expect(model.applies).toBe(false);
    expect(model.statements).toBeNull();
    expect(model.ya).toBe(2026);
  });

  it("builds the Task 4 balanced Form B fixture", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.capital_allowance_manual_override = 0;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.form).toBe("B");
    expect(model.applies).toBe(true);
    expect(model.statements?.profit_and_loss.net_profit).toBe(15000);
    expect(model.statements?.capital_account.closing_capital).toBe(14000);
    expect(model.statements?.balance_sheet.cash).toBe(14000);
    expect(model.statements?.balance_sheet.balanced).toBe(true);
    expect(model.statements?.balance_sheet.difference).toBe(0);
  });

  it("balances bank capital, investments and statement interest", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    const interest: TaxLedgerLine = {
      ...line("other_income", 15, "Bank interest", "oi-1"),
      tax_treatment: "exempt",
      source: "bank_statement",
    };
    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [{ ...task4Books, opening_cash: 0, opening_capital: 0 }],
        ledger: [
          line("business_income", 10000, "Sales", "bi-1"),
          line("capital_introduced", 50, "Owner top-up", "ci-1"),
          line("investment", 5000, "Unit trust", "inv-1"),
          interest,
        ],
      }),
    );
    const statements = model.statements!;
    expect(statements.balance_sheet.cash).toBe(5065);
    expect(statements.balance_sheet.investments).toBe(5000);
    expect(statements.profit_and_loss.net_profit).toBe(10000);
    expect(statements.balance_sheet.balanced).toBe(true);
    expect(model.pack?.balanceSheet.some((row) => row.label === "INVESTMENTS (AT COST)")).toBe(true);
    expect(
      model.pack?.capitalAccount.some((row) => row.label === "OTHER RECEIPTS (NON-BUSINESS)"),
    ).toBe(true);
    expect(model.pack?.trialBalance.balanced).toBe(true);
  });

  it("keeps employment income out of business P&L", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_employment = true;
    year.has_business = true;
    year.form = "B";
    year.ea_gross = 36000;
    year.capital_allowance_manual_override = 0;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("employment", 36000, "Salary", "emp-1"),
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.statements?.profit_and_loss.business_income).toBe(20000);
    expect(model.statements?.profit_and_loss.net_profit).toBe(15000);
  });

  it("groups allowable expenses by expense head and leaves blank heads uncategorised", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const supplies = line("business_expense", 3000, "Paper", "be-1");
    supplies.expense_head = "office_expenses";
    const moreSupplies = line("business_expense", 2000, "Toner", "be-2");
    moreSupplies.expense_head = "office_expenses";
    const utilities = line("business_expense", 400, "TNB bill", "be-3");
    utilities.expense_head = "utilities";
    const blank = line("business_expense", 150, "Misc", "be-4");

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          supplies,
          moreSupplies,
          utilities,
          blank,
          line("personal", 80, "Groceries", "p-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.expenseCategories).toEqual([
      { category: "Office expenses", amount: 5000 },
      { category: "Uncategorised", amount: 150 },
      { category: "Utilities", amount: 400 },
    ]);
    expect(model.statements?.profit_and_loss.business_expenses).toBe(5550);
  });

  it("keeps a typed-in capital allowance out of the accounts and deducts it in the tax computation", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.capital_allowance_manual_override = 1000;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.statements?.profit_and_loss.net_profit).toBe(15000);
    expect(model.statements?.balance_sheet.assets).toBe(0);
    expect(model.statements?.balance_sheet.balanced).toBe(true);
    expect(model.capitalAllowance).toBe(1000);
    expect(model.capitalAllowanceSource).toBe("manual_override");
    expect(
      model.pack?.taxComputation.find((row) => row.label === "STATUTORY INCOME FROM BUSINESS")
        ?.current,
    ).toBe(14000);
    expect(
      model.pack?.complianceNotes.some((note) => note.includes("cannot be checked")),
    ).toBe(true);
  });

  it("reports the balance sheet difference when the sheet does not balance", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [{ ...task4Books, closing_receivables: 500 }],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.statements?.profit_and_loss.net_profit).toBe(15000);
    expect(model.statements?.balance_sheet.balanced).toBe(false);
    expect(model.statements?.balance_sheet.difference).toBe(500);
  });

  it("formats accountant amounts with parentheses for losses", () => {
    expect(formatStatementAmount(16800)).toBe("16,800.00");
    expect(formatStatementAmount(-37700)).toBe("(37,700.00)");
    expect(formatStatementAmount(0, true)).toBe("");
  });

  it("builds an accountant statement pack with a balanced trial balance", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.tin = "IG123";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    year.capital_allowance_manual_override = 0;

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
          line("drawing", 2000, "Owner drawings", "dr-1"),
        ],
      }),
    );

    expect(model.pack?.entityName).toBe("Amina");
    expect(model.pack?.tin).toBe("IG123");
    expect(model.incomeCategories).toEqual([{ category: "Sales", amount: 20000 }]);
    expect(
      model.pack?.profitAndLoss.some(
        (row) => row.label === "SALES" && row.current === 20000,
      ),
    ).toBe(true);
    expect(model.pack?.trialBalance.balanced).toBe(true);
    expect(model.pack?.trialBalance.ytdDebit).toBe(
      model.pack?.trialBalance.ytdCredit,
    );
    expect(
      model.pack?.profitAndLoss.some((row) => row.label === "NET PROFIT/(LOSS)"),
    ).toBe(true);
    expect(
      model.pack?.balanceSheet.some((row) => row.label === "CASH AT BANK"),
    ).toBe(true);
  });

  it("presents a negative cash balance as a bank overdraft", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 1000, "Sales", "bi-1"),
          line("business_expense", 5000, "Supplies", "be-1"),
        ],
      }),
    );

    expect(model.statements?.balance_sheet.cash).toBe(-3000);
    expect(
      model.pack?.balanceSheet.some((row) => row.label === "BANK OVERDRAFT"),
    ).toBe(true);
    expect(
      model.pack?.trialBalance.rows.some(
        (row) => row.description === "BANK OVERDRAFT" && row.ytdCredit === 3000,
      ),
    ).toBe(true);
    expect(model.pack?.trialBalance.balanced).toBe(true);
  });

  it("shows self-billed item descriptions on the statements and keeps the reference on the schedule", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const expense = line(
      "business_expense",
      53000,
      "self-billed SBI-0001",
      "be-sbi-1",
    );
    expense.source = "invoice_import";
    expense.source_document_id = "sbi-1";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          expense,
        ],
      }),
      {
        selfBilledInvoices: [
          {
            id: "sbi-1",
            number: "SBI-0001",
            issue_date: "2026-03-29",
            supplier_name: "Mohd Idzuan Bin Aziz",
            descriptions: ["Yamaha Tracer 9 GT (VKM2712)"],
          },
        ],
      },
    );

    expect(model.expenseCategories).toEqual([
      { category: "Uncategorised", amount: 53000 },
    ]);
    expect(
      model.pack?.profitAndLoss.some((row) => row.label === "UNCATEGORISED"),
    ).toBe(true);
    expect(
      model.pack?.profitAndLoss.some((row) =>
        row.label.includes("SELF-BILLED SBI-0001"),
      ),
    ).toBe(false);
    expect(model.pack?.selfBilledExpenses).toEqual([
      {
        date: "2026-06-01",
        reference: "SBI-0001",
        supplier: "Mohd Idzuan Bin Aziz",
        description: "Yamaha Tracer 9 GT (VKM2712)",
        amount: 53000,
      },
    ]);
    expect(
      model.pack?.complianceNotes.some((note) => note.includes("motor vehicle")),
    ).toBe(true);
  });

  it("prefers statement description on the self-billed schedule", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const expense = line(
      "business_expense",
      1500,
      "self-billed SBI-0002",
      "be-sbi-2",
    );
    expense.source = "invoice_import";
    expense.source_document_id = "sbi-2";
    expense.expense_head = "office_expenses";
    expense.statement_description = "Action camera for business shoots";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          expense,
        ],
      }),
      {
        selfBilledInvoices: [
          {
            id: "sbi-2",
            number: "SBI-0002",
            issue_date: "2026-11-15",
            supplier_name: "Supplier",
            descriptions: ["Insta360 X5 Action Camera"],
          },
        ],
      },
    );

    expect(model.expenseCategories).toEqual([
      { category: "Office expenses", amount: 1500 },
    ]);
    expect(model.pack?.selfBilledExpenses[0]?.description).toBe(
      "Action camera for business shoots",
    );
  });

  it("builds a balanced pack for a car on hire purchase used 70% for business", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const car: TaxAsset = {
      id: "car",
      name: "Honda City",
      asset_class: "motor_vehicle",
      acquired_on: "2026-03-01",
      cost: 120000,
      ownership: "own_name",
      paid_from: "personal",
      vehicle: { commercial_licensed: false, condition: "new", registration_no: "VKM1" },
      financing: {
        type: "hire_purchase",
        deposit: 12000,
        amount_financed: 108000,
        total_interest: 9600,
        instalments: 48,
        first_instalment_on: "2026-04-01",
        interest_method: "straight_line",
        actual_interest_by_ya: [],
      },
      small_value_claim: false,
      depreciation: { method: "straight_line", useful_life_years: 5 },
      opening_position: null,
      disposal: null,
      notes: "",
    };
    const usage: UsageProfile = {
      id: "car-use",
      name: "Honda City",
      kind: "vehicle",
      asset_id: "car",
      years: [
        {
          ya: 2026,
          method: "declared",
          business_pct: 70,
          odometer_start: null,
          odometer_end: null,
          business_km: null,
          basis_note: "Client visits",
          vault_file_id: null,
        },
      ],
    };
    const instalments = Array.from({ length: 9 }, (_, index) => {
      const item = line("hp_instalment", 2450, "Car instalment", `hp-${index}`);
      item.date = `2026-${String(index + 4).padStart(2, "0")}-01`;
      item.asset_id = "car";
      return item;
    });
    const petrol = line("business_expense", 3000, "Petrol", "petrol");
    petrol.expense_head = "motor_vehicle_expenses";
    petrol.usage_profile_id = "car-use";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [{ ...task4Books, opening_cash: 20000, opening_capital: 20000 }],
        assets: [car],
        usageProfiles: [usage],
        ledger: [line("business_income", 50000, "Sales", "bi-1"), petrol, ...instalments],
      }),
    );

    const pl = model.statements!.profit_and_loss;
    expect(pl.business_expenses).toBe(2100);
    expect(pl.hp_interest).toBe(1260);
    expect(pl.depreciation).toBe(20000);
    expect(model.statements!.capital_account.capital_introduced).toBe(12000);
    expect(model.statements!.capital_account.private_use).toBe(900 + 540);
    expect(model.statements!.balance_sheet.liabilities).toBe(87750);
    expect(model.statements!.balance_sheet.balanced).toBe(true);
    expect(model.pack!.trialBalance.balanced).toBe(true);
    expect(model.capitalAllowanceSource).toBe("register");
    expect(model.capitalAllowance).toBe(7525);
    expect(
      model.pack!.taxComputation.find((row) => row.label === "STATUTORY INCOME FROM BUSINESS")
        ?.current,
    ).toBe(50000 - 2100 - 1260 - 7525);
    expect(model.pack!.hirePurchase.some((row) => row.label === "BALANCE CARRIED FORWARD" && row.current === 87750)).toBe(true);
    expect(model.pack!.usage.some((row) => row.label === "PRIVATE SHARE TO DRAWINGS" && row.current === 900)).toBe(true);
    expect(model.pack!.capitalAllowance.some((row) => row.label.startsWith("CLAIMABLE AT 70%"))).toBe(true);
  });

  it("keeps an accepted capital purchase out of P&L expenses", () => {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";

    const capital = line(
      "capital_purchase",
      53000,
      "Yamaha Tracer 9 GT",
      "cp-1",
    );
    capital.expense_head = "capital_purchase";

    const model = buildStatementsPage(
      emptyState({
        profile,
        years: [year],
        books: [task4Books],
        ledger: [
          line("business_income", 20000, "Sales", "bi-1"),
          capital,
        ],
      }),
    );

    expect(model.expenseCategories).toEqual([]);
    expect(model.statements?.profit_and_loss.business_expenses).toBe(0);
    expect(model.capitalPurchases).toBe(53000);
  });
});

describe("statement filing set", () => {
  function formB(overrides: Partial<TaxState> = {}) {
    const profile = emptyTaxProfile();
    profile.full_name = "Amina";
    profile.mykad_or_passport = "900101015555";
    profile.tin = "IG123";
    const year = emptyTaxYear();
    year.has_business = true;
    year.form = "B";
    return emptyState({
      profile,
      years: [year],
      books: [task4Books],
      ledger: [line("business_income", 20000, "Sales", "bi-1"), line("business_expense", 5000, "Supplies", "be-1")],
      ...overrides,
    });
  }

  const cashBike: TaxAsset = {
    id: "bike",
    name: "Motorcycle",
    asset_class: "motor_vehicle",
    acquired_on: "2026-03-29",
    cost: 53000,
    ownership: "own_name",
    paid_from: "personal",
    vehicle: { commercial_licensed: false, condition: "used", registration_no: "VKM2712" },
    financing: { type: "cash" },
    small_value_claim: false,
    depreciation: { method: "straight_line", useful_life_years: 5 },
    opening_position: null,
    disposal: null,
    notes: "",
  };
  const bikeUse: UsageProfile = {
    id: "bike-use",
    name: "Motorcycle",
    kind: "vehicle",
    asset_id: "bike",
    years: [
      {
        ya: 2026,
        method: "declared",
        business_pct: 80,
        odometer_start: null,
        odometer_end: null,
        business_km: null,
        basis_note: "",
        vault_file_id: null,
      },
    ],
  };

  it("shows the trading name and identity number", () => {
    const model = buildStatementsPage(formB(), { business: { name: "BC Tech Solutions (003286663-U)" } });
    expect(model.pack?.tradingName).toBe("BC Tech Solutions (003286663-U)");
    expect(model.pack?.identityNumber).toBe("900101015555");
  });

  it("keeps review notes out of the printed profit and loss and tax computation", () => {
    const expense = line("business_expense", 53000, "self-billed SBI-0001", "be-sbi-1");
    expense.source = "invoice_import";
    expense.source_document_id = "sbi-1";
    const model = buildStatementsPage(
      formB({ ledger: [line("business_income", 20000, "Sales", "bi-1"), expense] }),
      {
        selfBilledInvoices: [
          { id: "sbi-1", number: "SBI-0001", issue_date: "2026-03-29", supplier_name: "Seller", descriptions: ["Yamaha Tracer 9 GT"] },
        ],
      },
    );
    expect(model.pack?.complianceNotes.some((note) => note.includes("motor vehicle"))).toBe(true);
    expect(model.pack?.profitAndLoss.some((row) => row.label.includes("motor vehicle"))).toBe(false);
    expect(model.pack?.taxComputation.some((row) => row.label.includes("motor vehicle"))).toBe(false);
  });

  it("writes notes to the accounts, including depreciation lives and the bank check", () => {
    const reconciled = buildStatementsPage(
      formB({
        assets: [cashBike],
        usageProfiles: [bikeUse],
        books: [{ ...task4Books, closing_bank_balance: 16000 }],
      }),
    );
    const titles = reconciled.pack!.accountNotes.map((note) => note.title);
    expect(titles).toEqual([
      "Basis of preparation",
      "Fixed assets and depreciation",
      "Capital allowance",
      "Private use",
      "Capital introduced",
      "Cash at bank",
    ]);
    const text = (title: string) => {
      const note = reconciled.pack!.accountNotes.find((item) => item.title === title)!;
      return [...note.paragraphs, ...(note.items ?? [])].join(" ");
    };
    expect(text("Fixed assets and depreciation")).toContain("Motor vehicles: 5 years");
    expect(text("Private use")).toContain("Motorcycle: 80%");
    expect(text("Capital introduced")).toContain("53,000.00");
    expect(text("Cash at bank")).toContain("agrees with the bank statement");

    const unreconciled = buildStatementsPage(formB());
    const cash = unreconciled.pack!.accountNotes.find((note) => note.title === "Cash at bank")!;
    expect(cash.paragraphs.join(" ")).toContain("has not been agreed to a bank statement");
  });

  it("writes a proprietor's declaration naming the taxpayer and business", () => {
    const model = buildStatementsPage(formB(), { business: { name: "BC Tech Solutions" } });
    const declaration = model.pack!.declaration.join(" ");
    expect(declaration).toContain("Amina");
    expect(declaration).toContain("900101015555");
    expect(declaration).toContain("BC Tech Solutions");
    expect(declaration).toContain("all income of the business");
  });

  it("mentions hire purchase interest only for financed assets", () => {
    const model = buildStatementsPage(formB({ assets: [cashBike], usageProfiles: [bikeUse] }));
    const notes = model.pack!.usage.map((row) => row.label).join(" ");
    expect(notes).toContain("Also applied to capital allowance for Motorcycle.");
    expect(notes).not.toContain("hire purchase");
  });
});
