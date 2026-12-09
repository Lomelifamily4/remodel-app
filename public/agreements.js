/* Which level an agreement needs. The same rule is enforced in the database (agreements_level_floor).
   2 Signed: changes the price, the schedule or the scope in the contract (any amount, credits and $0 scope changes included),
             or is the contract or payment schedule itself.
   1 Recorded: everyone confirms it so nobody forgets, but it doesn't change the contract.
   0 Saved: a document or receipt kept in the Vault.
   rules "california" (default) is the strictest; "light" lets a $0 scope change be recorded instead of signed. */
(function (root) {
  const ALWAYS_SIGNED = ["change_order", "payment_schedule", "contract"];
  const SAVED = ["document", "receipt", "plan_file", "warranty", "permit"];
  function agreementLevel(a, rules) {
    a = a || {};
    const amount = Number(a.amount_cents || 0), days = Number(a.days_impact || 0);
    if (ALWAYS_SIGNED.includes(a.kind)) return 2;
    if (amount !== 0 || days !== 0) return 2;
    if (a.over_allowance_cents && Number(a.over_allowance_cents) > 0) return 2;
    if (a.changes_scope) return (rules || "california") === "light" ? 1 : 2;
    if (SAVED.includes(a.kind)) return 0;
    return 1;
  }
  // A finish choice is a price change only if it takes the allowance it draws from past its limit.
  function allowanceOverage(allowanceCents, alreadyUsedCents, choiceCents) {
    if (allowanceCents == null) return Math.max(0, Number(choiceCents || 0));
    const before = Math.max(0, Number(alreadyUsedCents || 0) - Number(allowanceCents));
    const after = Math.max(0, Number(alreadyUsedCents || 0) + Number(choiceCents || 0) - Number(allowanceCents));
    return after - before;
  }
  root.agreementLevel = agreementLevel; root.allowanceOverage = allowanceOverage;
  if (typeof module !== "undefined") module.exports = { agreementLevel, allowanceOverage };
})(typeof window !== "undefined" ? window : globalThis);
